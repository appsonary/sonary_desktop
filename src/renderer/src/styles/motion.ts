/**
 * Constantes de movimento (porta de theme.transitions + sheetMotion.ts do app).
 */
export const transitions = {
  pressScale: 0.97,
  easeOut: 'cubic-bezier(0.22, 1, 0.36, 1)',
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  screenOutMs: 30,
  screenInMs: 65,
  sheetInMs: 100,
  sheetOutMs: 90,
  toastMs: 85,
  glowEntryMs: 65,
  crossfadeMs: 450,
  /** Sheets em tela cheia (NowPlaying): sonary_app/components/sheetMotion.ts SHEET_ENTER_MS/SHEET_EXIT_MS. */
  fullSheetInMs: 220,
  fullSheetOutMs: 160,
} as const;

/** Bezier do easeOut para motion/react. */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_SPRING: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Durações zeradas quando `reduced` (prefers-reduced-motion). */
export function sheetTransition(direction: 'in' | 'out', reduced = false) {
  if (reduced) return { duration: 0 };
  return {
    duration: (direction === 'in' ? transitions.sheetInMs : transitions.sheetOutMs) / 1000,
    ease: EASE_OUT,
  };
}

export function crossfadeMs(reduced = false): number {
  return reduced ? 0 : transitions.crossfadeMs;
}
