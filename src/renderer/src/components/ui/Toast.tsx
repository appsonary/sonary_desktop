/** Toasts (§7.11): 3000 ms sucesso/info, 4500 ms erro; role=status / aria-live=polite. */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useUiStore } from '@/stores/uiStore';
import { EASE_OUT, transitions } from '@/styles/motion';

export function ToastViewport() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);
  const reduced = useReducedMotion();
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(56px+56px+20px)] z-[90] flex flex-col items-center gap-2 px-3 md:bottom-[calc(var(--player-bar-h)+20px)]"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout={!reduced}
            initial={reduced ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: reduced ? 0 : transitions.toastMs / 1000 + 0.1, ease: EASE_OUT }}
            className={`pointer-events-auto flex max-w-[min(520px,calc(100vw-24px))] items-center gap-2.5 rounded-3xl border bg-[rgba(24,24,24,0.96)] py-0 pl-2 pr-0.5 text-[13px] font-semibold text-text shadow-[0_8px_16px_rgba(0,0,0,0.45)] ${
              t.variant === 'error' ? 'border-[rgba(255,78,69,0.45)]' : t.variant === 'info' ? 'border-[rgba(33,150,243,0.35)]' : 'border-[rgba(43,166,64,0.35)]'
            }`}
          >
            {/* App (ToastBanner): pill, borda tingida pela variante, selo 26 px tingido, texto 13/600 */}
            <span
              aria-hidden
              className={`inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full ${
                t.variant === 'error' ? 'bg-[rgba(255,78,69,0.18)]' : t.variant === 'info' ? 'bg-[rgba(33,150,243,0.16)]' : 'bg-[rgba(43,166,64,0.16)]'
              }`}
            >
              {t.variant === 'error' ? (
                <AlertCircle size={15} className="text-danger" />
              ) : t.variant === 'info' ? (
                <Info size={15} className="text-info" />
              ) : (
                <CheckCircle2 size={15} className="text-success" />
              )}
            </span>
            <span className="min-w-0 flex-1 break-words py-2.5">{t.message}</span>
            {t.action ? (
              <button
                type="button"
                onClick={() => {
                  t.action?.onClick();
                  dismiss(t.id);
                }}
                className="press min-h-11 shrink-0 rounded-full px-2 font-bold text-text underline-offset-2 hover:underline"
              >
                {t.action.label}
              </button>
            ) : null}
            <button type="button" aria-label="Dispensar" onClick={() => dismiss(t.id)} className="press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-additive hover:text-text">
              <X size={16} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
