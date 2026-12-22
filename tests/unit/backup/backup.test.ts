import { describe, expect, it, vi } from 'vitest';
import { buildBackup, serializeBackup, backupFileName } from '@/services/backup/exportBackup';
import { importBackup, parseBackupText, previewBackup, describePreview, BackupValidationError } from '@/services/backup/importBackup';
import { addTrackToPlaylist, createPlaylist, getPlaylistById, getPlaylists } from '@/services/db/playlists';
import { toggleFavorite } from '@/services/db/favorites';
import { recordPlaybackHistory } from '@/services/db/history';
import { recordSearchHistory, getSearchHistory } from '@/services/db/searchHistory';
import { FAVORITES_PLAYLIST_ID, getDb } from '@/services/db/db';
import { saveDownloadedTrack } from '@/services/db/downloadedTracks';
import { invalidateDatabaseCaches } from '@/services/db/l1Cache';

const t = (id: string) => ({ id, title: `T ${id}`, artist: 'A', duration: 180, thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` });

async function seed() {
  const p1 = await createPlaylist('Rock', 'guitarras');
  const p2 = await createPlaylist('Jazz');
  for (const id of ['rockTrack01', 'rockTrack02']) await addTrackToPlaylist(p1.id, t(id));
  await addTrackToPlaylist(p2.id, t('jazzTrack01'));
  await toggleFavorite(t('favTrack001'));
  await recordPlaybackHistory(t('rockTrack01'));
  await recordSearchHistory('lofi');
  await saveDownloadedTrack({ ...t('dlTrack0001'), localUri: 'sonary-local:tracks/dlTrack0001.m4a', downloadedAt: 1 });
  return { p1, p2 };
}

async function snapshotState() {
  const db = getDb();
  const strip = <T extends object>(rows: T[]) => rows.map((r) => ({ ...r }));
  return {
    playlists: strip(await db.playlists.orderBy('id').toArray()),
    tracks: strip(await db.playlist_tracks.toArray()).sort((a, b) => `${a.playlistId}${a.trackId}`.localeCompare(`${b.playlistId}${b.trackId}`)),
    history: strip(await db.playback_history.orderBy('playedAt').toArray()).map(({ id: _id, ...rest }) => rest),
    search: await getSearchHistory(),
  };
}

describe('backup v1 (§6.11)', () => {
  it('export é determinístico e valida no schema', async () => {
    await seed();
    const now = new Date('2026-11-24T12:00:00Z');
    const a = serializeBackup(await buildBackup({ now }));
    const b = serializeBackup(await buildBackup({ now }));
    expect(a).toBe(b);
    expect(a.endsWith('}\n')).toBe(true);
    const parsed = parseBackupText(a);
    expect(Object.keys(parsed)).toEqual(['format', 'version', 'exportedAt', 'app', 'playlists', 'playlistTracks', 'history', 'settings', 'downloadedTrackRefs']);
    expect(parsed.playlists[0].id).toBe(FAVORITES_PLAYLIST_ID);
    expect(parsed.downloadedTrackRefs.map((d) => d.id)).toEqual(['dlTrack0001']);
    expect(backupFileName(now)).toBe('sonary-backup-v1-20261124.json');
    expect(describePreview(previewBackup(parsed))).toBe('2 playlists, 3 faixas, 1 favoritos, 1 históricos');
  });

  it('export → limpar DB → import Replace ⇒ estado idêntico', async () => {
    await seed();
    const before = await snapshotState();
    const text = serializeBackup(await buildBackup());
    const db = getDb();
    await db.playlists.clear();
    await db.playlist_tracks.clear();
    await db.playback_history.clear();
    await db.app_settings.clear();
    invalidateDatabaseCaches();
    await importBackup(parseBackupText(text), { mode: 'replace' });
    expect(await snapshotState()).toEqual(before);
    // nunca toca downloaded_tracks
    expect(await db.downloaded_tracks.count()).toBe(1);
  });

  it('Merge de dois backups não duplica (playlistId, trackId) e mantém o maior updatedAt', async () => {
    const { p1 } = await seed();
    const backup = await buildBackup();
    await importBackup(backup, { mode: 'merge' });
    await importBackup(backup, { mode: 'merge' });
    const rows = await getDb().playlist_tracks.toArray();
    const keys = rows.map((r) => `${r.playlistId}|${r.trackId}`);
    expect(new Set(keys).size).toBe(keys.length);
    const incoming = structuredClone(backup);
    const p = incoming.playlists.find((x) => x.id === p1.id)!;
    p.name = 'Rock (editado)';
    p.updatedAt = p.updatedAt + 1000;
    incoming.playlistTracks.push({ playlistId: p1.id, position: 0, addedAt: 1, track: t('newTrack001') });
    await importBackup(incoming, { mode: 'merge' });
    invalidateDatabaseCaches();
    const detail = (await getPlaylistById(p1.id))!;
    expect(detail.name).toBe('Rock (editado)');
    expect(detail.tracks.map((x) => x.trackId)).toEqual(['rockTrack01', 'rockTrack02', 'newTrack001']);
    const fav = (await getPlaylists())[0];
    expect(fav).toMatchObject({ id: FAVORITES_PLAYLIST_ID, name: 'Músicas Curtidas', isSystem: true });
  });

  it('rejeita version 2 com mensagem própria, JSON inválido e erros por caminho', () => {
    expect(() => parseBackupText(JSON.stringify({ format: 'sonary-backup', version: 2 }))).toThrow(/Versão de backup não suportada \(2\)/);
    expect(() => parseBackupText('{nope')).toThrow('Arquivo inválido: não é um JSON.');
    try {
      parseBackupText(JSON.stringify({ format: 'sonary-backup', version: 1 }));
    } catch (err) {
      expect(err).toBeInstanceOf(BackupValidationError);
      expect((err as BackupValidationError).issues.join(' ')).toMatch(/exportedAt/);
    }
  });

  it('re-enfileirar faixas baixadas que não estão no dispositivo', async () => {
    await seed();
    const backup = await buildBackup();
    backup.downloadedTrackRefs.push(t('missingDl01'));
    const enqueue = vi.fn(async () => ({}));
    const report = await importBackup(backup, { mode: 'merge', requeueDownloads: true, enqueuePlaylistDownload: enqueue });
    expect(report.requeued).toBe(1);
    expect(enqueue).toHaveBeenCalledWith([expect.objectContaining({ id: 'missingDl01' })]);
  });
});
