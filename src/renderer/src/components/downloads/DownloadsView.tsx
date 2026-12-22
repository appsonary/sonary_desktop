/**
 * /downloads (§7.10): funciona 100% offline. StorageQuotaCard, PersistenceWarning, fila, Backup,
 * lista virtualizada das baixadas (tocar = atalho "toca toda a coleção", excluir, exportar).
 */
import { Link } from '@/lib/navigation';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { DatabaseBackup, FolderDown, Play, Shuffle } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useDownloadedTracksLive, useDownloadQueueCounts } from '@/hooks/useLibrary';
import { useFavoriteIds } from '@/hooks/useLiveIds';
import { useStorageEstimate } from '@/hooks/useStorageEstimate';
import { deleteDownloadedTrack } from '@/services/db/downloadedTracks';
import { syncAndCleanStorage } from '@/services/storage/cleanup';
import { getEngine } from '@/services/player/runtime';
import type { DownloadedTrack } from '@/services/db/types';
import { Button } from '@/components/ui/Button';
import { TrackRow, TrackTableHeader } from '@/components/tracks/TrackRow';
import { playCollection, playTrack } from '@/components/tracks/trackActions';
import { TrackRowSkeleton } from '@/components/visual/TrackRowSkeleton';
import { BrandHeader } from '@/components/shell/BrandHeader';
import { toast, useUiStore } from '@/stores/uiStore';
import { StorageQuotaCard } from './StorageQuotaCard';
import { DownloadingNowCard } from './DownloadingNowCard';
import { formatShortDate, formatTrackCount } from '@/shared/format';

const ROW_H = 68;

function DownloadedList({ tracks }: { tracks: DownloadedTrack[] }) {
  const favoriteIds = useFavoriteIds();
  const listRef = useRef<HTMLDivElement>(null);
  const [margin, setMargin] = useState(0);
  useLayoutEffect(() => setMargin(listRef.current ? listRef.current.getBoundingClientRect().top + window.scrollY : 0), []);
  const v = useWindowVirtualizer({ count: tracks.length, estimateSize: () => ROW_H, overscan: 8, scrollMargin: margin });
  const summaries = tracks.map((t) => ({ id: t.id, title: t.title, artist: t.artist, duration: t.duration, thumbnailUrl: t.localArtworkUri || t.thumbnailUrl, formattedDuration: '' }));

  const remove = async (t: DownloadedTrack) => {
    const engine = getEngine();
    if (engine.getActiveTrack()?.id === t.id) await engine.resetPlayer();
    await deleteDownloadedTrack(t.id);
    void syncAndCleanStorage();
    toast(`"${t.title}" removida de Baixadas`, 'success');
  };

  return (
    <div ref={listRef}>
      <div role="list" aria-label="Músicas baixadas" style={{ height: v.getTotalSize(), position: 'relative' }}>
        {v.getVirtualItems().map((vi) => {
          const t = tracks[vi.index];
          const s = summaries[vi.index];
          return (
            <div key={t.id} role="listitem" className="absolute inset-x-0" style={{ top: 0, height: ROW_H, transform: `translateY(${vi.start - margin}px)` }}>
              <TrackRow
                track={s}
                index={vi.index}
                showIndex
                meta={formatShortDate(t.downloadedAt)}
                isDownloaded
                isFavorite={favoriteIds.has(t.id)}
                onPlay={() => playTrack(s, vi.index, { context: { type: 'downloads', tracks: summaries } })}
                onRemove={() => void remove(t)}
                removeLabel="Excluir de Baixadas"
                menuExtra={[]}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DownloadsView() {
  const tracks = useDownloadedTracksLive();
  const { active, errors } = useDownloadQueueCounts();
  const info = useStorageEstimate(tracks?.length ?? 0);
  const ui = useUiStore.getState;
  const summaries = (tracks ?? []).map((t) => ({ id: t.id, title: t.title, artist: t.artist, duration: t.duration, thumbnailUrl: t.localArtworkUri || t.thumbnailUrl }));

  return (
    <div className="relative">
      <BrandHeader />
      <div className="mx-auto flex max-w-[1400px] flex-col gap-7 px-4 pb-8 pt-3 md:px-8 md:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-section font-extrabold tracking-[-0.02em] text-text md:text-page">Músicas Salvas</h1>
          <div className="flex flex-wrap gap-2.5">
            <Button icon={<DatabaseBackup size={18} aria-hidden />} onClick={() => ui().setBackupOpen(true)}>
              Backup e restauração
            </Button>
            {tracks && tracks.length > 0 ? (
              <>
                <Button icon={<Shuffle size={18} aria-hidden />} onClick={() => playCollection(summaries, { shuffle: true })}>
                  Aleatório
                </Button>
                <Button
                  variant="primary"
                  icon={<Play size={18} className="fill-inverse" aria-hidden />}
                  onClick={() => playTrack(summaries[0], 0, { context: { type: 'downloads', tracks: summaries.map((s) => ({ ...s, formattedDuration: '' })) } })}
                >
                  Tocar tudo
                </Button>
              </>
            ) : null}
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
          <StorageQuotaCard info={info} />
          <DownloadingNowCard active={active} errors={errors} />
        </div>
        {tracks === undefined ? (
          <TrackRowSkeleton rows={8} />
        ) : tracks.length === 0 ? (
          // App (emptyDownloadsContainer): sem card, pt 48, gap 16; ícone FolderDown 56 muted; título 16/600; texto 13
          <div className="flex flex-col items-center gap-4 px-6 pb-8 pt-12 text-center">
            <FolderDown size={56} className="text-muted" aria-hidden />
            <p className="text-card font-semibold text-text">Nenhuma música salva ainda</p>
            <p className="max-w-sm px-2 text-[13px] leading-[18px] text-secondary">Use “Salvar offline” em qualquer faixa para ouvir sem internet.</p>
            <Link href="/" className="press inline-flex h-11 items-center rounded-full bg-text px-5 text-track font-bold text-inverse">
              Buscar músicas
            </Link>
          </div>
        ) : (
          <section aria-labelledby="saved-title" className="flex flex-col gap-3">
            <h2 id="saved-title" className="flex items-baseline justify-between gap-3 text-section font-bold text-text">
              No seu computador
              <span className="tabular text-caption font-medium text-secondary">{formatTrackCount(tracks.length)}</span>
            </h2>
            <div>
              <TrackTableHeader metaLabel="Salva em" />
              <DownloadedList tracks={tracks} />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
