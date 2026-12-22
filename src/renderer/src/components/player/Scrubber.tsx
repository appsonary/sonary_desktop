/**
 * Scrubber: lê engine.getProgress() em requestAnimationFrame enquanto visível (suave sem
 * re-render global). Radix Slider (trilho 3 px, knob 11 px que cresce 1.4× ao arrastar, como o app), aria-valuetext falado.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Slider } from '@/components/ui/Slider';
import { formatScrubberValueText, formatTime } from '@/shared/format';
import { getEngine } from '@/services/player/runtime';
import { usePlayerStore } from '@/stores/playerStore';

export function useLiveProgress(enabled = true): { position: number; duration: number; buffered: number } {
  const restored = usePlayerStore((s) => (s.activeIndex < 0 ? s.restoredSession : null));
  const storePosition = usePlayerStore((s) => s.position);
  const storeDuration = usePlayerStore((s) => s.duration);
  const storeBuffered = usePlayerStore((s) => s.buffered);
  const fallback = useMemo(
    () => ({
      position: restored ? restored.positionSec : storePosition,
      duration: restored ? restored.track.duration : storeDuration,
      buffered: storeBuffered,
    }),
    [restored, storePosition, storeDuration, storeBuffered]
  );
  const [progress, setProgress] = useState(fallback);
  const fallbackRef = useRef(fallback);
  useEffect(() => {
    fallbackRef.current = fallback;
  }, [fallback]);

  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      if (t - last > 100) {
        last = t;
        try {
          const p = getEngine().getProgress();
          setProgress((prev) =>
            Math.abs(prev.position - p.position) > 0.05 || prev.duration !== p.duration || prev.buffered !== p.buffered ? p : prev
          );
        } catch {
          setProgress(fallbackRef.current);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled]);

  return enabled ? progress : fallback;
}

export function Scrubber({ variant = 'full', className = '' }: { variant?: 'full' | 'compact'; className?: string }) {
  const { position, duration } = useLiveProgress(true);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const shown = dragValue ?? position;
  const effectiveDuration = duration > 0 ? duration : 0;

  const commit = (v: number) => {
    setDragValue(null);
    void getEngine().seekTo(v);
  };

  if (variant === 'compact') {
    return (
      <div className={`flex items-center gap-3 ${className}`}>
        <span className="tabular w-10 text-right text-micro text-secondary">{formatTime(shown)}</span>
        <Slider
          value={shown}
          max={effectiveDuration}
          step={0.5}
          label="Posição da faixa"
          valueText={formatScrubberValueText(shown, effectiveDuration)}
          onChange={setDragValue}
          onCommit={commit}
          trackHeight={3}
          thumbSize={12}
          disabled={effectiveDuration <= 0}
        />
        <span className="tabular w-10 text-micro text-secondary">{effectiveDuration > 0 ? formatTime(effectiveDuration) : '00:00'}</span>
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <Slider
        value={shown}
        max={effectiveDuration}
        step={0.5}
        label="Posição da faixa"
        valueText={formatScrubberValueText(shown, effectiveDuration)}
        onChange={setDragValue}
        onCommit={commit}
        trackHeight={3}
        thumbSize={11}
        disabled={effectiveDuration <= 0}
      />
      <div className="tabular flex justify-between text-caption font-medium text-secondary">
        <span>{formatTime(shown)}</span>
        <span>{effectiveDuration > 0 ? formatTime(effectiveDuration) : '00:00'}</span>
      </div>
    </div>
  );
}

/**
 * Barra fina de 2,5 px (mobile, não interativa). Usa scaleX (compositor) em vez de width, com transição
 * linear de 120 ms para costurar as leituras de ~100 ms em movimento contínuo.
 */
export function ProgressHairline() {
  const { position, duration } = useLiveProgress(true);
  const ratio = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;
  return (
    <div aria-hidden className="absolute inset-x-0 bottom-0 h-[2.5px] overflow-hidden bg-[rgba(255,255,255,0.15)]">
      <div className="h-full origin-left bg-text transition-transform duration-[120ms] ease-linear" style={{ transform: `scaleX(${ratio})` }} />
    </div>
  );
}
