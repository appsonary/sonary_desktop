/**
 * Cache L1 + deduplicação in-flight (§6.3), espelhando sonary_app/services/database.ts:
 * - `cacheEpoch` incrementado em toda escrita; resultado só é gravado se o epoch não mudou.
 * - Retornos sempre clonados.
 * - Escritas de outra aba invalidam via BroadcastChannel('sonary:db').
 */
import { getDbChannel, type DbChangeMessage } from './db';
import type { DownloadedTrack, PlaylistDetail, PlaylistSummary } from './types';

export const MAX_PLAYLIST_DETAIL_CACHE = 20;

export const l1 = {
  epoch: 0,
  playlists: null as PlaylistSummary[] | null,
  playlistsInFlight: null as Promise<PlaylistSummary[]> | null,
  playlistDetail: new Map<string, PlaylistDetail>(),
  playlistDetailInFlight: new Map<string, Promise<PlaylistDetail | null>>(),
  downloaded: null as DownloadedTrack[] | null,
  downloadedById: new Map<string, DownloadedTrack>(),
  downloadedInFlight: null as Promise<DownloadedTrack[]> | null,
  favoriteIds: null as Set<string> | null,
  favoriteIdsInFlight: null as Promise<Set<string>> | null,
  searchHistory: null as string[] | null,
  searchHistoryInFlight: null as Promise<string[]> | null,
};

/** Contadores de leitura IDB (testes de deduplicação). */
export const dbReadStats = { playlists: 0, playlistDetail: 0, downloaded: 0, searchHistory: 0 };

export function clonePlaylists(list: PlaylistSummary[]): PlaylistSummary[] {
  return list.map((p) => ({ ...p, coverThumbnails: [...(p.coverThumbnails || [])] }));
}

export function clonePlaylistDetail(detail: PlaylistDetail): PlaylistDetail {
  return {
    ...detail,
    coverThumbnails: [...(detail.coverThumbnails || [])],
    tracks: detail.tracks.map((t) => ({ ...t })),
  };
}

export function cloneDownloadedTracks(list: DownloadedTrack[]): DownloadedTrack[] {
  return list.map((t) => ({ ...t }));
}

export function setPlaylistDetailCache(id: string, detail: PlaylistDetail): void {
  l1.playlistDetail.delete(id);
  l1.playlistDetail.set(id, clonePlaylistDetail(detail));
  if (l1.playlistDetail.size > MAX_PLAYLIST_DETAIL_CACHE) {
    const oldestKey = l1.playlistDetail.keys().next().value;
    if (oldestKey !== undefined) l1.playlistDetail.delete(oldestKey);
  }
}

export function invalidateDatabaseCaches(): void {
  l1.epoch += 1;
  l1.playlists = null;
  l1.playlistsInFlight = null;
  l1.playlistDetail.clear();
  l1.playlistDetailInFlight.clear();
  l1.downloaded = null;
  l1.downloadedById.clear();
  l1.downloadedInFlight = null;
  l1.favoriteIds = null;
  l1.favoriteIdsInFlight = null;
  l1.searchHistory = null;
  l1.searchHistoryInFlight = null;
}

export function invalidateDownloadedCaches(): void {
  l1.epoch += 1;
  l1.downloaded = null;
  l1.downloadedById.clear();
  l1.downloadedInFlight = null;
  l1.playlistDetail.clear();
  l1.playlistDetailInFlight.clear();
  l1.playlists = null;
  l1.playlistsInFlight = null;
}

export function invalidatePlaylistCaches(playlistId: string, favoritesId: string): void {
  l1.epoch += 1;
  l1.playlists = null;
  l1.playlistsInFlight = null;
  l1.playlistDetail.delete(playlistId);
  l1.playlistDetailInFlight.delete(playlistId);
  if (playlistId === favoritesId) {
    l1.favoriteIds = null;
    l1.favoriteIdsInFlight = null;
  }
}

export function invalidateSearchHistoryCache(): void {
  l1.epoch += 1;
  l1.searchHistory = null;
  l1.searchHistoryInFlight = null;
}

let crossTabInstalled = false;

/** Instala a invalidação do L1 por mensagens de outras abas. Idempotente. */
export function installCrossTabInvalidation(): void {
  if (crossTabInstalled) return;
  const channel = getDbChannel();
  if (!channel) return;
  crossTabInstalled = true;
  channel.addEventListener('message', (ev: MessageEvent<DbChangeMessage>) => {
    const msg = ev.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'downloads-changed') invalidateDownloadedCaches();
    else if (msg.type === 'playlists-changed') invalidateDatabaseCaches();
    else if (msg.type === 'settings-changed') invalidateSearchHistoryCache();
    else invalidateDatabaseCaches();
  });
}
