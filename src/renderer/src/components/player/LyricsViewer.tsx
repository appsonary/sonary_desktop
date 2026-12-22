/**
 * Aba LETRAS (§2.4/§7.9): linha ativa = último time ≤ posição; autoscroll para 35% da viewport;
 * pausa de 4 s após scroll manual; alterna synced/plain; seek por clique [Web] só em synced.
 * Fundo LyricsBackdrop = gradiente topColor→bottomColor + ruído (opacity 0.025); no desktop herda o tom do drawer.
 */
import { Music2, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { getTrackLyrics, type LyricLine, type TrackLyricsPayload } from '@/services/lyrics';
import { getEngine } from '@/services/player/runtime';
import { useArtworkLyricsPalette } from '@/hooks/useArtworkPalette';
import { useLocalAssetUrl } from '@/hooks/useLocalAssetUrl';
import { Button } from '@/components/ui/Button';
import { getNoiseTextureUrl } from '@/components/visual/AmbientGlowBackground';
import { useLiveProgress } from './Scrubber';

export const AUTOSCROLL_ANCHOR = 0.35;
export const MANUAL_SCROLL_PAUSE_MS = 4000;

export function findActiveLine(lines: LyricLine[], position: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= position) idx = i;
    else break;
  }
  return idx;
}

export interface LyricsViewerProps {
  trackId: string;
  title: string;
  artist: string;
  duration: number;
  artworkUri?: string | null;
  /** injeção para testes */
  load?: typeof getTrackLyrics;
  onSeekTo?: (seconds: number) => void;
  position?: number;
}

export function LyricsViewer({ trackId, title, artist, duration, artworkUri, load = getTrackLyrics, onSeekTo, position: positionProp }: LyricsViewerProps) {
  const [payload, setPayload] = useState<TrackLyricsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'synced' | 'plain'>('synced');
  const [refresh, setRefresh] = useState(0);
  const live = useLiveProgress(positionProp === undefined);
  const position = positionProp ?? live.position;
  const scroller = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLElement | null>>([]);
  const pausedUntil = useRef(0);
  const artUrl = useLocalAssetUrl(artworkUri);
  const palette = useArtworkLyricsPalette(artworkUri, artUrl);
  const [noise, setNoise] = useState<string | null>(null);

  useEffect(() => {
    void getNoiseTextureUrl().then(setNoise).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void load(trackId, title, artist, duration, refresh > 0).then((p) => {
      if (cancelled) return;
      setPayload(p);
      setMode(p.type === 'plain' ? 'plain' : 'synced');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [trackId, title, artist, duration, refresh, load]);

  const isSynced = payload?.type === 'synced' && mode === 'synced';
  const plainLines = useMemo(
    () => (payload?.plainText ? payload.plainText.split(/\r?\n/).map((t) => t.trim()).filter(Boolean) : (payload?.lines ?? []).map((l) => l.text)),
    [payload]
  );
  const activeIdx = isSynced && payload ? findActiveLine(payload.lines, position) : -1;

  useEffect(() => {
    if (!isSynced || activeIdx < 0) return;
    if (Date.now() < pausedUntil.current) return;
    const el = lineRefs.current[activeIdx];
    const sc = scroller.current;
    if (!el || !sc) return;
    const target = el.offsetTop - sc.clientHeight * AUTOSCROLL_ANCHOR;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    sc.scrollTo?.({ top: Math.max(0, target), behavior: reduced ? 'auto' : 'smooth' });
  }, [activeIdx, isSynced]);

  const pauseAutoscroll = () => {
    pausedUntil.current = Date.now() + MANUAL_SCROLL_PAUSE_MS;
  };

  const seek = (t: number) => {
    if (onSeekTo) onSeekTo(t);
    else void getEngine().seekTo(t);
    pausedUntil.current = 0;
  };

  const background = `linear-gradient(to bottom, ${palette.topColor}, ${palette.bottomColor})`;

  return (
    <div className="relative h-full min-h-[320px] overflow-hidden [background:var(--lyrics-bg)] lg:[background:none]" style={{ '--lyrics-bg': background } as CSSProperties} data-testid="lyrics-viewer">
      {noise ? (
        <div aria-hidden className="pointer-events-none absolute inset-0 lg:hidden" style={{ backgroundImage: `url(${noise})`, opacity: 0.025, mixBlendMode: 'overlay' }} />
      ) : null}
      {loading ? (
        <div className="relative flex h-full items-center justify-center text-caption text-secondary" role="status">
          Carregando letra…
        </div>
      ) : !payload || payload.type === 'none' ? (
        <div className="relative flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
          <Music2 size={32} className="text-secondary" aria-hidden />
          <p className="text-track font-semibold text-text">Letra indisponível para esta faixa</p>
          <Button size="sm" icon={<RefreshCw size={16} />} onClick={() => setRefresh((r) => r + 1)}>
            Tentar novamente
          </Button>
        </div>
      ) : (
        <>
          {payload.type === 'synced' ? (
            <div className="absolute right-3 top-3 z-10 flex rounded-full bg-[rgba(0,0,0,0.5)] p-0.5 text-badge font-bold">
              {(['synced', 'plain'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={`press min-h-8 rounded-full px-3 ${mode === m ? 'bg-text text-inverse' : 'text-secondary'}`}
                >
                  {m === 'synced' ? 'Sincronizada' : 'Texto'}
                </button>
              ))}
            </div>
          ) : null}
          <div
            ref={scroller}
            onWheel={pauseAutoscroll}
            onTouchMove={pauseAutoscroll}
            onPointerDown={pauseAutoscroll}
            className="relative h-full overflow-y-auto px-6 pb-[40vh] pt-14"
          >
            {isSynced
              ? payload.lines.map((line, i) => (
                  <button
                    key={`${line.time}-${i}`}
                    ref={(el) => {
                      lineRefs.current[i] = el;
                    }}
                    type="button"
                    onClick={() => seek(line.time)}
                    aria-current={i === activeIdx ? 'true' : undefined}
                    className={`press block w-full py-1.5 text-left text-[22px] leading-8 transition-colors duration-200 md:text-[26px] md:leading-9 lg:text-[40px] lg:leading-[50px] lg:tracking-[-0.02em] ${
                      i === activeIdx ? 'font-bold text-text' : i < activeIdx ? 'font-bold text-[rgba(255,255,255,0.5)]' : 'font-bold text-[rgba(255,255,255,0.35)] hover:text-[rgba(255,255,255,0.7)]'
                    }`}
                  >
                    {line.text}
                  </button>
                ))
              : plainLines.map((text, i) => (
                  <p key={i} className="py-1 text-[18px] leading-8 font-semibold text-text">
                    {text}
                  </p>
                ))}
            <p className="pt-6 text-caption text-[rgba(255,255,255,0.7)]">{isSynced ? 'Sincronizada via LRCLIB. Clique em um verso para ir até ele.' : 'Letras via LRCLIB'}</p>
          </div>
        </>
      )}
    </div>
  );
}
