/**
 * Dialog Radix com Title obrigatório (acessível) e foco preso/restaurado.
 * `variant="sheet"` vira bottom-sheet no mobile.
 */
import * as RD from '@radix-ui/react-dialog';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  hideTitle?: boolean;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  variant?: 'dialog' | 'sheet';
  size?: 'sm' | 'md' | 'lg';
  /** sem botão X no header */
  hideClose?: boolean;
}

const SIZES = { sm: 'md:max-w-sm', md: 'md:max-w-md', lg: 'md:max-w-2xl' } as const;

export function Dialog({ open, onOpenChange, title, hideTitle, description, children, footer, variant = 'dialog', size = 'md', hideClose }: DialogProps) {
  const isSheet = variant === 'sheet';
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        {/* App: overlay rgba(0,0,0,.72–.8); superfície #181818 (card), borda .08; sheet r20 / dialog r18 */}
        <RD.Overlay className="anim-overlay fixed inset-0 z-[60] bg-[rgba(0,0,0,0.75)]" />
        <RD.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={`fixed z-[61] flex max-h-[min(88dvh,720px)] w-full flex-col overflow-hidden border border-border-subtle bg-card text-text shadow-[0_-6px_18px_rgba(0,0,0,0.7)] outline-none ${
            isSheet
              ? `anim-sheet bottom-0 left-0 right-0 rounded-t-[20px] border-x-0 border-b-0 pb-[env(safe-area-inset-bottom)] md:bottom-auto md:left-1/2 md:right-auto md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[18px] md:border-x md:border-b md:pb-0 ${SIZES[size]}`
              : `anim-pop left-1/2 top-1/2 max-w-[calc(100vw-40px)] -translate-x-1/2 -translate-y-1/2 rounded-[18px] ${SIZES[size]}`
          }`}
        >
          <div className={`flex items-center gap-2 border-b border-border-subtle px-5 pb-3 ${isSheet ? 'pt-5 md:pt-3' : 'pt-3'}`}>
            {isSheet ? <span aria-hidden className="absolute left-1/2 top-2 h-1 w-[38px] -translate-x-1/2 rounded-full bg-[rgba(255,255,255,0.28)] md:hidden" /> : null}
            {hideTitle ? (
              <VisuallyHidden asChild>
                <RD.Title>{title}</RD.Title>
              </VisuallyHidden>
            ) : (
              <RD.Title className="min-w-0 flex-1 truncate text-[18px] leading-6 font-bold tracking-[-0.3px]">{title}</RD.Title>
            )}
            {!hideClose ? (
              <RD.Close asChild>
                <button type="button" aria-label="Fechar" className="press -mr-2 ml-auto inline-flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-additive hover:text-text">
                  <X size={20} />
                </button>
              </RD.Close>
            ) : null}
          </div>
          {description ? <RD.Description className="px-5 pt-3 text-[13px] text-secondary">{description}</RD.Description> : null}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">{children}</div>
          {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-border-subtle px-5 py-3">{footer}</div> : null}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
