/**
 * Schema do backup portável `sonary-backup-v1.json` (§6.11).
 */
import { z } from 'zod';
import { VIDEO_ID_REGEX } from './api';

export const VideoId = z.string().regex(VIDEO_ID_REGEX);

export const TrackRef = z.object({
  id: VideoId,
  title: z.string().max(300),
  artist: z.string().max(300),
  duration: z.number().int().min(0).max(36000),
  thumbnailUrl: z.string().max(2048),
});

export const PLAYLIST_ID_REGEX = /^(pl_[0-9]+_[a-z0-9]{1,12}|__favorites__)$/;

export const BackupPlaylist = z.object({
  id: z.string().regex(PLAYLIST_ID_REGEX),
  name: z.string().min(1).max(120),
  description: z.string().max(1000).nullable(),
  isSystem: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  coverDataUrl: z.string().startsWith('data:image/jpeg;base64,').max(400_000).nullable(),
});

export const BackupV1 = z.object({
  format: z.literal('sonary-backup'),
  version: z.literal(1),
  exportedAt: z.string().datetime(),
  app: z.object({ name: z.literal('sonary_web'), version: z.string() }),
  playlists: z.array(BackupPlaylist).max(2000),
  playlistTracks: z
    .array(z.object({ playlistId: z.string(), position: z.number().int().min(0), addedAt: z.number().int(), track: TrackRef }))
    .max(200_000),
  history: z.array(z.object({ playedAt: z.number().int(), track: TrackRef })).max(500),
  settings: z.object({
    searchHistory: z.array(z.string().max(200)).max(12),
    volume: z.number().min(0).max(1).optional(),
    repeatMode: z.enum(['off', 'queue', 'track']).optional(),
  }),
  downloadedTrackRefs: z.array(TrackRef).max(20_000),
});

export type BackupV1Type = z.infer<typeof BackupV1>;
export type TrackRefType = z.infer<typeof TrackRef>;

export const BACKUP_MAX_FILE_BYTES = 25 * 1024 * 1024;
