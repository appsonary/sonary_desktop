import { afterEach, describe, expect, it, vi } from 'vitest';
import { installOpfsMock, removeOpfs } from '../../mocks/opfs';
import { installStorageManagerMock } from '../../mocks/storageManager';
import { getMediaBackend, getAudioBlob, setMediaBackendForTests, paths, commitDownloadedTrack } from '@/services/storage/mediaStore';
import { createOpfsBackend } from '@/services/storage/opfsBackend';
import { createIdbBlobBackend } from '@/services/storage/idbBlobBackend';
import * as registry from '@/services/storage/objectUrlRegistry';
import { ensureFree, ensurePersistence, estimate, MIN_FREE_DISK_BYTES } from '@/services/storage/quota';
import { StorageQuotaError, isQuotaExceeded, toLocalUri } from '@/services/storage/types';
import { syncAndCleanStorage } from '@/services/storage/cleanup';
import { deletePlaylistCover, savePlaylistCover } from '@/services/storage/covers';
import { createPlaylist, getPlaylistById } from '@/services/db/playlists';
import { getDb } from '@/services/db/db';
import { saveDownloadedTrack } from '@/services/db/downloadedTracks';
import { upsertPersistedDownloadQueueItem } from '@/services/db/downloadQueueRepo';

const bytes = (n: number) => new Uint8Array(n).fill(7);
const streamOf = (...chunks: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(ch);
      c.close();
    },
  });
const noop = { signal: new AbortController().signal, onBytes: () => {} };

afterEach(() => removeOpfs());

describe('seleção de backend', () => {
  it('OPFS com createWritable e probe ok → opfs', async () => {
    installOpfsMock();
    setMediaBackendForTests(null);
    expect((await getMediaBackend()).kind).toBe('opfs');
  });

  it('probe falhando → idb', async () => {
    installOpfsMock({ failProbe: true });
    setMediaBackendForTests(null);
    expect((await getMediaBackend()).kind).toBe('idb');
  });

  it('sem OPFS → idb', async () => {
    removeOpfs();
    setMediaBackendForTests(null);
    expect((await getMediaBackend()).kind).toBe('idb');
  });
});

describe('opfsBackend', () => {
  it('writeStream + promote (move) + list + stat + remove', async () => {
    const fs = installOpfsMock();
    const b = createOpfsBackend();
    let counted = 0;
    const res = await b.writeStream('tracks/abc.part', streamOf(bytes(100), bytes(50)), { ...noop, onBytes: (n) => (counted += n) });
    expect(res.size).toBe(150);
    expect(counted).toBe(150);
    await b.promote('tracks/abc.part', 'tracks/abc.m4a');
    expect(fs.files('tracks')).toEqual(['abc.m4a']);
    expect(await b.stat('tracks/abc.m4a')).toEqual({ size: 150 });
    expect(await b.list('tracks')).toEqual(['abc.m4a']);
    await b.remove('tracks/abc.m4a');
    expect(await b.stat('tracks/abc.m4a')).toBeNull();
  });

  it('promote por cópia quando move não existe', async () => {
    const fs = installOpfsMock({ noMove: true });
    const b = createOpfsBackend();
    await b.writeStream('tracks/x.part', streamOf(bytes(10)), noop);
    await b.promote('tracks/x.part', 'tracks/x.webm');
    expect(fs.files('tracks')).toEqual(['x.webm']);
  });

  it('QuotaExceededError é propagado e o arquivo não é criado', async () => {
    const fs = installOpfsMock({ quotaBytes: 50 });
    const b = createOpfsBackend();
    await expect(b.writeStream('tracks/q.part', streamOf(bytes(40), bytes(40)), noop)).rejects.toSatisfy(isQuotaExceeded);
    expect(fs.size('tracks/q.part')).toBe(0);
  });
});

describe('idbBlobBackend', () => {
  it('encena em memória e grava blob + registro na mesma transação', async () => {
    const b = createIdbBlobBackend();
    await b.writeStream('tracks/id1.part', streamOf(bytes(20000)), noop);
    await b.promote('tracks/id1.part', 'tracks/id1.m4a');
    expect(await getDb().media_blobs.count()).toBe(0);
    expect(await b.stat('tracks/id1.m4a')).toEqual({ size: 20000 });
    await b.commitTrack(
      {
        id: 'id1', title: 'T', artist: 'A', duration: 1, thumbnailUrl: '', localUri: toLocalUri('tracks/id1.m4a'),
        mimeType: 'audio/mp4', fileSizeBytes: 20000, storageBackend: 'idb', downloadedAt: 1,
      },
      ['tracks/id1.m4a']
    );
    expect(await getDb().media_blobs.count()).toBe(1);
    expect(await getDb().downloaded_tracks.count()).toBe(1);
    expect(b.stagedCount()).toBe(0);
  });

  it('getAudioBlob (P1) lê o blob do backend do registro', async () => {
    const b = createIdbBlobBackend();
    setMediaBackendForTests(b);
    await b.writeStream('tracks/id2.part', streamOf(bytes(20000)), noop);
    await b.promote('tracks/id2.part', 'tracks/id2.m4a');
    await commitDownloadedTrack(
      {
        id: 'id2', title: 'T', artist: 'A', duration: 1, thumbnailUrl: '', localUri: toLocalUri('tracks/id2.m4a'),
        mimeType: 'audio/mp4', fileSizeBytes: 20000, storageBackend: 'idb', downloadedAt: 1,
      },
      ['tracks/id2.m4a']
    );
    const res = await getAudioBlob('id2');
    expect(res?.blob.size).toBe(20000);
    expect(await getAudioBlob('nope')).toBeNull();
  });
});

describe('quota (EC-4)', () => {
  it('estimate e ensureFree', async () => {
    installStorageManagerMock({ usage: 100, quota: MIN_FREE_DISK_BYTES + 1000 });
    expect((await estimate()).free).toBe(MIN_FREE_DISK_BYTES + 900);
    await expect(ensureFree(5000)).rejects.toBeInstanceOf(StorageQuotaError);
    await expect(ensureFree(5000)).rejects.toThrow(/Espaço em disco insuficiente \(25 MB livres\)/);
    await expect(ensureFree(0)).resolves.toBeUndefined();
  });

  it('ensurePersistence pede persist e não repete em < 7 dias se negado', async () => {
    const { storage } = installStorageManagerMock({ persisted: false, persistResult: false });
    expect(await ensurePersistence(1000)).toEqual({ requestedAt: 1000, granted: false });
    expect(await ensurePersistence(2000)).toEqual({ requestedAt: 1000, granted: false });
    expect(storage.persist).toHaveBeenCalledTimes(1);
    await ensurePersistence(1000 + 8 * 24 * 3600 * 1000);
    expect(storage.persist).toHaveBeenCalledTimes(2);
  });
});

describe('objectUrlRegistry (EC-5)', () => {
  it('acquire ×3 + release ×3 ⇒ exatamente 1 revokeObjectURL', async () => {
    vi.useFakeTimers();
    const create = vi.spyOn(URL, 'createObjectURL');
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const factory = vi.fn(async () => new Blob(['x']));
    const [u1, u2, u3] = await Promise.all([1, 2, 3].map(() => registry.acquire('audio:k', factory)));
    expect(u1).toBe(u2);
    expect(u2).toBe(u3);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
    registry.release('audio:k');
    registry.release('audio:k');
    registry.release('audio:k');
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(registry.peek('audio:k')).toBeNull();
  });

  it('readquirir antes do revoke cancela a revogação; revokeAll por prefixo', async () => {
    vi.useFakeTimers();
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const a = await registry.acquire('cover:a', () => new Blob(['a']));
    registry.release('cover:a');
    const again = await registry.acquire('cover:a', () => new Blob(['a']));
    vi.runAllTimers();
    expect(again).toBe(a);
    expect(revoke).not.toHaveBeenCalled();
    await registry.acquire('audio:z', () => new Blob(['z']));
    registry.revokeAll('audio:');
    expect(registry.peek('audio:z')).toBeNull();
    expect(registry.peek('cover:a')).toBe(a);
    registry.revokeAll();
  });

  it('teto LRU de 200 URLs vivas para entradas ociosas', async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 250; i++) {
      await registry.acquire(`thumb:${i}`, () => new Blob([String(i)]));
      if (i < 240) registry.release(`thumb:${i}`);
    }
    expect(registry.liveCount()).toBeLessThanOrEqual(registry.MAX_LIVE_OBJECT_URLS);
    registry.revokeAll();
  });
});

describe('capas e limpeza', () => {
  it('savePlaylistCover substitui a anterior; deletePlaylistCover remove', async () => {
    const fs = installOpfsMock();
    setMediaBackendForTests(createOpfsBackend());
    const pl = await createPlaylist('Capa');
    await savePlaylistCover(pl.id, new Blob([bytes(500)], { type: 'image/jpeg' }), 1);
    const uri = await savePlaylistCover(pl.id, new Blob([bytes(600)], { type: 'image/jpeg' }), 2);
    expect(fs.files('playlist_covers')).toEqual([`${paths.safeId(pl.id)}_2.jpg`]);
    expect((await getPlaylistById(pl.id))!.thumbnailUrl).toBe(uri);
    await deletePlaylistCover(pl.id);
    expect(fs.files('playlist_covers')).toEqual([]);
    expect((await getPlaylistById(pl.id))!.hasCustomCover).toBe(false);
  });

  it('syncAndCleanStorage remove .part órfão e preserva .part de item downloading', async () => {
    const fs = installOpfsMock();
    setMediaBackendForTests(createOpfsBackend());
    fs.put('tracks/orphan.part', bytes(100));
    fs.put('tracks/active.part', bytes(100));
    fs.put('tracks/valid.m4a', bytes(20000));
    fs.put('tracks/stray.m4a', bytes(20000));
    fs.put('tracks/tiny.m4a', bytes(10));
    fs.put('thumbnails/orphan.part.jpg', bytes(100));
    fs.put('playlist_covers/pl_old_1.jpg', bytes(100));
    await upsertPersistedDownloadQueueItem({ trackId: 'active', title: 'A', artist: 'B', duration: 1, status: 'downloading' });
    const rec = (id: string) => ({
      id, title: id, artist: 'x', duration: 1, thumbnailUrl: '', localUri: toLocalUri(`tracks/${id}.m4a`),
      mimeType: 'audio/mp4', fileSizeBytes: 1, storageBackend: 'opfs' as const, downloadedAt: 1,
    });
    await saveDownloadedTrack(rec('valid'));
    await saveDownloadedTrack(rec('tiny'));
    await saveDownloadedTrack(rec('ghost'));
    const report = await syncAndCleanStorage();
    expect(report.removedRecords.sort()).toEqual(['ghost', 'tiny']);
    expect(fs.files('tracks').sort()).toEqual(['active.part', 'valid.m4a']);
    expect(fs.files('thumbnails')).toEqual([]);
    expect(fs.files('playlist_covers')).toEqual([]);
  });
});
