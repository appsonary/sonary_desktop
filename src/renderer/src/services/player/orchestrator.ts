/**
 * Orchestrator (§5.9) — porta de App.tsx: handleSelectTrack, preloadAndQueueTrack,
 * fillUpcomingQueueIfEmpty, handleStartTrackRadio/handleStartArtistRadio, enqueuePlaylistRemainingTracks,
 * handleSkipNext/handleSkipPrevious, handlePlayPlaylist, handlePlayNext/handleAddToQueue.
 * Controle de epoch via engine.queueGeneration: toda seleção nova descarta resultados pendentes.
 */
import type { RadioResult, TrackSummary } from '@/media-provider/contracts';
import { formatDurationSeconds } from '@/shared/trackMetadata';
import type { Rng } from '@/shared/prng';
import { shuffleArray } from './queueOps';
import type { WebPlayerEngine } from './webPlayerEngine';
import type { PlaybackContext, QueueTrack, QueueTrackInput, SelectTrackOptions } from './types';

export const RECOMMENDED_UPCOMING_TARGET = 5;
const PLAYLIST_BATCH_SIZE = 4;

export interface OrchestratorDeps {
  engine: WebPlayerEngine;
  catalog: {
    getTrackRadio(id: string, cursor?: string, title?: string, artist?: string): Promise<RadioResult>;
    getArtistRadio(name: string, channelId?: string, title?: string): Promise<RadioResult>;
    getRelatedTracks(id: string, title?: string, artist?: string): Promise<TrackSummary[]>;
  };
  library: {
    recordPlaybackHistory(track: QueueTrackInput): Promise<void>;
    deleteDownloadedTrack(id: string): Promise<void>;
  };
  media: {
    hasTrack(id: string): Promise<boolean>;
    isRegisteredButMissing(id: string): Promise<boolean>;
  };
  rng?: Rng;
}

export type PlayableTrack = QueueTrackInput & { formattedDuration?: string; localUri?: string | null };

export function toSummary(t: PlayableTrack): TrackSummary {
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    duration: t.duration,
    formattedDuration: t.formattedDuration || formatDurationSeconds(t.duration),
    thumbnailUrl: t.thumbnailUrl,
    ...(t.album ? { album: t.album } : {}),
  };
}

function toInput(t: PlayableTrack | TrackSummary): QueueTrackInput {
  return { id: t.id, title: t.title, artist: t.artist, duration: t.duration, thumbnailUrl: t.thumbnailUrl, ...(t.album ? { album: t.album } : {}) };
}

export class PlayerOrchestrator {
  private queuedTrackIds = new Set<string>();
  private inFlightQueueIds = new Set<string>();
  private radioContinuation: string | undefined;
  private selectionHandled: { epoch: number; trackId: string } | null = null;
  private readonly engine: WebPlayerEngine;
  private readonly deps: OrchestratorDeps;
  private readonly rng: Rng;
  private unsub: () => void;

  constructor(deps: OrchestratorDeps) {
    this.deps = deps;
    this.engine = deps.engine;
    this.rng = deps.rng ?? Math.random;
    this.unsub = this.engine.on('trackchange', ({ track }) => this.onActiveTrackChange(track));
  }

  dispose(): void {
    this.unsub();
  }

  private get epoch(): number {
    return this.engine.getSnapshot().queueGeneration;
  }

  private get context(): PlaybackContext {
    return this.engine.getSnapshot().context;
  }

  private upcomingCount(): number {
    const idx = this.engine.getActiveTrackIndex();
    const q = this.engine.getQueue();
    return idx !== undefined && idx >= 0 ? Math.max(0, q.length - 1 - idx) : 0;
  }

  /** Porta do useEffect([nativeActiveTrack?.id]). */
  private onActiveTrackChange(track: QueueTrack): void {
    void this.deps.library
      .recordPlaybackHistory({
        id: track.id,
        title: track.title || 'Música',
        artist: track.artist || 'Artista',
        duration: track.duration || 0,
        thumbnailUrl: track.thumbnailUrl || '',
      })
      .catch(() => {});
    const currentEpoch = this.epoch;
    const handled = this.selectionHandled;
    if (handled && handled.epoch === currentEpoch && handled.trackId === track.id) {
      this.selectionHandled = null;
      return;
    }
    void this.fillUpcomingQueueIfEmpty(currentEpoch, track);
  }

  /** = handleSelectTrack */
  async selectTrack(track: PlayableTrack, index?: number, options: SelectTrackOptions = {}): Promise<void> {
    const engine = this.engine;
    const selectionEpoch = engine.bumpGeneration();
    const isPlaylistReset = Boolean(options.resetQueueForPlaylist);
    const keepPlaylistContext = Boolean(options.preservePlaylistContext);

    const [isLocal, existingQueue, existingActiveIdx] = await Promise.all([
      this.deps.media.hasTrack(track.id).catch(() => false),
      Promise.resolve(isPlaylistReset ? [] : engine.getQueue()),
      Promise.resolve(isPlaylistReset ? undefined : engine.getActiveTrackIndex()),
    ]);
    if (this.epoch !== selectionEpoch) return;

    const hasPreservedUpcoming =
      !isPlaylistReset &&
      existingActiveIdx !== undefined &&
      existingActiveIdx >= 0 &&
      existingQueue.slice(existingActiveIdx + 1).some((t) => t.id !== track.id);

    try {
      // Atalho Baixadas: carrega TODA a coleção offline
      const ctx = options.context;
      if (
        isLocal &&
        !hasPreservedUpcoming &&
        !isPlaylistReset &&
        this.context.type !== 'playlist' &&
        ctx?.type === 'downloads' &&
        ctx.tracks.length > 0
      ) {
        engine.setContext({ type: 'downloads', tracks: ctx.tracks });
        const selectedIndex = index !== undefined ? index : ctx.tracks.findIndex((t) => t.id === track.id);
        this.selectionHandled = { epoch: selectionEpoch, trackId: track.id };
        const activation = engine.startTrackList(ctx.tracks.map(toInput), Math.max(0, selectedIndex));
        this.queuedTrackIds = new Set(ctx.tracks.map((t) => t.id));
        this.radioContinuation = undefined;
        engine.setShuffleState(false, []);
        engine.setRestoredSession(null);
        await activation;
        return;
      }

      // Arquivo registrado mas ausente: limpa o registro (paridade 'localUri' in track)
      if (isLocal && (await this.deps.media.isRegisteredButMissing(track.id).catch(() => false))) {
        await this.deps.library.deleteDownloadedTrack(track.id).catch(() => {});
        if (this.epoch !== selectionEpoch) return;
      }

      if (!isPlaylistReset && !keepPlaylistContext) {
        engine.setContext({ type: 'search', tracks: options.context?.tracks ?? [] });
      } else if (isPlaylistReset && options.context) {
        engine.setContext(options.context);
      }

      this.selectionHandled = { epoch: selectionEpoch, trackId: track.id };
      let preservedUpcomingCount = 0;
      let activation: Promise<void>;
      if (isPlaylistReset) {
        activation = engine.startTrack(toInput(track));
      } else {
        const res = engine.startTrackPreservingQueue(toInput(track));
        preservedUpcomingCount = res.preservedUpcomingCount;
        activation = res.activation;
      }
      engine.setRestoredSession(null);
      engine.setShuffleState(Boolean(options.initialShuffle), []);

      if (preservedUpcomingCount > 0) {
        this.queuedTrackIds = new Set(engine.getQueue().map((t) => t.id));
        await activation;
        return;
      }

      this.queuedTrackIds = new Set([track.id]);
      this.radioContinuation = undefined;

      const activeList = this.context.tracks;
      const currentIndex = index !== undefined ? index : activeList.findIndex((t) => t.id === track.id);
      if (isPlaylistReset) {
        const remaining = currentIndex >= 0 ? activeList.slice(currentIndex + 1) : [];
        if (remaining.length > 0) {
          this.enqueuePlaylistRemainingTracks(selectionEpoch, remaining);
          await activation;
          return;
        }
      }
      void this.fillUpcomingQueueIfEmpty(selectionEpoch, track);
      await activation;
    } catch {
      if (this.epoch === selectionEpoch) this.selectionHandled = null;
      engine.notice('Erro ao processar e reproduzir a faixa.', 'error');
    }
  }

  /** = handlePlayPlaylist */
  async playPlaylist(tracks: PlayableTrack[], startIndex = 0, options: { shuffle?: boolean; playlistId?: string } = {}): Promise<void> {
    if (!tracks || tracks.length === 0) return;
    const ordered = options.shuffle ? shuffleArray(tracks, this.rng) : tracks;
    const safeIndex = !options.shuffle && startIndex >= 0 && startIndex < ordered.length ? startIndex : 0;
    const context: PlaybackContext = { type: 'playlist', id: options.playlistId, tracks: ordered.map(toSummary) };
    this.engine.setContext(context);
    await this.selectTrack(ordered[safeIndex], safeIndex, {
      resetQueueForPlaylist: true,
      initialShuffle: Boolean(options.shuffle),
      context,
    });
  }

  /** Web: não resolve stream antes de enfileirar (resolução lazy + prefetch). */
  preloadAndQueueTrack(track: TrackSummary | PlayableTrack, expectedEpoch?: number): boolean {
    if (!track?.id || this.queuedTrackIds.has(track.id) || this.inFlightQueueIds.has(track.id)) return false;
    if (expectedEpoch !== undefined && this.epoch !== expectedEpoch) return false;
    this.queuedTrackIds.add(track.id);
    this.engine.addTracksToQueue([toInput(track)]);
    return true;
  }

  enqueuePlaylistRemainingTracks(epoch: number, remaining: Array<TrackSummary | PlayableTrack>): void {
    for (let i = 0; i < remaining.length; i += PLAYLIST_BATCH_SIZE) {
      if (this.epoch !== epoch) return;
      const chunk = remaining
        .slice(i, i + PLAYLIST_BATCH_SIZE)
        .filter((t) => t?.id && !this.queuedTrackIds.has(t.id));
      for (const t of chunk) this.queuedTrackIds.add(t.id);
      if (chunk.length > 0) this.engine.addTracksToQueue(chunk.map(toInput));
    }
  }

  /** Preenche as próximas SOMENTE quando não houver nenhuma faixa na sequência. */
  async fillUpcomingQueueIfEmpty(epoch: number, seed: { id: string; title?: string; artist?: string }): Promise<void> {
    try {
      if (this.epoch !== epoch) return;
      if (this.upcomingCount() > 0) return;

      const ctx = this.context;
      if (ctx.type === 'playlist') {
        const list = ctx.tracks;
        const activeIdx = list.findIndex((t) => t.id === seed.id);
        if (activeIdx >= 0 && activeIdx < list.length - 1) {
          const addedFirst = this.preloadAndQueueTrack(list[activeIdx + 1], epoch);
          let addedSecond = false;
          if (activeIdx + 2 < list.length) addedSecond = this.preloadAndQueueTrack(list[activeIdx + 2], epoch);
          if (addedFirst || addedSecond) return;
        }
      }

      const seenIds = new Set<string>([seed.id, ...this.queuedTrackIds, ...this.inFlightQueueIds]);
      const collectUnique = (items: TrackSummary[] | undefined) => {
        const fresh: TrackSummary[] = [];
        for (const item of items || []) {
          if (!item?.id || seenIds.has(item.id)) continue;
          seenIds.add(item.id);
          fresh.push(item);
        }
        return fresh;
      };

      const radioBatch = await this.deps.catalog.getTrackRadio(seed.id, this.radioContinuation, seed.title, seed.artist);
      if (this.epoch !== epoch) return;
      // Re-checa se o usuário inseriu faixas enquanto a recomendação carregava
      if (this.upcomingCount() > 0) return;
      if (radioBatch.continuationToken) this.radioContinuation = radioBatch.continuationToken;

      let pool = collectUnique(radioBatch.tracks);
      let fetchedRelatedFallback = false;
      if (pool.length < RECOMMENDED_UPCOMING_TARGET) {
        fetchedRelatedFallback = true;
        const related = await this.deps.catalog.getRelatedTracks(seed.id, seed.title, seed.artist).catch(() => []);
        if (this.epoch !== epoch) return;
        pool = pool.concat(collectUnique(related));
      }

      let addedCount = 0;
      const tryQueueBatch = (candidates: TrackSummary[]): boolean => {
        for (const rel of shuffleArray(candidates, this.rng)) {
          if (this.epoch !== epoch) return false;
          if (addedCount >= RECOMMENDED_UPCOMING_TARGET) return true;
          if (this.preloadAndQueueTrack(rel, epoch)) addedCount += 1;
        }
        return true;
      };
      if (!tryQueueBatch(pool)) return;

      if (addedCount < RECOMMENDED_UPCOMING_TARGET && !fetchedRelatedFallback) {
        const related = await this.deps.catalog.getRelatedTracks(seed.id, seed.title, seed.artist).catch(() => []);
        if (this.epoch !== epoch) return;
        const extra = collectUnique(related);
        if (extra.length > 0) tryQueueBatch(extra);
      }
    } catch {
      // [Radio] Falha ao autogerar fila infinita — silencioso (paridade)
    }
  }

  private async resumeRestoredIfNeeded(): Promise<boolean> {
    const snap = this.engine.getSnapshot();
    if (!this.engine.getActiveTrack() && snap.restoredSession) {
      this.queuedTrackIds = new Set([snap.restoredSession.track.id]);
      await this.engine.play();
      return Boolean(this.engine.getActiveTrack());
    }
    return true;
  }

  /** = handleStartTrackRadio */
  async startTrackRadio(): Promise<void> {
    const snap = this.engine.getSnapshot();
    if (snap.isLoadingRadio) return;
    if (!(await this.resumeRestoredIfNeeded())) return;
    const active = this.engine.getActiveTrack();
    if (!active) return;
    const radioEpoch = this.engine.bumpGeneration();
    this.inFlightQueueIds.clear();
    this.engine.setLoadingRadio(true);
    try {
      const radio = await this.deps.catalog.getTrackRadio(active.id, undefined, active.title, active.artist);
      if (this.epoch !== radioEpoch) return;
      this.radioContinuation = radio.continuationToken;
      if (radio.tracks.length > 0) {
        this.engine.replaceUpcomingQueue([]);
        this.queuedTrackIds = new Set([active.id]);
        this.engine.setContext({ type: 'search', tracks: radio.tracks });
        for (const t of radio.tracks.slice(0, 5)) {
          if (this.epoch !== radioEpoch) return;
          this.preloadAndQueueTrack(t, radioEpoch);
        }
        this.engine.notice(`Rádio iniciada • ${radio.tracks.length} faixas similares`);
      }
    } catch {
      this.engine.notice('Não foi possível iniciar a rádio agora.', 'error');
    } finally {
      this.engine.setLoadingRadio(false);
    }
  }

  /** = handleStartArtistRadio */
  async startArtistRadio(artistName: string, channelId?: string, sourceTrackTitle?: string): Promise<void> {
    if (!artistName || this.engine.getSnapshot().isLoadingRadio) return;
    if (!(await this.resumeRestoredIfNeeded())) return;
    const radioEpoch = this.engine.bumpGeneration();
    this.inFlightQueueIds.clear();
    this.engine.setLoadingRadio(true);
    try {
      const radio = await this.deps.catalog.getArtistRadio(artistName, channelId, sourceTrackTitle);
      if (this.epoch !== radioEpoch) return;
      this.radioContinuation = radio.continuationToken;
      if (radio.tracks.length > 0) {
        const active = this.engine.getActiveTrack();
        if (!active) {
          // Sem faixa ativa: inicia a rádio tocando a primeira
          this.engine.setContext({ type: 'search', tracks: radio.tracks });
          await this.selectTrack(radio.tracks[0], 0, { preservePlaylistContext: true });
          this.engine.notice(`${radio.title} iniciada`);
          return;
        }
        this.engine.replaceUpcomingQueue([]);
        this.queuedTrackIds = new Set([active.id]);
        this.engine.setContext({ type: 'search', tracks: radio.tracks });
        for (const t of radio.tracks.slice(0, 5)) {
          if (this.epoch !== radioEpoch) return;
          this.preloadAndQueueTrack(t, radioEpoch);
        }
        this.engine.notice(`${radio.title} iniciada`);
      }
    } catch {
      this.engine.notice('Não foi possível iniciar a rádio agora.', 'error');
    } finally {
      this.engine.setLoadingRadio(false);
    }
  }

  /** = handleSkipNext */
  async skipNext(): Promise<void> {
    const snap = this.engine.getSnapshot();
    if (snap.isLoadingAudio) return;
    if (!this.engine.getActiveTrack() && snap.restoredSession) return;
    const skipped = await this.engine.skipToNext();
    if (skipped) return;
    const active = this.engine.getActiveTrack();
    const { type, tracks } = this.context;
    if (active && tracks.length > 0) {
      const currentIdx = tracks.findIndex((t) => t.id === active.id);
      if (currentIdx >= 0 && currentIdx < tracks.length - 1) {
        await this.selectTrack(tracks[currentIdx + 1], currentIdx + 1, { preservePlaylistContext: type === 'playlist' });
      }
    }
  }

  /** = handleSkipPrevious */
  async skipPrevious(forcePreviousTrack = false): Promise<void> {
    const snap = this.engine.getSnapshot();
    if (snap.isLoadingAudio) return;
    if (!this.engine.getActiveTrack() && snap.restoredSession) {
      await this.engine.skipToPrevious(forcePreviousTrack);
      return;
    }
    const skipped = await this.engine.skipToPrevious(forcePreviousTrack);
    if (skipped) return;
    const active = this.engine.getActiveTrack();
    const { type, tracks } = this.context;
    if (active && tracks.length > 0) {
      const currentIdx = tracks.findIndex((t) => t.id === active.id);
      if (currentIdx > 0) {
        await this.selectTrack(tracks[currentIdx - 1], currentIdx - 1, { preservePlaylistContext: type === 'playlist' });
        return;
      }
    }
    if (forcePreviousTrack) await this.engine.seekTo(0);
  }

  /** = handlePlayNext */
  playNext(track: PlayableTrack | TrackSummary): void {
    this.queuedTrackIds.add(track.id);
    if (!this.engine.getActiveTrack()) {
      void this.selectTrack(track as PlayableTrack);
      return;
    }
    this.engine.playNextTrack(toInput(track));
    this.engine.notice(`"${track.title}" será tocada a seguir`);
  }

  /** = handleAddToQueue */
  addToQueue(track: PlayableTrack | TrackSummary): void {
    this.queuedTrackIds.add(track.id);
    if (!this.engine.getActiveTrack()) {
      void this.selectTrack(track as PlayableTrack);
      return;
    }
    this.engine.addTrackToEndOfQueue(toInput(track));
    this.engine.notice(`"${track.title}" adicionada ao fim da fila`);
  }

  toggleShuffle(): void {
    this.engine.toggleShuffle();
  }

  toggleRepeat(): void {
    this.engine.cycleRepeatMode();
  }

  /** Só testes. */
  debugState() {
    return {
      queuedTrackIds: new Set(this.queuedTrackIds),
      radioContinuation: this.radioContinuation,
      selectionHandled: this.selectionHandled,
    };
  }
}
