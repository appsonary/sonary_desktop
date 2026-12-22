/**
 * AtmosphericGradient (§7.6): CSS puro com os stops do AtmosphericGradient.tsx do app.
 * Vermelho base rgb(122,0,10) a 62% no topo (tela "Início" do Figma), substituíveis por glowColor ([r,g,b]).
 */
export function AtmosphericGradient({ glowColor, className = '', height = 420 }: { glowColor?: [number, number, number]; className?: string; height?: number }) {
  const [r, g, b] = glowColor ?? [122, 0, 10];
  const mid = glowColor ? [Math.round(r * 0.67), Math.round(g * 0.67), Math.round(b * 0.67)] : [74, 0, 9];
  const low = glowColor ? [Math.round(r * 0.35), Math.round(g * 0.35), Math.round(b * 0.35)] : [38, 0, 6];
  const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const background = [
    `radial-gradient(60% 100% at 50% 0%, ${rgba([r, g, b], 0.62)} 0%, ${rgba(mid, 0.36)} 36%, ${rgba(low, 0.16)} 66%, transparent 100%)`,
    `linear-gradient(to bottom, ${rgba([r, g, b], 0.14)} 0%, ${rgba(low, 0.08)} 36%, ${rgba(low, 0.03)} 68%, transparent 100%)`,
  ].join(', ');
  return <div aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 ${className}`} style={{ height, background }} />;
}
