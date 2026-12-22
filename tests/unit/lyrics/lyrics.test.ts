import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearLyricsCache, getTrackLyrics, parseLrc } from '@/services/lyrics';
import { createFetchRouter, json, type FetchRouter } from '../../mocks/fetchRouter';

let router: FetchRouter | undefined;
beforeEach(() => clearLyricsCache());
afterEach(() => router?.restore());

describe('parseLrc', () => {
  it('timestamps múltiplos por linha, ms com 2 e 3 dígitos e ordenação', () => {
    const lines = parseLrc('[00:12.250] Segundo\n[00:05.50][01:00.50] Refrão\n\n[00:01] Abertura\n[00:02.00]\nsem tempo');
    expect(lines).toEqual([
      { time: 1, text: 'Abertura' },
      { time: 5.5, text: 'Refrão' },
      { time: 12.25, text: 'Segundo' },
      { time: 60.5, text: 'Refrão' },
    ]);
    expect(parseLrc('')).toEqual([]);
  });
});

describe('getTrackLyrics (porta LRA-001)', () => {
  it('L1 + L2, plain sem timestamps falsos, 404 → none, e só Accept no header', async () => {
    router = createFetchRouter()
      .on('lrclib.net/api/get', json({ syncedLyrics: '[00:05.50] First real verse\n[00:12.25] Second real verse', plainLyrics: 'First real verse\nSecond real verse' }))
      .install();
    const r1 = await getTrackLyrics('track_sync_1', 'Test Song', 'Test Artist', 180);
    expect(r1).toMatchObject({ type: 'synced', provider: 'lrclib' });
    expect(r1.lines.map((l) => l.time)).toEqual([5.5, 12.25]);
    expect(router.calls).toHaveLength(1);
    const url = new URL(router.calls[0].url);
    expect(url.searchParams.get('track_name')).toBe('Test Song');
    expect(url.searchParams.get('artist_name')).toBe('Test Artist');
    expect(url.searchParams.get('duration')).toBe('180');
    expect(Object.keys(router.calls[0].init?.headers as object)).toEqual(['Accept']);

    await getTrackLyrics('track_sync_1', 'Test Song', 'Test Artist', 180);
    expect(router.calls).toHaveLength(1);
    clearLyricsCache();
    const r3 = await getTrackLyrics('track_sync_1', 'Test Song', 'Test Artist', 180);
    expect(r3.lines[0].text).toBe('First real verse');
    expect(router.calls).toHaveLength(1);

    router.restore();
    router = createFetchRouter().on('lrclib.net', json({ plainLyrics: 'Un-synced line one\nUn-synced line two' })).install();
    const plain = await getTrackLyrics('track_plain_1', 'Plain Song', 'Artist', 200);
    expect(plain.type).toBe('plain');
    expect(plain.lines.every((l) => l.time === 0)).toBe(true);

    router.restore();
    router = createFetchRouter().on('lrclib.net', { status: 404 }).install();
    const none = await getTrackLyrics('track_none_1', 'Unknown', 'Nobody', 120);
    expect(none).toMatchObject({ type: 'none', lines: [] });
  });

  it('normaliza título/artista como o app (sufixos e feat.)', async () => {
    router = createFetchRouter().on('lrclib.net', json({})).install();
    await getTrackLyrics('t1', 'Artist A feat. B - Song (Official Video)', 'ArtistVEVO');
    const url = new URL(router.calls[0].url);
    expect(url.searchParams.get('track_name')).toBe('Song');
    expect(url.searchParams.get('artist_name')).toBe('Artist A');
  });
});
