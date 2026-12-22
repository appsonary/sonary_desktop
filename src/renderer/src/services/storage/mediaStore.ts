/**
 * MediaStore (§6.4): seleciona o backend uma vez (probe) e expõe a camada P1 do motor.
 *   1. OPFS + createWritable + probe ok → opfs (main thread)
 *   2. OPFS sem createWritable → opfs via worker (createSyncAccessHandle)
 *   3. OPFS ausente / probe falhou → idb (media_blobs)
 */
import { getDb, type DownloadedTrackRecord } from '../db/db';
import { getDownloadedTrackById, saveDownloadedTrack } from '../db/downloadedTracks';
import { createIdbBlobBackend, type IdbBlobBackend } from './idbBlobBackend';
import { createOpfsBackend, hasCreateWritable, hasOpfs, mainThreadWriter, probeOpfs } from './opfsBackend';
import { canUseOpfsWorker, workerWriter } from './opfsWorkerClient';
import { fromLocalUri, toLocalUri, type MediaBackend } from './types';

let selected: Promise<MediaBackend> | null = null;
let forced: MediaBackend | null = null;
let idbSingleton: IdbBlobBackend | null = null;

export function getIdbBackend(): IdbBlobBackend {
  if (!idbSingleton) idbSingleton = createIdbBlobBackend();
  return idbSingleton;
}

export async function selectBackend(): Promise<MediaBackend> {
  if (hasOpfs() && hasCreateWritable() && (await probeOpfs(mainThreadWriter))) {
    return createOpfsBackend(mainThreadWriter);
  }
  if (hasOpfs() && !hasCreateWritable() && canUseOpfsWorker() && (await probeOpfs(workerWriter))) {
    return createOpfsBackend(workerWriter);
  }
  return getIdbBackend();
}

export function getMediaBackend(): Promise<MediaBackend> {
  if (forced) return Promise.resolve(forced);
  if (!selected) selected = selectBackend();
  return selected;
}

/** Só testes: força um backend ou reseta a seleção. */
export function setMediaBackendForTests(backend: MediaBackend | null): void {
  forced = backend;
  selected = null;
  if (!backend) idbSingleton = null;
}

/** Backend que guardou um registro (fallback cruzado se diferente do ativo). */
export async function backendFor(storageBackend?: 'opfs' | 'idb'): Promise<MediaBackend> {
  const active = await getMediaBackend();
  if (!storageBackend || storageBackend === active.kind) return active;
  return storageBackend === 'idb' ? getIdbBackend() : createOpfsBackend(mainThreadWriter);
}

export const paths = {
  trackPart: (id: string) => `tracks/${id}.part`,
  track: (id: string, ext: 'm4a' | 'webm') => `tracks/${id}.${ext}`,
  thumbPart: (id: string) => `thumbnails/${id}.part.jpg`,
  thumb: (id: string) => `thumbnails/${id}.jpg`,
  safeId: (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '_'),
  cover: (playlistId: string, ts: number) => `playlist_covers/${paths.safeId(playlistId)}_${ts}.jpg`,
};

export function extForMime(mimeType: string): 'm4a' | 'webm' {
  return /webm|opus/i.test(mimeType) ? 'webm' : 'm4a';
}

/** Resolve `sonary-local:<path>` → Blob, com fallback cruzado de backend. */
export async function resolveLocalUri(uri: string, storageBackend?: 'opfs' | 'idb'): Promise<Blob | null> {
  const path = fromLocalUri(uri);
  if (!path) return null;
  const primary = await backendFor(storageBackend);
  const blob = await primary.getBlob(path).catch(() => null);
  if (blob) return blob;
  const active = await getMediaBackend();
  if (active !== primary) return active.getBlob(path).catch(() => null);
  return null;
}

/** P1: blob de áudio offline da faixa (null se não baixada ou arquivo ausente). */
export async function getAudioBlob(trackId: string): Promise<{ blob: Blob; record: DownloadedTrackRecord } | null> {
  const record = (await getDownloadedTrackById(trackId)) as DownloadedTrackRecord | null;
  if (!record) return null;
  const blob = await resolveLocalUri(record.localUri, record.storageBackend);
  if (!blob || blob.size <= 0) return null;
  return { blob, record };
}

export async function hasTrack(trackId: string): Promise<boolean> {
  return (await getDownloadedTrackById(trackId)) !== null;
}

/** Arquivo registrado mas ausente? (paridade do caminho 'localUri' in track do App.tsx) */
export async function isRegisteredButMissing(trackId: string): Promise<boolean> {
  const record = (await getDownloadedTrackById(trackId)) as DownloadedTrackRecord | null;
  if (!record) return false;
  const path = fromLocalUri(record.localUri);
  if (!path) return true;
  const backend = await backendFor(record.storageBackend);
  const st = await backend.stat(path).catch(() => null);
  return !st || st.size <= 10240;
}

export async function getArtworkBlob(trackId: string): Promise<Blob | null> {
  const record = (await getDownloadedTrackById(trackId)) as DownloadedTrackRecord | null;
  if (!record?.localArtworkUri) return null;
  return resolveLocalUri(record.localArtworkUri, record.storageBackend);
}

/** COMMIT do download: linha escrita por ÚLTIMO (atomicidade lógica). */
export async function commitDownloadedTrack(record: DownloadedTrackRecord, stagedPaths: string[]): Promise<void> {
  const backend = await getMediaBackend();
  if (backend.kind === 'idb' && 'commitTrack' in backend) {
    await (backend as IdbBlobBackend).commitTrack(record, stagedPaths);
    const { invalidateDownloadedCaches } = await import('../db/l1Cache');
    const { broadcastDbChange } = await import('../db/db');
    invalidateDownloadedCaches();
    broadcastDbChange({ type: 'downloads-changed' });
    return;
  }
  await saveDownloadedTrack(record);
}

export { toLocalUri, getDb };
