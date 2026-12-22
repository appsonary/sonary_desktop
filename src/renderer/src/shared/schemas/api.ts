/**
 * Schemas zod equivalentes a src/media-provider/contracts.ts (§4.4).
 * Validam a SAÍDA dos handlers em NODE_ENV !== 'production' e a ENTRADA no catalogClient.
 */
import { z } from 'zod';

export const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
export const CHANNEL_ID_REGEX = /^UC[a-zA-Z0-9_-]{22}$/;
export const BROWSE_ID_REGEX = /^[A-Za-z0-9_-]{2,64}$/;

export const VideoIdSchema = z.string().regex(VIDEO_ID_REGEX);

export const TrackSummarySchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  artist: z.string(),
  album: z.string().optional(),
  duration: z.number().min(0),
  formattedDuration: z.string(),
  thumbnailUrl: z.string(),
});

export const ArtistSearchResultSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  subtitle: z.string().optional(),
  thumbnailUrl: z.string(),
});

export const SearchPageResultSchema = z.object({
  tracks: z.array(TrackSummarySchema),
  artists: z.array(ArtistSearchResultSchema).optional(),
  continuationToken: z.string().nullable(),
});

export const SearchApiResultSchema = SearchPageResultSchema.extend({
  kind: z.enum(['search', 'direct-link']),
});

export const RadioResultSchema = z.object({
  seedId: z.string(),
  title: z.string(),
  tracks: z.array(TrackSummarySchema),
  continuationToken: z.string().optional(),
});

export const RelatedContentPayloadSchema = z.object({
  videoId: z.string(),
  relatedTracks: z.array(TrackSummarySchema),
  artistRadioPrompt: z
    .object({ title: z.string(), subtitle: z.string(), thumbnailUrl: z.string() })
    .optional(),
});

const AlbumTypeSchema = z.enum(['album', 'single', 'ep']);

export const ArtistAlbumSummarySchema = z.object({
  browseId: z.string(),
  title: z.string(),
  year: z.string().optional(),
  subtitle: z.string().optional(),
  thumbnailUrl: z.string(),
  type: AlbumTypeSchema,
});

export const AlbumDetailSchema = z.object({
  browseId: z.string(),
  title: z.string(),
  artist: z.string(),
  year: z.string().optional(),
  type: AlbumTypeSchema,
  thumbnailUrl: z.string(),
  trackCount: z.number(),
  totalDuration: z.number(),
  tracks: z.array(TrackSummarySchema),
});

export const ArtistProfileSchema = z.object({
  name: z.string(),
  channelId: z.string().optional(),
  avatarUrl: z.string(),
  bannerUrl: z.string().optional(),
  subtitle: z.string().optional(),
  bio: z.string().optional(),
  subscriberCountText: z.string().optional(),
  monthlyListenersText: z.string().optional(),
  songsBrowseId: z.string().optional(),
  songsBrowseParams: z.string().optional(),
  topTracks: z.array(TrackSummarySchema),
  albums: z.array(ArtistAlbumSummarySchema),
  singles: z.array(ArtistAlbumSummarySchema),
  relatedArtists: z.array(ArtistSearchResultSchema).optional(),
});

export const VideoMetadataSchema = z.strictObject({
  videoId: VideoIdSchema,
  title: z.string(),
  artist: z.string(),
  duration: z.number().min(0),
  thumbnailUrl: z.string(),
});

export const ApiErrorCodeSchema = z.enum([
  'BAD_REQUEST',
  'PROVIDER_UNAVAILABLE',
  'INVALID_UPSTREAM',
  'RATE_LIMITED',
  'NOT_FOUND',
  'INTERNAL',
  'OFFLINE',
]);

export const ApiErrorEnvelopeSchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string(),
    details: z.record(z.string(), z.string()).optional(),
  }),
});

export const HealthSchema = z.object({ ok: z.literal(true), ts: z.number() });
