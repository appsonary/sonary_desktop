/** Músicas Curtidas (playlist de sistema `__favorites__`). */
import { FAVORITES_PLAYLIST_ID } from './db';
import { l1 } from './l1Cache';
import { addTrackToPlaylist, getPlaylistById, removeTrackFromPlaylist } from './playlists';
import type { PlaylistTrackItem, TrackInput } from './types';

async function ensureFavoriteIdsCache(): Promise<Set<string>> {
  if (l1.favoriteIds !== null) return l1.favoriteIds;
  if (l1.favoriteIdsInFlight) return l1.favoriteIdsInFlight;
  const epoch = l1.epoch;
  const pending = (async () => {
    const detail = await getPlaylistById(FAVORITES_PLAYLIST_ID);
    const set = new Set<string>(detail ? detail.tracks.map((t) => t.trackId) : []);
    if (epoch === l1.epoch) l1.favoriteIds = set;
    return set;
  })();
  l1.favoriteIdsInFlight = pending;
  try {
    return await pending;
  } finally {
    if (l1.favoriteIdsInFlight === pending) l1.favoriteIdsInFlight = null;
  }
}

export async function isFavorite(trackId: string): Promise<boolean> {
  return (await ensureFavoriteIdsCache()).has(trackId);
}

/** true se agora está curtida, false se foi descurtida. */
export async function toggleFavorite(track: TrackInput): Promise<boolean> {
  if (await isFavorite(track.id)) {
    await removeTrackFromPlaylist(FAVORITES_PLAYLIST_ID, track.id);
    return false;
  }
  await addTrackToPlaylist(FAVORITES_PLAYLIST_ID, track);
  return true;
}

export async function getFavoriteTrackIds(trackIds: string[]): Promise<Set<string>> {
  if (!trackIds || trackIds.length === 0) return new Set<string>();
  const set = await ensureFavoriteIdsCache();
  return new Set(trackIds.filter((id) => set.has(id)));
}

export async function getFavoriteTracks(): Promise<PlaylistTrackItem[]> {
  const detail = await getPlaylistById(FAVORITES_PLAYLIST_ID);
  return detail ? detail.tracks : [];
}
