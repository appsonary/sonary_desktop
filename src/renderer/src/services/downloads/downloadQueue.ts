/**
 * Fila sequencial de downloads (§6.6): paridade da API pública de storage.ts.
 * Fonte de verdade: download_queue (IDB). Progresso ao vivo por BroadcastChannel('sonary:downloads')
 * (máx. 4 msgs/s). Processamento só no líder (Web Locks). Cancelamento cross-tab.
 */
import { liveQuery } from 'dexie';
import type { TrackSummary } from '@/media-provider/contracts';
import { formatDurationSeconds } from '@/shared/trackMetadata';
import { getDb, type DownloadQueueRecord, type PersistedDownloadStatus } from '../db/db';
import { getDownloadedTrackIds, isDownloaded } from '../db/downloadedTracks';
import {
  clearPersistedCompletedDownloads,
  clearPersistedFinishedDownloads,
  resetInterruptedDownloadsToPending,
  updatePersistedDownloadQueueState,
} from '../db/downloadQueueRepo';
import { syncAndCleanStorage } from '../storage/cleanup';
import { hasTrack } from '../storage/mediaStore';
import { ensurePersistence } from '../storage/quota';
import { getStreamResolver, StreamError, type StreamResolver } from '../stream/streamResolver';
import { DownloadCancelledError, downloadTrackFile, type DownloadSource } from './downloadPipeline';
import { createLeaderRunner, type LeaderRunner } from './downloadLeader';

export type DownloadStatus = PersistedDownloadStatus;

export interface DownloadQueueItem {
  track: TrackSummary;
  status: DownloadStatus;
  progress: number;
  error?: string;
}

export type EnqueueResult = 'started' | 'queued' | 'already_queued';

export type DownloadChannelMessage =
  | { type: 'wake' }
  | { type: 'progress'; trackId: string; progress: number }
  | { type: 'cancel'; trackId: string }
  | { type: 'cancel-all' }
  | { type: 'completed'; trackId: string; title: string }
  | { type: 'failed'; trackId: string; title: string; reason: string };

export const DOWNLOADS_CHANNEL = 'sonary:downloads';
export const NO_DOWNLOAD_SOURCE_MESSAGE = 'a fonte de músicas não respondeu. Tente mais tarde.';
const PROGRESS_MIN_INTERVAL_MS = 250;

export interface DownloadQueueDeps {
  resolver?: () => StreamResolver;
  download?: typeof downloadTrackFile;
  tabId?: string;
  onCompleted?: (item: { trackId: string; title: string }) => void;
  onFailed?: (item: { trackId: string; title: string; reason: string }) => void;
}

function rowToItem(row: DownloadQueueRecord, liveProgress?: number): DownloadQueueItem {
  return {
    track: {
      id: row.trackId,
      title: row.title,
      artist: row.artist,
      duration: row.duration,
      formattedDuration: formatDurationSeconds(row.duration),
      thumbnailUrl: row.thumbnailUrl,
    },
    status: row.status,
    progress: row.status === 'downloading' && liveProgress !== undefined ? liveProgress : row.progress,
    ...(row.error ? { error: row.error } : {}),
  };
}

export class DownloadQueueController {
  private channel: BroadcastChannel | null = null;
  private leader: LeaderRunner;
  private active: { trackId: string; controller: AbortController } | null = null;
  private liveProgress = new Map<string, number>();
  private lastProgressEmit = new Map<string, number>();
  private listeners = new Set<(items: DownloadQueueItem[]) => void>();
  private snapshot: DownloadQueueItem[] = [];
  private rows: DownloadQueueRecord[] = [];
  private subscription: { unsubscribe(): void } | null = null;
  private enqueuedHere = new Set<string>();
  private cleanedUp = false;
  private hydrated = false;
  private readonly deps: DownloadQueueDeps;

  constructor(deps: DownloadQueueDeps = {}) {
    this.deps = deps;
    const tabId = deps.tabId ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `tab-${Date.now()}`);
    this.leader = createLeaderRunner(tabId);
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(DOWNLOADS_CHANNEL);
      this.channel.addEventListener('message', (ev: MessageEvent<DownloadChannelMessage>) => this.onMessage(ev.data));
    }
  }

  // ——— infraestrutura ———

  private post(msg: DownloadChannelMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // ignore
    }
  }

  private onMessage(msg: DownloadChannelMessage): void {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'wake':
        this.requestLeadership();
        break;
      case 'progress':
        this.liveProgress.set(msg.trackId, msg.progress);
        this.recompute();
        break;
      case 'cancel':
        if (this.active?.trackId === msg.trackId) this.active.controller.abort();
        break;
      case 'cancel-all':
        this.active?.controller.abort();
        break;
      case 'completed':
        if (this.enqueuedHere.delete(msg.trackId)) this.deps.onCompleted?.(msg);
        break;
      case 'failed':
        if (this.enqueuedHere.has(msg.trackId)) this.deps.onFailed?.(msg);
        break;
    }
  }

  private recompute(): void {
    this.snapshot = this.rows.map((r) => rowToItem(r, this.liveProgress.get(r.trackId)));
    for (const l of this.listeners) l(this.snapshot);
  }

  private async refreshRows(): Promise<void> {
    this.rows = await getDb().download_queue.orderBy('[position+createdAt]').toArray();
    this.recompute();
  }

  /** Inicia a observação (liveQuery) e a eleição de líder. Idempotente. */
  hydrateDownloadQueue(): Promise<void> {
    if (!this.hydrated) {
      this.hydrated = true;
      const observable = liveQuery(() => getDb().download_queue.orderBy('[position+createdAt]').toArray());
      this.subscription = observable.subscribe({
        next: (rows) => {
          this.rows = rows;
          for (const id of [...this.liveProgress.keys()]) {
            if (!rows.some((r) => r.trackId === id && r.status === 'downloading')) this.liveProgress.delete(id);
          }
          this.recompute();
        },
        error: () => {},
      });
    }
    this.requestLeadership();
    return this.refreshRows().catch(() => {});
  }

  private requestLeadership(): void {
    this.leader.request(() => this.runAsLeader());
  }

  isLeader(): boolean {
    return this.leader.isLeader();
  }

  private async runAsLeader(): Promise<void> {
    // Só o líder mexe em linhas `downloading` e limpa o storage
    await resetInterruptedDownloadsToPending().catch(() => {});
    if (!this.cleanedUp) {
      this.cleanedUp = true;
      await syncAndCleanStorage().catch(() => {});
    }
    await this.processQueueLoop();
  }

  private emitProgress(trackId: string, progress: number, force = false): void {
    const now = Date.now();
    const last = this.lastProgressEmit.get(trackId) ?? 0;
    if (!force && now - last < PROGRESS_MIN_INTERVAL_MS) return;
    this.lastProgressEmit.set(trackId, now);
    this.liveProgress.set(trackId, progress);
    this.post({ type: 'progress', trackId, progress });
    this.recompute();
  }

  private async nextPending(): Promise<DownloadQueueRecord | undefined> {
    const rows = await getDb().download_queue.orderBy('[position+createdAt]').toArray();
    return rows.find((r) => r.status === 'pending');
  }

  private async rowExists(trackId: string): Promise<boolean> {
    return (await getDb().download_queue.get(trackId)) !== undefined;
  }

  /** = processQueue do app */
  private async processQueueLoop(): Promise<void> {
    const resolver = (this.deps.resolver ?? getStreamResolver)();
    const download = this.deps.download ?? downloadTrackFile;
    for (;;) {
      const next = await this.nextPending();
      if (!next) break;
      const id = next.trackId;
      if (await hasTrack(id)) {
        await updatePersistedDownloadQueueState(id, 'completed', 1);
        continue;
      }
      await updatePersistedDownloadQueueState(id, 'downloading', 0);
      const controller = new AbortController();
      this.active = { trackId: id, controller };
      const track = { id, title: next.title, artist: next.artist, duration: next.duration, thumbnailUrl: next.thumbnailUrl };
      const run = async (source: DownloadSource) =>
        download(track, source, {
          signal: controller.signal,
          onProgress: (p) => this.emitProgress(id, p),
        });
      try {
        const first = await resolver.resolve(id, { signal: controller.signal });
        try {
          await run({ url: first.url, mimeType: first.mimeType });
        } catch (err) {
          if (err instanceof DownloadCancelledError || controller.signal.aborted) throw err;
          // 1 nova tentativa com endereço novo
          resolver.invalidate(id);
          const second = await resolver.resolve(id, { fresh: true, signal: controller.signal });
          await run({ url: second.url, mimeType: second.mimeType });
        }
        if (await this.rowExists(id)) await updatePersistedDownloadQueueState(id, 'completed', 1);
        this.emitProgress(id, 1, true);
        this.post({ type: 'completed', trackId: id, title: next.title });
        this.enqueuedHere.delete(id);
        this.deps.onCompleted?.({ trackId: id, title: next.title });
      } catch (err) {
        if (err instanceof DownloadCancelledError || controller.signal.aborted) {
          await getDb().download_queue.delete(id).catch(() => {});
        } else {
          const reason =
            err instanceof StreamError && err.code !== 'NO_SOURCE'
              ? NO_DOWNLOAD_SOURCE_MESSAGE
              : err instanceof Error && err.message
                ? err.message
                : 'Não foi possível concluir o download.';
          if (await this.rowExists(id)) {
            await updatePersistedDownloadQueueState(id, 'error', this.liveProgress.get(id) ?? 0, reason);
          }
          this.post({ type: 'failed', trackId: id, title: next.title, reason });
          this.enqueuedHere.delete(id);
          this.deps.onFailed?.({ trackId: id, title: next.title, reason });
        }
      } finally {
        this.liveProgress.delete(id);
        this.active = null;
        await this.refreshRows().catch(() => {});
      }
    }
  }

  // ——— API pública (paridade storage.ts) ———

  async enqueueDownload(track: TrackSummary): Promise<EnqueueResult> {
    void ensurePersistence();
    const db = getDb();
    const result = await db.transaction('rw', db.download_queue, async () => {
      const existing = await db.download_queue.get(track.id);
      if (existing && (existing.status === 'pending' || existing.status === 'downloading')) return 'already_queued' as const;
      const all = await db.download_queue.toArray();
      const hadActive = all.some((r) => r.status === 'pending' || r.status === 'downloading');
      const last = await db.download_queue.orderBy('[position+createdAt]').last();
      const now = Date.now();
      await db.download_queue.put({
        trackId: track.id,
        title: track.title || 'Música',
        artist: track.artist || 'Artista',
        duration: Math.max(0, Math.floor(track.duration || 0)),
        thumbnailUrl: track.thumbnailUrl || '',
        status: 'pending',
        progress: 0,
        error: null,
        streamUrl: null,
        headersJson: null,
        position: last ? last.position + 1 : 0,
        createdAt: now,
        updatedAt: now,
      });
      return hadActive ? ('queued' as const) : ('started' as const);
    });
    if (result !== 'already_queued') {
      this.enqueuedHere.add(track.id);
      this.post({ type: 'wake' });
      this.requestLeadership();
    }
    await this.refreshRows().catch(() => {});
    return result;
  }

  async enqueuePlaylistDownload(tracks: TrackSummary[]): Promise<{ enqueuedCount: number; alreadyQueuedCount: number; hadActiveBefore: boolean }> {
    void ensurePersistence();
    const unique = [...new Map(tracks.filter((t) => t?.id).map((t) => [t.id, t])).values()];
    const downloaded = await getDownloadedTrackIds(unique.map((t) => t.id));
    const db = getDb();
    const res = await db.transaction('rw', db.download_queue, async () => {
      const all = await db.download_queue.toArray();
      const hadActiveBefore = all.some((r) => r.status === 'pending' || r.status === 'downloading');
      const byId = new Map(all.map((r) => [r.trackId, r]));
      let nextPos = all.reduce((m, r) => Math.max(m, r.position), -1) + 1;
      let enqueuedCount = 0;
      let alreadyQueuedCount = 0;
      const now = Date.now();
      for (const t of unique) {
        if (downloaded.has(t.id)) continue;
        const existing = byId.get(t.id);
        if (existing && (existing.status === 'pending' || existing.status === 'downloading')) {
          alreadyQueuedCount += 1;
          continue;
        }
        await db.download_queue.put({
          trackId: t.id,
          title: t.title || 'Música',
          artist: t.artist || 'Artista',
          duration: Math.max(0, Math.floor(t.duration || 0)),
          thumbnailUrl: t.thumbnailUrl || '',
          status: 'pending',
          progress: 0,
          error: null,
          streamUrl: null,
          headersJson: null,
          position: nextPos++,
          createdAt: now,
          updatedAt: now,
        });
        enqueuedCount += 1;
        this.enqueuedHere.add(t.id);
      }
      return { enqueuedCount, alreadyQueuedCount, hadActiveBefore };
    });
    if (res.enqueuedCount > 0) {
      this.post({ type: 'wake' });
      this.requestLeadership();
    }
    await this.refreshRows().catch(() => {});
    return res;
  }

  async cancelDownload(trackId: string): Promise<void> {
    await getDb().download_queue.delete(trackId);
    this.enqueuedHere.delete(trackId);
    this.post({ type: 'cancel', trackId });
    if (this.active?.trackId === trackId) this.active.controller.abort();
    await this.refreshRows().catch(() => {});
  }

  async cancelAllDownloads(): Promise<void> {
    await getDb().download_queue.where('status').anyOf('pending', 'downloading').delete();
    this.enqueuedHere.clear();
    this.post({ type: 'cancel-all' });
    this.active?.controller.abort();
    await this.refreshRows().catch(() => {});
  }

  /** true só se status === 'error'. */
  async retryDownload(trackId: string): Promise<boolean> {
    const row = await getDb().download_queue.get(trackId);
    if (!row || row.status !== 'error') return false;
    await getDb().download_queue.update(trackId, { status: 'pending', progress: 0, error: null, updatedAt: Date.now() });
    this.enqueuedHere.add(trackId);
    this.post({ type: 'wake' });
    this.requestLeadership();
    await this.refreshRows().catch(() => {});
    return true;
  }

  async clearCompletedDownloads(): Promise<void> {
    await clearPersistedCompletedDownloads();
    await this.refreshRows().catch(() => {});
  }

  async clearFinishedDownloads(): Promise<void> {
    await clearPersistedFinishedDownloads();
    await this.refreshRows().catch(() => {});
  }

  subscribeDownloadQueue(listener: (items: DownloadQueueItem[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  getDownloadQueue(): DownloadQueueItem[] {
    return this.snapshot;
  }

  async isQueuedOrDownloaded(trackId: string): Promise<'downloaded' | 'queued' | 'none'> {
    if (await isDownloaded(trackId)) return 'downloaded';
    const row = await getDb().download_queue.get(trackId);
    return row && (row.status === 'pending' || row.status === 'downloading') ? 'queued' : 'none';
  }

  dispose(): void {
    this.subscription?.unsubscribe();
    this.active?.controller.abort();
    this.channel?.close();
    this.listeners.clear();
  }
}

let shared: DownloadQueueController | null = null;

export function getDownloadQueueController(deps?: DownloadQueueDeps): DownloadQueueController {
  if (!shared) shared = new DownloadQueueController(deps);
  return shared;
}

export function setDownloadQueueControllerForTests(c: DownloadQueueController | null): void {
  shared?.dispose();
  shared = c;
}

// Fachada funcional (paridade de nomes com storage.ts)
export const enqueueDownload = (t: TrackSummary) => getDownloadQueueController().enqueueDownload(t);
export const enqueuePlaylistDownload = (t: TrackSummary[]) => getDownloadQueueController().enqueuePlaylistDownload(t);
export const cancelDownload = (id: string) => getDownloadQueueController().cancelDownload(id);
export const cancelAllDownloads = () => getDownloadQueueController().cancelAllDownloads();
export const retryDownload = (id: string) => getDownloadQueueController().retryDownload(id);
export const clearCompletedDownloads = () => getDownloadQueueController().clearCompletedDownloads();
export const clearFinishedDownloads = () => getDownloadQueueController().clearFinishedDownloads();
export const subscribeDownloadQueue = (l: (items: DownloadQueueItem[]) => void) => getDownloadQueueController().subscribeDownloadQueue(l);
export const getDownloadQueue = () => getDownloadQueueController().getDownloadQueue();
export const hydrateDownloadQueue = () => getDownloadQueueController().hydrateDownloadQueue();
