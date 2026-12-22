import { History, X } from 'lucide-react';

export function RecentSearches({
  items,
  filter = '',
  onPick,
  onRemove,
  onClear,
}: {
  items: string[];
  filter?: string;
  onPick: (q: string) => void;
  onRemove: (q: string) => void;
  onClear: () => void;
}) {
  const f = filter.trim().toLowerCase();
  const shown = f ? items.filter((i) => i.toLowerCase().includes(f)) : items;
  return (
    <section aria-labelledby="recent-title" className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <h2 id="recent-title" className="text-[18px] leading-6 font-bold tracking-[-0.2px] text-text">
          Buscas recentes
        </h2>
        {items.length > 0 ? (
          <button type="button" onClick={onClear} className="press relative h-7 rounded-2xl bg-[rgba(255,255,255,0.08)] px-3 text-caption font-semibold text-secondary after:absolute after:-inset-y-2 after:inset-x-0 after:content-[''] hover:bg-additive hover:text-text">
            Limpar tudo
          </button>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <p className="py-7 text-center text-track text-secondary">{items.length === 0 ? 'Suas buscas recentes aparecerão aqui' : 'Nenhuma busca recente correspondente'}</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((q) => (
            <li key={q} className="flex items-center rounded-card transition-colors duration-150 ease-out-sonary hover:bg-card">
              <button type="button" onClick={() => onPick(q)} className="press flex min-h-[52px] min-w-0 flex-1 items-center gap-4 px-2 text-left text-[16px] text-text">
                <History size={20} className="shrink-0 text-secondary" aria-hidden />
                <span className="truncate">{q}</span>
              </button>
              <button
                type="button"
                aria-label={`Remover "${q}" das buscas recentes`}
                onClick={() => onRemove(q)}
                className="press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-additive hover:text-text"
              >
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
