/** Tipos públicos dos repositórios (paridade com sonary_app/services/database.ts). */

export interface DownloadedTrack {
  id: string;
  title: string;
  artist: string;
  duration: number;
  thumbnailUrl: string;
  localUri: string;
  downloadedAt: number;
  localArtworkUri?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  storageBackend?: 'opfs' | 'idb';
}

export interface PlaylistSummary {
  id: string;
  name: string;
  description: string | null;
  thumbnailUrl: string | null;
  hasCustomCover: boolean;
  coverThumbnails: string[];
  isSystem: boolean;
  trackCount: number;
  totalDuration: number;
  createdAt: number;
  updatedAt: number;
}

export interface PlaylistTrackItem {
  playlistId: string;
  id: string;
  trackId: string;
  title: string;
  artist: string;
  duration: number;
  thumbnailUrl: string;
  position: number;
  addedAt: number;
  localUri?: string | null;
  isDownloaded: boolean;
}

export interface PlaylistDetail extends PlaylistSummary {
  tracks: PlaylistTrackItem[];
}

export interface TrackInput {
  id: string;
  title: string;
  artist: string;
  duration: number;
  thumbnailUrl: string;
}

export interface HistoryTrackItem {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  thumbnailUrl: string;
  duration: number;
  playedAt: number;
}
