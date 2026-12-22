import type { ReactNode } from 'react';
import { Dialog } from './Dialog';

/** Bottom-sheet no mobile, dialog centralizado no desktop. */
export function Sheet(props: { open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  return <Dialog {...props} variant="sheet" />;
}
