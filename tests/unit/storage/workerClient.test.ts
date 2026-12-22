import { afterEach, describe, expect, it } from 'vitest';
import { canUseOpfsWorker, workerWriter } from '@/services/storage/opfsWorkerClient';

/** Worker fake que implementa o protocolo do opfs-writer.worker.ts em memória. */
class FakeWorker {
  static files = new Map<string, Uint8Array[]>();
  onmessage: ((ev: MessageEvent) => void) | null = null;
  postMessage(msg: { type: string; id: string; dir?: string; name?: string; data?: ArrayBuffer }) {
    queueMicrotask(() => {
      const reply = (data: unknown) => this.onmessage?.({ data } as MessageEvent);
      if (msg.type === 'open') {
        if (msg.name === 'fail.part') return reply({ type: 'error', id: msg.id, name: 'QuotaExceededError', message: 'cheio' });
        FakeWorker.files.set(`${msg.dir}/${msg.name}`, []);
        FakeWorker.files.set(`current:${msg.id}`, [new TextEncoder().encode(`${msg.dir}/${msg.name}`)]);
        return reply({ type: 'opened', id: msg.id });
      }
      const key = new TextDecoder().decode(FakeWorker.files.get(`current:${msg.id}`)?.[0]);
      if (msg.type === 'chunk') {
        FakeWorker.files.get(key)!.push(new Uint8Array(msg.data!));
        return reply({ type: 'ack', id: msg.id });
      }
      if (msg.type === 'close') return reply({ type: 'closed', id: msg.id });
      if (msg.type === 'abort') {
        FakeWorker.files.delete(key);
        return reply({ type: 'aborted', id: msg.id });
      }
    });
  }
}

const original = (globalThis as any).Worker;
afterEach(() => {
  (globalThis as any).Worker = original;
});

const stream = (...chunks: number[][]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(new Uint8Array(ch));
      c.close();
    },
  });

describe('opfsWorkerClient (WebKit sem createWritable)', () => {
  it('transfere chunks ao worker e reporta bytes; erros do worker propagam com nome', async () => {
    (globalThis as any).Worker = FakeWorker;
    let bytes = 0;
    const res = await workerWriter.write('tracks', 'w.part', stream([1, 2, 3], [4, 5]), { signal: new AbortController().signal, onBytes: (n) => (bytes += n) });
    expect(res.size).toBe(5);
    expect(bytes).toBe(5);
    expect(FakeWorker.files.get('tracks/w.part')!.map((c) => [...c])).toEqual([[1, 2, 3], [4, 5]]);
    await expect(workerWriter.write('tracks', 'fail.part', stream([1]), { signal: new AbortController().signal, onBytes: () => {} })).rejects.toMatchObject({ name: 'QuotaExceededError' });
  });

  it('abort no meio aborta no worker', async () => {
    (globalThis as any).Worker = FakeWorker;
    const c = new AbortController();
    c.abort();
    await expect(workerWriter.write('tracks', 'abort.part', stream([1]), { signal: c.signal, onBytes: () => {} })).rejects.toBeTruthy();
    expect(FakeWorker.files.has('tracks/abort.part')).toBe(false);
  });

  it('canUseOpfsWorker depende de Worker + OPFS', () => {
    (globalThis as any).Worker = undefined;
    expect(canUseOpfsWorker()).toBe(false);
  });
});
