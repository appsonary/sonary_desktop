/**
 * "INICIAR RÁDIO COM UMA MÚSICA" / "Escolhas Rápidas": 8 primeiras, colunas de 4 linhas (tracks.slice(i, i+4)).
 * App: eyebrow 11/700 tracking .5; título 24/800 -0.2; coluna 312 px, gap 6; linha r12, gap 12, min 56; duração 12 tabular.
 */
import { CheckCircle2 } from 'lucide-react';
import type { TrackSummary } from '@/media-provider/contracts';
import { TrackThumb } from '@/components/tracks/TrackThumb';
import { TrackActionsMenu } from '@/components/tracks/TrackActionsMenu';

export function chunkColumns<T>(items: T[], size = 4): T[][] {
  const cols: T[][] = [];
  for (let i = 0; i < items.length; i += size) cols.push(items.slice(i, i + size));
  return cols;
}

export function QuickPicksSection({ tracks, onPlay, favoriteIds, downloadedIds, className = '' }: { className?: string; tracks: TrackSummary[]; onPlay: (t: TrackSummary, index: number) => void; favoriteIds: Set<string>; downloadedIds: Set<string> }) {
  const picks = tracks.slice(0, 8);
  if (picks.length === 0) return null;
  const columns = chunkColumns(picks, 4);
  return (
    <section aria-labelledby="quickpicks-title" className={`flex flex-col gap-2.5 ${className}`}>
      <div>
        <p className="mb-0.5 text-badge font-bold tracking-[0.5px] text-secondary uppercase">INICIAR RÁDIO COM UMA MÚSICA</p>
        <h2 id="quickpicks-title" className="text-section font-extrabold tracking-[-0.2px] text-text">
          Escolhas Rápidas
        </h2>
      </div>
      <div className="scrollbar-none -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4" data-testid="quickpicks">
        {columns.map((col, ci) => (
          <ul key={ci} className="flex w-[312px] shrink-0 snap-start flex-col gap-1.5 md:w-[380px]" data-testid="quickpicks-column">
            {col.map((t, ri) => {
              const index = ci * 4 + ri;
              return (
                <li key={t.id} className="flex min-h-14 items-center gap-1 rounded-card pr-1 transition-colors duration-150 ease-out-sonary hover:bg-additive">
                  <button type="button" onClick={() => onPlay(t, index)} className="press flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-left" aria-label={`Tocar ${t.title}`}>
                    <TrackThumb src={t.thumbnailUrl} size={48} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-track font-semibold text-text">{t.title}</span>
                      <span className="mt-0.5 flex min-w-0 items-center gap-1 text-caption text-secondary">
                        {downloadedIds.has(t.id) ? <CheckCircle2 size={12} className="shrink-0 text-success" aria-hidden /> : null}
                        <span className="truncate">{t.artist}</span>
                      </span>
                    </span>
                    {t.formattedDuration ? <span className="tabular shrink-0 text-caption text-secondary">{t.formattedDuration}</span> : null}
                  </button>
                  <TrackActionsMenu track={t} isFavorite={favoriteIds.has(t.id)} isDownloaded={downloadedIds.has(t.id)} showRadio />
                </li>
              );
            })}
          </ul>
        ))}
      </div>
    </section>
  );
}
