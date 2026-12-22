import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidMediaResponseError, MediaProviderUnavailableError } from '@/media-provider/contracts';
import { createIdbBlobBackend } from '@/services/storage/idbBlobBackend';
import { getAudioBlob, getArtworkBlob, hasTrack, isRegisteredButMissing, resolveLocalUri, setMediaBackendForTests, extForMime } from '@/services/storage/mediaStore';
import { fromLocalUri, isLocalUri, splitPath, toLocalUri, isQuotaExceeded } from '@/services/storage/types';
import { saveDownloadedTrack } from '@/services/db/downloadedTracks';
import { exportTrackToDevice, exportFileName } from '@/services/downloads/exportToDevice';
import { buildBackup } from '@/services/backup/exportBackup';
import { createPlaylist } from '@/services/db/playlists';
import { savePlaylistCover } from '@/services/storage/covers';
import { importBackup } from '@/services/backup/importBackup';
import { getDb } from '@/services/db/db';
import { createFetchRouter, json, type FetchRouter } from '../mocks/fetchRouter';

let router: FetchRouter | undefined;
afterEach(() => router?.restore());

const rec = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `T ${id}`,
  artist: 'A',
  duration: 10,
  thumbnailUrl: '',
  localUri: toLocalUri(`tracks/${id}.webm`),
  mimeType: 'audio/webm',
  fileSizeBytes: 20000,
  storageBackend: 'idb' as const,
  downloadedAt: 1,
  ...extra,
});

describe('contracts: erros com Symbol.hasInstance (aliases)', () => {
  it('reconhece por nome e por protótipo', () => {
    const e = new MediaProviderUnavailableError({ a: 'x', b: 'y' });
    expect(e.message).toContain('[a]: x');
    expect({ name: 'AllInstancesFailedError' } instanceof MediaProviderUnavailableError).toBe(true);
    expect((null as any) instanceof MediaProviderUnavailableError).toBe(false);
    expect({ name: 'InvalidApiResponseError' } instanceof InvalidMediaResponseError).toBe(true);
    expect(('x' as any) instanceof InvalidMediaResponseError).toBe(false);
    expect(new InvalidMediaResponseError('m').message).toContain('m');
  });
});

describe('storage types/helpers', () => {
  it('splitPath rejeita caminhos inválidos; local uri; quota', () => {
    expect(() => splitPath('x')).toThrow();
    expect(() => splitPath('etc/passwd')).toThrow();
    expect(() => splitPath('tracks/../x')).toThrow();
    expect(fromLocalUri('https://x')).toBeNull();
    expect(isLocalUri(null)).toBe(false);
    expect(isQuotaExceeded({ code: 22 })).toBe(true);
    expect(isQuotaExceeded(null)).toBe(false);
    expect(extForMime('audio/webm; codecs=opus')).toBe('webm');
    expect(extForMime('audio/mp4')).toBe('m4a');
  });
});

describe('idb backend + mediaStore', () => {
  it('writeBlob/list/remove/promote do banco; P1 e artwork; registro ausente', async () => {
    const b = createIdbBlobBackend();
    setMediaBackendForTests(b);
    await b.writeBlob('tracks/x1.part', new Blob([new Uint8Array(20000)]));
    await b.promote('tracks/x1.part', 'tracks/x1.webm');
    expect(await b.list('tracks')).toEqual(['x1.webm']);
    expect((await b.readHead('tracks/x1.webm', 4))?.length).toBe(4);
    await expect(b.promote('tracks/nope.part', 'tracks/nope.webm')).rejects.toThrow();
    await b.writeBlob('thumbnails/x1.jpg', new Blob(['img'], { type: 'image/jpeg' }));
    await saveDownloadedTrack(rec('x1', { localArtworkUri: toLocalUri('thumbnails/x1.jpg') }));
    expect(await hasTrack('x1')).toBe(true);
    expect((await getAudioBlob('x1'))?.blob.size).toBe(20000);
    expect((await getArtworkBlob('x1'))?.size).toBe(3);
    expect(await isRegisteredButMissing('x1')).toBe(false);
    await saveDownloadedTrack(rec('ghost'));
    expect(await isRegisteredButMissing('ghost')).toBe(true);
    expect(await getAudioBlob('ghost')).toBeNull();
    expect(await resolveLocalUri('https://nao-local')).toBeNull();
    await b.remove('tracks/x1.webm');
    expect(await b.stat('tracks/x1.webm')).toBeNull();
    expect(await b.readHead('tracks/x1.webm', 4)).toBeNull();
  });
});

describe('exportToDevice — fonte offline', () => {
  it('usa o blob local e revoga o URL depois', async () => {
    const b = createIdbBlobBackend();
    setMediaBackendForTests(b);
    await b.writeBlob('tracks/off01.webm', new Blob([new Uint8Array(20000)], { type: 'audio/webm' }));
    await saveDownloadedTrack(rec('off01'));
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const trigger = vi.fn();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const res = await exportTrackToDevice({ id: 'off01', title: 'Song', artist: 'Band', duration: 1, formattedDuration: '', thumbnailUrl: '' }, { trigger });
    expect(res).toEqual({ fileName: 'Band - Song.webm', source: 'offline' });
    expect(trigger).toHaveBeenCalled();
    vi.advanceTimersByTime(10_001);
    expect(revoke).toHaveBeenCalled();
    expect(exportFileName({ title: '', artist: '' }, 'audio/mp4')).toMatch(/.m4a$/);
    vi.useRealTimers();
  });
});

describe('backup com capa personalizada', () => {
  it('inclui coverDataUrl, reimporta gravando a capa e respeita includeCovers=false', async () => {
    const b = createIdbBlobBackend();
    setMediaBackendForTests(b);
    const pl = await createPlaylist('Com capa');
    await savePlaylistCover(pl.id, new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], { type: 'image/jpeg' }), 5);
    const withCover = await buildBackup();
    const p = withCover.playlists.find((x) => x.id === pl.id)!;
    expect(p.coverDataUrl).toMatch(/^data:image\/jpeg;base64,/);
    const without = await buildBackup({ includeCovers: false });
    expect(without.playlists.find((x) => x.id === pl.id)!.coverDataUrl).toBeNull();
    await importBackup(withCover, { mode: 'replace', now: 99 });
    const row = await getDb().playlists.get(pl.id);
    expect(row?.thumbnailUrl).toMatch(/^sonary-local:playlist_covers\//);
  });
});
