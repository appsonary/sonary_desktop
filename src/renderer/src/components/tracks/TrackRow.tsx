import { CheckCircle2, Globe, Heart } from 'lucide-react';
import { memo, type ReactNode } from 'react';
import { usePlayerStore, selectIsPlaying } from '@/stores/playerStore';
import { PlayingEqualizer } from '@/components/player/PlayingEqualizer';
import { TrackThumb } from './TrackThumb';
import { TrackActionsMenu, type TrackActionsMenuProps } from './TrackActionsMenu';
import type { TrackLike } from './trackActions';
import { formatDurationSeconds } from '@/shared/trackMetadata';

export interface TrackRowProps {
  track: TrackLike;
  index?: number;
  /** mostra o número da faixa (álbum/playlist) */
  showIndex?: boolean;
  onPlay: () => void;
  isFavorite?: boolean;
  isDownloaded?: boolean;
  /** status de rede/offline em coluna própria (playlists) */
  showStatus?: boolean;
  /** coluna extra das tabelas, só em telas largas (ex.: data em que foi adicionada) */
  meta?: string;
  menuExtra?: TrackActionsMenuProps['extra'];
  onRemove?: () => void;
  removeLabel?: string;
  trailing?: ReactNode;
  thumbSize?: number;
}

/** Larguras das colunas, compartilhadas entre TrackTableHeader e TrackRow. */
const COL = {
  index: 'w-8 shrink-0 text-center',
  meta: 'hidden w-40 shrink-0 lg:block',
  status: 'flex w-6 shrink-0 justify-center md:w-14',
  duration: 'w-12 shrink-0 text-right',
} as const;

/** Cabeçalho visual das tabelas de faixas. A lista mantém role=list, por isso fica fora da árvore acessível. */
export function TrackTableHeader({ metaLabel, showStatus = false }: { metaLabel?: string; showStatus?: boolean }) {
  return (
    <div aria-hidden className="mb-2 hidden h-9 items-center gap-1 border-b border-border pr-1 text-caption text-secondary md:flex">
      <div className="flex min-w-0 flex-1 items-center gap-3 pl-2 pr-1">
        <span className={COL.index}>#</span>
        <span className="min-w-0 flex-1">Faixa</span>
        {metaLabel ? <span className={COL.meta}>{metaLabel}</span> : null}
        {showStatus ? <span className={COL.status}>Offline</span> : null}
        <span className={COL.duration}>Duração</span>
      </div>
      <span className="w-11 shrink-0" />
    </div>
  );
}

export const TrackRow = memo(function TrackRow({
  track,
  index,
  showIndex,
  onPlay,
  isFavorite,
  isDownloaded,
  showStatus,
  meta,
  menuExtra,
  onRemove,
  removeLabel,
  trailing,
  thumbSize = 48,
}: TrackRowProps) {
  const isActive = usePlayerStore((s) => (s.activeIndex >= 0 ? s.queue[s.activeIndex]?.id === track.id : s.restoredSession?.track.id === track.id));
  const isPlaying = usePlayerStore(selectIsPlaying);
  const duration = track.formattedDuration || (track.duration > 0 ? formatDurationSeconds(track.duration) : '');

  return (
    // Figma "Linha de faixa": min 64, r8; hover e ativa em branco translúcido; título ativo em brand-text
    <div
      className={`group mb-0.5 flex min-h-[64px] items-center gap-1 rounded-card pr-1 transition-colors duration-150 ease-out-sonary ${
        isActive ? 'bg-additive' : 'hover:bg-[rgba(255,255,255,0.06)] focus-within:bg-[rgba(255,255,255,0.06)]'
      }`}
    >
      <button
        type="button"
        aria-label={`Tocar ${track.title} de ${track.artist}`}
        aria-current={isActive ? 'true' : undefined}
        onClick={onPlay}
        className="press flex min-w-0 flex-1 items-center gap-3 rounded-card py-2 pl-2 pr-1 text-left outline-none"
      >
        {showIndex ? (
          <span className={`tabular text-track font-medium text-secondary ${COL.index}`}>{isActive ? <PlayingEqualizer playing={isPlaying} size={14} /> : (index ?? 0) + 1}</span>
        ) : null}
        <div className="relative">
          <TrackThumb src={track.thumbnailUrl} size={thumbSize} />
          {!showIndex && isActive ? (
            <span className="absolute inset-0 flex items-center justify-center rounded-track bg-[rgba(0,0,0,0.5)]">
              <PlayingEqualizer playing={isPlaying} size={16} />
            </span>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className={`truncate text-track ${isActive ? 'font-bold text-brand-text' : 'font-medium text-text'}`}>{track.title}</span>
          <span className="mt-[3px] flex min-w-0 items-center gap-1.5 truncate text-caption text-secondary">
            {isDownloaded && !showStatus ? <CheckCircle2 size={12} className="shrink-0 text-success" aria-label="Salva offline" /> : null}
            {isFavorite ? <Heart size={12} className="shrink-0 fill-brand text-brand" aria-label="Curtida" /> : null}
            <span className="truncate">{track.artist}</span>
          </span>
        </div>
        {meta !== undefined ? <span className={`tabular truncate text-track text-secondary ${COL.meta}`}>{meta}</span> : null}
        {showStatus ? (
          <span className={COL.status}>
            {isDownloaded ? (
              <CheckCircle2 size={16} className="text-success" aria-label="Baixada" />
            ) : (
              <Globe size={16} className="text-muted" aria-label="Online" />
            )}
          </span>
        ) : null}
        <span className={`tabular text-caption text-secondary md:text-track ${COL.duration}`}>{duration}</span>
      </button>
      {trailing}
      <TrackActionsMenu track={track} isFavorite={isFavorite} isDownloaded={isDownloaded} extra={menuExtra} onRemove={onRemove} removeLabel={removeLabel} />
    </div>
  );
});
