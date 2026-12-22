/**
 * Lista virtualizada (window scroll) com infinite scroll por IntersectionObserver.
 */
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TrackSummary } from '@/media-provider/contracts';
import { TrackRow } from '@/components/tracks/TrackRow';

const ROW_H = 68;

export function SearchResultsList({
  tracks,
  onPlay,
  favoriteIds,
  downloadedIds,
  onEndReached,
  hasMore,
}: {
  tracks: TrackSummary[];
  onPlay: (t: TrackSummary, index: number) => void;
  favoriteIds: Set<string>;
  downloadedIds: Set<string>;
  onEndReached?: () => void;
  hasMore?: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    // Posição no documento (a lista fica dentro de uma grade; offsetTop seria relativo ao pai posicionado)
    const el = listRef.current;
    setScrollMargin(el ? el.getBoundingClientRect().top + window.scrollY : 0);
  }, []);

  const virtualizer = useWindowVirtualizer({
    count: tracks.length,
    estimateSize: () => ROW_H,
    overscan: 6,
    scrollMargin,
  });

  useEffect(() => {
    if (!hasMore || !onEndReached || !sentinel.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onEndReached();
      },
      { rootMargin: '600px 0px' }
    );
    io.observe(sentinel.current);
    return () => io.disconnect();
  }, [hasMore, onEndReached, tracks.length]);

  return (
    <div ref={listRef}>
      <div role="list" aria-label="Resultados da busca" style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
        {virtualizer.getVirtualItems().map((vi) => {
          const t = tracks[vi.index];
          return (
            <div key={t.id} role="listitem" className="absolute inset-x-0" style={{ top: 0, height: ROW_H, transform: `translateY(${vi.start - scrollMargin}px)` }}>
              <TrackRow track={t} index={vi.index} onPlay={() => onPlay(t, vi.index)} isFavorite={favoriteIds.has(t.id)} isDownloaded={downloadedIds.has(t.id)} />
            </div>
          );
        })}
      </div>
      <div ref={sentinel} aria-hidden className="h-px" />
    </div>
  );
}
