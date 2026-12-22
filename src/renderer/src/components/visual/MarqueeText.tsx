/**
 * Marquee em CSS @keyframes: só anima quando o texto transborda; desligado em prefers-reduced-motion.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';

export function MarqueeText({ text, className = '', speedPxPerSec = 28 }: { text: string; className?: string; speedPxPerSec?: number }) {
  const outer = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [distance, setDistance] = useState(0);

  useEffect(() => {
    const measure = () => {
      const o = outer.current;
      const i = inner.current;
      if (!o || !i) return;
      const overflow = i.scrollWidth - o.clientWidth;
      setDistance(overflow > 4 ? overflow + 16 : 0);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && outer.current) ro.observe(outer.current);
    return () => ro?.disconnect();
  }, [text]);

  const style: CSSProperties | undefined =
    distance > 0
      ? ({
          ['--marquee-distance' as string]: `-${distance}px`,
          ['--marquee-duration' as string]: `${Math.max(4, distance / speedPxPerSec + 2.5)}s`,
        } as CSSProperties)
      : undefined;

  return (
    <span ref={outer} className={`block min-w-0 overflow-hidden whitespace-nowrap ${className}`} title={text}>
      <span ref={inner} className={`inline-block ${distance > 0 ? 'marquee-track' : ''}`} style={style}>
        {text}
      </span>
    </span>
  );
}
