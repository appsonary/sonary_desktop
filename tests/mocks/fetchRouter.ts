/**
 * Roteador de fetch para testes (§10.2): rotas por host/path → JSON, streams com Content-Length
 * configurável, latência e falhas (TypeError, 429, 5xx, timeout). Registra todas as chamadas.
 */
import { vi } from 'vitest';

export interface FetchCall {
  url: string;
  init?: RequestInit;
}

export type RouteResult =
  | Response
  | { status?: number; json?: unknown; body?: BodyInit | null; headers?: Record<string, string> }
  | { error: 'network' | 'timeout' };

export type RouteHandler = (url: URL, init?: RequestInit) => RouteResult | Promise<RouteResult>;

interface Route {
  match: (url: URL) => boolean;
  handler: RouteHandler;
  delayMs?: number;
}

export interface FetchRouter {
  calls: FetchCall[];
  on(match: string | RegExp | ((url: URL) => boolean), handler: RouteHandler | RouteResult, opts?: { delayMs?: number }): FetchRouter;
  fallback(handler: RouteHandler): FetchRouter;
  install(): FetchRouter;
  restore(): void;
  callsTo(fragment: string | RegExp): FetchCall[];
}

function toResponse(result: Exclude<RouteResult, { error: string }>): Response {
  if (result instanceof Response) return result;
  const headers = new Headers(result.headers ?? {});
  if (result.json !== undefined) {
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return new Response(JSON.stringify(result.json), { status: result.status ?? 200, headers });
  }
  return new Response(result.body ?? null, { status: result.status ?? 200, headers });
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): RouteResult {
  return { json: body, status, headers };
}

/** Stream de bytes em chunks; `contentLength` pode mentir para simular truncamento. */
export function byteStream(totalBytes: number, opts: { chunkSize?: number; contentLength?: number; prefix?: Uint8Array; contentType?: string } = {}): Response {
  const chunkSize = opts.chunkSize ?? 64 * 1024;
  const prefix = opts.prefix ?? new Uint8Array();
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= totalBytes) {
        controller.close();
        return;
      }
      const size = Math.min(chunkSize, totalBytes - sent);
      const chunk = new Uint8Array(size);
      if (sent === 0 && prefix.length > 0) chunk.set(prefix.subarray(0, Math.min(prefix.length, size)));
      sent += size;
      controller.enqueue(chunk);
    },
  });
  const headers = new Headers({ 'Content-Type': opts.contentType ?? 'audio/mp4' });
  if (opts.contentLength !== undefined) headers.set('Content-Length', String(opts.contentLength));
  else headers.set('Content-Length', String(totalBytes));
  return new Response(stream, { status: 200, headers });
}

/** Cabeçalho mínimo de um M4A (`ftyp` no offset 4). */
export const M4A_SIGNATURE = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
export const WEBM_SIGNATURE = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]);

export function createFetchRouter(): FetchRouter {
  const routes: Route[] = [];
  let fallbackHandler: RouteHandler = (url) => ({ status: 404, json: { error: `unrouted ${url.href}` } });
  let original: typeof fetch | undefined;

  const router: FetchRouter = {
    calls: [],
    on(match, handler, opts) {
      const matcher =
        typeof match === 'function'
          ? match
          : typeof match === 'string'
            ? (u: URL) => u.href.includes(match)
            : (u: URL) => match.test(u.href);
      const h: RouteHandler = typeof handler === 'function' ? handler : () => handler;
      routes.push({ match: matcher, handler: h, delayMs: opts?.delayMs });
      return router;
    },
    fallback(handler) {
      fallbackHandler = handler;
      return router;
    },
    install() {
      original = globalThis.fetch;
      const impl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const url = new URL(href, 'http://localhost');
        router.calls.push({ url: url.href, init });
        const route = routes.find((r) => r.match(url));
        if (route?.delayMs) {
          await new Promise<void>((resolve, reject) => {
            const t = setTimeout(resolve, route.delayMs);
            init?.signal?.addEventListener('abort', () => {
              clearTimeout(t);
              reject(new DOMException('Aborted', 'AbortError'));
            });
          });
        }
        if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const result = await (route ? route.handler(url, init) : fallbackHandler(url, init));
        if ('error' in result) {
          if (result.error === 'network') throw new TypeError('Failed to fetch');
          return new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
          });
        }
        return toResponse(result);
      };
      globalThis.fetch = vi.fn(impl) as unknown as typeof fetch;
      return router;
    },
    restore() {
      if (original) globalThis.fetch = original;
    },
    callsTo(fragment) {
      return router.calls.filter((c) => (typeof fragment === 'string' ? c.url.includes(fragment) : fragment.test(c.url)));
    },
  };
  return router;
}
