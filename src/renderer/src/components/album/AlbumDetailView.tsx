/** /album/[id] (§7.10): capa 200 r8, "Álbum • Artista • Ano", trackCount, totalDuration, Tocar tudo (playlist reset). */
import { ArrowDownToLine, ArrowLeft, Disc3, Play, RefreshCw, Shuffle } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import type { ArtistAlbumSummary } from '@/media-provider/contracts';
import { getAlbumDetail } from '@/services/catalogClient';
import { useAsyncResource } from '@/hooks/useCatalog';
import { useDownloadedIds, useFavoriteIds } from '@/hooks/useLiveIds';
import { formatTotalDuration } from '@/shared/format';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Skeleton } from '@/components/visual/Skeleton';
import { TrackRowSkeleton } from '@/components/visual/TrackRowSkeleton';
import { AtmosphericGradient } from '@/components/visual/AtmosphericGradient';
import { TrackRow } from '@/components/tracks/TrackRow';
import { playCollection, playTrack, saveManyOffline } from '@/components/tracks/trackActions';

export function AlbumDetailView({ id, meta }: { id: string; meta: Partial<ArtistAlbumSummary> & { artist?: string } }) {
  const router = useRouter();
  const album = useAsyncResource(`album:${id}`, (signal, fresh) => getAlbumDetail(id, meta, { signal, fresh }));
  const favoriteIds = useFavoriteIds();
  const downloadedIds = useDownloadedIds();
  const a = album.data;
  const typeLabel = (a?.type ?? meta.type) === 'single' ? 'Single' : (a?.type ?? meta.type) === 'ep' ? 'EP' : 'Álbum';

  return (
    <article className="relative min-h-dvh pb-10">
      <AtmosphericGradient height={360} />
      <div className="relative flex flex-col gap-6 px-4 pt-[calc(8px+env(safe-area-inset-top))] md:px-8 md:pt-6">
        {/* App (AlbumDetailView): topo com Voltar e "baixar álbum" em botões circulares rgba(0,0,0,.48) */}
        <div className="flex items-center justify-between">
          <IconButton label="Voltar" className="bg-[rgba(0,0,0,0.48)]" onClick={() => router.back()}>
            <ArrowLeft size={22} />
          </IconButton>
          {a && a.tracks.length > 0 ? (
            <IconButton label="Baixar álbum" tooltip className="bg-[rgba(0,0,0,0.48)]" onClick={() => void saveManyOffline(a.tracks, 'album')}>
              <ArrowDownToLine size={20} />
            </IconButton>
          ) : null}
        </div>
        {/* Capa 184 r10 + sombra 0 10 18 .55; título 22/800 -0.4; artista 14/600 branco; meta 13 */}
        <header className="flex flex-col items-center gap-[18px] text-center md:flex-row md:items-end md:gap-5 md:text-left">
          <div className="h-[184px] w-[184px] shrink-0 overflow-hidden rounded-[10px] bg-card shadow-[0_10px_18px_rgba(0,0,0,0.55)] md:h-[200px] md:w-[200px]">
            {(a?.thumbnailUrl || meta.thumbnailUrl) ? (
              <img referrerPolicy="no-referrer" src={a?.thumbnailUrl || meta.thumbnailUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-muted">
                <Disc3 size={48} aria-hidden />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-badge font-bold tracking-[0.12em] text-secondary uppercase">{typeLabel}</p>
            {a || meta.title ? (
              <h1 className="text-[22px] leading-7 font-extrabold tracking-[-0.4px] text-text md:text-[40px] md:leading-[48px]">{a?.title || meta.title}</h1>
            ) : (
              <Skeleton className="h-9 w-64" />
            )}
            <p className="mt-1.5 text-track font-semibold text-text">{a?.artist || meta.artist}</p>
            <p className="mt-1 text-[13px] text-secondary">{[typeLabel, a?.year || meta.year].filter(Boolean).join(' • ')}</p>
            {a ? (
              <p className="tabular mt-0.5 text-[13px] text-secondary">
                {a.trackCount} {a.trackCount === 1 ? 'faixa' : 'faixas'} • {formatTotalDuration(a.totalDuration)}
              </p>
            ) : null}
          </div>
        </header>

        {a ? (
          // App (actionsRow): 2 pills flex-1, h 42, gap 10, máx 360. "Tocar" branco, como nas demais telas
          <div className="mx-auto flex w-full max-w-[360px] items-center gap-2.5 md:mx-0">
            <button
              type="button"
              disabled={a.tracks.length === 0}
              onClick={() => playCollection(a.tracks, { playlistId: `album:${a.browseId}` })}
              className="press inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-text text-track font-bold text-inverse hover:opacity-90 disabled:pointer-events-none disabled:opacity-45"
            >
              <Play size={16} className="fill-inverse" aria-hidden />
              Tocar tudo
            </button>
            <button
              type="button"
              disabled={a.tracks.length === 0}
              onClick={() => playCollection(a.tracks, { shuffle: true })}
              className="press inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-[rgba(255,255,255,0.16)] bg-[rgba(255,255,255,0.08)] text-track font-semibold text-text hover:bg-[rgba(255,255,255,0.14)] disabled:pointer-events-none disabled:opacity-45"
            >
              <Shuffle size={16} aria-hidden />
              Aleatório
            </button>
          </div>
        ) : null}

        {album.loading && !a ? (
          <TrackRowSkeleton rows={8} />
        ) : album.error ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-track text-secondary">{album.error}</p>
            <Button icon={<RefreshCw size={16} />} onClick={album.reload}>
              Tentar novamente
            </Button>
          </div>
        ) : a && a.tracks.length === 0 ? (
          <p className="text-center text-track text-secondary">Nenhuma faixa disponível para este lançamento.</p>
        ) : a ? (
          <div role="list" aria-label="Faixas">
            {a.tracks.map((t, i) => (
              <div role="listitem" key={t.id}>
                <TrackRow
                  track={t}
                  index={i}
                  showIndex
                  thumbSize={44}
                  onPlay={() => playTrack(t, i, { resetQueueForPlaylist: true, context: { type: 'playlist', id: `album:${a.browseId}`, tracks: a.tracks } })}
                  isFavorite={favoriteIds.has(t.id)}
                  isDownloaded={downloadedIds.has(t.id)}
                />
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}
