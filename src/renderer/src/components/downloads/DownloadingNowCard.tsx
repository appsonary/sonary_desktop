/** Card "Baixando agora": item em andamento com progresso e atalho para a fila completa. */
import { Download } from 'lucide-react';
import { TrackThumb } from '@/components/tracks/TrackThumb';
import { Button } from '@/components/ui/Button';
import { useDownloadsStore } from '@/stores/downloadsStore';
import { useUiStore } from '@/stores/uiStore';

export function DownloadingNowCard({ active, errors }: { active: number; errors: number }) {
  const current = useDownloadsStore((s) => s.items.find((i) => i.status === 'downloading') ?? s.items.find((i) => i.status === 'pending'));
  const openQueue = useUiStore((s) => s.setDownloadQueueOpen);
  const pct = current && current.status === 'downloading' && current.progress >= 0 ? Math.round(current.progress * 100) : null;
  return (
    <section aria-labelledby="downloading-title" className="flex flex-col gap-4 rounded-dialog bg-card p-5">
      <h2 id="downloading-title" className="text-card font-bold text-text">
        Baixando agora
      </h2>
      {current ? (
        <div className="flex items-center gap-3">
          <TrackThumb src={current.track.thumbnailUrl} size={56} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-track font-medium text-text">{current.track.title}</p>
            <p className="truncate text-caption text-secondary">{current.track.artist}</p>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-additive" role="progressbar" aria-label={`Progresso de ${current.track.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
              {pct !== null ? (
                <div className="h-full origin-left rounded-full bg-text transition-transform duration-200" style={{ transform: `scaleX(${pct / 100})` }} />
              ) : current.status === 'downloading' ? (
                <div className="progress-indeterminate h-full w-1/3 rounded-full bg-text" />
              ) : null}
            </div>
          </div>
          <span className="tabular shrink-0 text-caption text-secondary">{pct !== null ? `${pct}%` : current.status === 'pending' ? 'Na fila' : 'Baixando…'}</span>
        </div>
      ) : (
        <p className="text-track text-secondary">Nenhum download em andamento.</p>
      )}
      <Button className="mt-auto self-start" icon={<Download size={18} aria-hidden />} onClick={() => openQueue(true)}>
        Ver fila ({active}){errors > 0 ? ` · ${errors} com erro` : ''}
      </Button>
    </section>
  );
}
