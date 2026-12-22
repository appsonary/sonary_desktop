/** Fila persistida de downloads (paridade de database.ts). streamUrl/headersJson nunca persistidos na Web. */
import { getDb, type DownloadQueueRecord, type PersistedDownloadStatus } from './db';

export type { PersistedDownloadStatus };
export type PersistedDownloadQueueRow = DownloadQueueRecord;

export interface UpsertDownloadQueueInput {
  trackId: string;
  title: string;
  artist: string;
  duration: number;
  thumbnailUrl?: string;
  status: PersistedDownloadStatus;
  progress?: number;
  error?: string | null;
}

/** position ASC, createdAt ASC. */
export async function getPersistedDownloadQueue(): Promise<PersistedDownloadQueueRow[]> {
  return getDb().download_queue.orderBy('[position+createdAt]').toArray();
}

export async function upsertPersistedDownloadQueueBatch(items: UpsertDownloadQueueInput[]): Promise<void> {
  if (!items || items.length === 0) return;
  const db = getDb();
  const now = Date.now();
  await db.transaction('rw', db.download_queue, async () => {
    const last = await db.download_queue.orderBy('[position+createdAt]').last();
    let nextPos = last ? last.position + 1 : 0;
    for (const item of items) {
      await db.download_queue.put({
        trackId: item.trackId,
        title: item.title || 'Música',
        artist: item.artist || 'Artista',
        duration: Math.max(0, Math.floor(item.duration || 0)),
        thumbnailUrl: item.thumbnailUrl || '',
        status: item.status,
        progress: item.progress ?? 0,
        error: item.error ?? null,
        streamUrl: null,
        headersJson: null,
        position: nextPos++,
        createdAt: now,
        updatedAt: now,
      });
    }
  });
}

export async function upsertPersistedDownloadQueueItem(item: UpsertDownloadQueueInput): Promise<void> {
  return upsertPersistedDownloadQueueBatch([item]);
}

export async function updatePersistedDownloadQueueState(
  trackId: string,
  status: PersistedDownloadStatus,
  progress: number,
  error: string | null = null
): Promise<void> {
  if (!trackId) return;
  await getDb().download_queue.update(trackId, { status, progress, error, updatedAt: Date.now() });
}

export async function resetInterruptedDownloadsToPending(): Promise<void> {
  await getDb()
    .download_queue.where('status')
    .equals('downloading')
    .modify({ status: 'pending', progress: 0, updatedAt: Date.now() });
}

export async function removePersistedDownloadQueueItem(trackId: string): Promise<void> {
  if (!trackId) return;
  await getDb().download_queue.delete(trackId);
}

export async function clearPersistedFinishedDownloads(): Promise<void> {
  await getDb().download_queue.where('status').anyOf('completed', 'error').delete();
}

export async function clearPersistedCompletedDownloads(): Promise<void> {
  await getDb().download_queue.where('status').equals('completed').delete();
}

export async function clearPersistedActiveDownloads(): Promise<void> {
  await getDb().download_queue.where('status').anyOf('pending', 'downloading').delete();
}
