/**
 * Backend OPFS (§6.4): /tracks, /thumbnails, /playlist_covers sob navigator.storage.getDirectory().
 * O escritor pode ser a main thread (createWritable) ou o worker (createSyncAccessHandle).
 */
import { isQuotaExceeded, splitPath, type MediaBackend, type MediaDir, type WriteStreamOptions } from './types';

export interface OpfsStreamWriter {
  write(dirName: MediaDir, fileName: string, src: ReadableStream<Uint8Array>, opts: WriteStreamOptions): Promise<{ size: number }>;
}

type DirHandle = FileSystemDirectoryHandle;

async function getRoot(): Promise<DirHandle> {
  return navigator.storage.getDirectory();
}

async function getDir(name: MediaDir, create: boolean): Promise<DirHandle | null> {
  const root = await getRoot();
  try {
    return await root.getDirectoryHandle(name, { create });
  } catch (err) {
    if (!create && (err as DOMException)?.name === 'NotFoundError') return null;
    throw err;
  }
}

async function getFileHandle(path: string, create: boolean): Promise<FileSystemFileHandle | null> {
  const { dir, name } = splitPath(path);
  const d = await getDir(dir, create);
  if (!d) return null;
  try {
    return await d.getFileHandle(name, { create });
  } catch (err) {
    if (!create && ((err as DOMException)?.name === 'NotFoundError' || (err as DOMException)?.name === 'TypeMismatchError')) return null;
    throw err;
  }
}

/** Escritor main-thread via createWritable(). */
export const mainThreadWriter: OpfsStreamWriter = {
  async write(dirName, fileName, src, { signal, onBytes }) {
    const dir = (await getDir(dirName, true))!;
    const handle = await dir.getFileHandle(fileName, { create: true });
    const writable = await handle.createWritable({ keepExistingData: false });
    const reader = src.getReader();
    let size = 0;
    try {
      for (;;) {
        if (signal.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          await writable.write(value as unknown as BufferSource);
          size += value.byteLength;
          onBytes(value.byteLength);
        }
      }
      await writable.close();
      return { size };
    } catch (err) {
      try {
        await writable.abort();
      } catch {
        // ignore
      }
      reader.cancel().catch(() => {});
      throw err;
    }
  },
};

export function createOpfsBackend(writer: OpfsStreamWriter = mainThreadWriter): MediaBackend {
  const backend: MediaBackend = {
    kind: 'opfs',
    async writeStream(path, src, opts) {
      const { dir, name } = splitPath(path);
      return writer.write(dir, name, src, opts);
    },
    async writeBlob(path, blob) {
      await backend.writeStream(path, blob.stream(), { signal: new AbortController().signal, onBytes: () => {} });
    },
    async promote(partPath, finalPath) {
      const src = splitPath(partPath);
      const dst = splitPath(finalPath);
      const handle = await getFileHandle(partPath, false);
      if (!handle) throw new Error(`Arquivo temporário ausente: ${partPath}`);
      const movable = handle as FileSystemFileHandle & { move?: (dirOrName: unknown, name?: string) => Promise<void> };
      if (typeof movable.move === 'function') {
        try {
          if (src.dir === dst.dir) await movable.move(dst.name);
          else await movable.move((await getDir(dst.dir, true))!, dst.name);
          return;
        } catch (err) {
          if (isQuotaExceeded(err)) throw err;
          // cai para cópia
        }
      }
      const file = await handle.getFile();
      await backend.writeStream(finalPath, file.stream(), { signal: new AbortController().signal, onBytes: () => {} });
      await backend.remove(partPath);
    },
    async getBlob(path) {
      const handle = await getFileHandle(path, false).catch(() => null);
      if (!handle) return null;
      return handle.getFile();
    },
    async stat(path) {
      const blob = await backend.getBlob(path);
      return blob ? { size: blob.size } : null;
    },
    async remove(path) {
      const { dir, name } = splitPath(path);
      const d = await getDir(dir, false).catch(() => null);
      if (!d) return;
      try {
        await d.removeEntry(name);
      } catch (err) {
        if ((err as DOMException)?.name !== 'NotFoundError') throw err;
      }
    },
    async list(dirName) {
      const d = await getDir(dirName, false).catch(() => null);
      if (!d) return [];
      const names: string[] = [];
      const iterable = d as unknown as { keys(): AsyncIterable<string> };
      for await (const key of iterable.keys()) names.push(key);
      return names;
    },
    async readHead(path, bytes) {
      const blob = await backend.getBlob(path);
      if (!blob) return null;
      return new Uint8Array(await blob.slice(0, bytes).arrayBuffer());
    },
  };
  return backend;
}

/** Probe: criar, escrever e remover `/tracks/.probe`. */
export async function probeOpfs(writer: OpfsStreamWriter = mainThreadWriter): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.storage?.getDirectory !== 'function') return false;
    const backend = createOpfsBackend(writer);
    const payload = new Blob([new Uint8Array([1, 2, 3, 4])]);
    await backend.writeBlob('tracks/.probe', payload);
    const stat = await backend.stat('tracks/.probe');
    await backend.remove('tracks/.probe');
    return stat?.size === 4;
  } catch {
    return false;
  }
}

export function hasOpfs(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function';
}

export function hasCreateWritable(): boolean {
  return typeof FileSystemFileHandle !== 'undefined' && typeof FileSystemFileHandle.prototype?.createWritable === 'function';
}
