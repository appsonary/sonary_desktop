import type { CSSProperties } from 'react';

export function Skeleton({ className = '', style, rounded = 'track' }: { className?: string; style?: CSSProperties; rounded?: 'track' | 'card' | 'full' }) {
  const r = rounded === 'full' ? 'rounded-full' : rounded === 'card' ? 'rounded-card' : 'rounded-track';
  return <div aria-hidden className={`skeleton ${r} ${className}`} style={style} />;
}
