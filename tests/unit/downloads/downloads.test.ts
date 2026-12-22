import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installOpfsMock, removeOpfs } from '../../mocks/opfs';
import { installStorageManagerMock } from '../../mocks/storageManager';
import { installWebLocksMock } from '../../mocks/webLocks';
import { FakeBroadcastChannel } from '../../mocks/mediaSession';
import { byteStream, createFetchRouter, json, M4A_SIGNATURE, WEBM_SIGNATURE, type FetchRouter } from '../../mocks/fetchRouter';
import { createOpfsBackend } from '@/services/storage/opfsBackend';
import { setMediaBackendForTests } from '@/services/storage/mediaStore';
import { downloadTrackFile, DownloadCancelledError, sniffAudioSignature } from '@/services/downloads/downloadPipeline';
import { DownloadQueueController } from '@/services/downloads/downloadQueue';
import { createStreamResolver } from '@/services/stream/streamResolver';
import { getDb } from '@/services/db/db';
import { getDownloadedTrackById } from '@/services/db/downloadedTracks';
import { exportFileName, exportTrackToDevice, ExportUnavailableError } from '@/services/downloads/exportToDevice';
import { StorageQuotaError } from '@/services/storage/types';

const MEDIA = 'https://inv1.test/latest_version?id=';
const track = (id: string) => ({ id, title: `Song ${id}`, artist: 'Band', duration: 200, formattedDuration: '3:20', thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` });
const src = (id: string) => ({ url: `${MEDIA}${id}&itag=140&local=true`, mimeType: 'audio/mp4' });

let router: FetchRouter | undefined;
let fs: ReturnType<typeof installOpfsMock>;
let originalBC: unknown;
beforeEach(() => {
  fs = installOpfsMock();
  setMediaBackendForTests(createOpfsBackend());
  installStorageManagerMock();
  originalBC = (globalThis as any).BroadcastChannel;
  FakeBroadcastChannel.reset();
  (globalThis as any).BroadcastChannel = FakeBroadcastChannel;
});
afterEach(() => {
  router?.restore();
  router = undefined;
  removeOpfs();
  (globalThis as any).BroadcastChannel = originalBC;
});

describe('downloadPipeline (§6.5)', () => {
  const signal = () => new AbortController().signal;

  it('baixa, valida assinatura, promove e grava a linha por último', async () => {
    router = createFetchRouter()
      .on(MEDIA, () => byteStream(300_000, { prefix: M4A_SIGNATURE }))
      .on('i.ytimg.com', () => byteStream(5000, { contentType: 'image/jpeg' }))
      .install();
    const progress: number[] = [];
    const rec = await downloadTrackFile(track('okTrack0001'), src('okTrack0001'), { signal: signal(), onProgress: (p) => progress.push(p) });
    expect(rec).toMatchObject({ localUri: 'sonary-local:tracks/okTrack0001.m4a', localArtworkUri: 'sonary-local:thumbnails/okTrack0001.jpg', fileSizeBytes: 300_000, storageBackend: 'opfs' });
    expect(fs.files('tracks')).toEqual(['okTrack0001.m4a']);
    expect(progress.at(-1)).toBe(1);
    expect((await getDownloadedTrackById('okTrack0001'))?.id).toBe('okTrack0001');
  });

  it('Content-Length 1000000 e corpo truncado em 900000 → "Download incompleto…" e nenhum .part', async () => {
    router = createFetchRouter().on(MEDIA, () => byteStream(900_000, { contentLength: 1_000_000, prefix: M4A_SIGNATURE })).install();
    await expect(downloadTrackFile(track('truncated01'), src('truncated01'), { signal: signal() })).rejects.toThrow(
      'Download incompleto (900000 de 1000000 bytes recebidos).'
    );
    expect(fs.files('tracks')).toEqual([]);
    expect(await getDb().downloaded_tracks.count()).toBe(0);
  });

  it('corpo < 10240 bytes → "Arquivo baixado inválido ou vazio…"', async () => {
    router = createFetchRouter().on(MEDIA, () => byteStream(500, { prefix: M4A_SIGNATURE })).install();
    await expect(downloadTrackFile(track('tinyTrack01'), src('tinyTrack01'), { signal: signal() })).rejects.toThrow(
      'Arquivo baixado inválido ou vazio (500 bytes).'
    );
  });

  it('HTTP 403 → mensagem de direitos/geolocalização', async () => {
    router = createFetchRouter().on(MEDIA, { status: 403, body: 'x' }).install();
    await expect(downloadTrackFile(track('forbidden01'), src('forbidden01'), { signal: signal() })).rejects.toThrow(
      'Servidor de mídia rejeitou a transmissão com HTTP 403 (restrição de direitos autorais ou geolocalização).'
    );
  });

  it('rede caída; conteúdo não-áudio é rejeitado; webm detectado', async () => {
    router = createFetchRouter().on(MEDIA, { error: 'network' }).install();
    await expect(downloadTrackFile(track('noCors00001'), src('noCors00001'), { signal: signal() })).rejects.toThrow('Não foi possível acessar a música agora.');
    router.restore();
    router = createFetchRouter().on(MEDIA, () => byteStream(50_000)).install();
    await expect(downloadTrackFile(track('notAudio001'), src('notAudio001'), { signal: signal() })).rejects.toThrow('Conteúdo recebido não é áudio.');
    router.restore();
    router = createFetchRouter().on(MEDIA, () => byteStream(50_000, { prefix: WEBM_SIGNATURE })).on('i.ytimg', { status: 404 }).install();
    const rec = await downloadTrackFile(track('webmTrack01'), src('webmTrack01'), { signal: signal() });
    expect(rec.localUri).toBe('sonary-local:tracks/webmTrack01.webm');
    expect(rec.localArtworkUri).toBeUndefined();
    expect(sniffAudioSignature(M4A_SIGNATURE)).toBe('m4a');
  });

  it('cota insuficiente e cancelamento', async () => {
    installStorageManagerMock({ usage: 0, quota: 20 * 1024 * 1024 });
    router = createFetchRouter().on(MEDIA, () => byteStream(50_000, { prefix: M4A_SIGNATURE })).install();
    await expect(downloadTrackFile(track('quotaTrack1'), src('quotaTrack1'), { signal: signal() })).rejects.toBeInstanceOf(StorageQuotaError);
    installStorageManagerMock();
    const c = new AbortController();
    c.abort();
    await expect(downloadTrackFile(track('cancelled01'), src('cancelled01'), { signal: c.signal })).rejects.toBeInstanceOf(DownloadCancelledError);
  });
});

describe('DownloadQueueController (§6.6)', () => {
  let resolveOk = true;
  beforeEach(() => void (resolveOk = true));
  const mkResolver = () =>
    createStreamResolver(async (id, fresh) =>
      resolveOk
        ? { ok: true, value: { url: `https://media.test/${fresh ? 'novo' : 'antigo'}/latest_version?id=${id}`, mimeType: 'audio/mp4', bitrate: 130000, expiresAt: Date.now() + 60_000 } }
        : { ok: false, code: 'PROVIDER', message: 'fora do ar' }
    );
  const waitFor = async (fn: () => Promise<boolean> | boolean, ms = 3000) => {
    const start = Date.now();
    while (!(await fn())) {
      if (Date.now() - start > ms) throw new Error('timeout');
      await new Promise((r) => setTimeout(r, 10));
    }
  };

  it('enqueue sequencial (started/queued/already_queued), processa e conclui', async () => {
    installWebLocksMock();
    router = createFetchRouter()
      .on('/latest_version', () => byteStream(60_000, { prefix: M4A_SIGNATURE }))
      .on('i.ytimg.com', { status: 404 })
      .install();
    const completed = vi.fn();
    const q = new DownloadQueueController({ resolver: mkResolver, tabId: 'A', onCompleted: completed });
    await q.hydrateDownloadQueue();
    expect(await q.enqueueDownload(track('queueTrack1'))).toBe('started');
    expect(['queued', 'already_queued']).toContain(await q.enqueueDownload(track('queueTrack2')));
    expect(await q.enqueueDownload(track('queueTrack2'))).toBe('already_queued');
    await waitFor(async () => (await getDb().downloaded_tracks.count()) === 2);
    await waitFor(() => completed.mock.calls.length === 2);
    const rows = await getDb().download_queue.toArray();
    expect(rows.every((r) => r.status === 'completed')).toBe(true);
    await q.clearFinishedDownloads();
    expect(await getDb().download_queue.count()).toBe(0);
    q.dispose();
  });

  it('primeira falha → 1 retentativa com endereço novo; erro final vira status error e retry funciona', async () => {
    installWebLocksMock();
    let mediaCalls = 0;
    router = createFetchRouter()
      .on('/antigo/', () => {
        mediaCalls += 1;
        return { status: 403 };
      })
      .on('/novo/', () => {
        mediaCalls += 1;
        return byteStream(60_000, { prefix: M4A_SIGNATURE });
      })
      .on('i.ytimg.com', { status: 404 })
      .install();
    const q = new DownloadQueueController({ resolver: mkResolver, tabId: 'A' });
    await q.hydrateDownloadQueue();
    await q.enqueueDownload(track('retryTrack1'));
    await waitFor(async () => (await getDb().downloaded_tracks.count()) === 1);
    expect(mediaCalls).toBe(2);

    resolveOk = false;
    const failed = vi.fn();
    const q2 = new DownloadQueueController({ resolver: mkResolver, tabId: 'B', onFailed: failed });
    await q2.hydrateDownloadQueue();
    await q2.enqueueDownload(track('failTrack01'));
    await waitFor(async () => (await getDb().download_queue.get('failTrack01'))?.status === 'error');
    expect(failed).toHaveBeenCalled();
    expect(await q2.retryDownload('failTrack01')).toBe(true);
    expect(await q2.retryDownload('retryTrack1')).toBe(false);
    q.dispose();
    q2.dispose();
  });

  it('duas "abas": só uma processa; cancelar na não-líder aborta o download ativo', async () => {
    installWebLocksMock();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const downloadA = vi.fn(async (_t: any, _s: any, o: { signal: AbortSignal }) => {
      await new Promise<void>((resolve, reject) => {
        o.signal.addEventListener('abort', () => reject(new DownloadCancelledError('x')));
        void gate.then(resolve);
      });
      return {} as any;
    });
    const downloadB = vi.fn(async () => ({}) as any);
    router = createFetchRouter().install();
    const a = new DownloadQueueController({ resolver: mkResolver, tabId: 'A', download: downloadA as any });
    const b = new DownloadQueueController({ resolver: mkResolver, tabId: 'B', download: downloadB as any });
    await a.hydrateDownloadQueue();
    await b.hydrateDownloadQueue();
    await a.enqueueDownload(track('activeDl001'));
    await waitFor(() => downloadA.mock.calls.length === 1);
    expect(a.isLeader()).toBe(true);
    expect(b.isLeader()).toBe(false);
    expect(downloadB).not.toHaveBeenCalled();
    await b.cancelDownload('activeDl001');
    await waitFor(async () => (await getDb().download_queue.get('activeDl001')) === undefined);
    release();
    await new Promise((r) => setTimeout(r, 30));
    expect(await getDb().downloaded_tracks.count()).toBe(0);
    a.dispose();
    b.dispose();
  });

  it('enqueuePlaylistDownload conta enfileiradas e já na fila', async () => {
    installWebLocksMock();
    const q = new DownloadQueueController({ resolver: mkResolver, tabId: 'A', download: (async () => new Promise(() => {})) as any });
    router = createFetchRouter().install();
    await q.hydrateDownloadQueue();
    await q.enqueueDownload(track('plTrack0001'));
    const res = await q.enqueuePlaylistDownload([track('plTrack0001'), track('plTrack0002'), track('plTrack0003')]);
    expect(res).toEqual({ enqueuedCount: 2, alreadyQueuedCount: 1, hadActiveBefore: true });
    await q.cancelAllDownloads();
    expect(await getDb().download_queue.count()).toBe(0);
    q.dispose();
  });
});

describe('exportToDevice (§6.10)', () => {
  it('nome sanitizado e fonte fora do ar → indisponível', async () => {
    expect(exportFileName({ artist: 'AC/DC', title: 'Back: In Black?' }, 'audio/mp4')).toBe('AC_DC - Back_ In Black_.m4a');
    router = createFetchRouter()
      .on('/latest_version', { error: 'network' })
      .install();
    const resolver = createStreamResolver(async () => ({ ok: true, value: { url: 'https://media.test/latest_version', mimeType: 'audio/mp4', bitrate: 0, expiresAt: Date.now() + 60_000 } }));
    await expect(exportTrackToDevice(track('exportTrk01'), { resolver, trigger: () => {} })).rejects.toBeInstanceOf(ExportUnavailableError);
  });
});
