/**
 * Aba A SEGUIR (§7.9): faixa atual com equalizador, "A seguir" virtualizada; clique → skipToIndex;
 * arrastar pelo handle (pointer events) ou ↑/↓ → moveTrackInQueue; X → removeTrackFromQueue (desabilitado na ativa).
 */
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, GripVertical, Infinity as InfinityIcon, Radio, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { TrackThumb } from '@/components/tracks/TrackThumb';
import { Button } from '@/components/ui/Button';
import { getEngine, getOrchestrator } from '@/services/player/runtime';
import { selectIsPlaying, usePlayerStore } from '@/stores/playerStore';
import { PlayingEqualizer } from './PlayingEqualizer';
import { formatTotalDuration } from '@/shared/format';

const ROW_H = 60;

export function QueuePanel({ onClose }: { onClose?: () => void }) {
  const queue = usePlayerStore((s) => s.queue);
  const activeIndex = usePlayerStore((s) => s.activeIndex);
  const isPlaying = usePlayerStore(selectIsPlaying);
  const isLoadingRadio = usePlayerStore((s) => s.isLoadingRadio);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; startY: number } | null>(null);

  const upcomingStart = activeIndex + 1;
  const upcoming = activeIndex >= 0 ? queue.slice(upcomingStart) : queue;
  const current = activeIndex >= 0 ? queue[activeIndex] : undefined;
  const offset = activeIndex >= 0 ? upcomingStart : 0;

  const virtualizer = useVirtualizer({
    count: upcoming.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_H,
    overscan: 8,
  });

  const move = (from: number, to: number) => {
    if (to < offset || to >= queue.length) return;
    void getEngine().moveTrackInQueue(from, to);
  };

  const onHandleDown = (e: React.PointerEvent, absIndex: number) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setDrag({ from: absIndex, to: absIndex, startY: e.clientY });
  };
  const onHandleMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const delta = Math.round((e.clientY - drag.startY) / ROW_H);
    const to = Math.max(offset, Math.min(queue.length - 1, drag.from + delta));
    if (to !== drag.to) setDrag({ ...drag, to });
  };
  const onHandleUp = () => {
    if (drag && drag.to !== drag.from) move(drag.from, drag.to);
    setDrag(null);
  };

  const totalUpcoming = upcoming.reduce((acc, t) => acc + (t.duration || 0), 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {current ? (
        <div className="shrink-0 px-4 pt-4">
          <p className="mb-2 text-track font-bold text-text">Tocando agora</p>
          <div className="flex items-center gap-3 rounded-card bg-additive px-2 py-2">
            <TrackThumb src={current.thumbnailUrl} size={44} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-track font-bold text-text">{current.title}</p>
              <p className="truncate text-caption text-secondary">{current.artist}</p>
            </div>
            <PlayingEqualizer playing={isPlaying} tone="white" className="mr-2" />
          </div>
        </div>
      ) : null}

      <div className="flex shrink-0 items-center justify-between px-4 pb-1 pt-4">
        <p className="tabular text-track font-bold text-text">
          A seguir{upcoming.length > 0 ? ` · ${upcoming.length} · ${formatTotalDuration(totalUpcoming)}` : ''}
        </p>
        <Button size="sm" icon={<Radio size={16} />} disabled={!current || isLoadingRadio} onClick={() => void getOrchestrator().startTrackRadio()}>
          {isLoadingRadio ? 'Carregando…' : 'Rádio da música'}
        </Button>
      </div>

      {upcoming.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
          <InfinityIcon size={28} className="text-secondary" aria-hidden />
          <p className="text-track font-semibold text-text">Fila Contínua Automática</p>
          <p className="text-caption text-secondary">Quando a fila acabar, o Sonary continua com faixas parecidas com a atual.</p>
        </div>
      ) : (
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-2" role="list" aria-label="A seguir">
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualizer.getVirtualItems().map((vi) => {
              const t = upcoming[vi.index];
              const abs = offset + vi.index;
              const isDragging = drag?.from === abs;
              const isTarget = drag && drag.to === abs && drag.from !== abs;
              return (
                <div
                  key={t.uid}
                  role="listitem"
                  className={`absolute inset-x-0 flex items-center gap-1 rounded-card pr-1 ${isDragging ? 'z-10 bg-elevated shadow-lg' : 'hover:bg-additive'} ${isTarget ? 'outline outline-1 outline-[rgba(255,255,255,0.35)]' : ''}`}
                  style={{ top: 0, height: ROW_H, transform: `translateY(${vi.start}px)` }}
                >
                  <button
                    type="button"
                    aria-label={`Arrastar ${t.title} para reordenar`}
                    onPointerDown={(e) => onHandleDown(e, abs)}
                    onPointerMove={onHandleMove}
                    onPointerUp={onHandleUp}
                    onPointerCancel={() => setDrag(null)}
                    className="inline-flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-secondary active:cursor-grabbing"
                  >
                    <GripVertical size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void getEngine().skipToIndex(abs)}
                    className="press flex min-w-0 flex-1 items-center gap-3 rounded-card py-1.5 text-left"
                    aria-label={`Tocar ${t.title} agora`}
                  >
                    <TrackThumb src={t.thumbnailUrl} size={40} />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-track font-semibold text-text">{t.title}</span>
                      <span className="truncate text-caption text-secondary">{t.artist}</span>
                    </span>
                  </button>
                  <button type="button" aria-label={`Mover ${t.title} para cima`} disabled={abs <= offset} onClick={() => move(abs, abs - 1)} className="press hidden h-11 w-9 items-center justify-center rounded-full text-secondary hover:bg-additive disabled:opacity-30 sm:inline-flex">
                    <ArrowUp size={16} />
                  </button>
                  <button type="button" aria-label={`Mover ${t.title} para baixo`} disabled={abs >= queue.length - 1} onClick={() => move(abs, abs + 1)} className="press hidden h-11 w-9 items-center justify-center rounded-full text-secondary hover:bg-additive disabled:opacity-30 sm:inline-flex">
                    <ArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover ${t.title} da fila`}
                    disabled={abs === activeIndex}
                    onClick={() => getEngine().removeTrackFromQueue(abs)}
                    className="press inline-flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-additive hover:text-text disabled:opacity-30"
                  >
                    <X size={18} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {upcoming.length > 0 ? (
        <div className="mx-4 mb-4 mt-2 hidden shrink-0 items-center gap-3 rounded-dialog bg-additive p-4 lg:flex">
          <InfinityIcon size={20} className="shrink-0 text-text" aria-hidden />
          <div>
            <p className="text-track font-bold text-text">Fila contínua automática</p>
            <p className="text-caption text-secondary">Quando a fila acabar, o Sonary continua com faixas parecidas com a atual.</p>
          </div>
        </div>
      ) : null}
      {onClose ? (
        <div className="shrink-0 px-4 py-3 lg:hidden">
          <Button className="w-full" onClick={onClose}>
            Fechar
          </Button>
        </div>
      ) : null}
    </div>
  );
}
