/**
 * syncAndCleanStorage() (§6.7, porta; só no líder de downloads).
 */
import { getDb, type DownloadedTrackRecord } from '../db/db';
import { deleteDownloadedTrack } from '../db/downloadedTracks';
import { backendFor, getIdbBackend, getMediaBackend } from './mediaStore';
import { revokeAll } from './objectUrlRegistry';
import { fromLocalUri } from './types';

export const MIN_VALID_TRACK_BYTES = 10240;

export interface CleanupReport {
  removedRecords: string[];
  removedFiles: string[];
}

function idFromName(name: string): string {
  return name.split('.')[0];
}

export async function syncAndCleanStorage(): Promise<CleanupReport> {
  const db = getDb();
  const report: CleanupReport = { removedRecords: [], removedFiles: [] };
  const backend = await getMediaBackend();

  // 1. Registros sem arquivo válido
  const records = (await db.downloaded_tracks.toArray()) as DownloadedTrackRecord[];
  const validDbIds = new Set<string>();
  for (const rec of records) {
    const path = fromLocalUri(rec.localUri);
    const b = await backendFor(rec.storageBackend);
    const st = path ? await b.stat(path).catch(() => null) : null;
    if (!st || st.size <= MIN_VALID_TRACK_BYTES) {
      await deleteDownloadedTrack(rec.id);
      report.removedRecords.push(rec.id);
    } else {
      validDbIds.add(rec.id);
    }
  }

  // 2. Itens protegidos pela fila
  const queue = await db.download_queue.toArray();
  const protectedIds = new Set(
    queue.filter((q) => q.status === 'pending' || q.status === 'downloading' || q.status === 'completed').map((q) => q.trackId)
  );

  const sweep = async (dir: 'tracks' | 'thumbnails', isPart: (n: string) => boolean) => {
    for (const name of await backend.list(dir)) {
      if (name.startsWith('.')) continue;
      const id = idFromName(name);
      const path = `${dir}/${name}`;
      const orphanPart = isPart(name) && !protectedIds.has(id);
      const orphanFinal = !isPart(name) && !validDbIds.has(id) && !protectedIds.has(id);
      if (orphanPart || orphanFinal) {
        await backend.remove(path).catch(() => {});
        report.removedFiles.push(path);
        revokeAll(`audio:${id}`);
      }
    }
  };

  // 3/4. tracks e thumbnails
  await sweep('tracks', (n) => n.endsWith('.part'));
  await sweep('thumbnails', (n) => n.endsWith('.part.jpg'));

  // 5. [Web] capas não referenciadas
  const playlists = await db.playlists.toArray();
  const referenced = new Set(playlists.map((p) => fromLocalUri(p.thumbnailUrl)).filter(Boolean) as string[]);
  for (const name of await backend.list('playlist_covers')) {
    const path = `playlist_covers/${name}`;
    if (!referenced.has(path)) {
      await backend.remove(path).catch(() => {});
      report.removedFiles.push(path);
    }
  }

  // 6. [Web] media_blobs (fallback IDB) — mesma regra por path
  if (backend.kind !== 'idb') {
    const idb = getIdbBackend();
    const rows = await db.media_blobs.toCollection().primaryKeys();
    for (const key of rows) {
      const path = String(key);
      const [dir, name = ''] = path.split('/');
      const id = idFromName(name);
      const keep =
        dir === 'playlist_covers'
          ? referenced.has(path)
          : validDbIds.has(id) || protectedIds.has(id);
      if (!keep) {
        await idb.remove(path).catch(() => {});
        report.removedFiles.push(path);
      }
    }
  }
  return report;
}
