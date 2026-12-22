/**
 * Cliente do worker OPFS (WebKit sem createWritable): faz *transfer* dos chunks para
 * opfs-writer.worker.ts, que escreve com createSyncAccessHandle().
 */
import type { OpfsStreamWriter } from './opfsBackend';

type Pending = { resolve: (v: any) => void; reject: (e: unknown) => void };

let worker: Worker | null = null;
const pending = new Map<string, Pending>();
let seq = 0;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../../workers/opfs-writer.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as { type: string; id: string; name?: string; message?: string; size?: number };
      const key = `${msg.id}`;
      const p = pending.get(key);
      if (!p) return;
      pending.delete(key);
      if (msg.type === 'error') {
        const err = new Error(msg.message ?? 'Falha no worker OPFS');
        err.name = msg.name ?? 'Error';
        p.reject(err);
      } else {
        p.resolve(msg);
      }
    };
  }
  return worker;
}

function send(id: string, message: Record<string, unknown>, transfer: Transferable[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ ...message, id }, transfer);
  });
}

export const workerWriter: OpfsStreamWriter = {
  async write(dirName, fileName, src, { signal, onBytes }) {
    const id = `w${++seq}`;
    await send(id, { type: 'open', dir: dirName, name: fileName });
    const reader = src.getReader();
    let size = 0;
    try {
      for (;;) {
        if (signal.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        const copy = value.slice().buffer;
        await send(id, { type: 'chunk', data: copy }, [copy]);
        size += value.byteLength;
        onBytes(value.byteLength);
      }
      await send(id, { type: 'close' });
      return { size };
    } catch (err) {
      await send(id, { type: 'abort' }).catch(() => {});
      reader.cancel().catch(() => {});
      throw err;
    }
  },
};

export function canUseOpfsWorker(): boolean {
  return typeof Worker !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function';
}
