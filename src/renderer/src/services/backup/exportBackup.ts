/**
 * Export determinístico do backup (§6.11): arrays ordenados, chaves em ordem fixa,
 * JSON.stringify(…, null, 2) + '\n'. Sem playback_session, download_queue, letras ou binários.
 */
import { VIDEO_ID_REGEX } from '@/shared/schemas/api';
import { formatDateStamp } from '@/shared/format';
import type { BackupV1Type, TrackRefType } from '@/shared/schemas/backup';
import { FAVORITES_PLAYLIST_ID, getDb, type PlaylistRecord } from '../db/db';
import { getJsonSetting, SETTINGS_KEYS, setJsonSetting } from '../db/settings';
import { resolveLocalUri } from '../storage/mediaStore';
import { isLocalUri } from '../storage/types';

export const APP_VERSION = __APP_VERSION__;
const VIDEO_ID = VIDEO_ID_REGEX;

export interface ExportOptions {
  includeCovers?: boolean;
  now?: Date;
}

function trackRef(t: { trackId?: string; id?: string; title: string; artist: string; duration: number; thumbnailUrl: string }): TrackRefType {
  return {
    id: (t.trackId ?? t.id)!,
    title: (t.title || '').slice(0, 300),
    artist: (t.artist || '').slice(0, 300),
    duration: Math.max(0, Math.min(36000, Math.floor(t.duration || 0))),
    thumbnailUrl: isLocalUri(t.thumbnailUrl) ? '' : (t.thumbnailUrl || '').slice(0, 2048),
  };
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) binary += String.fromCharCode(...buf.subarray(i, i + chunk));
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

/** Serializa com ordem de chaves fixa. */
function ordered<T extends Record<string, unknown>>(obj: T, keys: Array<keyof T>): T {
  const out = {} as T;
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

export async function buildBackup(opts: ExportOptions = {}): Promise<BackupV1Type> {
  const db = getDb();
  const now = opts.now ?? new Date();
  const includeCovers = opts.includeCovers ?? true;
  const [playlists, ptracks, history, downloaded, searchHistory, volume, repeatMode] = await Promise.all([
    db.playlists.toArray(),
    db.playlist_tracks.toArray(),
    db.playback_history.toArray(),
    db.downloaded_tracks.toArray(),
    getJsonSetting<string[]>(SETTINGS_KEYS.searchHistory),
    getJsonSetting<number>(SETTINGS_KEYS.playerVolume),
    getJsonSetting<'off' | 'queue' | 'track'>(SETTINGS_KEYS.repeatMode),
  ]);

  const sortedPlaylists = [...playlists].sort(
    (a, b) => b.isSystem - a.isSystem || a.createdAt - b.createdAt || a.id.localeCompare(b.id)
  );
  const outPlaylists: BackupV1Type['playlists'] = [];
  for (const p of sortedPlaylists as PlaylistRecord[]) {
    let coverDataUrl: string | null = null;
    if (includeCovers && p.thumbnailUrl && isLocalUri(p.thumbnailUrl) && p.id !== FAVORITES_PLAYLIST_ID) {
      const blob = await resolveLocalUri(p.thumbnailUrl).catch(() => null);
      if (blob && blob.size > 0) {
        const dataUrl = await blobToDataUrl(blob);
        coverDataUrl = dataUrl.length <= 400_000 ? dataUrl : null;
      }
    }
    outPlaylists.push(
      ordered(
        {
          id: p.id,
          name: (p.name || 'Minha Playlist').slice(0, 120),
          description: p.description ? p.description.slice(0, 1000) : null,
          isSystem: Boolean(p.isSystem),
          createdAt: Math.floor(p.createdAt),
          updatedAt: Math.floor(p.updatedAt),
          coverDataUrl,
        },
        ['id', 'name', 'description', 'isSystem', 'createdAt', 'updatedAt', 'coverDataUrl']
      )
    );
  }

  const validPlaylistIds = new Set(outPlaylists.map((p) => p.id));
  const playlistTracks = ptracks
    .filter((t) => validPlaylistIds.has(t.playlistId) && VIDEO_ID.test(t.trackId))
    .sort((a, b) => a.playlistId.localeCompare(b.playlistId) || a.position - b.position)
    .map((t) =>
      ordered({ playlistId: t.playlistId, position: Math.max(0, Math.floor(t.position)), addedAt: Math.floor(t.addedAt), track: trackRef(t) }, [
        'playlistId',
        'position',
        'addedAt',
        'track',
      ])
    );

  const hist = history
    .filter((h) => VIDEO_ID.test(h.trackId))
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, 500)
    .map((h) => ordered({ playedAt: Math.floor(h.playedAt), track: trackRef(h) }, ['playedAt', 'track']));

  const downloadedTrackRefs = downloaded
    .filter((d) => VIDEO_ID.test(d.id))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((d) => trackRef(d));

  const settings = ordered(
    {
      searchHistory: (Array.isArray(searchHistory) ? searchHistory : []).filter((s) => typeof s === 'string').map((s) => s.slice(0, 200)).slice(0, 12),
      volume: typeof volume === 'number' ? Math.max(0, Math.min(1, volume)) : undefined,
      repeatMode: repeatMode === 'off' || repeatMode === 'queue' || repeatMode === 'track' ? repeatMode : undefined,
    },
    ['searchHistory', 'volume', 'repeatMode']
  );

  return ordered(
    {
      format: 'sonary-backup' as const,
      version: 1 as const,
      exportedAt: now.toISOString(),
      app: { name: 'sonary_web' as const, version: APP_VERSION },
      playlists: outPlaylists,
      playlistTracks,
      history: hist,
      settings,
      downloadedTrackRefs,
    },
    ['format', 'version', 'exportedAt', 'app', 'playlists', 'playlistTracks', 'history', 'settings', 'downloadedTrackRefs']
  );
}

export function serializeBackup(backup: BackupV1Type): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

export function backupFileName(now: Date = new Date()): string {
  return `sonary-backup-v1-${formatDateStamp(now)}.json`;
}

/** Gera e dispara o download do arquivo. */
export async function exportBackupToFile(opts: ExportOptions = {}): Promise<{ fileName: string; bytes: number }> {
  const now = opts.now ?? new Date();
  const text = serializeBackup(await buildBackup({ ...opts, now }));
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const fileName = backupFileName(now);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  await setJsonSetting(SETTINGS_KEYS.backupLastExportAt, now.getTime()).catch(() => {});
  return { fileName, bytes: blob.size };
}
