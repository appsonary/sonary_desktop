import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IpcResult, StreamInfo } from '@shared/ipc';
import type { TrackSummary } from '@/media-provider/contracts';
import { createHtml5AudioAdapter } from '@/services/player/adapters/html5AudioAdapter';
import { WebPlayerEngine } from '@/services/player/webPlayerEngine';
import { objectUrlRegistry } from '@/services/storage/objectUrlRegistry';
import { createStreamResolver } from '@/services/stream/streamResolver';
import { createFakeAudioPair, FakeAudioElement } from '../../mocks/audioElement';

const tr = (id: string): TrackSummary => ({ id, title: id, artist: 'A', duration: 200, formattedDuration: '3:20', thumbnailUrl: '' });
const ok = (id: string): IpcResult<StreamInfo> => ({ ok: true, value: { url: `sonary-media://stream/${id}`, mimeType: 'audio/mp4', bitrate: 0, expiresAt: Date.now() + 3_600_000 } });
const flush = async () => {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
};

let engine: WebPlayerEngine | null = null;
afterEach(() => {
  engine?.destroy();
  engine = null;
  vi.useRealTimers();
});

function setup(resolve: (id: string, fresh: boolean) => Promise<IpcResult<StreamInfo>> = async (id) => ok(id), offline: Record<string, Blob> = {}) {
  FakeAudioElement.reset();
  const [a, b] = createFakeAudioPair();
  const call = vi.fn(resolve);
  const notices: string[] = [];
  engine = new WebPlayerEngine({
    html5: createHtml5AudioAdapter(a, b),
    resolver: createStreamResolver(call),
    media: { getAudioBlob: async (id) => (offline[id] ? { blob: offline[id] } : null), onOfflineCorrupt: async (id) => void delete offline[id] },
    objectUrls: objectUrlRegistry,
  });
  engine.on('notice', (n) => notices.push(n.message));
  const primary = () => ([a, b] as unknown as FakeAudioElement[]).find((x) => x.src && !x.paused)!;
  return { engine, call, notices, primary };
}

describe('motor do player no computador', () => {
  it('arquivo salvo tem prioridade e não consulta a fonte', async () => {
    const h = setup(undefined, { salva: new Blob([new Uint8Array(20000)], { type: 'audio/mp4' }) });
    await h.engine.playTrack(tr('salva'));
    expect(h.engine.getSnapshot()).toMatchObject({ status: 'playing', source: { kind: 'offline' } });
    expect(h.call).not.toHaveBeenCalled();
  });

  it('toca pela fonte com o endereço local', async () => {
    const h = setup();
    await h.engine.playTrack(tr('online'));
    expect(h.engine.getSnapshot()).toMatchObject({ status: 'playing', source: { kind: 'direct' } });
    expect(h.primary().src).toBe('sonary-media://stream/online');
  });

  it('sem fonte: avisa e não pula a fila', async () => {
    const h = setup(async () => ({ ok: false, code: 'NO_SOURCE', message: 'Conecte uma fonte de músicas para buscar e ouvir online.' }));
    h.engine.addTracksToQueue([tr('um'), tr('dois')]);
    await h.engine.skipToIndex(0);
    expect(h.engine.getSnapshot()).toMatchObject({ status: 'error', activeIndex: 0 });
    expect(h.notices).toEqual(['Conecte uma fonte de músicas para buscar e ouvir online.']);
  });

  it('faixa indisponível pula para a próxima', async () => {
    const h = setup(async (id) => (id === 'ruim' ? { ok: false, code: 'PROVIDER', message: 'x' } : ok(id)));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    h.engine.addTracksToQueue([tr('ruim'), tr('boa')]);
    await h.engine.skipToIndex(0);
    expect(h.notices).toContain('Faixa indisponível');
    await vi.advanceTimersByTimeAsync(1600);
    expect(h.engine.getActiveTrack()?.id).toBe('boa');
  });

  it('fonte fora do ar: para depois de 3 faixas em vez de varrer a fila', async () => {
    const h = setup(async () => ({ ok: false, code: 'PROVIDER', message: 'x' }));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    h.engine.addTracksToQueue(['a', 'b', 'c', 'd', 'e'].map(tr));
    await h.engine.skipToIndex(0);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.engine.getSnapshot()).toMatchObject({ status: 'error', activeIndex: 2 });
  });

  it('queda no meio: pede endereço novo e volta à mesma posição', async () => {
    const h = setup();
    await h.engine.playTrack(tr('queda'));
    const el = h.primary();
    el.currentTime = 90;
    el.error = { code: 2, message: 'rede' };
    el.dispatchEvent(new Event('error'));
    await flush();
    expect(h.call.mock.calls.filter((c) => c[0] === 'queda').at(-1)).toEqual(['queda', true]);
    expect(h.engine.getSnapshot()).toMatchObject({ status: 'playing', activeIndex: 0 });
    expect(h.primary().src).toMatch(/\?r=\d+$/);
    expect(h.primary().currentTime).toBe(90);
  });

  it('trocar de música rápido não espera a anterior', async () => {
    const h = setup((id) => (id === 'lenta' ? new Promise(() => {}) : Promise.resolve(ok(id))));
    void h.engine.playTrack(tr('lenta'));
    await flush();
    await h.engine.playTrack(tr('rapida'));
    expect(h.engine.getSnapshot().status).toBe('playing');
    expect(h.engine.getActiveTrack()?.id).toBe('rapida');
  });
});
