/**
 * Regras puras de Mesclar/Substituir (§6.11).
 */
import type { BackupV1Type } from '@/shared/schemas/backup';
import { FAVORITES_DESCRIPTION, FAVORITES_NAME, FAVORITES_PLAYLIST_ID, type PlaybackHistoryRecord, type PlaylistRecord, type PlaylistTrackRecord } from '../db/db';

export const MAX_HISTORY = 500;
export const MAX_SEARCH_HISTORY = 12;

export function mergeSearchHistory(local: string[], incoming: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const q of [...local, ...incoming]) {
    const key = q.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(q.trim());
    if (out.length >= MAX_SEARCH_HISTORY) break;
  }
  return out;
}

export function normalizeIncomingPlaylist(p: BackupV1Type['playlists'][number], coverUri: string | null): PlaylistRecord {
  if (p.id === FAVORITES_PLAYLIST_ID) {
    return {
      id: FAVORITES_PLAYLIST_ID,
      name: FAVORITES_NAME,
      description: p.description ?? FAVORITES_DESCRIPTION,
      thumbnailUrl: null,
      isSystem: 1,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    thumbnailUrl: coverUri,
    isSystem: 0,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

/** playlists por id: insere se não existe; se existe, mantém o maior updatedAt para nome/descrição/capa. */
export function mergePlaylist(local: PlaylistRecord | undefined, incoming: PlaylistRecord): PlaylistRecord {
  if (!local) return incoming;
  if (incoming.id === FAVORITES_PLAYLIST_ID) {
    const newer = incoming.updatedAt > local.updatedAt;
    return { ...local, name: FAVORITES_NAME, isSystem: 1, description: newer ? incoming.description : local.description, updatedAt: Math.max(local.updatedAt, incoming.updatedAt) };
  }
  if (incoming.updatedAt > local.updatedAt) {
    return {
      ...local,
      name: incoming.name,
      description: incoming.description,
      thumbnailUrl: incoming.thumbnailUrl ?? local.thumbnailUrl,
      updatedAt: incoming.updatedAt,
      createdAt: Math.min(local.createdAt, incoming.createdAt),
    };
  }
  return local;
}

/** União por (playlistId, trackId): novas após max(position) local, preservando a ordem relativa do backup. */
export function mergePlaylistTracks(
  local: PlaylistTrackRecord[],
  incoming: BackupV1Type['playlistTracks']
): PlaylistTrackRecord[] {
  const existing = new Set(local.map((t) => `${t.playlistId}\u0000${t.trackId}`));
  const maxPos = new Map<string, number>();
  for (const t of local) maxPos.set(t.playlistId, Math.max(maxPos.get(t.playlistId) ?? -1, t.position));
  const additions: PlaylistTrackRecord[] = [];
  const sorted = [...incoming].sort((a, b) => a.playlistId.localeCompare(b.playlistId) || a.position - b.position);
  for (const item of sorted) {
    const key = `${item.playlistId}\u0000${item.track.id}`;
    if (existing.has(key)) continue;
    existing.add(key);
    const pos = (maxPos.get(item.playlistId) ?? -1) + 1;
    maxPos.set(item.playlistId, pos);
    additions.push({
      playlistId: item.playlistId,
      trackId: item.track.id,
      title: item.track.title,
      artist: item.track.artist,
      duration: item.track.duration,
      thumbnailUrl: item.track.thumbnailUrl,
      position: pos,
      addedAt: item.addedAt,
    });
  }
  return additions;
}

/** history: união por trackId com max(playedAt), retenção 500. */
export function mergeHistory(local: PlaybackHistoryRecord[], incoming: BackupV1Type['history']): PlaybackHistoryRecord[] {
  const byTrack = new Map<string, PlaybackHistoryRecord>();
  for (const h of local) byTrack.set(h.trackId, h);
  for (const h of incoming) {
    const cur = byTrack.get(h.track.id);
    if (!cur || h.playedAt > cur.playedAt) {
      byTrack.set(h.track.id, {
        id: cur?.id ?? `hist_${h.track.id}_${h.playedAt}`,
        trackId: h.track.id,
        title: h.track.title,
        artist: h.track.artist,
        duration: h.track.duration,
        thumbnailUrl: h.track.thumbnailUrl,
        playedAt: h.playedAt,
      });
    }
  }
  return [...byTrack.values()].sort((a, b) => b.playedAt - a.playedAt).slice(0, MAX_HISTORY);
}

export function historyFromBackup(incoming: BackupV1Type['history']): PlaybackHistoryRecord[] {
  return mergeHistory([], incoming);
}

export function playlistTracksFromBackup(incoming: BackupV1Type['playlistTracks']): PlaylistTrackRecord[] {
  const seen = new Set<string>();
  const out: PlaylistTrackRecord[] = [];
  for (const item of [...incoming].sort((a, b) => a.playlistId.localeCompare(b.playlistId) || a.position - b.position)) {
    const key = `${item.playlistId}\u0000${item.track.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      playlistId: item.playlistId,
      trackId: item.track.id,
      title: item.track.title,
      artist: item.track.artist,
      duration: item.track.duration,
      thumbnailUrl: item.track.thumbnailUrl,
      position: item.position,
      addedAt: item.addedAt,
    });
  }
  return out;
}
