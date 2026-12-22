/** Playlists & coleções (paridade de database.ts, SQLite → Dexie). */
import { broadcastDbChange, FAVORITES_PLAYLIST_ID, getDb, type PlaylistRecord, type PlaylistTrackRecord } from './db';
import {
  clonePlaylistDetail,
  clonePlaylists,
  dbReadStats,
  invalidatePlaylistCaches,
  l1,
  setPlaylistDetailCache,
} from './l1Cache';
import type { PlaylistDetail, PlaylistSummary, PlaylistTrackItem, TrackInput } from './types';

export { FAVORITES_PLAYLIST_ID };

const DEFAULT_PLAYLIST_NAME = 'Minha Playlist';

function invalidate(playlistId: string): void {
  invalidatePlaylistCaches(playlistId, FAVORITES_PLAYLIST_ID);
  broadcastDbChange({ type: 'playlists-changed', playlistId });
}

export function generatePlaylistId(now = Date.now(), rand: () => number = Math.random): string {
  return `pl_${now}_${rand().toString(36).substring(2, 8) || '0'}`;
}

export async function createPlaylist(name: string, description?: string): Promise<PlaylistSummary> {
  const trimmedName = (name || '').trim() || DEFAULT_PLAYLIST_NAME;
  const id = generatePlaylistId();
  const now = Date.now();
  const desc = description?.trim() || null;
  await getDb().playlists.add({
    id,
    name: trimmedName,
    description: desc,
    thumbnailUrl: null,
    isSystem: 0,
    createdAt: now,
    updatedAt: now,
  });
  invalidate(id);
  return {
    id,
    name: trimmedName,
    description: desc,
    thumbnailUrl: null,
    hasCustomCover: false,
    coverThumbnails: [],
    isSystem: false,
    trackCount: 0,
    totalDuration: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/** Puro: resumos de playlist (ordem isSystem DESC, updatedAt DESC; coverThumbnails até 4). */
export function computePlaylistSummaries(rows: PlaylistRecord[], trackRows: PlaylistTrackRecord[]): PlaylistSummary[] {
  const byPlaylist = new Map<string, PlaylistTrackRecord[]>();
  for (const t of trackRows) {
    let list = byPlaylist.get(t.playlistId);
    if (!list) {
      list = [];
      byPlaylist.set(t.playlistId, list);
    }
    list.push(t);
  }
  return [...rows]
    .sort((a, b) => b.isSystem - a.isSystem || b.updatedAt - a.updatedAt)
    .map((r) => {
      const tracks = (byPlaylist.get(r.id) ?? []).sort((a, b) => a.position - b.position);
      const firstTrackThumbnail = tracks[0]?.thumbnailUrl || null;
      const hasCustomCover = Boolean(r.thumbnailUrl);
      const queriedThumbs = tracks.map((t) => t.thumbnailUrl).filter((u) => Boolean(u)).slice(0, 4);
      const coverThumbnails = hasCustomCover
        ? []
        : queriedThumbs.length > 0
          ? queriedThumbs
          : firstTrackThumbnail
            ? [firstTrackThumbnail]
            : [];
      return {
        id: r.id,
        name: r.name,
        description: r.description,
        thumbnailUrl: r.thumbnailUrl || coverThumbnails[0] || firstTrackThumbnail || null,
        hasCustomCover,
        coverThumbnails,
        isSystem: Boolean(r.isSystem),
        trackCount: tracks.length,
        totalDuration: tracks.reduce((s, t) => s + (t.duration || 0), 0),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    });
}

/** "Músicas Curtidas" primeiro (isSystem DESC), depois updatedAt DESC. */
export async function getPlaylists(): Promise<PlaylistSummary[]> {
  if (l1.playlists !== null) return clonePlaylists(l1.playlists);
  if (l1.playlistsInFlight) return clonePlaylists(await l1.playlistsInFlight);

  const epoch = l1.epoch;
  const pending = (async () => {
    dbReadStats.playlists += 1;
    const db = getDb();
    const [rows, trackRows] = await db.transaction('r', db.playlists, db.playlist_tracks, () =>
      Promise.all([db.playlists.toArray(), db.playlist_tracks.toArray()])
    );
    const mapped = computePlaylistSummaries(rows, trackRows);
    if (epoch === l1.epoch) l1.playlists = clonePlaylists(mapped);
    return mapped;
  })();
  l1.playlistsInFlight = pending;
  try {
    return clonePlaylists(await pending);
  } finally {
    if (l1.playlistsInFlight === pending) l1.playlistsInFlight = null;
  }
}

/** Detalhe com faixas por position ASC, cruzado com downloaded_tracks. */
export async function getPlaylistById(id: string): Promise<PlaylistDetail | null> {
  const cached = l1.playlistDetail.get(id);
  if (cached) {
    setPlaylistDetailCache(id, cached);
    return clonePlaylistDetail(cached);
  }
  const existing = l1.playlistDetailInFlight.get(id);
  if (existing) {
    const res = await existing;
    return res ? clonePlaylistDetail(res) : null;
  }

  const epoch = l1.epoch;
  const pending = (async () => {
    dbReadStats.playlistDetail += 1;
    const db = getDb();
    const result = await db.transaction('r', db.playlists, db.playlist_tracks, db.downloaded_tracks, async () => {
      const row = await db.playlists.get(id);
      if (!row) return null;
      const trackRows = await db.playlist_tracks
        .where('[playlistId+position]')
        .between([id, -Infinity], [id, Infinity])
        .toArray();
      const downloaded = await db.downloaded_tracks.bulkGet(trackRows.map((t) => t.trackId));
      return { row, trackRows, downloaded };
    });
    if (!result) return null;
    const { row, trackRows, downloaded } = result;
    const tracks: PlaylistTrackItem[] = trackRows.map((t, i) => ({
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
    const hasCustomCover = Boolean(row.thumbnailUrl);
    const coverThumbnails = hasCustomCover
      ? []
      : tracks.map((t) => t.thumbnailUrl).filter((u): u is string => Boolean(u)).slice(0, 4);
    const detail: PlaylistDetail = {
      id: row.id,
      name: row.name,
      description: row.description,
      thumbnailUrl: row.thumbnailUrl || coverThumbnails[0] || null,
      hasCustomCover,
      coverThumbnails,
      isSystem: Boolean(row.isSystem),
      trackCount: tracks.length,
      totalDuration: tracks.reduce((acc, t) => acc + (t.duration || 0), 0),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      tracks,
    };
    if (epoch === l1.epoch) {
      setPlaylistDetailCache(id, detail);
      if (id === FAVORITES_PLAYLIST_ID) l1.favoriteIds = new Set(tracks.map((t) => t.trackId));
    }
    return detail;
  })();
  l1.playlistDetailInFlight.set(id, pending);
  try {
    const res = await pending;
    return res ? clonePlaylistDetail(res) : null;
  } finally {
    if (l1.playlistDetailInFlight.get(id) === pending) l1.playlistDetailInFlight.delete(id);
  }
}

/**
 * Em `__favorites__` altera SÓ a descrição. `thumbnailUrl: null` remove a capa custom;
 * `undefined` mantém a atual.
 */
export async function updatePlaylist(
  id: string,
  name: string,
  description?: string,
  thumbnailUrl?: string | null
): Promise<void> {
  const now = Date.now();
  const db = getDb();
  if (id === FAVORITES_PLAYLIST_ID) {
    await db.playlists.update(id, { description: description?.trim() || null, updatedAt: now });
    invalidate(id);
    return;
  }
  const changes: Partial<PlaylistRecord> = {
    name: (name || '').trim() || DEFAULT_PLAYLIST_NAME,
    description: description?.trim() || null,
    updatedAt: now,
  };
  if (thumbnailUrl !== undefined) changes.thumbnailUrl = thumbnailUrl || null;
  await db.playlists.update(id, changes);
  invalidate(id);
}

/** false para `__favorites__`. Remove faixas e devolve a capa custom antiga (para limpeza). */
export async function deletePlaylist(id: string): Promise<boolean> {
  if (id === FAVORITES_PLAYLIST_ID) return false;
  const db = getDb();
  const removedCover = await db.transaction('rw', db.playlists, db.playlist_tracks, async () => {
    const row = await db.playlists.get(id);
    await db.playlist_tracks.where('playlistId').equals(id).delete();
    await db.playlists.delete(id);
    return row?.thumbnailUrl ?? null;
  });
  invalidate(id);
  if (removedCover) {
    const { deletePlaylistCoverFiles } = await import('../storage/covers');
    await deletePlaylistCoverFiles(id).catch(() => {});
  }
  return true;
}

/** Mantém a position se já existe, senão max + 1. Atualiza updatedAt. */
export async function addTrackToPlaylist(playlistId: string, track: TrackInput): Promise<void> {
  const db = getDb();
  const now = Date.now();
  await db.transaction('rw', db.playlists, db.playlist_tracks, async () => {
    const existing = await db.playlist_tracks.get([playlistId, track.id]);
    let position = existing ? existing.position : 0;
    if (!existing) {
      const last = await db.playlist_tracks
        .where('[playlistId+position]')
        .between([playlistId, -Infinity], [playlistId, Infinity])
        .last();
      position = last ? last.position + 1 : 0;
    }
    await db.playlist_tracks.put({
      playlistId,
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      duration: track.duration,
      thumbnailUrl: track.thumbnailUrl,
      position,
      addedAt: now,
    });
    await db.playlists.update(playlistId, { updatedAt: now });
  });
  invalidate(playlistId);
}

export async function removeTrackFromPlaylist(playlistId: string, trackId: string): Promise<void> {
  const db = getDb();
  const now = Date.now();
  await db.transaction('rw', db.playlists, db.playlist_tracks, async () => {
    await db.playlist_tracks.delete([playlistId, trackId]);
    await db.playlists.update(playlistId, { updatedAt: now });
  });
  invalidate(playlistId);
}

/** position = índice, numa transação. Ignora lista vazia. */
export async function reorderPlaylistTracks(playlistId: string, orderedTrackIds: string[]): Promise<void> {
  if (!orderedTrackIds || orderedTrackIds.length === 0) return;
  const db = getDb();
  const now = Date.now();
  await db.transaction('rw', db.playlists, db.playlist_tracks, async () => {
    for (let i = 0; i < orderedTrackIds.length; i++) {
      await db.playlist_tracks.update([playlistId, orderedTrackIds[i]], { position: i });
    }
    await db.playlists.update(playlistId, { updatedAt: now });
  });
  invalidate(playlistId);
}

export async function isTrackInPlaylist(playlistId: string, trackId: string): Promise<boolean> {
  return (await getDb().playlist_tracks.get([playlistId, trackId])) !== undefined;
}
