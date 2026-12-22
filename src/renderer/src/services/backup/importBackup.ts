/**
 * Import do backup (§6.11): ≤ 25 MB → JSON.parse → BackupV1.safeParse (erros por caminho,
 * version ≠ 1 com mensagem própria) → prévia → Mesclar | Substituir → (opcional) re-enfileirar.
 * Tudo numa transação Dexie rw sobre playlists, playlist_tracks, playback_history e app_settings.
 * NUNCA toca downloaded_tracks, media_blobs, download_queue nem arquivos OPFS.
 */
import type { TrackSummary } from '@/media-provider/contracts';
import { BACKUP_MAX_FILE_BYTES, BackupV1, type BackupV1Type } from '@/shared/schemas/backup';
import { formatDurationSeconds } from '@/shared/trackMetadata';
import { broadcastDbChange, FAVORITES_DESCRIPTION, FAVORITES_NAME, FAVORITES_PLAYLIST_ID, getDb } from '../db/db';
import { invalidateDatabaseCaches } from '../db/l1Cache';
import { SETTINGS_KEYS } from '../db/settings';
import { getMediaBackend, paths } from '../storage/mediaStore';
import { ensurePersistence } from '../storage/quota';
import { toLocalUri } from '../storage/types';
import {
  historyFromBackup,
  mergeHistory,
  mergePlaylist,
  mergePlaylistTracks,
  mergeSearchHistory,
  normalizeIncomingPlaylist,
  playlistTracksFromBackup,
} from './mergeStrategy';

export type ImportMode = 'merge' | 'replace';

export class BackupValidationError extends Error {
  constructor(
    message: string,
    public readonly issues: string[] = []
  ) {
    super(message);
    this.name = 'BackupValidationError';
  }
}

export interface BackupPreview {
  playlists: number;
  tracks: number;
  favorites: number;
  history: number;
  downloaded: number;
}

export function describePreview(p: BackupPreview): string {
  return `${p.playlists} playlists, ${p.tracks} faixas, ${p.favorites} favoritos, ${p.history} históricos`;
}

export function parseBackupText(text: string): BackupV1Type {
  if (new Blob([text]).size > BACKUP_MAX_FILE_BYTES) {
    throw new BackupValidationError('Arquivo de backup maior que 25 MB.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupValidationError('Arquivo inválido: não é um JSON.');
  }
  const r = raw as { format?: unknown; version?: unknown };
  if (r && typeof r === 'object' && r.format === 'sonary-backup' && r.version !== 1) {
    throw new BackupValidationError(`Versão de backup não suportada (${String(r.version)}). Atualize o Sonary para importar este arquivo.`);
  }
  const parsed = BackupV1.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`);
    throw new BackupValidationError('Backup inválido ou corrompido.', issues);
  }
  return parsed.data;
}

export async function readBackupFile(file: Blob): Promise<BackupV1Type> {
  if (file.size > BACKUP_MAX_FILE_BYTES) throw new BackupValidationError('Arquivo de backup maior que 25 MB.');
  return parseBackupText(await file.text());
}

export function previewBackup(b: BackupV1Type): BackupPreview {
  return {
    playlists: b.playlists.filter((p) => p.id !== FAVORITES_PLAYLIST_ID).length,
    tracks: b.playlistTracks.filter((t) => t.playlistId !== FAVORITES_PLAYLIST_ID).length,
    favorites: b.playlistTracks.filter((t) => t.playlistId === FAVORITES_PLAYLIST_ID).length,
    history: b.history.length,
    downloaded: b.downloadedTrackRefs.length,
  };
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/jpeg' });
  } catch {
    return null;
  }
}

/** Grava capas ANTES da transação (OPFS não participa da transação IDB). */
async function writeCovers(b: BackupV1Type, stamp: number): Promise<Map<string, string>> {
  const uris = new Map<string, string>();
  const withCover = b.playlists.filter((p) => p.coverDataUrl && p.id !== FAVORITES_PLAYLIST_ID);
  if (withCover.length === 0) return uris;
  const backend = await getMediaBackend();
  for (const p of withCover) {
    const blob = dataUrlToBlob(p.coverDataUrl!);
    if (!blob || blob.size === 0) continue;
    const path = paths.cover(p.id, stamp);
    await backend.writeBlob(path, blob).catch(() => {});
    uris.set(p.id, toLocalUri(path));
  }
  return uris;
}

export interface ImportOptions {
  mode: ImportMode;
  /** "Re-enfileirar X faixas que estavam baixadas" (default off) */
  requeueDownloads?: boolean;
  enqueuePlaylistDownload?: (tracks: TrackSummary[]) => Promise<unknown>;
  now?: number;
}

export interface ImportReport {
  mode: ImportMode;
  playlists: number;
  playlistTracks: number;
  history: number;
  requeued: number;
}

export async function importBackup(b: BackupV1Type, opts: ImportOptions): Promise<ImportReport> {
  void ensurePersistence();
  const db = getDb();
  const now = opts.now ?? Date.now();
  const coverUris = await writeCovers(b, now);
  const incomingPlaylists = b.playlists.map((p) => normalizeIncomingPlaylist(p, coverUris.get(p.id) ?? null));
  const incomingIds = new Set(incomingPlaylists.map((p) => p.id));
  const incomingTracks = b.playlistTracks.filter((t) => incomingIds.has(t.playlistId) || t.playlistId === FAVORITES_PLAYLIST_ID);

  const report = await db.transaction('rw', [db.playlists, db.playlist_tracks, db.playback_history, db.app_settings], async () => {
    let playlistsWritten = 0;
    let tracksWritten = 0;
    let historyCount = 0;
    if (opts.mode === 'replace') {
      await db.playlists.clear();
      await db.playlist_tracks.clear();
      await db.playback_history.clear();
      const hasFav = incomingPlaylists.some((p) => p.id === FAVORITES_PLAYLIST_ID);
      await db.playlists.bulkPut([
        ...(hasFav
          ? []
          : [{ id: FAVORITES_PLAYLIST_ID, name: FAVORITES_NAME, description: FAVORITES_DESCRIPTION, thumbnailUrl: null, isSystem: 1 as const, createdAt: now, updatedAt: now }]),
        ...incomingPlaylists,
      ]);
      playlistsWritten = incomingPlaylists.length;
      const tracks = playlistTracksFromBackup(incomingTracks);
      await db.playlist_tracks.bulkPut(tracks);
      tracksWritten = tracks.length;
      const hist = historyFromBackup(b.history);
      await db.playback_history.bulkPut(hist);
      historyCount = hist.length;
      await db.app_settings.put({ key: SETTINGS_KEYS.searchHistory, value: JSON.stringify(b.settings.searchHistory.slice(0, 12)) });
      if (b.settings.volume !== undefined) await db.app_settings.put({ key: SETTINGS_KEYS.playerVolume, value: JSON.stringify(b.settings.volume) });
      if (b.settings.repeatMode !== undefined) await db.app_settings.put({ key: SETTINGS_KEYS.repeatMode, value: JSON.stringify(b.settings.repeatMode) });
    } else {
      const localPlaylists = await db.playlists.toArray();
      const byId = new Map(localPlaylists.map((p) => [p.id, p]));
      const merged = incomingPlaylists.map((p) => mergePlaylist(byId.get(p.id), p));
      await db.playlists.bulkPut(merged);
      playlistsWritten = merged.length;
      const localTracks = await db.playlist_tracks.toArray();
      const additions = mergePlaylistTracks(localTracks, incomingTracks);
      await db.playlist_tracks.bulkPut(additions);
      tracksWritten = additions.length;
      const localHistory = await db.playback_history.toArray();
      const mergedHistory = mergeHistory(localHistory, b.history);
      await db.playback_history.clear();
      await db.playback_history.bulkPut(mergedHistory);
      historyCount = mergedHistory.length;
      const row = await db.app_settings.get(SETTINGS_KEYS.searchHistory);
      let localSearch: string[] = [];
      try {
        localSearch = row ? JSON.parse(row.value) : [];
      } catch {
        localSearch = [];
      }
      await db.app_settings.put({
        key: SETTINGS_KEYS.searchHistory,
        value: JSON.stringify(mergeSearchHistory(Array.isArray(localSearch) ? localSearch : [], b.settings.searchHistory)),
      });
      // volume/repeatMode locais mantidos
    }
    return { playlists: playlistsWritten, playlistTracks: tracksWritten, history: historyCount };
  });

  invalidateDatabaseCaches();
  broadcastDbChange({ type: 'all' });

  let requeued = 0;
  if (opts.requeueDownloads && opts.enqueuePlaylistDownload) {
    const downloaded = new Set((await db.downloaded_tracks.toCollection().primaryKeys()).map(String));
    const pending = b.downloadedTrackRefs
      .filter((t) => !downloaded.has(t.id))
      .map((t) => ({ ...t, formattedDuration: formatDurationSeconds(t.duration) }));
    if (pending.length > 0) {
      await opts.enqueuePlaylistDownload(pending);
      requeued = pending.length;
    }
  }
  return { mode: opts.mode, ...report, requeued };
}
