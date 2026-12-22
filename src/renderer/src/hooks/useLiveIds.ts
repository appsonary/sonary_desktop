/** Conjuntos reativos (useLiveQuery) de IDs baixados e favoritos, para badges em listas. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { FAVORITES_PLAYLIST_ID, getDb } from '@/services/db/db';
import { useHydrated } from './useHydrated';

const EMPTY = new Set<string>();

export function useDownloadedIds(): Set<string> {
  const hydrated = useHydrated();
  const keys = useLiveQuery(
    async () => (hydrated ? ((await getDb().downloaded_tracks.toCollection().primaryKeys()) as string[]) : []),
    [hydrated],
    [] as string[]
  );
  return useMemo(() => (keys.length ? new Set(keys) : EMPTY), [keys]);
}

export function useFavoriteIds(): Set<string> {
  const hydrated = useHydrated();
  const ids = useLiveQuery(
    async () =>
      hydrated
        ? (await getDb().playlist_tracks.where('playlistId').equals(FAVORITES_PLAYLIST_ID).toArray()).map((r) => r.trackId)
        : [],
    [hydrated],
    [] as string[]
  );
  return useMemo(() => (ids.length ? new Set(ids) : EMPTY), [ids]);
}

export function useQueuedDownloadIds(): Set<string> {
  const hydrated = useHydrated();
  const ids = useLiveQuery(
    async () =>
      hydrated
        ? (await getDb().download_queue.where('status').anyOf('pending', 'downloading').primaryKeys()).map(String)
        : [],
    [hydrated],
    [] as string[]
  );
  return useMemo(() => (ids.length ? new Set(ids) : EMPTY), [ids]);
}
