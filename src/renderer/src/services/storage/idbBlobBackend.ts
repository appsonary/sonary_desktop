/**
 * Backend IndexedDB (§6.4, ordem 3): sem OPFS (modos privados). Os chunks ficam em memória
 * até a validação; o blob final só vai ao IDB no COMMIT, na MESMA transação de downloaded_tracks.
 */
import { getDb, type DownloadedTrackRecord, type MediaBlobKind } from '../db/db';
import { splitPath, type MediaBackend } from './types';

function kindFor(path: string): MediaBlobKind {
  const { dir } = splitPath(path);
  return dir === 'tracks' ? 'track' : dir === 'thumbnails' ? 'thumbnail' : 'cover';
}

function trackIdFor(path: string): string | undefined {
  const { dir, name } = splitPath(path);
  if (dir === 'playlist_covers') return undefined;
  return name.split('.')[0];
}

function mimeFor(path: string): string {
  if (path.endsWith('.webm')) return 'audio/webm';
  if (path.endsWith('.m4a')) return 'audio/mp4';
  if (path.endsWith('.jpg')) return 'image/jpeg';
  return 'application/octet-stream';
}

export interface IdbBlobBackend extends MediaBackend {
  /** Grava blobs encenados + registro numa única transação rw (atômico de verdade). */
  commitTrack(record: DownloadedTrackRecord, stagedPaths: string[]): Promise<void>;
  /** Só testes. */
  stagedCount(): number;
}

export function createIdbBlobBackend(): IdbBlobBackend {
  const staged = new Map<string, Blob>();

  const backend: IdbBlobBackend = {
    kind: 'idb',
    async writeStream(path, src, { signal, onBytes }) {
      const reader = src.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          if (signal.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            size += value.byteLength;
            onBytes(value.byteLength);
          }
        }
      } catch (err) {
        reader.cancel().catch(() => {});
        staged.delete(path);
        throw err;
      }
      staged.set(path, new Blob(chunks as BlobPart[], { type: mimeFor(path) }));
      return { size };
    },
    async writeBlob(path, blob) {
      await getDb().media_blobs.put({
        path,
        kind: kindFor(path),
        trackId: trackIdFor(path),
        blob,
        mimeType: blob.type || mimeFor(path),
        size: blob.size,
        createdAt: Date.now(),
      });
    },
    async promote(partPath, finalPath) {
      const blob = staged.get(partPath);
      if (blob) {
        staged.delete(partPath);
        staged.set(finalPath, blob);
        return;
      }
      const row = await getDb().media_blobs.get(partPath);
      if (!row) throw new Error(`Arquivo temporário ausente: ${partPath}`);
      await getDb().transaction('rw', getDb().media_blobs, async () => {
        await getDb().media_blobs.put({ ...row, path: finalPath });
        await getDb().media_blobs.delete(partPath);
      });
    },
    async getBlob(path) {
      const s = staged.get(path);
      if (s) return s;
      const row = await getDb().media_blobs.get(path);
      return row?.blob ?? null;
    },
    async stat(path) {
      const s = staged.get(path);
      if (s) return { size: s.size };
      const row = await getDb().media_blobs.get(path);
      return row ? { size: row.size } : null;
    },
    async remove(path) {
      staged.delete(path);
      await getDb().media_blobs.delete(path);
    },
    async list(dir) {
      const prefix = `${dir}/`;
      const fromDb = await getDb().media_blobs.where('path').startsWith(prefix).primaryKeys();
      const names = new Set<string>(fromDb.map((p) => String(p).slice(prefix.length)));
      for (const p of staged.keys()) if (p.startsWith(prefix)) names.add(p.slice(prefix.length));
      return [...names];
    },
    async readHead(path, bytes) {
      const blob = await backend.getBlob(path);
      if (!blob) return null;
      return new Uint8Array(await blob.slice(0, bytes).arrayBuffer());
    },
    async commitTrack(record, stagedPaths) {
      const db = getDb();
      const now = Date.now();
      await db.transaction('rw', db.media_blobs, db.downloaded_tracks, async () => {
        for (const path of stagedPaths) {
          const blob = staged.get(path);
          if (!blob) continue;
          await db.media_blobs.put({
            path,
            kind: kindFor(path),
            trackId: trackIdFor(path),
            blob,
            mimeType: blob.type || mimeFor(path),
            size: blob.size,
            createdAt: now,
          });
        }
        await db.downloaded_tracks.put(record);
      });
      for (const path of stagedPaths) staged.delete(path);
    },
    stagedCount() {
      return staged.size;
    },
  };
  return backend;
}
