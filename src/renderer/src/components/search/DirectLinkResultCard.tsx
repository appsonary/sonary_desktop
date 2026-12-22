/** Card do link direto: "ENCONTRADO PELO LINK" / "Resultado Preciso" + Tocar + Baixar (estado da fila). */
import { ArrowDownToLine, CheckCircle2, Loader2, Play } from 'lucide-react';
import type { TrackSummary } from '@/media-provider/contracts';
import { hasLetterboxArtwork } from '@/shared/mediaRules';
import { saveOffline } from '@/components/tracks/trackActions';
import { useDownloadItem } from '@/stores/downloadsStore';

export function DirectLinkResultCard({ track, onPlay, isDownloaded }: { track: TrackSummary; onPlay: () => void; isDownloaded: boolean }) {
  const dl = useDownloadItem(track.id);
  const state = isDownloaded ? 'Baixada' : dl?.status === 'downloading' ? 'Baixando...' : dl?.status === 'pending' ? 'Na fila' : 'Baixar';
  return (
    <section aria-label="Resultado do link" className="overflow-hidden rounded-dialog border border-border-subtle bg-card">
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-card bg-elevated sm:w-56">
          <img referrerPolicy="no-referrer" src={track.thumbnailUrl} alt="" className="h-full w-full object-cover" style={hasLetterboxArtwork(track.thumbnailUrl) ? { transform: 'scale(1.35)' } : undefined} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-badge font-bold tracking-[0.12em] text-brand uppercase">ENCONTRADO PELO LINK</p>
          <p className="text-caption text-secondary">Resultado Preciso</p>
          <h2 className="mt-1 line-clamp-2 text-card font-bold text-text">{track.title}</h2>
          <p className="truncate text-track text-secondary">
            {track.artist}
            {track.formattedDuration ? ` • ${track.formattedDuration}` : ''}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={onPlay} className="press inline-flex h-11 items-center gap-2 rounded-full bg-text px-5 text-track font-bold text-inverse hover:opacity-90">
              <Play size={18} className="fill-inverse" aria-hidden /> Tocar
            </button>
            <button
              type="button"
              disabled={isDownloaded || dl?.status === 'downloading' || dl?.status === 'pending'}
              onClick={() => void saveOffline(track)}
              className="press inline-flex h-11 items-center gap-2 rounded-full border border-border-subtle bg-elevated px-5 text-track font-semibold text-text hover:bg-hover disabled:opacity-80"
            >
              {state === 'Baixada' ? (
                <CheckCircle2 size={18} className="text-success" aria-hidden />
              ) : state === 'Baixando...' ? (
                <Loader2 size={18} className="spin" aria-hidden />
              ) : (
                <ArrowDownToLine size={18} aria-hidden />
              )}
              {state}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
