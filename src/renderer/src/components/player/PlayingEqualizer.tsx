/** Equalizador animado (aria-hidden): vermelho de texto da marca (branco sobre fundo tingido); parado quando pausado. */
export function PlayingEqualizer({ playing = true, size = 16, tone = 'brand', className = '' }: { playing?: boolean; size?: number; tone?: 'brand' | 'white'; className?: string }) {
  const bars = [0, 0.25, 0.5, 0.15];
  return (
    <span aria-hidden className={`inline-flex items-end gap-[2px] ${className}`} style={{ height: size, width: size }}>
      {bars.map((delay, i) => (
        <span
          key={i}
          className={`w-[3px] rounded-[1px] ${tone === 'white' ? 'bg-text' : 'bg-brand-text'} ${playing ? 'eq-bar' : ''}`}
          style={{ height: '100%', animationDelay: `${delay}s`, transform: playing ? undefined : `scaleY(${0.35 + i * 0.1})`, transformOrigin: 'bottom' }}
        />
      ))}
    </span>
  );
}
