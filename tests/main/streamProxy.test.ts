import { describe, expect, it, vi } from 'vitest';
import { CHUNK_BYTES, createStreamProxy, parseRange } from '../../src/main/media/streamProxy';

const TOTAL = CHUNK_BYTES * 2 + 1234;
const FILE = Buffer.alloc(TOTAL, 0).map((_, i) => i % 251);
type Handler = (range: [number, number], n: number, url: string) => Response | Promise<Response>;

const slice = ([s, e]: [number, number]) => new Response(FILE.subarray(s, e + 1), { status: 206, headers: { 'content-range': `bytes ${s}-${e}/${TOTAL}` } });

function setup(handler: Handler = slice, streamUrl = 'https://r1.midia.com/a') {
  let n = 0;
  const seen: Array<Record<string, string>> = [];
  const call = vi.fn(async (method: string) => (method === 'getAudioStream' ? { streamUrl: `${streamUrl}?n=${call.mock.calls.length}`, mimeType: 'audio/mp4', userAgent: 'UA', headers: { Referer: 'https://x/', Cookie: 'segredo' } } : null));
  const fetchImpl = async (url: string, init: RequestInit) => {
    const h = init.headers as Record<string, string>;
    seen.push(h);
    const m = /bytes=(\d+)-(\d+)/.exec(h.range)!;
    return handler([Number(m[1]), Math.min(Number(m[2]), TOTAL - 1)], n++, url);
  };
  return { call, seen, proxy: createStreamProxy({ call: call as never, allowedHosts: () => ['*.midia.com'], fetchImpl, retryDelayMs: 0 }) };
}
const get = (proxy: ReturnType<typeof setup>['proxy'], range?: string, id = 'faixa_1') => proxy.handle(new Request(`https://stream/${id}`, { headers: range ? { range } : {} }));

describe('canal de áudio', () => {
  it('entrega o arquivo inteiro em blocos, com os cabeçalhos permitidos', async () => {
    const { proxy, seen } = setup();
    const res = await get(proxy);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-length')).toBe(String(TOTAL));
    expect(Buffer.from(await res.arrayBuffer()).equals(FILE)).toBe(true);
    expect(seen).toHaveLength(3);
    expect(seen[0]).toMatchObject({ 'user-agent': 'UA', referer: 'https://x/' });
    expect(JSON.stringify(seen)).not.toContain('segredo');
  });

  it('salto: responde 206 a partir do byte pedido', async () => {
    const res = await get(setup().proxy, `bytes=${CHUNK_BYTES + 7}-`);
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe(`bytes ${CHUNK_BYTES + 7}-${TOTAL - 1}/${TOTAL}`);
    expect(Buffer.from(await res.arrayBuffer()).equals(FILE.subarray(CHUNK_BYTES + 7))).toBe(true);
    expect(parseRange('bytes=9-3')).toBeNull();
  });

  it('queda no meio do bloco continua do byte exato', async () => {
    const { proxy } = setup(([s, e], n) => {
      if (n !== 1) return slice([s, e]);
      let sent = false;
      const body = new ReadableStream({
        pull(c) {
          if (sent) return c.error(new TypeError('caiu'));
          sent = true;
          c.enqueue(new Uint8Array(FILE.subarray(s, s + 5000)));
        },
      });
      return new Response(body, { status: 206, headers: { 'content-range': `bytes ${s}-${e}/${TOTAL}` } });
    });
    expect(Buffer.from(await (await get(proxy)).arrayBuffer()).equals(FILE)).toBe(true);
  });

  it('403 pede um endereço novo à fonte uma vez', async () => {
    const { proxy, call } = setup((r, n) => (n === 0 ? new Response(null, { status: 403 }) : slice(r)));
    expect((await get(proxy, 'bytes=0-9')).status).toBe(206);
    expect(call.mock.calls.map((c) => c[0])).toEqual(['getAudioStream', 'invalidateStreamCache', 'getAudioStream']);
    expect((await get(setup(() => new Response(null, { status: 403 })).proxy)).status).toBe(502);
  });

  it('recusa domínio não autorizado e identificador inválido', async () => {
    await expect(setup(slice, 'https://evil.com/a').proxy.resolve('faixa_1', false)).rejects.toThrow('evil.com');
    expect((await get(setup().proxy, undefined, '..%2Fx')).status).toBe(404);
  });

  it('a interface recebe só o endereço local', async () => {
    const info = await setup().proxy.resolve('faixa_1', false);
    expect(info.url).toBe('sonary-media://stream/faixa_1');
    expect(JSON.stringify(info)).not.toContain('midia.com');
  });
});
