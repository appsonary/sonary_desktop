import * as RT from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';

export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <RT.Provider delayDuration={300} skipDelayDuration={100}>
      {children}
    </RT.Provider>
  );
}

export function Tooltip({ label, children, side = 'top' }: { label: string; children: ReactNode; side?: 'top' | 'right' | 'bottom' | 'left' }) {
  return (
    <RT.Root>
      <RT.Trigger asChild>{children}</RT.Trigger>
      <RT.Portal>
        <RT.Content
          side={side}
          sideOffset={6}
          className="z-[80] max-w-64 rounded-track border border-border-subtle bg-elevated px-2.5 py-1.5 text-caption text-text shadow-lg"
        >
          {label}
        </RT.Content>
      </RT.Portal>
    </RT.Root>
  );
}
