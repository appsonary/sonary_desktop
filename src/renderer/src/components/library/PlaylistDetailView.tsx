/**
 * /playlist/[id] (§7.10): cabeçalho tingido pela capa, Tocar (pill branca), Aleatório, Baixar playlist,
 * editar (nome, descrição, capa), excluir (oculto para __favorites__), modo reordenar
 * (reorderPlaylistTracks). Tocar → selectTrack(t, i, { resetQueueForPlaylist, context playlist }).
 */
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowUp, Check, Play, Shuffle, X } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { useState } from 'react';
import { usePlaylistDetailLive } from '@/hooks/useLibrary';
import { useFavoriteIds } from '@/hooks/useLiveIds';
import { deletePlaylist, removeTrackFromPlaylist, reorderPlaylistTracks } from '@/services/db/playlists';
import { formatShortDate, formatTotalDuration, formatTrackCount } from '@/shared/format';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { IconButton } from '@/components/ui/IconButton';
import { TrackRow, TrackTableHeader } from '@/components/tracks/TrackRow';
import { playCollection, playTrack, saveManyOffline } from '@/components/tracks/trackActions';
import { TrackRowSkeleton } from '@/components/visual/TrackRowSkeleton';
import { useArtworkLyricsPalette } from '@/hooks/useArtworkPalette';
import { useLocalAssetUrl } from '@/hooks/useLocalAssetUrl';
import { toast } from '@/stores/uiStore';
import { PlaylistCover } from './PlaylistCover';
import { PlaylistOptionsMenu } from './PlaylistOptionsMenu';
import { EditPlaylistDialog } from './EditPlaylistDialog';
import { TrackThumb } from '@/components/tracks/TrackThumb';

/** Curtidas usam o vermelho da marca; as demais, a cor dominante da capa. */
const FAVORITES_TINT = '#6E000D';

export function PlaylistDetailView({ id }: { id: string }) {
  const router = useRouter();
  const detail = usePlaylistDetailLive(id);
  const favoriteIds = useFavoriteIds();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reorder, setReorder] = useState<string[] | null>(null);

  const coverUri = detail && !detail.isSystem ? (detail.hasCustomCover ? detail.thumbnailUrl : (detail.coverThumbnails[0] ?? detail.thumbnailUrl)) : null;
  const coverUrl = useLocalAssetUrl(coverUri);
  const palette = useArtworkLyricsPalette(coverUri, coverUrl);

  if (detail === undefined) {
    return (
      <div className="px-4 pt-8 md:px-8">
        <TrackRowSkeleton rows={8} />
      </div>
    );
  }
  if (detail === null) {
    return (
      <div className="flex flex-col items-center gap-4 px-6 py-20 text-center">
        <p className="text-track text-secondary">Playlist não encontrada.</p>
        <Button onClick={() => router.push('/playlists')}>Ver biblioteca</Button>
      </div>
    );
  }

  const tracks = detail.tracks;
  const context = { type: 'playlist' as const, id: detail.id, tracks: tracks.map((t) => ({ id: t.trackId, title: t.title, artist: t.artist, duration: t.duration, formattedDuration: '', thumbnailUrl: t.thumbnailUrl })) };
  const asTrack = (t: (typeof tracks)[number]) => ({ id: t.trackId, title: t.title, artist: t.artist, duration: t.duration, thumbnailUrl: t.thumbnailUrl });

  const doDelete = async () => {
    const ok = await deletePlaylist(detail.id);
    setConfirmDelete(false);
    if (ok) {
      toast(`Playlist "${detail.name}" excluída`, 'success');
      router.push('/playlists');
    }
  };

  const moveInReorder = (from: number, to: number) => {
    setReorder((ids) => {
      if (!ids || to < 0 || to >= ids.length) return ids;
      const next = [...ids];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      return next;
    });
  };

  const saveReorder = async () => {
    if (reorder) await reorderPlaylistTracks(detail.id, reorder);
    setReorder(null);
    toast('Ordem da playlist salva', 'success');
  };

  const byId = new Map(tracks.map((t) => [t.trackId, t]));

  return (
    <article className="relative min-h-dvh pb-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[460px]"
        style={{ background: `linear-gradient(to bottom, ${detail.isSystem ? FAVORITES_TINT : palette.topColor}, transparent)` }}
      />
      <div className="relative flex flex-col gap-6 px-4 pt-[calc(8px+env(safe-area-inset-top))] md:px-8 md:pt-6">
        <div className="flex items-center justify-between">
          <IconButton label="Voltar" onClick={() => router.back()}>
            <ArrowLeft size={22} />
          </IconButton>
          <PlaylistOptionsMenu
            isSystem={detail.isSystem}
            onEdit={() => setEditing(true)}
            onDelete={() => setConfirmDelete(true)}
            onReorder={() => (reorder ? void saveReorder() : setReorder(tracks.map((t) => t.trackId)))}
            onDownload={() => void saveManyOffline(tracks.map(asTrack))}
            onShuffle={() => playCollection(tracks.map(asTrack), { shuffle: true, playlistId: detail.id })}
            reorderActive={Boolean(reorder)}
          />
        </div>
        <header className="flex flex-col items-center gap-4 text-center md:flex-row md:items-end md:gap-7 md:text-left">
          <div className="w-[min(48vw,200px)] shrink-0 overflow-hidden rounded-card shadow-[0_8px_24px_rgba(0,0,0,0.45)] md:w-[180px] lg:w-[232px]">
            <PlaylistCover playlist={detail} />
          </div>
          <div className="min-w-0 md:pb-1">
            <p className="text-caption font-medium text-text">Playlist</p>
            {/* Nomes longos encolhem para não empurrar as ações para fora da primeira dobra */}
            <h1 className={`line-clamp-3 pb-1 text-display font-extrabold tracking-[-0.03em] break-words text-text ${detail.name.length > 24 ? 'md:text-[36px] md:leading-[42px] xl:text-[48px] xl:leading-[56px]' : 'md:text-[40px] md:leading-[48px] lg:text-[56px] lg:leading-[64px] xl:text-hero xl:leading-[80px]'}`}>{detail.name}</h1>
            {detail.description ? <p className="mt-2 line-clamp-2 max-w-[640px] px-4 text-track text-text md:px-0">{detail.description}</p> : null}
            <p className="tabular mt-2 text-track text-text">
              {formatTrackCount(detail.trackCount)}
              {detail.totalDuration > 0 ? ` • ${formatTotalDuration(detail.totalDuration)}` : ''}
            </p>
          </div>
        </header>

        <div className="flex flex-wrap items-center justify-center gap-2.5 md:justify-start">
          <Button variant="primary" size="lg" icon={<Play size={18} className="fill-inverse" aria-hidden />} disabled={tracks.length === 0} onClick={() => playCollection(tracks.map(asTrack), { playlistId: detail.id })}>
            Tocar
          </Button>
          <Button size="lg" icon={<Shuffle size={18} aria-hidden />} disabled={tracks.length === 0} onClick={() => playCollection(tracks.map(asTrack), { shuffle: true, playlistId: detail.id })}>
            Aleatório
          </Button>
          <Button size="lg" icon={<ArrowDownToLine size={18} aria-hidden />} disabled={tracks.length === 0} onClick={() => void saveManyOffline(tracks.map(asTrack))}>
            Baixar playlist
          </Button>
          {reorder ? (
            <>
              <Button pill variant="brand" icon={<Check size={18} />} onClick={() => void saveReorder()}>
                Salvar ordem
              </Button>
              <Button pill variant="ghost" icon={<X size={18} />} onClick={() => setReorder(null)}>
                Cancelar
              </Button>
            </>
          ) : null}
        </div>

        {tracks.length === 0 ? (
          <p className="py-10 text-center text-track text-secondary">
            {detail.isSystem ? 'Toque no coração das músicas para salvá-las aqui.' : 'Esta playlist está vazia. Use “Adicionar à playlist” no menu de uma faixa.'}
          </p>
        ) : reorder ? (
          <ol aria-label="Reordenar faixas" className="flex flex-col">
            {reorder.map((tid, i) => {
              const t = byId.get(tid)!;
              return (
                <li key={tid} className="flex min-h-[60px] items-center gap-3 rounded-card px-2 hover:bg-card">
                  <span className="tabular w-6 text-center text-caption text-secondary">{i + 1}</span>
                  <TrackThumb src={t.thumbnailUrl} size={44} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-track font-semibold text-text">{t.title}</span>
                    <span className="truncate text-caption text-secondary">{t.artist}</span>
                  </span>
                  <IconButton label={`Mover ${t.title} para cima`} disabled={i === 0} onClick={() => moveInReorder(i, i - 1)}>
                    <ArrowUp size={18} />
                  </IconButton>
                  <IconButton label={`Mover ${t.title} para baixo`} disabled={i === reorder.length - 1} onClick={() => moveInReorder(i, i + 1)}>
                    <ArrowDown size={18} />
                  </IconButton>
                </li>
              );
            })}
          </ol>
        ) : (
          <div>
            <TrackTableHeader metaLabel="Adicionada em" showStatus />
            <div role="list" aria-label="Faixas da playlist">
            {tracks.map((t, i) => (
              <div role="listitem" key={t.trackId}>
                <TrackRow
                  track={asTrack(t)}
                  index={i}
                  showIndex
                  showStatus
                  meta={formatShortDate(t.addedAt)}
                  thumbSize={44}
                  isDownloaded={t.isDownloaded}
                  isFavorite={favoriteIds.has(t.trackId)}
                  onPlay={() => playTrack(asTrack(t), i, { resetQueueForPlaylist: true, context })}
                  onRemove={() => void removeTrackFromPlaylist(detail.id, t.trackId).then(() => toast(`"${t.title}" removida da playlist`, 'success'))}
                  removeLabel={detail.isSystem ? 'Remover das Curtidas' : 'Remover da playlist'}
                />
              </div>
            ))}
            </div>
          </div>
        )}
      </div>

      <EditPlaylistDialog playlist={detail} open={editing} onOpenChange={setEditing} />
      <Dialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir playlist?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Cancelar
            </Button>
            <Button variant="brand" onClick={() => void doDelete()}>
              Excluir
            </Button>
          </>
        }
      >
        <p className="text-track text-secondary">“{detail.name}” será removida. As músicas baixadas continuam em Baixadas.</p>
      </Dialog>
    </article>
  );
}
