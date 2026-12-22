/** Endereço local do áudio de uma faixa (`sonary-media://…`), obtido da fonte instalada pelo processo principal. */
import type { IpcErrorCode, IpcResult, StreamInfo } from '@shared/ipc';

export interface ResolvedStream extends StreamInfo {
  trackId: string;
  resolvedAt: number;
}

export class StreamError extends Error {
  constructor(
    public readonly code: IpcErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'StreamError';
  }
}

export interface ResolveOptions {
  signal?: AbortSignal;
  /** Ignora o cache e pede um endereço novo à fonte. */
  fresh?: boolean;
}

export type ResolveStream = (trackId: string, fresh: boolean) => Promise<IpcResult<StreamInfo>>;

function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

export function createStreamResolver(call: ResolveStream = (id, fresh) => window.sonary.stream.resolve(id, fresh)) {
  const cache = new Map<string, ResolvedStream>();
  let freshSeq = 0;

  const getCached = (id: string): ResolvedStream | null => {
    const hit = cache.get(id);
    return hit && hit.expiresAt > Date.now() ? hit : null;
  };

  async function resolve(id: string, opts: ResolveOptions = {}): Promise<ResolvedStream> {
    const cached = opts.fresh ? null : getCached(id);
    if (cached) return cached;
    const res = await abortable(call(id, opts.fresh === true), opts.signal);
    if (!res.ok) throw new StreamError(res.code, res.message);
    // O sufixo obriga o <audio> a abrir de novo quando o endereço é renovado
    const url = opts.fresh ? `${res.value.url}?r=${++freshSeq}` : res.value.url;
    const stream: ResolvedStream = { ...res.value, url, trackId: id, resolvedAt: Date.now() };
    cache.set(id, stream);
    return stream;
  }

  return {
    resolve,
    tryResolve: (id: string, opts?: ResolveOptions) => resolve(id, opts).catch(() => null),
    getCached,
    invalidate: (id: string) => void cache.delete(id),
    clear: () => cache.clear(),
  };
}

export type StreamResolver = ReturnType<typeof createStreamResolver>;

let singleton: StreamResolver | null = null;
export function getStreamResolver(): StreamResolver {
  return (singleton ??= createStreamResolver());
}
