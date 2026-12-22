/**
 * Leituras reativas da biblioteca via useLiveQuery (consultas Dexie diretas: o L1 cache esconderia
 * as leituras do rastreamento do liveQuery). Antes de hidratar devolve o default (EC-7).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { FAVORITES_PLAYLIST_ID, getDb } from '@/services/db/db';
import { computePlaylistSummaries } from '@/services/db/playlists';
import { getPlaybackHistory } from '@/services/db/history';
import type { DownloadedTrack, HistoryTrackItem, PlaylistDetail, PlaylistSummary } from '@/services/db/types';
import { useHydrated } from './useHydrated';

export function usePlaylistsLive(): PlaylistSummary[] | undefined {
  const hydrated = useHydrated();
  return useLiveQuery(async () => {
    if (!hydrated) return undefined;
    const db = getDb();
    const [rows, tracks] = await Promise.all([db.playlists.toArray(), db.playlist_tracks.toArray()]);
    return computePlaylistSummaries(rows, tracks);
  }, [hydrated]);
}

export function useDownloadedTracksLive(): DownloadedTrack[] | undefined {
  const hydrated = useHydrated();
  return useLiveQuery(async () => {
    if (!hydrated) return undefined;
    return getDb().downloaded_tracks.orderBy('downloadedAt').reverse().toArray();
  }, [hydrated]);
}

export function usePlaylistDetailLive(id: string | null): PlaylistDetail | null | undefined {
  const hydrated = useHydrated();
  return useLiveQuery(async () => {
    if (!hydrated || !id) return undefined;
    const db = getDb();
    const row = await db.playlists.get(id);
    if (!row) return null;
    const trackRows = await db.playlist_tracks.where('[playlistId+position]').between([id, -Infinity], [id, Infinity]).toArray();
    const downloaded = await db.downloaded_tracks.bulkGet(trackRows.map((t) => t.trackId));
    const tracks = trackRows.map((t, i) => ({
      playlistId: t.playlistId,
      id: t.trackId,
      trackId: t.trackId,
      title: t.title,
      artist: t.artist,
      duration: t.duration,
      thumbnailUrl: t.thumbnailUrl,
      position: t.position,
      addedAt: t.addedAt,
      localUri: downloaded[i]?.localUri ?? null,
      isDownloaded: Boolean(downloaded[i]),
    }));
    const [summary] = computePlaylistSummaries([row], trackRows);
    return { ...summary, tracks };
  }, [hydrated, id]);
}

export function useDownloadQueueCounts(): { active: number; errors: number; total: number } {
  const hydrated = useHydrated();
  return (
    useLiveQuery(async () => {
      if (!hydrated) return { active: 0, errors: 0, total: 0 };
      const rows = await getDb().download_queue.toArray();
      return {
        active: rows.filter((r) => r.status === 'pending' || r.status === 'downloading').length,
        errors: rows.filter((r) => r.status === 'error').length,
        total: rows.length,
      };
    }, [hydrated]) ?? { active: 0, errors: 0, total: 0 }
  );
}

export { FAVORITES_PLAYLIST_ID };

export function usePlaybackHistoryLive(limit: number): HistoryTrackItem[] | undefined {
  const hydrated = useHydrated();
  return useLiveQuery(async () => (hydrated ? getPlaybackHistory(limit) : undefined), [hydrated, limit]);
}
