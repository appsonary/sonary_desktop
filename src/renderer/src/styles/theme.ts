/**
 * Espelho TS dos tokens (src/styles/tokens.css) para Canvas/motion.
 * Fonte: sonary_app/theme.ts.
 */
export const colors = {
  background: '#030303',
  surface: '#0f0f0f',
  card: '#181818',
  elevated: '#212121',
  chipInactive: '#1d1d1d',
  chipHover: '#2b2b2b',
  chipActive: '#FFFFFF',
  hover: '#282828',
  active: '#333333',
  border: 'rgba(255, 255, 255, 0.1)',
  borderSubtle: 'rgba(255, 255, 255, 0.08)',
  borderElevated: '#282828',
  brandPrimary: '#FF0000',
  brandPrimaryHover: '#D60000',
  brandAccent: '#FFFFFF',
  brandText: '#FF4E45',
  textPrimary: '#FFFFFF',
  textSecondary: '#AAAAAA',
  textMuted: '#717171',
  textInverse: '#030303',
  success: '#2BA640',
  danger: '#FF4E45',
  warning: '#FFC107',
  info: '#2196F3',
  overlayDark: 'rgba(0, 0, 0, 0.5)',
  overlayScrub: 'rgba(0, 0, 0, 0.85)',
  atmosphericRedGlow: 'rgba(255, 0, 0, 0.12)',
  atmosphericTopGlow: 'rgba(40, 20, 25, 0.35)',
  skeletonBase: '#1a1a1a',
  skeletonHighlight: '#262626',
} as const;

export const radii = { track: 4, card: 8, chip: 8, dialog: 12, sheet: 16, circular: 9999 } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48, massive: 64 } as const;

export const dimensions = {
  playerBarHeight: 80,
  bottomNavHeight: 56,
  sidebarCollapsedWidth: 72,
  sidebarExpandedWidth: 240,
  trackThumbnail: 48,
  miniPlayerThumbnail: 44,
  nowPlayingArtworkMax: 340,
  miniPlayerCompactBreakpoint: 680,
  desktopBreakpoint: 768,
  splitViewBreakpoint: 1024,
} as const;

export const theme = { colors, radii, spacing, dimensions } as const;
export default theme;
