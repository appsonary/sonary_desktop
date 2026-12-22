import * as DM from '@radix-ui/react-dropdown-menu';
import type { ReactNode } from 'react';

export interface MenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  hint?: string;
}

export function DropdownMenu({
  trigger,
  items,
  align = 'end',
  label,
}: {
  trigger: ReactNode;
  items: Array<MenuItem | 'separator'>;
  align?: 'start' | 'end' | 'center';
  label?: string;
}) {
  return (
    <DM.Root modal={false}>
      <DM.Trigger asChild>{trigger}</DM.Trigger>
      <DM.Portal>
        <DM.Content
          align={align}
          sideOffset={6}
          collisionPadding={8}
          aria-label={label}
          className="anim-menu z-[70] min-w-[220px] max-w-[min(320px,calc(100vw-16px))] rounded-xl border border-border-subtle bg-elevated p-1 text-track text-text shadow-[0_8px_16px_rgba(0,0,0,0.45)]"
          onClick={(e) => e.stopPropagation()}
        >
          {items.map((item, i) =>
            item === 'separator' ? (
              <DM.Separator key={`sep-${i}`} className="my-1 h-px bg-border-subtle" />
            ) : (
              <DM.Item
                key={item.key}
                disabled={item.disabled}
                title={item.hint}
                onSelect={item.onSelect}
                className={`flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-lg px-3 outline-none transition-colors duration-100 data-[disabled]:cursor-default data-[disabled]:opacity-40 data-[highlighted]:bg-hover ${
                  item.danger ? 'text-danger' : ''
                }`}
              >
                <span className="text-secondary" aria-hidden>
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </DM.Item>
            )
          )}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
