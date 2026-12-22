/** Retomada de sessão (app_settings['playback_session']). */
import type { PlaybackSessionState } from '@/services/player/types';
import { getJsonSetting, setJsonSetting, SETTINGS_KEYS } from './settings';

export async function savePlaybackSession(state: PlaybackSessionState): Promise<void> {
  await setJsonSetting(SETTINGS_KEYS.playbackSession, state);
}

export async function getPlaybackSession(): Promise<PlaybackSessionState | null> {
  const value = await getJsonSetting<PlaybackSessionState>(SETTINGS_KEYS.playbackSession);
  if (!value || typeof value !== 'object' || !value.track?.id) return null;
  return value;
}
