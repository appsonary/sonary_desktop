/**
 * Pill h 46, r 24, fundo #212121, borda rgba(255,255,255,.08), foco rgba(255,255,255,.35);
 * botão "Buscar" #2b2b2b que fica #FFFFFF com query. Texto 16 px (app searchInput; evita zoom no iOS).
 * Botões internos com 36 px visuais e área de toque de 44 px via ::after. Tecla "/" foca (uiStore.searchFocusTick).
 */
import { Loader2, Search, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useUiStore } from '@/stores/uiStore';

let lastHandledFocusTick = 0;

export interface SearchBarProps {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (v: string) => void;
  onClear?: () => void;
  isSearching?: boolean;
  autoFocus?: boolean;
  onFocusChange?: (focused: boolean) => void;
}

export function SearchBar({ value, onChange, onSubmit, onClear, isSearching = false, autoFocus = false, onFocusChange }: SearchBarProps) {
  const input = useRef<HTMLInputElement>(null);
  const tick = useUiStore((s) => s.searchFocusTick);

  useEffect(() => {
    if (tick > lastHandledFocusTick) {
      lastHandledFocusTick = tick;
      input.current?.focus();
      input.current?.select();
    }
  }, [tick]);

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  const hasQuery = value.trim().length > 0;
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (hasQuery && !isSearching) onSubmit(value.trim());
      }}
      className="group flex h-[46px] w-full items-center gap-1 rounded-[24px] border border-border-subtle bg-additive pl-4 pr-1 transition-colors duration-150 ease-out-sonary focus-within:border-[rgba(255,255,255,0.35)]"
    >
      <Search size={18} className="shrink-0 text-secondary" aria-hidden />
      <input
        ref={input}
        data-search-input
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="Campo de busca"
        placeholder="Buscar músicas, artistas ou cole um link"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => onFocusChange?.(true)}
        onBlur={() => onFocusChange?.(false)}
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-[16px] text-text outline-none placeholder:text-secondary [&::-webkit-search-cancel-button]:hidden"
      />
      {hasQuery ? (
        <button
          type="button"
          aria-label="Limpar busca"
          onClick={() => {
            onChange('');
            onClear?.();
            input.current?.focus();
          }}
          className="press relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-secondary after:absolute after:-inset-1 after:content-[''] hover:bg-additive hover:text-text"
        >
          <X size={18} />
        </button>
      ) : null}
      <button
        type="submit"
        aria-label="Buscar músicas"
        disabled={!hasQuery || isSearching}
        className={`press relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[20px] px-4 text-caption font-bold transition-colors duration-150 ease-out-sonary after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] ${
          hasQuery ? 'bg-text text-inverse' : 'bg-chip-hover text-secondary'
        } disabled:cursor-default`}
      >
        {isSearching ? <Loader2 size={16} className="spin" aria-hidden /> : null}
        Buscar
      </button>
    </form>
  );
}
