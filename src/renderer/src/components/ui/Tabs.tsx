import * as RTabs from '@radix-ui/react-tabs';
import type { ReactNode } from 'react';

export function Tabs<T extends string>({
  value,
  onValueChange,
  tabs,
  label,
  className = '',
}: {
  value: T;
  onValueChange: (v: T) => void;
  tabs: Array<{ value: T; label: string; content: ReactNode }>;
  label: string;
  className?: string;
}) {
  return (
    <RTabs.Root value={value} onValueChange={(v) => onValueChange(v as T)} className={`flex min-h-0 flex-col ${className}`}>
      <RTabs.List aria-label={label} className="flex shrink-0 gap-2 px-4 py-3">
        {tabs.map((t) => (
          <RTabs.Trigger
            key={t.value}
            value={t.value}
            className="press inline-flex min-h-11 items-center justify-center rounded-full bg-additive px-4 text-track font-medium text-text hover:bg-[rgba(255,255,255,0.16)] data-[state=active]:bg-text data-[state=active]:font-bold data-[state=active]:text-inverse"
          >
            {t.label}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {tabs.map((t) => (
        <RTabs.Content key={t.value} value={t.value} className="min-h-0 flex-1 outline-none">
          {t.content}
        </RTabs.Content>
      ))}
    </RTabs.Root>
  );
}
