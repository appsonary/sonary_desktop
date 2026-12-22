import { describe, expect, it, vi } from 'vitest';
import { FAVORITES_PLAYLIST_ID, getDb, SCHEMA_V1 } from '@/services/db/db';
import {
  addTrackToPlaylist,
  createPlaylist,
  deletePlaylist,
  getPlaylistById,
  getPlaylists,
  isTrackInPlaylist,
  removeTrackFromPlaylist,
  reorderPlaylistTracks,
  updatePlaylist,
} from '@/services/db/playlists';
import { getFavoriteTrackIds, getFavoriteTracks, isFavorite, toggleFavorite } from '@/services/db/favorites';
import {
  deleteDownloadedTrack,
  getDownloadedTrackById,
  getDownloadedTrackIds,
  getDownloadedTracks,
  isDownloaded,
  saveDownloadedTrack,
} from '@/services/db/downloadedTracks';
import { clearPlaybackHistory, getPlaybackHistory, MAX_PLAYBACK_HISTORY, recordPlaybackHistory } from '@/services/db/history';
import { getPlaybackSession, savePlaybackSession } from '@/services/db/session';
import { clearSearchHistory, getSearchHistory, recordSearchHistory, removeSearchHistoryItem } from '@/services/db/searchHistory';
import { DEFAULT_LYRICS_TTL_MS, getCachedLyrics, saveCachedLyrics } from '@/services/db/lyricsCache';
import { dbReadStats, invalidateDatabaseCaches } from '@/services/db/l1Cache';
import {
  clearPersistedFinishedDownloads,
  getPersistedDownloadQueue,
  resetInterruptedDownloadsToPending,
  updatePersistedDownloadQueueState,
  upsertPersistedDownloadQueueBatch,
} from '@/services/db/downloadQueueRepo';

const t = (id: string, extra: Partial<{ title: string; duration: number; thumbnailUrl: string }> = {}) => ({
  id,
  title: extra.title ?? `Title ${id}`,
  artist: 'Artist',
  duration: extra.duration ?? 180,
  thumbnailUrl: extra.thumbnailUrl ?? `https://example.com/${id}.jpg`,
});

describe('Database (porta de services_database.test.js)', () => {
  it('cria os 7 stores + media_blobs e a playlist de sistema', async () => {
    const db = getDb();
    await db.open();
    expect(db.tables.map((x) => x.name).sort()).toEqual(Object.keys(SCHEMA_V1).sort());
    const playlists = await getPlaylists();
    expect(playlists).toHaveLength(1);
    expect(playlists[0]).toMatchObject({ id: FAVORITES_PLAYLIST_ID, name: 'Músicas Curtidas', isSystem: true });
  });

  it('favorites é recriada no ready se removida (idempotente)', async () => {
    const db = getDb();
    await db.open();
    await db.playlists.delete(FAVORITES_PLAYLIST_ID);
    db.close();
    await db.open();
    expect(await db.playlists.get(FAVORITES_PLAYLIST_ID)).toBeTruthy();
  });

  it('createPlaylist e getPlaylists (favorites primeiro, nome vazio → Minha Playlist)', async () => {
    const pl = await createPlaylist('Treino Pesado', 'Músicas para malhar');
    expect(pl.id).toMatch(/^pl_\d+_[a-z0-9]+$/);
    expect(pl).toMatchObject({ name: 'Treino Pesado', description: 'Músicas para malhar', isSystem: false });
    const empty = await createPlaylist('   ');
    expect(empty.name).toBe('Minha Playlist');
    const list = await getPlaylists();
    expect(list[0].id).toBe(FAVORITES_PLAYLIST_ID);
    expect(list.map((p) => p.name)).toContain('Treino Pesado');
  });

  it('ordenação isSystem DESC, updatedAt DESC', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1000);
    const a = await createPlaylist('A');
    vi.setSystemTime(2000);
    const b = await createPlaylist('B');
    vi.setSystemTime(3000);
    await addTrackToPlaylist(a.id, t('x'));
    const list = await getPlaylists();
    expect(list.map((p) => p.id)).toEqual([FAVORITES_PLAYLIST_ID, a.id, b.id]);
  });

  it('addTrackToPlaylist, getPlaylistById e removeTrackFromPlaylist', async () => {
    const pl = await createPlaylist('Rock Classics');
    await addTrackToPlaylist(pl.id, t('track_1', { title: 'Bohemian Rhapsody', duration: 354 }));
    await addTrackToPlaylist(pl.id, t('track_2', { title: 'Stairway to Heaven', duration: 482 }));
    // re-adicionar mantém a posição
    await addTrackToPlaylist(pl.id, t('track_1', { title: 'Bohemian Rhapsody', duration: 354 }));
    const detail = (await getPlaylistById(pl.id))!;
    expect(detail.trackCount).toBe(2);
    expect(detail.totalDuration).toBe(354 + 482);
    expect(detail.tracks.map((x) => x.title)).toEqual(['Bohemian Rhapsody', 'Stairway to Heaven']);
    await removeTrackFromPlaylist(pl.id, 'track_1');
    const updated = (await getPlaylistById(pl.id))!;
    expect(updated.trackCount).toBe(1);
    expect(updated.tracks[0].title).toBe('Stairway to Heaven');
  });

  it('reorderPlaylistTracks e isTrackInPlaylist', async () => {
    const pl = await createPlaylist('R');
    for (const id of ['a', 'b', 'c']) await addTrackToPlaylist(pl.id, t(id));
    await reorderPlaylistTracks(pl.id, ['c', 'a', 'b']);
    expect((await getPlaylistById(pl.id))!.tracks.map((x) => x.trackId)).toEqual(['c', 'a', 'b']);
    await reorderPlaylistTracks(pl.id, []);
    expect(await isTrackInPlaylist(pl.id, 'a')).toBe(true);
    expect(await isTrackInPlaylist(pl.id, 'zz')).toBe(false);
  });

  it('updatePlaylist e deletePlaylist (favorites protegida, nome imutável)', async () => {
    const pl = await createPlaylist('Jazz Chill');
    await updatePlaylist(pl.id, 'Smooth Jazz', 'Relaxing jazz');
    expect(await getPlaylistById(pl.id)).toMatchObject({ name: 'Smooth Jazz', description: 'Relaxing jazz' });
    expect(await deletePlaylist(pl.id)).toBe(true);
    expect(await getPlaylistById(pl.id)).toBeNull();
    expect(await deletePlaylist(FAVORITES_PLAYLIST_ID)).toBe(false);
    await updatePlaylist(FAVORITES_PLAYLIST_ID, 'Hackeado', 'Nova descrição', 'sonary-local:playlist_covers/x.jpg');
    const fav = (await getPlaylistById(FAVORITES_PLAYLIST_ID))!;
    expect(fav.name).toBe('Músicas Curtidas');
    expect(fav.description).toBe('Nova descrição');
    expect(fav.hasCustomCover).toBe(false);
  });

  it('coverThumbnails (até 4) e capa custom', async () => {
    const pl = await createPlaylist('Collage Mix');
    for (let i = 1; i <= 3; i++) await addTrackToPlaylist(pl.id, t(`col_${i}`, { thumbnailUrl: `https://example.com/cov_${i}.jpg` }));
    let summary = (await getPlaylists()).find((p) => p.id === pl.id)!;
    expect(summary.coverThumbnails).toHaveLength(3);
    expect(summary.thumbnailUrl).toBe('https://example.com/cov_1.jpg');
    for (let i = 4; i <= 5; i++) await addTrackToPlaylist(pl.id, t(`col_${i}`, { thumbnailUrl: `https://example.com/cov_${i}.jpg` }));
    summary = (await getPlaylists()).find((p) => p.id === pl.id)!;
    expect(summary.coverThumbnails).toEqual([1, 2, 3, 4].map((i) => `https://example.com/cov_${i}.jpg`));
    await updatePlaylist(pl.id, 'Collage Mix Edited', 'With custom art', 'sonary-local:playlist_covers/pl_x_1.jpg');
    summary = (await getPlaylists()).find((p) => p.id === pl.id)!;
    expect(summary).toMatchObject({ hasCustomCover: true, thumbnailUrl: 'sonary-local:playlist_covers/pl_x_1.jpg', coverThumbnails: [] });
    await updatePlaylist(pl.id, 'Collage Mix Edited', 'Auto art', null);
    const detail = (await getPlaylistById(pl.id))!;
    expect(detail.hasCustomCover).toBe(false);
    expect(detail.coverThumbnails).toHaveLength(4);
  });

  it('toggleFavorite, isFavorite, getFavoriteTrackIds, getFavoriteTracks', async () => {
    const track = t('fav_1', { title: 'Starboy' });
    expect(await isFavorite('fav_1')).toBe(false);
    expect(await toggleFavorite(track)).toBe(true);
    expect(await isFavorite('fav_1')).toBe(true);
    const ids = await getFavoriteTrackIds(['fav_1', 'other']);
    expect([...ids]).toEqual(['fav_1']);
    expect((await getFavoriteTracks())[0].title).toBe('Starboy');
    expect(await toggleFavorite(track)).toBe(false);
    expect(await isFavorite('fav_1')).toBe(false);
  });

  it('downloaded tracks + cruzamento com playlists', async () => {
    await saveDownloadedTrack({ ...t('dl_1'), localUri: 'sonary-local:tracks/dl_1.m4a', downloadedAt: 1 });
    await saveDownloadedTrack({ ...t('dl_2'), localUri: 'sonary-local:tracks/dl_2.m4a', downloadedAt: 2 });
    expect(await isDownloaded('dl_1')).toBe(true);
    expect((await getDownloadedTracks()).map((x) => x.id)).toEqual(['dl_2', 'dl_1']);
    expect((await getDownloadedTrackById('dl_1'))?.title).toBe('Title dl_1');
    expect([...(await getDownloadedTrackIds(['dl_1', 'nope']))]).toEqual(['dl_1']);
    const pl = await createPlaylist('X');
    await addTrackToPlaylist(pl.id, t('dl_1'));
    await addTrackToPlaylist(pl.id, t('net'));
    const detail = (await getPlaylistById(pl.id))!;
    expect(detail.tracks.map((x) => x.isDownloaded)).toEqual([true, false]);
    expect(detail.tracks[0].localUri).toBe('sonary-local:tracks/dl_1.m4a');
    await deleteDownloadedTrack('dl_1');
    expect(await isDownloaded('dl_1')).toBe(false);
  });

  it('histórico: uma linha por faixa, ordem recente, retenção 500', async () => {
    await recordPlaybackHistory(t('track_a'));
    await recordPlaybackHistory(t('track_b'));
    let h = await getPlaybackHistory();
    expect(h.map((x) => x.trackId)).toEqual(['track_b', 'track_a']);
    await recordPlaybackHistory({ ...t('track_a'), title: 'Song Alpha (Remastered)' });
    h = await getPlaybackHistory();
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({ trackId: 'track_a', title: 'Song Alpha (Remastered)' });
    await clearPlaybackHistory();
    expect(await getPlaybackHistory()).toHaveLength(0);

    for (let i = 0; i < MAX_PLAYBACK_HISTORY + 5; i++) await recordPlaybackHistory(t(`h${i}`));
    expect(await getDb().playback_history.count()).toBe(MAX_PLAYBACK_HISTORY);
    expect((await getPlaybackHistory(1))[0].trackId).toBe(`h${MAX_PLAYBACK_HISTORY + 4}`);
  }, 30_000);

  it('sessão de reprodução', async () => {
    expect(await getPlaybackSession()).toBeNull();
    await savePlaybackSession({ track: t('sess_1'), positionSec: 85, playlistContext: { type: 'playlist' }, savedAt: 1 });
    expect(await getPlaybackSession()).toMatchObject({ track: { id: 'sess_1' }, positionSec: 85 });
  });

  it('histórico de busca: topo, sem duplicata case-insensitive, máx 12', async () => {
    await recordSearchHistory('Lo-Fi');
    await recordSearchHistory('Kate Bush');
    await recordSearchHistory('Yukon');
    expect(await getSearchHistory()).toEqual(['Yukon', 'Kate Bush', 'Lo-Fi']);
    await recordSearchHistory('lo-fi');
    expect(await getSearchHistory()).toEqual(['lo-fi', 'Yukon', 'Kate Bush']);
    expect(await removeSearchHistoryItem('kate bush')).toEqual(['lo-fi', 'Yukon']);
    for (let i = 0; i < 20; i++) await recordSearchHistory(`q${i}`);
    expect(await getSearchHistory()).toHaveLength(12);
    invalidateDatabaseCaches();
    expect(await getSearchHistory()).toHaveLength(12);
    await clearSearchHistory();
    expect(await getSearchHistory()).toEqual([]);
  });

  it('letras: TTL de 14 dias', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
    await saveCachedLyrics('lyr1', 'synced', '{"lines":[]}');
    expect(await getCachedLyrics('lyr1')).toMatchObject({ type: 'synced' });
    vi.setSystemTime(1_000_000 + DEFAULT_LYRICS_TTL_MS + 1);
    expect(await getCachedLyrics('lyr1')).toBeNull();
  });

  it('fila de downloads persistida', async () => {
    await upsertPersistedDownloadQueueBatch([
      { trackId: 'a', title: 'A', artist: 'X', duration: 1, status: 'pending' },
      { trackId: 'b', title: 'B', artist: 'X', duration: 1, status: 'pending' },
    ]);
    await updatePersistedDownloadQueueState('a', 'downloading', 0.5);
    await updatePersistedDownloadQueueState('b', 'error', 0, 'falhou');
    let q = await getPersistedDownloadQueue();
    expect(q.map((r) => [r.trackId, r.position, r.status])).toEqual([
      ['a', 0, 'downloading'],
      ['b', 1, 'error'],
    ]);
    expect(q.every((r) => r.streamUrl === null && r.headersJson === null)).toBe(true);
    await resetInterruptedDownloadsToPending();
    q = await getPersistedDownloadQueue();
    expect(q[0]).toMatchObject({ status: 'pending', progress: 0 });
    await clearPersistedFinishedDownloads();
    expect((await getPersistedDownloadQueue()).map((r) => r.trackId)).toEqual(['a']);
  });
});

describe('Database Cache (L1 + in-flight)', () => {
  it('leituras concorrentes de getPlaylists() resultam em 1 leitura IDB', async () => {
    await getDb().open();
    dbReadStats.playlists = 0;
    invalidateDatabaseCaches();
    const results = await Promise.all([getPlaylists(), getPlaylists(), getPlaylists(), getPlaylists()]);
    expect(dbReadStats.playlists).toBe(1);
    expect(results.every((r) => r.length === 1)).toBe(true);
    await getPlaylists();
    expect(dbReadStats.playlists).toBe(1);
  });

  it('mutações invalidam o cache e retornos são clones defensivos', async () => {
    const pl = await createPlaylist('Clone');
    await addTrackToPlaylist(pl.id, t('c1'));
    const first = (await getPlaylistById(pl.id))!;
    first.tracks[0].title = 'MUTADO';
    first.coverThumbnails.push('x');
    const second = (await getPlaylistById(pl.id))!;
    expect(second.tracks[0].title).toBe('Title c1');
    expect(second.coverThumbnails).toHaveLength(1);
    const before = dbReadStats.playlistDetail;
    await getPlaylistById(pl.id);
    expect(dbReadStats.playlistDetail).toBe(before);
    await addTrackToPlaylist(pl.id, t('c2'));
    expect((await getPlaylistById(pl.id))!.trackCount).toBe(2);
    expect(dbReadStats.playlistDetail).toBe(before + 1);
  });
});
