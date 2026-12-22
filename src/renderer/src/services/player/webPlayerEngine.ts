/**
 * WebPlayerEngine: fila única + motor de áudio com duas origens.
 *   P1 arquivo salvo no computador → P2 áudio da fonte instalada (`sonary-media://`).
 * Invariantes: só o motor muta a fila; eventos com loadToken obsoleto são descartados;
 * activate() é serializado (activationChain) e cancela a resolução anterior (AbortController).
 */
import type { Rng } from '@/shared/prng';
import * as ops from './queueOps';
import {
  AutoplayBlockedError,
  type AdapterEvent,
  type PlaybackAdapter,
} from './adapters/types';
import type { Html5AudioAdapter } from './adapters/html5AudioAdapter';
import { StreamError, type ResolvedStream, type StreamResolver } from '../stream/streamResolver';
import type {
  ActiveSource,
  PlaybackContext,
  PlaybackSessionState,
  PlaybackStatus,
  PlayerSnapshot,
  QueueTrack,
  QueueTrackInput,
  RepeatMode,
} from './types';

export const ENDED_FILL_WAIT_MS = 3000;
export const AUTO_SKIP_DELAY_MS = 1500;
export const PREFETCH_WINDOW_SEC = 15;
export const POSITION_PUBLISH_INTERVAL_MS = 250;
/** Faixas seguidas que falharam antes de parar de pular (fonte fora do ar não pode varrer a fila). */
export const MAX_AUTO_SKIPS = 3;
/** Tocando bem por este tempo, uma nova queda volta a ter direito à recuperação. */
const RECOVERY_RESET_SEC = 10;
const LOAD_FAILED_MESSAGE = 'Não foi possível tocar esta música. Tente novamente.';

export interface OfflineMediaPort {
  getAudioBlob(trackId: string): Promise<{ blob: Blob } | null>;
  /** Blob corrompido/ausente: remove o registro (deleteDownloadedTrack). */
  onOfflineCorrupt(trackId: string): Promise<void>;
}

export interface ObjectUrlPort {
  acquire(key: string, factory: () => Promise<Blob> | Blob): Promise<string>;
  release(key: string): void;
}

export interface EngineDeps {
  html5?: Html5AudioAdapter;
  resolver: StreamResolver;
  media: OfflineMediaPort;
  objectUrls: ObjectUrlPort;
  now?: () => number;
  rng?: Rng;
}

export type EngineEventMap = {
  trackchange: { track: QueueTrack; previous: QueueTrack | null };
  playing: { track: QueueTrack };
  pause: { reason: 'user' | 'remote-tab' | 'system' };
  seek: { position: number };
  notice: { message: string; kind: 'info' | 'error' };
  blocked: { track: QueueTrack };
  volume: { volume: number; muted: boolean };
  repeat: { mode: RepeatMode };
  ended: { track: QueueTrack };
  snapshot: PlayerSnapshot;
};

type Listener<K extends keyof EngineEventMap> = (payload: EngineEventMap[K]) => void;

interface LoadPlan {
  startAt: number;
  autoplay: boolean;
  skipOffline?: boolean;
  /** Pede um endereço novo à fonte (recuperação de queda) */
  fresh?: boolean;
}

function initialSnapshot(): PlayerSnapshot {
  return {
    queue: [],
    activeIndex: -1,
    originalQueue: [],
    isShuffleActive: false,
    repeatMode: 'off',
    status: 'idle',
    position: 0,
    duration: 0,
    buffered: 0,
    volume: 1,
    muted: false,
    source: null,
    needsUserGesture: false,
    restoredSession: null,
    context: { type: 'search', tracks: [] },
    queueGeneration: 0,
    isLoadingAudio: false,
    isLoadingRadio: false,
    error: null,
  };
}

export class WebPlayerEngine {
  private snap: PlayerSnapshot = initialSnapshot();
  private q: ops.QueueState = ops.EMPTY_QUEUE_STATE;
  private html5: Html5AudioAdapter | null;
  private active: PlaybackAdapter | null = null;
  private loadToken = 0;
  private activationChain: Promise<void> = Promise.resolve();
  private activationAbort: AbortController | null = null;
  private audioKey: string | null = null;
  private preloadKey: string | null = null;
  private currentStream: ResolvedStream | null = null;
  private staleSource = false;
  private prefetchedForToken = -1;
  private lastPositionPublish = 0;
  private positionTimer: ReturnType<typeof setTimeout> | null = null;
  private autoSkipTimer: ReturnType<typeof setTimeout> | null = null;
  private endedWaitTimer: ReturnType<typeof setInterval> | null = null;
  private lastActiveUid: string | null = null;
  /** recuperações EC-2 já feitas na ativação corrente */
  private recoveryAttempts = 0;
  private recoveredAt = 0;
  private failedInARow = 0;
  private listeners = new Map<keyof EngineEventMap, Set<Listener<any>>>();
  private snapshotListeners = new Set<(s: PlayerSnapshot) => void>();
  private unsubs: Array<() => void> = [];
  private initPromise: Promise<void> | null = null;
  private initialized = false;
  private readonly deps: EngineDeps;
  private readonly now: () => number;
  private readonly rng: Rng;

  constructor(deps: EngineDeps) {
    this.deps = deps;
    this.now = deps.now ?? (() => Date.now());
    this.rng = deps.rng ?? Math.random;
    this.html5 = null;
    if (deps.html5) this.attachHtml5(deps.html5);
  }

  // ——— Ciclo de vida ———

  attachHtml5(adapter: Html5AudioAdapter): void {
    if (this.html5 === adapter) return;
    this.html5 = adapter;
    this.unsubs.push(adapter.onEvent((t, ev) => this.handleAdapterEvent(adapter, t, ev)));
    adapter.setVolume(this.snap.volume, this.snap.muted);
  }

  /** init() idempotente (porta de setupPlayer): concorrentes recebem a mesma Promise. */
  init(restore?: () => Promise<void>): Promise<void> {
    if (this.initialized) return Promise.resolve();
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      try {
        await restore?.();
        this.initialized = true;
      } catch (err) {
        this.initialized = false;
        throw err;
      } finally {
        this.initPromise = null;
      }
    })();
    return this.initPromise;
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  destroy(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.clearTimers();
    this.activationAbort?.abort();
    this.listeners.clear();
    this.snapshotListeners.clear();
  }

  // ——— Assinatura ———

  subscribe(listener: (s: PlayerSnapshot) => void): () => void {
    this.snapshotListeners.add(listener);
    return () => this.snapshotListeners.delete(listener);
  }

  getSnapshot(): PlayerSnapshot {
    return this.snap;
  }

  on<K extends keyof EngineEventMap>(event: K, listener: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return () => set!.delete(listener);
  }

  private emit<K extends keyof EngineEventMap>(event: K, payload: EngineEventMap[K]): void {
    for (const l of this.listeners.get(event) ?? []) {
      try {
        l(payload);
      } catch {
        // listener não deve derrubar o motor
      }
    }
  }

  private set(partial: Partial<PlayerSnapshot>): void {
    this.snap = { ...this.snap, ...partial };
    for (const l of this.snapshotListeners) l(this.snap);
    this.emit('snapshot', this.snap);
  }

  private publishQueue(extra: Partial<PlayerSnapshot> = {}): void {
    this.set({ queue: this.q.queue, activeIndex: this.q.activeIndex, ...extra });
  }

  private setStatus(status: PlaybackStatus, extra: Partial<PlayerSnapshot> = {}): void {
    const isLoadingAudio = status === 'resolving' || status === 'loading';
    this.set({ status, isLoadingAudio, ...extra });
  }

  private publishPosition(position: number, force = false): void {
    const t = this.now();
    if (force || t - this.lastPositionPublish >= POSITION_PUBLISH_INTERVAL_MS) {
      this.lastPositionPublish = t;
      if (this.positionTimer) {
        clearTimeout(this.positionTimer);
        this.positionTimer = null;
      }
      this.set({ position });
      return;
    }
    // garante a última atualização (4 Hz)
    if (!this.positionTimer) {
      this.positionTimer = setTimeout(() => {
        this.positionTimer = null;
        this.lastPositionPublish = this.now();
        this.set({ position: this.getProgress().position });
      }, POSITION_PUBLISH_INTERVAL_MS);
    }
  }

  // ——— Leitura ———

  getQueue(): QueueTrack[] {
    return this.q.queue;
  }

  getActiveTrackIndex(): number | undefined {
    return ops.hasValidActive(this.q) ? this.q.activeIndex : undefined;
  }

  getActiveTrack(): QueueTrack | undefined {
    return ops.getActive(this.q);
  }

  getProgress(): { position: number; duration: number; buffered: number } {
    if (this.active && this.loadTokenActive()) {
      const p = this.active.getProgress();
      return {
        position: p.position,
        duration: p.duration > 0 ? p.duration : this.snap.duration,
        buffered: p.buffered,
      };
    }
    if (this.snap.restoredSession && !this.getActiveTrack()) {
      return { position: this.snap.restoredSession.positionSec, duration: this.snap.restoredSession.track.duration, buffered: 0 };
    }
    return { position: this.snap.position, duration: this.snap.duration, buffered: this.snap.buffered };
  }

  private loadTokenActive(): boolean {
    return this.snap.status !== 'resolving' && this.snap.status !== 'idle';
  }

  getCurrentStream(): ResolvedStream | null {
    return this.currentStream;
  }

  // ——— Contexto / epoch (usados pelo orchestrator) ———

  bumpGeneration(): number {
    const next = this.snap.queueGeneration + 1;
    this.set({ queueGeneration: next });
    return next;
  }

  setContext(context: PlaybackContext): void {
    this.set({ context });
  }

  setLoadingRadio(isLoadingRadio: boolean): void {
    this.set({ isLoadingRadio });
  }

  setRestoredSession(restoredSession: PlaybackSessionState | null): void {
    this.set({ restoredSession });
  }

  setShuffleState(isShuffleActive: boolean, originalQueue: QueueTrack[] = []): void {
    this.set({ isShuffleActive, originalQueue });
  }

  notice(message: string, kind: 'info' | 'error' = 'info'): void {
    this.emit('notice', { message, kind });
  }

  // ——— Fila (paridade services/player.ts) ———

  /** Muta a fila de forma síncrona e devolve a ativação (o orchestrator não bloqueia no carregamento). */
  startTrack(input: QueueTrackInput, opts: { startAt?: number; autoplay?: boolean } = {}): Promise<void> {
    this.q = ops.playTrack(this.q, ops.toQueueTrack(input));
    this.publishQueue({ restoredSession: null });
    return this.activate(0, { startAt: opts.startAt ?? 0, autoplay: opts.autoplay ?? true });
  }

  startTrackPreservingQueue(input: QueueTrackInput): { preservedUpcomingCount: number; activation: Promise<void> } {
    const { state, preservedUpcomingCount } = ops.playTrackPreservingQueue(this.q, ops.toQueueTrack(input));
    this.q = state;
    this.publishQueue({ restoredSession: null });
    return { preservedUpcomingCount, activation: this.activate(state.activeIndex, { startAt: 0, autoplay: true }) };
  }

  startTrackList(tracks: QueueTrackInput[], initialIndex = 0, opts: { autoplay?: boolean; startAt?: number } = {}): Promise<void> {
    if (!tracks || tracks.length === 0) return Promise.resolve();
    this.q = ops.playTrackList(this.q, tracks.map((t) => ops.toQueueTrack(t)), initialIndex);
    this.publishQueue({ restoredSession: null });
    return this.activate(this.q.activeIndex, { startAt: opts.startAt ?? 0, autoplay: opts.autoplay ?? true });
  }

  async playTrack(input: QueueTrackInput, opts: { startAt?: number; autoplay?: boolean } = {}): Promise<void> {
    await this.startTrack(input, opts);
  }

  async playTrackPreservingQueue(input: QueueTrackInput): Promise<{ preservedUpcomingCount: number }> {
    const { preservedUpcomingCount, activation } = this.startTrackPreservingQueue(input);
    await activation;
    return { preservedUpcomingCount };
  }

  async playTrackList(tracks: QueueTrackInput[], initialIndex = 0, opts: { autoplay?: boolean; startAt?: number } = {}): Promise<void> {
    await this.startTrackList(tracks, initialIndex, opts);
  }

  addTracksToQueue(tracks: QueueTrackInput[]): void {
    if (!tracks || tracks.length === 0) return;
    const hadNoActive = !ops.hasValidActive(this.q);
    this.q = ops.addTracksToQueue(this.q, tracks.map((t) => ops.toQueueTrack(t)));
    if (hadNoActive && this.q.queue.length > 0 && this.q.activeIndex < 0) {
      this.q = { ...this.q, activeIndex: 0 };
    }
    this.publishQueue();
    this.maybeResumeAfterEnded();
  }

  addTrackToEndOfQueue(track: QueueTrackInput): void {
    this.addTracksToQueue([track]);
  }

  playNextTrack(track: QueueTrackInput): void {
    this.q = ops.playNextTrack(this.q, ops.toQueueTrack(track));
    this.clearPreloadIfNextChanged();
    this.publishQueue();
    this.maybeResumeAfterEnded();
  }

  removeTrackFromQueue(index: number): boolean {
    const { state, removed } = ops.removeTrackFromQueue(this.q, index);
    if (!removed) return false;
    this.q = state;
    this.clearPreloadIfNextChanged();
    this.publishQueue();
    return true;
  }

  private moveChain: Promise<boolean> = Promise.resolve(true);
  moveTrackInQueue(fromIndex: number, toIndex: number): Promise<boolean> {
    // cadeia serial por paridade de API (queueMoveChain)
    const run = async () => {
      const { state, moved } = ops.moveTrackInQueue(this.q, fromIndex, toIndex);
      if (moved) {
        this.q = state;
        this.clearPreloadIfNextChanged();
        this.publishQueue();
      }
      return moved;
    };
    this.moveChain = this.moveChain.then(run, run);
    return this.moveChain;
  }

  /** Nunca toca no adapter ativo (Rádio sem cortar a faixa). */
  replaceUpcomingQueue(tracks: QueueTrackInput[]): void {
    this.q = ops.replaceUpcomingQueue(this.q, (tracks || []).map((t) => ops.toQueueTrack(t)));
    this.clearPreloadIfNextChanged();
    this.publishQueue();
  }

  async skipToIndex(index: number): Promise<void> {
    if (index < 0 || index >= this.q.queue.length) return;
    await this.activate(index, { startAt: 0, autoplay: true });
  }

  /** false quando não há próxima (o orchestrator tenta o contexto). */
  async skipToNext(): Promise<boolean> {
    if (this.snap.isLoadingAudio) return false;
    if (this.snap.restoredSession && !this.getActiveTrack()) return false;
    const idx = ops.nextIndex(this.q, this.snap.repeatMode);
    if (idx === null) return false;
    await this.activate(idx, { startAt: 0, autoplay: true });
    return true;
  }

  async skipToPrevious(forcePreviousTrack = false): Promise<boolean> {
    if (this.snap.isLoadingAudio) return false;
    const restored = this.snap.restoredSession;
    if (restored && !this.getActiveTrack()) {
      if (!forcePreviousTrack && restored.positionSec > 3) await this.seekTo(0);
      return false;
    }
    const action = ops.previousAction(this.q, this.getProgress().position, forcePreviousTrack);
    if (action.kind === 'skip') {
      await this.activate(action.index, { startAt: 0, autoplay: true });
      return true;
    }
    if (action.kind === 'restart') {
      await this.seekTo(0);
      return action.handled;
    }
    return false;
  }

  enableShuffle(): void {
    const { state, originalQueue } = ops.enableShuffle(this.q, this.rng);
    this.q = state;
    this.clearPreloadIfNextChanged();
    this.publishQueue({ isShuffleActive: true, originalQueue });
  }

  disableShuffle(): void {
    if (this.snap.originalQueue.length > 0) {
      this.q = ops.disableShuffle(this.q, this.snap.originalQueue);
      this.clearPreloadIfNextChanged();
    }
    this.publishQueue({ isShuffleActive: false, originalQueue: [] });
  }

  toggleShuffle(): void {
    if (this.snap.isShuffleActive) this.disableShuffle();
    else this.enableShuffle();
  }

  setRepeatMode(mode: RepeatMode): void {
    this.set({ repeatMode: mode });
    this.emit('repeat', { mode });
  }

  cycleRepeatMode(): void {
    this.setRepeatMode(ops.cycleRepeatMode(this.snap.repeatMode));
  }

  async resetPlayer(): Promise<void> {
    ++this.loadToken;
    this.activationAbort?.abort();
    await this.stopActive();
    this.releaseAudioKey();
    this.q = ops.EMPTY_QUEUE_STATE;
    this.lastActiveUid = null;
    this.currentStream = null;
    this.set({
      queue: [],
      activeIndex: -1,
      originalQueue: [],
      isShuffleActive: false,
      status: 'idle',
      position: 0,
      duration: 0,
      buffered: 0,
      source: null,
      needsUserGesture: false,
      isLoadingAudio: false,
      error: null,
    });
  }

  // ——— Transporte ———

  async play(): Promise<void> {
    const restored = this.snap.restoredSession;
    if (restored && !this.getActiveTrack()) {
      this.q = ops.playTrack(this.q, ops.toQueueTrack(restored.track));
      this.publishQueue({ restoredSession: null });
      await this.activate(0, { startAt: restored.positionSec, autoplay: true });
      return;
    }
    if (!this.getActiveTrack()) return;
    const status = this.snap.status;
    if (status === 'playing' || status === 'buffering') return;
    if (status === 'resolving' || status === 'loading' || status === 'recovering') return;
    if (!this.active || status === 'ended' || status === 'idle' || status === 'error') {
      const startAt = status === 'ended' || status === 'idle' ? 0 : this.snap.position;
      await this.activate(this.q.activeIndex, { startAt, autoplay: true });
      return;
    }
    if (this.staleSource && this.snap.source?.kind === 'direct') {
      // EC-2.5: re-resolve antes do play, na mesma posição, sem esperar o 403
      this.staleSource = false;
      const pos = this.getProgress().position;
      const track = this.getActiveTrack()!;
      this.deps.resolver.invalidate(track.id);
      await this.recover(track, pos, true);
      return;
    }
    await this.playActive(this.loadToken);
  }

  pause(reason: 'user' | 'remote-tab' | 'system' = 'user'): void {
    if (!this.active) return;
    this.active.pause();
    if (this.snap.status !== 'idle' && this.snap.status !== 'ended') {
      this.setStatus('paused', { position: this.getProgress().position });
    }
    this.emit('pause', { reason });
  }

  async togglePlayback(): Promise<void> {
    if (this.snap.status === 'playing' || this.snap.status === 'buffering') this.pause('user');
    else await this.play();
  }

  async seekTo(seconds: number): Promise<void> {
    const restored = this.snap.restoredSession;
    if (restored && !this.getActiveTrack()) {
      const duration = restored.track.duration || 0;
      const clamped = duration > 0 ? Math.max(0, Math.min(duration, seconds)) : Math.max(0, seconds);
      this.set({ restoredSession: { ...restored, positionSec: clamped }, position: clamped });
      this.emit('seek', { position: clamped });
      return;
    }
    const { duration } = this.getProgress();
    const target = Math.max(0, duration > 0 ? Math.min(duration, seconds) : seconds);
    this.active?.seek(target);
    this.publishPosition(target, true);
    this.emit('seek', { position: target });
  }

  async seekRelative(delta: number): Promise<void> {
    const restored = this.snap.restoredSession;
    if (restored && !this.getActiveTrack()) {
      await this.seekTo(restored.positionSec + delta);
      return;
    }
    const { position, duration } = this.getProgress();
    await this.seekTo(ops.seekRelativeTarget(position, duration, delta));
  }

  setVolume(level: number): void {
    const volume = ops.clampVolume(level);
    // Subir o volume acima de 0 desfaz o mute (paridade com controles de mídia comuns)
    const muted = volume > 0 ? false : this.snap.muted;
    this.applyVolume(volume, muted);
  }

  toggleMute(): void {
    this.applyVolume(this.snap.volume, !this.snap.muted);
  }

  private applyVolume(volume: number, muted: boolean): void {
    this.html5?.setVolume(volume, muted);
    this.set({ volume, muted });
    this.emit('volume', { volume, muted });
  }

  /** Restaura preferências sem emitir evento de persistência. */
  hydratePreferences(prefs: { volume?: number; muted?: boolean; repeatMode?: RepeatMode }): void {
    const volume = prefs.volume !== undefined ? ops.clampVolume(prefs.volume) : this.snap.volume;
    const muted = prefs.muted ?? this.snap.muted;
    this.html5?.setVolume(volume, muted);
    this.set({ volume, muted, repeatMode: prefs.repeatMode ?? this.snap.repeatMode });
  }

  /** EC-2.5: aba volta ao primeiro plano / bfcache. */
  handleVisibilityResume(): void {
    const stream = this.currentStream;
    if (!stream || this.snap.source?.kind !== 'direct') return;
    if (this.snap.status !== 'paused' && this.snap.status !== 'blocked') return;
    if (this.now() > stream.expiresAt - 60_000) this.staleSource = true;
  }

  /** Só testes. */
  isSourceStale(): boolean {
    return this.staleSource;
  }

  // ——— Ativação (EC-3: exclusão mútua serializada) ———

  private enqueueActivation(run: (signal: AbortSignal) => Promise<void>): Promise<void> {
    this.activationAbort?.abort();
    const controller = new AbortController();
    this.activationAbort = controller;
    const task = () => run(controller.signal);
    const next = this.activationChain.then(task, task);
    this.activationChain = next.catch(() => {});
    return next.catch(() => {});
  }

  private activate(index: number, plan: LoadPlan): Promise<void> {
    this.clearAutoSkip();
    this.clearEndedWait();
    return this.enqueueActivation(async (signal) => {
      const track = this.q.queue[index];
      if (!track) return;
      const token = ++this.loadToken;
      const previous = this.lastActiveUid ? this.q.queue.find((t) => t.uid === this.lastActiveUid) ?? null : null;
      this.q = { ...this.q, activeIndex: index };
      this.currentStream = null;
      this.staleSource = false;
      this.prefetchedForToken = -1;
      this.recoveryAttempts = 0;
      this.setStatus('resolving', {
        queue: this.q.queue,
        activeIndex: index,
        position: plan.startAt,
        duration: track.duration,
        buffered: 0,
        error: null,
        needsUserGesture: false,
        restoredSession: null,
      });
      if (this.lastActiveUid !== track.uid) {
        this.lastActiveUid = track.uid;
        this.emit('trackchange', { track, previous });
      }
      await this.stopActive();
      if (this.isStale(token, signal)) return;
      await this.loadSource(track, token, plan, signal);
    });
  }

  /** EC-2: recupera na mesma posição sem mudar fila/activeIndex/epoch. */
  private recover(track: QueueTrack, position: number, wasPlaying: boolean): Promise<void> {
    return this.enqueueActivation(async (signal) => {
      if (this.getActiveTrack()?.uid !== track.uid) return;
      const token = ++this.loadToken;
      this.setStatus('recovering', { position });
      await this.stopActive();
      if (this.isStale(token, signal)) return;
      await this.loadSource(track, token, { startAt: position, autoplay: wasPlaying, skipOffline: true, fresh: true }, signal);
    });
  }

  private isStale(token: number, signal?: AbortSignal): boolean {
    return token !== this.loadToken || Boolean(signal?.aborted);
  }

  private async stopActive(): Promise<void> {
    const current = this.active;
    this.active = null;
    if (current) {
      try {
        await current.unload();
      } catch {
        // ignore
      }
    }
  }

  private async loadSource(track: QueueTrack, token: number, plan: LoadPlan, signal: AbortSignal): Promise<void> {
    const html5 = this.html5;

    // P1 OFFLINE
    if (!plan.skipOffline && html5) {
      const offline = await this.deps.media.getAudioBlob(track.id).catch(() => null);
      if (this.isStale(token, signal)) return;
      if (offline) {
        const key = `audio:${track.id}`;
        const reuse = this.preloadKey === key;
        let url: string | null = null;
        try {
          url = await this.deps.objectUrls.acquire(key, () => offline.blob);
          if (reuse) {
            this.deps.objectUrls.release(key); // compensa o acquire do preload
            this.preloadKey = null;
          }
          this.setStatus('loading');
          await html5.load(url, plan.startAt, token);
          if (this.isStale(token, signal)) {
            this.deps.objectUrls.release(key);
            return;
          }
          this.swapAudioKey(key);
          this.active = html5;
          this.html5?.setVolume(this.snap.volume, this.snap.muted);
          this.set({ source: { kind: 'offline', resolvedAt: this.now(), mimeType: offline.blob.type } });
          await this.afterReady(track, token, plan);
          return;
        } catch {
          if (url) this.deps.objectUrls.release(key);
          if (this.isStale(token, signal)) return;
          // EC-2.4: blob corrompido → remove o registro e cai na fonte, na mesma posição
          await this.deps.media.onOfflineCorrupt(track.id).catch(() => {});
        }
      }
    }

    // P2 FONTE DE MÚSICAS
    if (!html5) return;
    let failure: unknown = null;
    for (let fresh = plan.fresh === true; ; fresh = true) {
      try {
        const stream = await this.deps.resolver.resolve(track.id, { fresh, signal });
        if (this.isStale(token, signal)) return;
        this.setStatus('loading');
        await html5.load(stream.url, plan.startAt, token);
        if (this.isStale(token, signal)) return;
        this.releaseAudioKey();
        this.active = html5;
        this.currentStream = stream;
        html5.setVolume(this.snap.volume, this.snap.muted);
        this.set({ source: { kind: 'direct', mimeType: stream.mimeType, resolvedAt: stream.resolvedAt } });
        break;
      } catch (err) {
        if (this.isStale(token, signal)) return;
        this.deps.resolver.invalidate(track.id);
        // A fonte já faz as próprias tentativas; só um áudio que não abriu merece um endereço novo
        if (fresh || err instanceof StreamError) {
          failure = err;
          break;
        }
      }
    }
    if (failure) this.handleLoadFailure(token, plan, failure);
    else await this.afterReady(track, token, plan);
  }

  private handleLoadFailure(token: number, plan: LoadPlan, err: unknown): void {
    if (err instanceof StreamError && err.code === 'NO_SOURCE') return this.failTrack(token, err.message);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return this.failTrack(token, 'Você está sem internet. As músicas salvas continuam disponíveis.');
    }
    this.failedInARow += 1;
    if (!plan.autoplay || this.failedInARow >= MAX_AUTO_SKIPS) return this.failTrack(token, LOAD_FAILED_MESSAGE);
    this.skipUnavailable(token);
  }

  private failTrack(token: number, message: string): void {
    if (token !== this.loadToken) return;
    this.setStatus('error', { error: message });
    this.notice(message, 'error');
  }

  /** "Faixa indisponível" + próxima faixa em 1500 ms. */
  private skipUnavailable(token: number): void {
    this.failTrack(token, 'Faixa indisponível');
    this.clearAutoSkip();
    this.autoSkipTimer = setTimeout(() => {
      this.autoSkipTimer = null;
      if (token !== this.loadToken) return;
      const idx = ops.nextIndex(this.q, this.snap.repeatMode === 'track' ? 'off' : this.snap.repeatMode);
      if (idx !== null && idx !== this.q.activeIndex) void this.activate(idx, { startAt: 0, autoplay: true });
    }, AUTO_SKIP_DELAY_MS);
  }

  private async afterReady(track: QueueTrack, token: number, plan: LoadPlan): Promise<void> {
    if (token !== this.loadToken) return;
    const p = this.active?.getProgress();
    this.setStatus('ready', {
      duration: p && p.duration > 0 ? p.duration : track.duration,
      position: plan.startAt,
    });
    void this.prefetchNext(token);
    if (plan.autoplay) {
      await this.playActive(token);
    } else {
      this.setStatus('paused', { position: plan.startAt });
    }
  }

  private async playActive(token: number): Promise<void> {
    const adapter = this.active;
    const track = this.getActiveTrack();
    if (!adapter || !track) return;
    try {
      await adapter.play();
      if (token !== this.loadToken) return;
      if (this.snap.status !== 'playing') this.setStatus('playing', { needsUserGesture: false });
      else this.set({ needsUserGesture: false });
    } catch (err) {
      if (token !== this.loadToken) return;
      if (err instanceof AutoplayBlockedError) {
        // EC-1: pausado na posição, sem exceção não tratada nem toast de erro
        this.setStatus('blocked', { needsUserGesture: true, position: this.getProgress().position });
        this.emit('blocked', { track });
        return;
      }
      this.handleMediaError(token);
    }
  }

  // ——— Eventos dos adapters ———

  private handleAdapterEvent(adapter: PlaybackAdapter, token: number, ev: AdapterEvent): void {
    if (token !== this.loadToken || adapter !== this.active) return; // EC-3.2: descarta obsoletos
    switch (ev.type) {
      case 'time':
        this.publishPosition(ev.position);
        if (this.recoveryAttempts > 0 && ev.position > this.recoveredAt + RECOVERY_RESET_SEC) this.recoveryAttempts = 0;
        this.maybePreloadNext(ev.position);
        break;
      case 'duration':
        if (ev.duration > 0 && Math.abs(ev.duration - this.snap.duration) > 0.5) this.set({ duration: ev.duration });
        break;
      case 'buffered':
        this.set({ buffered: ev.buffered });
        break;
      case 'waiting':
        if (this.snap.status === 'playing') this.setStatus('buffering');
        break;
      case 'playing': {
        const track = this.getActiveTrack();
        this.failedInARow = 0;
        if (this.snap.status !== 'playing') this.setStatus('playing', { needsUserGesture: false });
        if (track) this.emit('playing', { track });
        break;
      }
      case 'pause':
        if (this.snap.status === 'playing' || this.snap.status === 'buffering') {
          this.setStatus('paused', { position: this.getProgress().position });
        }
        break;
      case 'ended':
        void this.handleEnded(token);
        break;
      case 'error':
        this.handleMediaError(token);
        break;
      case 'stalled':
        this.handleMediaError(token);
        break;
    }
  }

  private handleMediaError(token: number): void {
    if (token !== this.loadToken) return;
    const track = this.getActiveTrack();
    if (!track) return;
    const wasPlaying = this.snap.status === 'playing' || this.snap.status === 'buffering';
    const position = this.getProgress().position;
    if (this.snap.source?.kind === 'offline') {
      void this.deps.media.onOfflineCorrupt(track.id).catch(() => {});
    } else {
      this.deps.resolver.invalidate(track.id);
      this.recoveryAttempts += 1;
      this.recoveredAt = position;
      if (this.recoveryAttempts > 2) return this.failTrack(token, LOAD_FAILED_MESSAGE);
    }
    void this.recover(track, position, wasPlaying);
  }

  private async handleEnded(token: number): Promise<void> {
    if (token !== this.loadToken) return;
    const track = this.getActiveTrack();
    if (!track) return;
    this.emit('ended', { track });
    if (this.snap.repeatMode === 'track') {
      this.active?.seek(0);
      this.publishPosition(0, true);
      await this.playActive(token);
      return;
    }
    if (this.q.activeIndex < this.q.queue.length - 1) {
      await this.activate(this.q.activeIndex + 1, { startAt: 0, autoplay: true });
      return;
    }
    if (this.snap.repeatMode === 'queue' && this.q.queue.length > 0) {
      await this.activate(0, { startAt: 0, autoplay: true });
      return;
    }
    // Fim da fila: aguarda até 3 s pelo fillUpcomingQueueIfEmpty
    this.setStatus('ended', { position: this.getProgress().duration || this.snap.duration });
    const startLen = this.q.queue.length;
    const startedAt = this.now();
    this.clearEndedWait();
    this.endedWaitTimer = setInterval(() => {
      if (token !== this.loadToken || this.snap.status !== 'ended') {
        this.clearEndedWait();
        return;
      }
      if (this.q.queue.length > startLen && this.q.activeIndex < this.q.queue.length - 1) {
        this.clearEndedWait();
        void this.activate(this.q.activeIndex + 1, { startAt: 0, autoplay: true });
      } else if (this.now() - startedAt >= ENDED_FILL_WAIT_MS) {
        this.clearEndedWait();
        this.setStatus('idle');
      }
    }, 250);
  }

  private maybeResumeAfterEnded(): void {
    if (this.snap.status === 'ended' && this.q.activeIndex < this.q.queue.length - 1) {
      this.clearEndedWait();
      void this.activate(this.q.activeIndex + 1, { startAt: 0, autoplay: true });
    }
  }

  // ——— Prefetch (§5.10) ———

  private nextTrack(): QueueTrack | undefined {
    const idx = ops.nextIndex(this.q, this.snap.repeatMode === 'track' ? 'off' : this.snap.repeatMode);
    return idx !== null && idx !== this.q.activeIndex ? this.q.queue[idx] : undefined;
  }

  private async prefetchNext(token: number): Promise<void> {
    const next = this.nextTrack();
    if (!next) return;
    const offline = await this.deps.media.getAudioBlob(next.id).catch(() => null);
    if (token !== this.loadToken || offline) return;
    await this.deps.resolver.tryResolve(next.id);
  }

  private maybePreloadNext(position: number): void {
    const token = this.loadToken;
    if (this.prefetchedForToken === token) return;
    const duration = this.getProgress().duration || this.snap.duration;
    if (!(duration > 0) || duration - position > PREFETCH_WINDOW_SEC) return;
    const next = this.nextTrack();
    if (!next || this.active?.kind !== 'html5' || !this.html5) return;
    this.prefetchedForToken = token;
    const html5 = this.html5;
    void (async () => {
      const offline = await this.deps.media.getAudioBlob(next.id).catch(() => null);
      if (token !== this.loadToken) return;
      if (offline) {
        const key = `audio:${next.id}`;
        if (this.preloadKey && this.preloadKey !== key) this.deps.objectUrls.release(this.preloadKey);
        if (this.preloadKey !== key) {
          const url = await this.deps.objectUrls.acquire(key, () => offline.blob);
          this.preloadKey = key;
          if (token === this.loadToken) html5.preloadNext(url);
        }
        return;
      }
      const cached = this.deps.resolver.getCached(next.id);
      if (cached) html5.preloadNext(cached.url);
    })();
  }

  private clearPreloadIfNextChanged(): void {
    this.prefetchedForToken = -1;
    const next = this.nextTrack();
    const preloaded = this.html5?.preloadedUrl();
    if (!preloaded) return;
    const nextCached = next ? this.deps.resolver.getCached(next.id)?.url : undefined;
    const nextKey = next ? `audio:${next.id}` : null;
    if (preloaded !== nextCached && this.preloadKey !== nextKey) {
      this.html5?.clearPreload();
      if (this.preloadKey) {
        this.deps.objectUrls.release(this.preloadKey);
        this.preloadKey = null;
      }
    }
  }

  // ——— blob: URLs (EC-5): no máximo 2 chaves (atual + preload) ———

  private swapAudioKey(key: string): void {
    const old = this.audioKey;
    this.audioKey = key;
    if (old && old !== key) this.deps.objectUrls.release(old); // revoga a anterior DEPOIS do load da nova
    else if (old === key) this.deps.objectUrls.release(key); // evita refCount duplicado
  }

  private releaseAudioKey(): void {
    if (this.audioKey) {
      this.deps.objectUrls.release(this.audioKey);
      this.audioKey = null;
    }
  }

  private clearAutoSkip(): void {
    if (this.autoSkipTimer) clearTimeout(this.autoSkipTimer);
    this.autoSkipTimer = null;
  }

  private clearEndedWait(): void {
    if (this.endedWaitTimer) clearInterval(this.endedWaitTimer);
    this.endedWaitTimer = null;
  }

  private clearTimers(): void {
    this.clearAutoSkip();
    this.clearEndedWait();
    if (this.positionTimer) clearTimeout(this.positionTimer);
    this.positionTimer = null;
  }
}

export type { ActiveSource };
