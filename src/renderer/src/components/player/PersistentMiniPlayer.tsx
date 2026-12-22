/**
 * PersistentMiniPlayer (§7.8): mobile = card flutuante 56 px (fundo miniColor); ≥ 680 px + Repeat/Shuffle/
 * Volume/ChevronUp; ≥ 768 px = barra full-width de 80 px tingida pela capa. Vazio no SSR (data-state="empty", EC-7).
 */
import { ChevronUp, ListMusic, SkipBack, SkipForward } from 'lucide-react';
import { useRef } from 'react';
import { MarqueeText } from '@/components/visual/MarqueeText';
import { IconButton } from '@/components/ui/IconButton';
import { TrackThumb } from '@/components/tracks/TrackThumb';
import { useArtworkMiniPlayerColor } from '@/hooks/useArtworkPalette';
import { useFavoriteIds } from '@/hooks/useLiveIds';
import { useLocalAssetUrl } from '@/hooks/useLocalAssetUrl';
import { getOrchestrator } from '@/services/player/runtime';
import { selectDisplayTrack, usePlayerStore } from '@/stores/playerStore';
import { useUiStore } from '@/stores/uiStore';
import { PlayPauseButton, RepeatButton, ShuffleButton } from './NowPlayingControls';
import { FavoriteButton } from './FavoriteButton';
import { ProgressHairline, Scrubber } from './Scrubber';
import { SourceBadge } from './SourceBadge';
import { VolumeControl } from './VolumeControl';

export function PersistentMiniPlayer() {
  const track = usePlayerStore(selectDisplayTrack);
  const openDrawer = useUiStore((s) => s.openNowPlaying);
  const favorites = useFavoriteIds();
  const artUrl = useLocalAssetUrl(track?.thumbnailUrl);
  const miniColor = useArtworkMiniPlayerColor(track?.thumbnailUrl, undefined, artUrl);
  const gesture = useRef<{ y: number; t: number } | null>(null);

  if (!track) {
    return <div data-state="empty" data-testid="mini-player" hidden />;
  }
  const isFav = favorites.has(track.id);

  const onPointerDown = (e: React.PointerEvent) => {
    gesture.current = { y: e.clientY, t: performance.now() };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const dy = e.clientY - g.y;
    const velocity = dy / Math.max(1, performance.now() - g.t);
    if (dy < -60 || velocity < -0.5) openDrawer();
  };

  return (
    <div
      data-state="active"
      data-testid="mini-player"
      className="anim-mini-in fixed inset-x-2 bottom-[calc(56px+6px+env(safe-area-inset-bottom))] z-50 md:inset-x-0 md:bottom-0"
    >
      <div
        role="group"
        aria-label="Player"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onClick={() => openDrawer()}
        className="relative flex h-14 cursor-pointer items-center gap-1.5 overflow-hidden rounded-card border border-border-subtle pl-2 pr-1 shadow-[0_4px_8px_rgba(0,0,0,0.35)] transition-[background-color,transform,opacity] duration-[450ms,120ms,120ms] ease-out-sonary max-md:[&:active:not(:has(button:active))]:scale-[0.99] max-md:[&:active:not(:has(button:active))]:opacity-[0.94] md:grid md:h-[var(--player-bar-h)] md:grid-cols-[minmax(180px,1fr)_minmax(0,520px)_minmax(auto,1fr)] md:gap-4 md:rounded-none md:border-x-0 md:border-b-0 md:px-4 md:shadow-none"
        style={{ backgroundColor: miniColor }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5 md:gap-3">
          {/* key = faixa: capa e textos entram com fade + 4 px quando a música muda */}
          <TrackThumb key={`thumb-${track.id}`} src={track.thumbnailUrl} size={40} rounded={4} className="anim-track-in md:!h-[52px] md:!w-[52px]" />
          <div key={`meta-${track.id}`} className="anim-track-in flex min-w-0 flex-col">
            <MarqueeText text={track.title} className="text-[13.5px] leading-[18px] font-bold tracking-[-0.1px] text-text md:text-track" />
            <span className="mt-px flex min-w-0 items-center gap-1.5 text-caption text-secondary">
              <span className="truncate">{track.artist}</span>
              <SourceBadge />
            </span>
          </div>
          <span className="hidden shrink-0 md:inline-flex" onClick={(e) => e.stopPropagation()}>
            <FavoriteButton track={track} isFavorite={isFav} />
          </span>
        </div>

        {/* Desktop: controles centrais + scrubber clicável */}
        <div className="hidden min-w-0 flex-col items-center md:flex" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-1">
            <ShuffleButton size={40} idleTone="secondary" />
            <IconButton label="Anterior" size={40} onClick={() => void getOrchestrator().skipPrevious()}>
              <SkipBack size={20} className="fill-text" />
            </IconButton>
            <PlayPauseButton size={40} iconSize={18} />
            <IconButton label="Próxima" size={40} onClick={() => void getOrchestrator().skipNext()}>
              <SkipForward size={20} className="fill-text" />
            </IconButton>
            <RepeatButton size={40} idleTone="secondary" />
          </div>
          <Scrubber variant="compact" className="-mt-1 w-full" />
        </div>

        <div className="flex shrink-0 items-center md:justify-end" onClick={(e) => e.stopPropagation()}>
          <span className="md:hidden">
            <FavoriteButton track={track} isFavorite={isFav} />
          </span>
          {/* App: SkipBack/SkipForward 18 preenchidos, Play/Pause 22 */}
          <span className="md:hidden">
            <IconButton label="Anterior" onClick={() => void getOrchestrator().skipPrevious()}>
              <SkipBack size={18} className="fill-text" />
            </IconButton>
          </span>
          <span className="md:hidden">
            <PlayPauseButton size={44} iconSize={22} variant="plain" />
          </span>
          <span className="md:hidden">
            <IconButton label="Próxima" onClick={() => void getOrchestrator().skipNext()}>
              <SkipForward size={18} className="fill-text" />
            </IconButton>
          </span>
          {/* ≥ 680 px (fundo miniColor: inativo em secondary para manter 3:1) */}
          <span className="hidden min-[680px]:inline-flex md:hidden">
            <RepeatButton iconSize={18} idleTone="secondary" />
            <ShuffleButton iconSize={18} idleTone="secondary" />
          </span>
          <span className="hidden md:inline-flex">
            <IconButton label="Ver fila de reprodução" tooltip onClick={() => openDrawer('upnext')}>
              <ListMusic size={20} className="text-secondary" />
            </IconButton>
          </span>
          <VolumeControl className="hidden min-[680px]:flex" />
          <span className="hidden min-[680px]:inline-flex">
            <IconButton label="Abrir tocando agora" tooltip onClick={() => openDrawer()}>
              <ChevronUp size={22} />
            </IconButton>
          </span>
        </div>
        <span className="md:hidden">
          <ProgressHairline />
        </span>
      </div>
    </div>
  );
}
