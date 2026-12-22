/**
 * `sonary-media://stream/<id>`: entrega o áudio da fonte ao <audio> e aos downloads, sem servidor.
 * Lê em blocos, continua do byte exato quando a rede cai e renova o endereço quando ele expira.
 */
import { SAFE_TRACK_ID, type StreamInfo } from '../../shared/ipc';
import { assertUrlAllowed, FirewallError, guardedFetch, type FetchLike } from '../extension/firewall';

export const MEDIA_SCHEME = 'sonary-media';
export const CHUNK_BYTES = 1024 * 1024;
const MAX_ATTEMPTS = 4;
const DEFAULT_TTL_MS = 60 * 60 * 1000;
const CONNECT_TIMEOUT_MS = 12_000;
const FORWARDED_HEADERS = new Set(['user-agent', 'referer', 'origin', 'accept', 'accept-language']);

interface AudioStreamResult {
  streamUrl: string;
  mimeType?: string;
  bitrate?: number;
  userAgent?: string;
  headers?: Record<string, string>;
}

interface Entry {
  url: string;
  headers: Record<string, string>;
  mimeType: string;
  bitrate: number;
  expiresAt: number;
}

export interface StreamProxyDeps {
  call: <T>(method: string, args: unknown[]) => Promise<T>;
  allowedHosts: () => readonly string[];
  fetchImpl?: FetchLike;
  retryDelayMs?: number;
}

function expiryOf(url: string): number {
  const exp = Number(new URL(url).searchParams.get('expire'));
  const ttl = Date.now() + DEFAULT_TTL_MS;
  return exp > 0 ? Math.min(ttl, exp * 1000 - 60_000) : ttl;
}

export function parseRange(header: string | null): { start: number; end: number | null } | null {
  const m = /^bytes=(\d+)-(\d*)$/.exec(header?.trim() ?? '');
  if (!m) return null;
  const start = Number(m[1]);
  const end = m[2] ? Number(m[2]) : null;
  return end !== null && end < start ? null : { start, end };
}

export function createStreamProxy(deps: StreamProxyDeps) {
  const entries = new Map<string, Entry>();
  const inFlight = new Map<string, Promise<Entry>>();
  const delay = (n: number) => new Promise((r) => setTimeout(r, (deps.retryDelayMs ?? 400) * n));

  async function resolveEntry(id: string, fresh: boolean): Promise<Entry> {
    if (!SAFE_TRACK_ID.test(id)) throw new Error('Identificador de faixa inválido.');
    const cached = entries.get(id);
    if (!fresh && cached && cached.expiresAt > Date.now()) return cached;
    const pending = inFlight.get(id);
    if (pending) return pending;
    const run = (async () => {
      if (fresh || cached) await deps.call('invalidateStreamCache', [id]).catch(() => {});
      const s = await deps.call<AudioStreamResult>('getAudioStream', [id]);
      const url = assertUrlAllowed(s?.streamUrl, deps.allowedHosts()).toString();
      const headers: Record<string, string> = {};
      if (s.userAgent) headers['user-agent'] = s.userAgent;
      for (const [k, v] of Object.entries(s.headers ?? {})) if (FORWARDED_HEADERS.has(k.toLowerCase())) headers[k.toLowerCase()] = String(v);
      const mimeType = /^audio\/[\w.+-]+$/.test(s.mimeType ?? '') ? s.mimeType! : 'audio/mp4';
      const entry: Entry = { url, headers, mimeType, bitrate: Number(s.bitrate) || 0, expiresAt: expiryOf(url) };
      entries.set(id, entry);
      return entry;
    })().finally(() => inFlight.delete(id));
    inFlight.set(id, run);
    return run;
  }

  /** Abre [start, end] na origem, com novas tentativas e renovação do endereço. */
  async function open(id: string, start: number, end: number, signal: AbortSignal): Promise<{ res: Response; entry: Entry }> {
    let renewed = false;
    let last: unknown = new Error('Falha ao abrir o áudio.');
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      if (attempt > 0) await delay(attempt);
      signal.throwIfAborted();
      try {
        const entry = await resolveEntry(id, false);
        // O prazo vale só até a resposta chegar: música pausada pode ficar muito tempo no meio de um bloco
        const connect = new AbortController();
        const timer = setTimeout(() => connect.abort(new Error('Tempo esgotado ao abrir o áudio.')), CONNECT_TIMEOUT_MS);
        const res = await guardedFetch(
          entry.url,
          { headers: { ...entry.headers, range: `bytes=${start}-${end}` }, signal: AbortSignal.any([signal, connect.signal]) },
          deps.allowedHosts(),
          deps.fetchImpl
        ).finally(() => clearTimeout(timer));
        if (res.status === 206 || res.status === 416 || (res.status === 200 && start === 0)) return { res, entry };
        await res.body?.cancel().catch(() => {});
        last = new Error(`A origem do áudio respondeu HTTP ${res.status}.`);
        if (res.status === 403 || res.status === 404 || res.status === 410) {
          if (renewed) throw last;
          renewed = true;
          await resolveEntry(id, true);
        }
      } catch (err) {
        if (signal.aborted || err instanceof FirewallError || err === last) throw err;
        last = err;
      }
    }
    throw last;
  }

  async function handle(request: Request): Promise<Response> {
    const { host, pathname } = new URL(request.url);
    const id = pathname.slice(1);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
    if (host !== 'stream' || !SAFE_TRACK_ID.test(id) || request.method !== 'GET') return new Response(null, { status: 404, headers: cors });

    const range = parseRange(request.headers.get('range'));
    const start = range?.start ?? 0;
    const abort = new AbortController();
    request.signal?.addEventListener('abort', () => abort.abort(), { once: true });

    let first: { res: Response; entry: Entry };
    try {
      first = await open(id, start, Math.min(range?.end ?? Infinity, start + CHUNK_BYTES - 1), abort.signal);
    } catch {
      return new Response(null, { status: 502, headers: cors });
    }
    const { res, entry } = first;
    const type = { 'Content-Type': entry.mimeType };
    if (res.status === 416) return new Response(null, { status: 416, headers: cors });
    const total = Number(/\/(\d+)$/.exec(res.headers.get('content-range') ?? '')?.[1]);
    if (res.status === 200 || !total) {
      // Origem sem suporte a trechos: repassa inteira
      const length = res.headers.get('content-length');
      return new Response(res.body, { status: 200, headers: { ...cors, ...type, ...(length ? { 'Content-Length': length } : {}) } });
    }

    const last = Math.min(range?.end ?? total - 1, total - 1);
    let offset = start;
    let failures = 0;
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = res.body!.getReader();
    const body = new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          while (offset <= last) {
            try {
              reader ??= (await open(id, offset, Math.min(last, offset + CHUNK_BYTES - 1), abort.signal)).res.body!.getReader();
              const { done, value } = await reader.read();
              if (done) {
                reader = null;
                continue;
              }
              const chunk = value.subarray(0, last - offset + 1);
              offset += chunk.byteLength;
              failures = 0;
              controller.enqueue(chunk);
              return;
            } catch (err) {
              reader = null;
              if (abort.signal.aborted || ++failures >= MAX_ATTEMPTS) {
                controller.error(err);
                return;
              }
            }
          }
          controller.close();
        },
        cancel() {
          abort.abort();
        },
      },
      { highWaterMark: 0 }
    );
    const headers: Record<string, string> = { ...cors, ...type, 'Accept-Ranges': 'bytes', 'Content-Length': String(last - start + 1) };
    if (range) headers['Content-Range'] = `bytes ${start}-${last}/${total}`;
    return new Response(body, { status: range ? 206 : 200, headers });
  }

  return {
    async resolve(id: string, fresh: boolean): Promise<StreamInfo> {
      const e = await resolveEntry(id, fresh);
      return { url: `${MEDIA_SCHEME}://stream/${id}`, mimeType: e.mimeType, bitrate: e.bitrate, expiresAt: e.expiresAt };
    },
    handle,
    clear: () => entries.clear(),
  };
}
