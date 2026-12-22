/** [Web] HistoryDialog sobre getPlaybackHistory(50). */
import { History } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { TrackThumb } from '@/components/tracks/TrackThumb';
import { playTrack } from '@/components/tracks/trackActions';
import { clearPlaybackHistory, getPlaybackHistory } from '@/services/db/history';
import type { HistoryTrackItem } from '@/services/db/types';
import { useUiStore } from '@/stores/uiStore';

export function relativeTime(ts: number, now: number): string {
  const diff = Math.max(0, now - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'ontem' : `há ${d} dias`;
}

export function HistoryDialog() {
  const open = useUiStore((s) => s.historyOpen);
  const setOpen = useUiStore((s) => s.setHistoryOpen);
  const [items, setItems] = useState<HistoryTrackItem[] | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    void getPlaybackHistory(50).then(setItems);
  }, [open]);

  const tracks = (items ?? []).map((h) => ({ id: h.trackId, title: h.title, artist: h.artist, duration: h.duration, thumbnailUrl: h.thumbnailUrl }));

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Histórico recente"
      variant="sheet"
      footer={
        items && items.length > 0 ? (
          <Button
            variant="ghost"
            onClick={() => {
              void clearPlaybackHistory().then(() => setItems([]));
            }}
          >
            Limpar histórico
          </Button>
        ) : undefined
      }
    >
      {items === null ? (
        <p className="text-caption text-secondary">Carregando…</p>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <History size={28} className="text-muted" aria-hidden />
          <p className="text-track text-secondary">Nada por aqui ainda. As músicas que você ouvir aparecem neste histórico.</p>
        </div>
      ) : (
        <ul className="flex flex-col">
          {items.map((h, i) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  playTrack(tracks[i], i, { context: { type: 'search', tracks: tracks.map((t) => ({ ...t, formattedDuration: '' })) } });
                }}
                className="press flex min-h-14 w-full items-center gap-3 rounded-card px-2 text-left hover:bg-hover"
              >
                <TrackThumb src={h.thumbnailUrl} size={44} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-track font-semibold text-text">{h.title}</span>
                  <span className="truncate text-caption text-secondary">{h.artist}</span>
                </span>
                <span className="shrink-0 text-micro text-secondary">{relativeTime(h.playedAt, now)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
