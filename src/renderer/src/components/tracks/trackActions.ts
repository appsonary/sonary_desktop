/**
 * Ações de faixa centralizadas (menus, linhas, drawer). Ligadas ao orchestrator e à fila de downloads,
 * com os toasts do app.
 */
import type { TrackSummary } from '@/media-provider/contracts';
import { formatDurationSeconds } from '@/shared/trackMetadata';
import { getOrchestrator } from '@/services/player/runtime';
import type { PlaybackContext, SelectTrackOptions } from '@/services/player/types';
import { toggleFavorite as dbToggleFavorite } from '@/services/db/favorites';
import { isDownloaded } from '@/services/db/downloadedTracks';
import { ensurePersistence } from '@/services/storage/quota';
import { getDownloadQueue, getDownloadQueueController } from '@/services/downloads/downloadQueue';
import { exportTrackToDevice, ExportUnavailableError } from '@/services/downloads/exportToDevice';
import { toast, useUiStore } from '@/stores/uiStore';

export type TrackLike = Pick<TrackSummary, 'id' | 'title' | 'artist' | 'duration' | 'thumbnailUrl'> & { formattedDuration?: string; album?: string };

export function asSummary(t: TrackLike): TrackSummary {
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    duration: t.duration,
    formattedDuration: t.formattedDuration || formatDurationSeconds(t.duration),
    thumbnailUrl: t.thumbnailUrl,
    ...(t.album ? { album: t.album } : {}),
  };
}

export function playTrack(track: TrackLike, index: number | undefined, options: SelectTrackOptions = {}): void {
  void getOrchestrator().selectTrack(asSummary(track), index, options);
}

export function playFromList(list: TrackLike[], index: number, context: Omit<PlaybackContext, 'tracks'> & { tracks?: TrackSummary[] }): void {
  const tracks = context.tracks ?? list.map(asSummary);
  if (context.type === 'playlist') {
    playTrack(list[index], index, { resetQueueForPlaylist: true, context: { type: 'playlist', id: context.id, tracks } });
  } else {
    playTrack(list[index], index, { context: { type: context.type, id: context.id, tracks } });
  }
}

export function playCollection(list: TrackLike[], opts: { shuffle?: boolean; playlistId?: string } = {}): void {
  if (list.length === 0) return;
  void getOrchestrator().playPlaylist(list.map(asSummary), 0, opts);
}

export function playNext(track: TrackLike): void {
  getOrchestrator().playNext(asSummary(track));
}

export function addToQueue(track: TrackLike): void {
  getOrchestrator().addToQueue(asSummary(track));
}

export async function toggleFavorite(track: TrackLike): Promise<boolean> {
  void ensurePersistence();
  try {
    const liked = await dbToggleFavorite(asSummary(track));
    toast(liked ? 'Adicionada às Músicas Curtidas' : 'Removida das Músicas Curtidas', 'success');
    return liked;
  } catch {
    toast('Não foi possível atualizar as Músicas Curtidas.', 'error');
    return false;
  }
}

/** = handleDownload do App.tsx */
export async function saveOffline(track: TrackLike): Promise<void> {
  if (await isDownloaded(track.id)) {
    toast(`"${track.title}" já está salva em Baixadas`, 'success');
    return;
  }
  const result = await getDownloadQueueController().enqueueDownload(asSummary(track));
  if (result === 'already_queued') {
    toast(`"${track.title}" já está na fila de downloads`, 'success');
    return;
  }
  if (result === 'queued') {
    const n = getDownloadQueue().filter((i) => i.status === 'pending' || i.status === 'downloading').length;
    toast(`"${track.title}" adicionada à fila (${n} na fila)`, 'success');
    return;
  }
  toast(`Baixando "${track.title}"...`, 'success');
}

export async function saveManyOffline(tracks: TrackLike[], kind: 'playlist' | 'album' = 'playlist'): Promise<void> {
  if (tracks.length === 0) return;
  const res = await getDownloadQueueController().enqueuePlaylistDownload(tracks.map(asSummary));
  if (res.enqueuedCount === 0 && res.alreadyQueuedCount === 0) {
    toast(kind === 'album' ? 'Todas as faixas deste álbum já estão salvas offline' : 'Todas as músicas da playlist já estão salvas em Baixadas', 'success');
    return;
  }
  if (res.enqueuedCount === 0) {
    toast(kind === 'album' ? 'As faixas deste álbum já estão na fila de downloads' : 'As músicas desta playlist já estão na fila de downloads', 'success');
    return;
  }
  if (!res.hadActiveBefore && res.enqueuedCount === 1) {
    toast(`Baixando "${tracks.find((t) => t)!.title}"...`, 'success');
    return;
  }
  toast(`${res.enqueuedCount} ${res.enqueuedCount === 1 ? 'música adicionada' : 'músicas adicionadas'} à fila de downloads`, 'success');
}

export async function exportFile(track: TrackLike): Promise<void> {
  try {
    const { fileName } = await exportTrackToDevice(asSummary(track));
    toast(`Escolha onde salvar "${fileName}"`, 'info');
  } catch (err) {
    toast(err instanceof ExportUnavailableError ? err.message : 'Não foi possível exportar o arquivo.', 'error', {
      action: { label: 'Tentar novamente', onClick: () => void exportFile(track) },
    });
  }
}

export function openAddToPlaylist(track: TrackLike): void {
  useUiStore.getState().setAddToPlaylistTrack({
    id: track.id,
    title: track.title,
    artist: track.artist,
    duration: track.duration,
    thumbnailUrl: track.thumbnailUrl,
  });
}

/** URL da página do artista por nome (fallback quando não há channelId). */
export function artistHref(name: string, channelId?: string): string {
  if (channelId && /^UC[a-zA-Z0-9_-]{22}$/.test(channelId)) return `/artist/${channelId}?name=${encodeURIComponent(name)}`;
  return `/artist/by-name?name=${encodeURIComponent(name)}`;
}
