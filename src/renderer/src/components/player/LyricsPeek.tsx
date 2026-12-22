/** Prévia da letra no player móvel: verso atual e os próximos. O toque abre a aba Letras. */
import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getTrackLyrics, type LyricLine } from '@/services/lyrics';
import { findActiveLine } from './LyricsViewer';
import { useLiveProgress } from './Scrubber';

const VISIBLE_LINES = 3;

export function LyricsPeek({ track, onOpen }: { track: { id: string; title: string; artist: string; duration: number }; onOpen: () => void }) {
  const { id, title, artist, duration } = track;
  const [loaded, setLoaded] = useState<{ id: string; lines: LyricLine[] } | null>(null);
  const { position } = useLiveProgress(true);

  useEffect(() => {
    let cancelled = false;
    getTrackLyrics(id, title, artist, duration, false)
      .then((p) => !cancelled && setLoaded({ id, lines: p.type === 'synced' ? p.lines : [] }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id, title, artist, duration]);

  // Letras da faixa anterior não aparecem durante a troca
  const lines = loaded?.id === id ? loaded.lines : [];
  if (lines.length === 0) return null;
  const active = findActiveLine(lines, position);
  const start = Math.max(0, active);
  return (
    <button type="button" onClick={onOpen} className="press flex w-full flex-col gap-2 rounded-dialog bg-additive p-4 text-left lg:hidden">
      <span className="flex items-center justify-between text-track font-bold text-text">
        Letra
        <ChevronDown size={18} className="text-secondary" aria-hidden />
      </span>
      {lines.slice(start, start + VISIBLE_LINES).map((l, i) => (
        <span key={`${l.time}-${i}`} className={`truncate text-[20px] leading-7 font-bold ${start + i === active ? 'text-text' : 'text-[rgba(255,255,255,0.5)]'}`}>
          {l.text}
        </span>
      ))}
    </button>
  );
}
