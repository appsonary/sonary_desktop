/**
 * Capas custom de playlist (§7.12.6): playlist_covers/<safeId>_<ts>.jpg; remove as anteriores do mesmo safeId.
 */
import { getDb } from '../db/db';
import { getMediaBackend, paths } from './mediaStore';
import { fromLocalUri, toLocalUri } from './types';

export async function deletePlaylistCoverFiles(playlistId: string, keepPath?: string): Promise<void> {
  const backend = await getMediaBackend();
  const prefix = `${paths.safeId(playlistId)}_`;
  const names = await backend.list('playlist_covers');
  for (const name of names) {
    const path = `playlist_covers/${name}`;
    if (name.startsWith(prefix) && path !== keepPath) {
      await backend.remove(path).catch(() => {});
    }
  }
}

/** Grava a capa e atualiza a playlist com 'sonary-local:…'. Retorna a URI local. */
export async function savePlaylistCover(playlistId: string, blob: Blob, now = Date.now()): Promise<string> {
  const backend = await getMediaBackend();
  const path = paths.cover(playlistId, now);
  await backend.writeBlob(path, blob);
  await deletePlaylistCoverFiles(playlistId, path);
  const uri = toLocalUri(path);
  const row = await getDb().playlists.get(playlistId);
  if (row) {
    const { updatePlaylist } = await import('../db/playlists');
    await updatePlaylist(playlistId, row.name, row.description ?? undefined, uri);
  }
  return uri;
}

/** "Remover capa": updatePlaylist(..., null) + apaga os arquivos. */
export async function deletePlaylistCover(playlistId: string): Promise<void> {
  const row = await getDb().playlists.get(playlistId);
  if (row) {
    const { updatePlaylist } = await import('../db/playlists');
    await updatePlaylist(playlistId, row.name, row.description ?? undefined, null);
  }
  await deletePlaylistCoverFiles(playlistId);
}

export function isCustomCoverUri(uri: string | null | undefined): boolean {
  return Boolean(fromLocalUri(uri)?.startsWith('playlist_covers/'));
}
