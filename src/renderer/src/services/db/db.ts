/**
 * Schema Dexie (§6.1): os 7 domínios do sonary.db + o store técnico `media_blobs`.
 * CLIENT-ONLY: nunca importado no SSR (leituras só após o mount, EC-7).
 */
import Dexie, { type EntityTable, type Table } from 'dexie';

export const DB_NAME = 'sonary';
export const FAVORITES_PLAYLIST_ID = '__favorites__';
export const FAVORITES_NAME = 'Músicas Curtidas';
export const FAVORITES_DESCRIPTION = 'Suas faixas favoritas salvas com ❤️';

export interface DownloadedTrackRecord {
  id: string;
  title: string;
  artist: string;
  duration: number;
  /** URL remota original (backup/rede). */
  thumbnailUrl: string;
  /** 'sonary-local:tracks/<id>.m4a' | '.webm' */
  localUri: string;
  /** 'sonary-local:thumbnails/<id>.jpg' */
  localArtworkUri?: string;
  mimeType: string;
  fileSizeBytes: number;
  storageBackend: 'opfs' | 'idb';
  downloadedAt: number;
}

export interface PlaylistRecord {
  id: string;
  name: string;
  description: string | null;
  /** Capa custom: 'sonary-local:playlist_covers/<safeId>_<ts>.jpg' */
  thumbnailUrl: string | null;
  isSystem: 0 | 1;
  createdAt: number;
  updatedAt: number;
}

export interface PlaylistTrackRecord {
  playlistId: string;
  trackId: string;
  title: string;
  artist: string;
  duration: number;
  thumbnailUrl: string;
  position: number;
  addedAt: number;
}

export interface PlaybackHistoryRecord {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  duration: number;
  thumbnailUrl: string;
  playedAt: number;
}

export interface AppSettingRecord {
  key: string;
  /** JSON string (paridade com o app). */
  value: string;
}

export type LyricsCacheType = 'synced' | 'plain' | 'none';

export interface LyricsCacheRecord {
  trackId: string;
  type: LyricsCacheType;
  payload: string;
  updatedAt: number;
}

export type PersistedDownloadStatus = 'pending' | 'downloading' | 'completed' | 'error';

export interface DownloadQueueRecord {
  trackId: string;
  title: string;
  artist: string;
  duration: number;
  thumbnailUrl: string;
  status: PersistedDownloadStatus;
  progress: number;
  error: string | null;
  /** Mantidos por paridade; nunca persistidos na Web (URLs expiram). */
  streamUrl: null;
  headersJson: null;
  position: number;
  createdAt: number;
  updatedAt: number;
}

export type MediaBlobKind = 'track' | 'thumbnail' | 'cover';

export interface MediaBlobRecord {
  path: string;
  kind: MediaBlobKind;
  trackId?: string;
  blob: Blob;
  mimeType: string;
  size: number;
  createdAt: number;
}

export type SonaryDexie = Dexie & {
  downloaded_tracks: EntityTable<DownloadedTrackRecord, 'id'>;
  playlists: EntityTable<PlaylistRecord, 'id'>;
  playlist_tracks: Table<PlaylistTrackRecord, [string, string]>;
  playback_history: EntityTable<PlaybackHistoryRecord, 'id'>;
  app_settings: EntityTable<AppSettingRecord, 'key'>;
  lyrics_cache: EntityTable<LyricsCacheRecord, 'trackId'>;
  download_queue: EntityTable<DownloadQueueRecord, 'trackId'>;
  media_blobs: EntityTable<MediaBlobRecord, 'path'>;
};

export const SCHEMA_V1 = {
  downloaded_tracks: '&id, downloadedAt',
  playlists: '&id, updatedAt, isSystem',
  playlist_tracks: '&[playlistId+trackId], [playlistId+position], trackId, playlistId',
  playback_history: '&id, playedAt, trackId',
  app_settings: '&key',
  lyrics_cache: '&trackId, updatedAt',
  download_queue: '&trackId, [position+createdAt], status',
  media_blobs: '&path, kind, trackId',
} as const;

function favoritesRecord(now: number): PlaylistRecord {
  return {
    id: FAVORITES_PLAYLIST_ID,
    name: FAVORITES_NAME,
    description: FAVORITES_DESCRIPTION,
    thumbnailUrl: null,
    isSystem: 1,
    createdAt: now,
    updatedAt: now,
  };
}

type DbEventListener = (event: 'versionchange' | 'blocked') => void;
const dbEventListeners = new Set<DbEventListener>();

/** UI: toast "Nova versão do Sonary aberta em outra aba — recarregue". */
export function onDatabaseEvent(listener: DbEventListener): () => void {
  dbEventListeners.add(listener);
  return () => dbEventListeners.delete(listener);
}

export function createSonaryDexie(name = DB_NAME): SonaryDexie {
  const db = new Dexie(name) as SonaryDexie;
  db.version(1).stores(SCHEMA_V1);

  db.on('populate', (tx) => {
    tx.table('playlists').add(favoritesRecord(Date.now()));
  });

  // Idempotente: populate só roda na criação; ready garante a playlist de sistema em todo open.
  db.on(
    'ready',
    async (vipDb) => {
      const d = vipDb as SonaryDexie;
      const existing = await d.playlists.get(FAVORITES_PLAYLIST_ID);
      if (!existing) {
        await d.playlists.put(favoritesRecord(Date.now()));
      }
    },
    true
  );

  db.on('versionchange', () => {
    db.close({ disableAutoOpen: false });
    for (const l of dbEventListeners) l('versionchange');
    return false;
  });
  db.on('blocked', () => {
    for (const l of dbEventListeners) l('blocked');
  });
  return db;
}

let instance: SonaryDexie | null = null;

export function getDb(): SonaryDexie {
  if (!instance) instance = createSonaryDexie();
  return instance;
}

/** Só testes: fecha e descarta a instância (o setup apaga o banco em seguida). */
export async function resetDatabaseForTests(): Promise<void> {
  if (instance) {
    instance.close();
    instance = null;
  }
  await Dexie.delete(DB_NAME);
}

// ——— Notificação entre abas ———

export type DbChangeMessage =
  | { type: 'downloads-changed' }
  | { type: 'playlists-changed'; playlistId?: string }
  | { type: 'settings-changed'; key?: string }
  | { type: 'all' };

let dbChannel: BroadcastChannel | null = null;

export function getDbChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!dbChannel) dbChannel = new BroadcastChannel('sonary:db');
  return dbChannel;
}

export function broadcastDbChange(message: DbChangeMessage): void {
  try {
    getDbChannel()?.postMessage(message);
  } catch {
    // canal indisponível (ex.: SSR/teste)
  }
}
