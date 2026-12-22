import type { TrackSummary } from '@/media-provider/contracts';

export type RepeatMode = 'off' | 'queue' | 'track'; // ciclo do app: Off → Queue → Track → Off
export type SourceKind = 'offline' | 'direct';
export type PlaybackStatus =
  | 'idle'
  | 'resolving'
  | 'loading'
  | 'ready'
  | 'blocked'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'recovering'
  | 'ended'
  | 'error';
export type PlaybackContextType = 'search' | 'downloads' | 'playlist';

export interface QueueTrackInput {
  id: string;
  title: string;
  artist: string;
  duration: number;
  thumbnailUrl: string;
  album?: string;
}

export interface QueueTrack extends QueueTrackInput {
  /** Único por entrada (chave React); `id` pode repetir. */
  uid: string;
}

export interface PlaybackContext {
  type: PlaybackContextType;
  id?: string;
  tracks: TrackSummary[];
}

export interface ActiveSource {
  kind: SourceKind;
  mimeType?: string;
  resolvedAt: number;
}

/** Formato de app_settings['playback_session'] (paridade com o app). */
export interface PlaybackSessionState {
  track: QueueTrackInput;
  positionSec: number;
  playlistContext?: { type: PlaybackContextType };
  savedAt: number;
}

export interface PlayerSnapshot {
  queue: QueueTrack[];
  activeIndex: number;
  originalQueue: QueueTrack[];
  isShuffleActive: boolean;
  repeatMode: RepeatMode;
  status: PlaybackStatus;
  position: number;
  duration: number;
  buffered: number;
  volume: number;
  muted: boolean;
  source: ActiveSource | null;
  needsUserGesture: boolean;
  restoredSession: PlaybackSessionState | null;
  context: PlaybackContext;
  queueGeneration: number;
  isLoadingAudio: boolean;
  isLoadingRadio: boolean;
  error: string | null;
}

export interface SelectTrackOptions {
  resetQueueForPlaylist?: boolean;
  preservePlaylistContext?: boolean;
  initialShuffle?: boolean;
  context?: PlaybackContext;
}

export const BUFFERING_STATUSES: ReadonlySet<PlaybackStatus> = new Set([
  'resolving',
  'loading',
  'buffering',
  'recovering',
]);

export function isBufferingStatus(status: PlaybackStatus): boolean {
  return BUFFERING_STATUSES.has(status);
}
