/** app_settings (key/value JSON string, paridade). */
import { getDb } from './db';

export const SETTINGS_KEYS = {
  playbackSession: 'playback_session',
  searchHistory: 'search_history',
  playerVolume: 'player_volume',
  playerMuted: 'player_muted',
  repeatMode: 'repeat_mode',
  sidebarCollapsed: 'sidebar_collapsed',
  storagePersistState: 'storage_persist_state',
  androidReleaseCache: 'android_release_cache',
  backupLastExportAt: 'backup_last_export_at',
  downloadLeader: 'download_leader',
} as const;

export async function getAppSetting(key: string): Promise<string | null> {
  if (!key) return null;
  const row = await getDb().app_settings.get(key);
  return row?.value ?? null;
}

export async function setAppSetting(key: string, value: string): Promise<void> {
  if (!key) return;
  await getDb().app_settings.put({ key, value });
}

export async function deleteAppSetting(key: string): Promise<void> {
  await getDb().app_settings.delete(key);
}

export async function getJsonSetting<T>(key: string): Promise<T | null> {
  const raw = await getAppSetting(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setJsonSetting(key: string, value: unknown): Promise<void> {
  await setAppSetting(key, JSON.stringify(value));
}
