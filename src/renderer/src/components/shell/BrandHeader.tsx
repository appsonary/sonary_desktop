/** BrandHeader mobile: logo + pill "Só você e a música" (ponto #2BA640) + menu com ponto de notificação. */
import { Menu } from 'lucide-react';
import { Link } from '@/lib/navigation';
import { useDownloadQueueCounts } from '@/hooks/useLibrary';
import { useUiStore } from '@/stores/uiStore';

/**
 * Logo oficial (PNG do app assets/brand-logo-header.png, 1222×420, reduzido a 333 px por scripts/generate-assets.mjs).
 * App: header 111×38, sidebar 99×34. `compact` mantém só o símbolo (recorte do lado esquerdo).
 */
export function BrandLogo({ compact = false, height = 38 }: { compact?: boolean; height?: number }) {
  const width = Math.round((height * 1222) / 420);
  return (
    <span className="inline-flex shrink-0 overflow-hidden" style={{ width: compact ? height * 1.1 : width, height }}>
      <img src="/brand/brand-logo-header@3x.png" alt="Sonary" width={width} height={height} decoding="async" draggable={false} className="max-w-none" style={{ width, height }} />
    </span>
  );
}

export function BrandHeader({ className = '' }: { className?: string }) {
  const setMenu = useUiStore((s) => s.setMobileMenuOpen);
  const { active, errors } = useDownloadQueueCounts();
  const dot = active > 0 || errors > 0;
  return (
    <header className={`relative z-10 flex items-center justify-between gap-3 px-4 pb-2 pt-[calc(10px+env(safe-area-inset-top))] md:hidden ${className}`}>
      <Link href="/" className="press flex min-w-0 items-center gap-3">
        <BrandLogo />
        <span className="inline-flex items-center gap-1.5 truncate rounded-full border border-border-subtle bg-[rgba(255,255,255,0.04)] px-2.5 py-1 text-badge text-secondary">
          <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" />
          Só você e a música
        </span>
      </Link>
      <button
        type="button"
        aria-label="Abrir menu"
        onClick={() => setMenu(true)}
        className="press relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text hover:bg-additive"
      >
        <Menu size={24} />
        {dot ? <span data-testid="header-menu-dot" className={`absolute right-2 top-2 h-2 w-2 rounded-full ${errors > 0 ? 'bg-danger' : 'bg-brand'}`} /> : null}
      </button>
    </header>
  );
}
