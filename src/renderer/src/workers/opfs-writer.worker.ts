/// <reference lib="webworker" />
/**
 * Worker de escrita OPFS (§6.4, ordem 2): WebKit sem createWritable usa createSyncAccessHandle().
 * Protocolo: { type:'open', id, dir, name } → { type:'opened', id } | { type:'error', id, name, message }
 *            { type:'chunk', id, data:ArrayBuffer } (transfer) → { type:'ack', id, size }
 *            { type:'close', id } → { type:'closed', id, size }
 *            { type:'abort', id } → { type:'aborted', id }
 */

type SyncHandle = {
  write(buffer: ArrayBufferView | ArrayBuffer, opts?: { at?: number }): number;
  truncate(size: number): void;
  flush(): void;
  close(): void;
};

const openHandles = new Map<string, { handle: SyncHandle; size: number }>();

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (ev: MessageEvent) => {
  const msg = ev.data as { type: string; id: string; dir?: string; name?: string; data?: ArrayBuffer };
  try {
    if (msg.type === 'open') {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(msg.dir!, { create: true });
      const fh = await dir.getFileHandle(msg.name!, { create: true });
      const handle = (await (fh as unknown as { createSyncAccessHandle(): Promise<SyncHandle> }).createSyncAccessHandle());
      handle.truncate(0);
      openHandles.set(msg.id, { handle, size: 0 });
      ctx.postMessage({ type: 'opened', id: msg.id });
    } else if (msg.type === 'chunk') {
      const entry = openHandles.get(msg.id);
      if (!entry || !msg.data) throw new Error('handle ausente');
      const written = entry.handle.write(new Uint8Array(msg.data), { at: entry.size });
      entry.size += written;
      ctx.postMessage({ type: 'ack', id: msg.id, size: entry.size });
    } else if (msg.type === 'close') {
      const entry = openHandles.get(msg.id);
      if (entry) {
        entry.handle.flush();
        entry.handle.close();
        openHandles.delete(msg.id);
      }
      ctx.postMessage({ type: 'closed', id: msg.id, size: entry?.size ?? 0 });
    } else if (msg.type === 'abort') {
      const entry = openHandles.get(msg.id);
      if (entry) {
        try {
          entry.handle.close();
        } catch {
          // ignore
        }
        openHandles.delete(msg.id);
      }
      ctx.postMessage({ type: 'aborted', id: msg.id });
    }
  } catch (err) {
    const e = err as { name?: string; message?: string };
    ctx.postMessage({ type: 'error', id: msg.id, name: e?.name ?? 'Error', message: e?.message ?? String(err) });
  }
};
export {};
