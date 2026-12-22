/** Músicas baixadas offline (paridade de database.ts). */
import { broadcastDbChange, getDb, type DownloadedTrackRecord } from './db';
import { cloneDownloadedTracks, dbReadStats, invalidateDownloadedCaches, l1 } from './l1Cache';
import type { DownloadedTrack } from './types';

function toPublic(r: DownloadedTrackRecord): DownloadedTrack {
  return { ...r };
}

export async function saveDownloadedTrack(track: DownloadedTrackRecord | DownloadedTrack): Promise<void> {
  const record: DownloadedTrackRecord = {
    mimeType: 'audio/mp4',
    fileSizeBytes: 0,
    storageBackend: 'opfs',
    ...track,
  } as DownloadedTrackRecord;
  await getDb().downloaded_tracks.put(record);
  invalidateDownloadedCaches();
  broadcastDbChange({ type: 'downloads-changed' });
}

/** Ordenadas por downloadedAt DESC. */
export async function getDownloadedTracks(): Promise<DownloadedTrack[]> {
  if (l1.downloaded !== null) return cloneDownloadedTracks(l1.downloaded);
  if (l1.downloadedInFlight) return cloneDownloadedTracks(await l1.downloadedInFlight);

  const epoch = l1.epoch;
  const pending = (async () => {
    dbReadStats.downloaded += 1;
    const rows = (await getDb().downloaded_tracks.orderBy('downloadedAt').reverse().toArray()).map(toPublic);
    if (epoch === l1.epoch) {
      l1.downloaded = cloneDownloadedTracks(rows);
      l1.downloadedById.clear();
      for (const row of rows) l1.downloadedById.set(row.id, { ...row });
    }
    return rows;
  })();
  l1.downloadedInFlight = pending;
  try {
    return cloneDownloadedTracks(await pending);
  } finally {
    if (l1.downloadedInFlight === pending) l1.downloadedInFlight = null;
  }
}

async function ensureDownloadedCache(): Promise<void> {
  if (l1.downloaded === null) await getDownloadedTracks();
}

export async function getDownloadedTrackById(id: string): Promise<DownloadedTrack | null> {
  await ensureDownloadedCache();
  const hit = l1.downloadedById.get(id);
  if (hit) return { ...hit };
  // Cache pode estar desatualizado por concorrência de epoch: consulta direta
  const row = await getDb().downloaded_tracks.get(id);
  return row ? toPublic(row) : null;
}

export async function deleteDownloadedTrack(id: string): Promise<void> {
  await getDb().downloaded_tracks.delete(id);
  invalidateDownloadedCaches();
  broadcastDbChange({ type: 'downloads-changed' });
}

export async function isDownloaded(id: string): Promise<boolean> {
  await ensureDownloadedCache();
  return l1.downloadedById.has(id);
}

export async function getDownloadedTrackIds(ids: string[]): Promise<Set<string>> {
  if (!ids || ids.length === 0) return new Set<string>();
  await ensureDownloadedCache();
  return new Set(ids.filter((id) => l1.downloadedById.has(id)));
}
