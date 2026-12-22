/**
 * Menu mobile (porta Web do SideDrawerMenu): Fila de downloads (pill com contagem ou "Vazia"),
 * Histórico recente, Backup & Restauração, Baixar App Android (.apk), Apoiar.
 */
import { Link } from '@/lib/navigation';
import { ChevronRight, DatabaseBackup, Download, HandHeart, History, Plug } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { useDownloadQueueCounts } from '@/hooks/useLibrary';
import { useUiStore } from '@/stores/uiStore';
import { AndroidAppCta } from './AndroidAppCta';

export function MobileMenuSheet() {
  const open = useUiStore((s) => s.mobileMenuOpen);
  const setOpen = useUiStore((s) => s.setMobileMenuOpen);
  const ui = useUiStore.getState;
  const { active, errors } = useDownloadQueueCounts();

  const go = (fn: () => void) => () => {
    setOpen(false);
    // espera o sheet fechar para devolver o foco corretamente
    setTimeout(fn, 0);
  };

  // App (SideDrawerMenu.menuItem): altura 50, gap 16, rótulo 15.5/400 tracking -0.15, ícone 20 stroke 1.6
  const row = 'press flex min-h-[50px] w-full items-center gap-4 rounded-card px-3 text-left transition-colors duration-150 ease-out-sonary hover:bg-hover';
  const label = 'flex-1 text-[15.5px] font-normal tracking-[-0.15px] text-text';

  return (
    <Sheet open={open} onOpenChange={setOpen} title="Menu">
      <div className="flex flex-col gap-1 pb-2">
        <button type="button" className={row} onClick={go(() => ui().setDownloadQueueOpen(true))}>
          <Download size={20} strokeWidth={1.6} className="text-secondary" aria-hidden />
          <span className={label}>Fila de downloads</span>
          {/* App: countPill 22 px rgba(255,255,255,.12) 12/600; "Vazia" como texto 13 px sem pill.
              Erro em texto #FF4E45 (branco sobre #FF4E45 não passa AA). */}
          {active > 0 || errors > 0 ? (
            <span
              className={`tabular inline-flex h-[22px] min-w-6 items-center justify-center rounded-full bg-[rgba(255,255,255,0.12)] px-[7px] text-caption font-semibold ${
                active > 0 ? 'text-text' : 'text-danger'
              }`}
            >
              {active > 0 ? active : `${errors} erro${errors > 1 ? 's' : ''}`}
            </span>
          ) : (
            <span className="text-[13px] text-secondary">Vazia</span>
          )}
        </button>
        <button type="button" className={row} onClick={go(() => ui().setHistoryOpen(true))}>
          <History size={20} strokeWidth={1.6} className="text-secondary" aria-hidden />
          <span className={label}>Histórico recente</span>
          <ChevronRight size={18} className="text-muted" aria-hidden />
        </button>
        <button type="button" className={row} onClick={go(() => ui().setBackupOpen(true))}>
          <DatabaseBackup size={20} strokeWidth={1.6} className="text-secondary" aria-hidden />
          <span className={label}>Backup &amp; Restauração</span>
          <ChevronRight size={18} className="text-muted" aria-hidden />
        </button>
        <button type="button" className={row} onClick={go(() => ui().setSourceOpen(true))}>
          <Plug size={20} strokeWidth={1.6} className="text-secondary" aria-hidden />
          <span className={label}>Fonte de músicas</span>
          <ChevronRight size={18} className="text-muted" aria-hidden />
        </button>
        <AndroidAppCta variant="menu" />
        <Link href="/support" className={row} onClick={() => setOpen(false)}>
          <HandHeart size={20} strokeWidth={1.6} className="text-secondary" aria-hidden />
          <span className={label}>Apoiar o Sonary</span>
          <ChevronRight size={18} className="text-muted" aria-hidden />
        </Link>
      </div>
    </Sheet>
  );
}
