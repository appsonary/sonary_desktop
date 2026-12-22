/** Mapeamento de abas (§7.7): /, /search → search; /playlists, /playlist/* → playlists; /downloads; /support. */
export type MainTab = 'search' | 'playlists' | 'downloads' | 'support';

export function tabForPath(pathname: string | null): MainTab | null {
  if (!pathname) return null;
  if (pathname === '/' || pathname.startsWith('/search') || pathname.startsWith('/artist') || pathname.startsWith('/album')) return 'search';
  if (pathname.startsWith('/playlists') || pathname.startsWith('/playlist/')) return 'playlists';
  if (pathname.startsWith('/downloads')) return 'downloads';
  if (pathname.startsWith('/support')) return 'support';
  return null;
}

export const TAB_HREF: Record<MainTab, string> = {
  search: '/',
  playlists: '/playlists',
  downloads: '/downloads',
  support: '/support',
};
