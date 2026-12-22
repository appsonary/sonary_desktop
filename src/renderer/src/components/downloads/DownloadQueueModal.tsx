/** Fila de downloads (§7.11): ativo (% ou indeterminado), pendentes, erros (+ Tentar novamente), concluídas. */
import { CheckCircle2, Loader2, RotateCcw, X } from 'lucide-react';
import { useIsIOS } from '@/hooks/usePlatform';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { TrackThumb } from '@/components/tracks/TrackThumb';
import { cancelAllDownloads, cancelDownload, clearFinishedDownloads, retryDownload, type DownloadQueueItem } from '@/services/downloads/downloadQueue';
import { useDownloadsStore } from '@/stores/downloadsStore';
import { useUiStore } from '@/stores/uiStore';

function Row({ item }: { item: DownloadQueueItem }) {
  const { track, status, progress, error } = item;
  return (
    <li className="flex items-center gap-3 rounded-card px-2 py-2 hover:bg-card">
      <TrackThumb src={track.thumbnailUrl} size={44} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-track font-semibold text-text">{track.title}</p>
        <p className="truncate text-caption text-secondary">
          {status === 'error' ? <span className="text-danger">{error || 'Falha no download'}</span> : status === 'completed' ? 'Salva em Baixadas' : status === 'pending' ? 'Na fila' : track.artist}
        </p>
        {status === 'downloading' ? (
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-hover" role="progressbar" aria-label={`Progresso de ${track.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress >= 0 ? Math.round(progress * 100) : undefined}>
            {progress >= 0 ? <div className="h-full rounded-full bg-text" style={{ width: `${Math.round(progress * 100)}%` }} /> : <div className="progress-indeterminate h-full w-1/3 rounded-full bg-text" />}
          </div>
        ) : null}
      </div>
      {status === 'downloading' ? <span className="tabular w-10 text-right text-caption text-secondary">{progress >= 0 ? `${Math.round(progress * 100)}%` : <Loader2 size={16} className="spin inline" aria-hidden />}</span> : null}
      {status === 'completed' ? <CheckCircle2 size={18} className="text-success" aria-label="Concluído" /> : null}
      {status === 'error' ? (
        <button type="button" aria-label={`Tentar novamente ${track.title}`} onClick={() => void retryDownload(track.id)} className="press inline-flex h-11 w-11 items-center justify-center rounded-full text-text hover:bg-additive">
          <RotateCcw size={18} />
        </button>
      ) : null}
      {status === 'pending' || status === 'downloading' || status === 'error' ? (
        <button type="button" aria-label={`Cancelar ${track.title}`} onClick={() => void cancelDownload(track.id)} className="press inline-flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-additive hover:text-text">
          <X size={18} />
        </button>
      ) : null}
    </li>
  );
}

export function DownloadQueueModal() {
  const open = useUiStore((s) => s.downloadQueueOpen);
  const setOpen = useUiStore((s) => s.setDownloadQueueOpen);
  const items = useDownloadsStore((s) => s.items);
  const isIOS = useIsIOS();

  const active = items.filter((i) => i.status === 'downloading');
  const pending = items.filter((i) => i.status === 'pending');
  const errors = items.filter((i) => i.status === 'error');
  const done = items.filter((i) => i.status === 'completed');
  const hasActive = active.length + pending.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Fila de downloads"
      variant="sheet"
      footer={
        items.length > 0 ? (
          <>
            {done.length + errors.length > 0 ? (
              <Button variant="ghost" onClick={() => void clearFinishedDownloads()}>
                Limpar finalizados
              </Button>
            ) : null}
            {hasActive ? (
              <Button variant="danger" onClick={() => void cancelAllDownloads()}>
                Cancelar tudo
              </Button>
            ) : null}
          </>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <p className="py-8 text-center text-track text-secondary">Nenhum download na fila.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {hasActive ? (
            <p className="rounded-card bg-elevated px-3 py-2 text-caption text-secondary">
              {isIOS ? 'Mantenha o Sonary aberto até concluir os downloads.' : 'Os downloads continuam enquanto alguma aba do Sonary estiver aberta.'}
            </p>
          ) : null}
          {[
            { title: 'Baixando', list: active },
            { title: `Na fila (${pending.length})`, list: pending },
            { title: 'Com erro', list: errors },
            { title: 'Concluídas', list: done },
          ]
            .filter((g) => g.list.length > 0)
            .map((g) => (
              <section key={g.title} aria-label={g.title}>
                <h3 className="mb-1 text-caption font-bold tracking-wide text-secondary uppercase">{g.title}</h3>
                <ul>
                  {g.list.map((i) => (
                    <Row key={i.track.id} item={i} />
                  ))}
                </ul>
              </section>
            ))}
        </div>
      )}
    </Dialog>
  );
}
