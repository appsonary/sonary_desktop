import { Coffee, Disc3, Dumbbell, Guitar, Headphones, Moon, Sun, Zap } from 'lucide-react';

export const EXPLORE_CHIPS = [
  { label: 'Lo-Fi', Icon: Coffee },
  { label: 'Pop', Icon: Headphones },
  { label: 'Rock', Icon: Guitar },
  { label: 'Acústico', Icon: Moon },
  { label: 'MPB', Icon: Sun },
  { label: 'Eletrônica', Icon: Zap },
  { label: 'Jazz', Icon: Disc3 },
  { label: 'Treino', Icon: Dumbbell },
] as const;

export function ExploreChips({ onPick, className = '' }: { onPick: (q: string) => void; className?: string }) {
  return (
    // App (genreChip): pill r20, fundo → chip, borda .08, px 13 py 8, gap 6, ícone 14, 13/600; carrossel horizontal no mobile
    <ul className={`scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 ${className}`} aria-label="Explorar gêneros">
      {EXPLORE_CHIPS.map(({ label, Icon }) => (
        <li key={label}>
          <button
            type="button"
            onClick={() => onPick(label)}
            className="press relative inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-additive px-[13px] text-[13px] font-semibold text-text after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] hover:bg-[rgba(255,255,255,0.16)]"
          >
            <Icon size={14} strokeWidth={2} className="text-secondary xl:hidden" aria-hidden />
            {label}
          </button>
        </li>
      ))}
    </ul>
  );
}
