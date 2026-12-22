/** TabBar mobile (< 768 px): 4 abas, 56 px, badges. Ativo #FFFFFF/600 stroke 2.5; inativo #AAAAAA/400 stroke 1.8.
 * Badge 16 px (app: rgba(255,255,255,.22), ativo vermelho → #D60000 para manter AA com texto branco). */
import { Link, usePathname } from '@/lib/navigation';
import { FolderDown, HandHeart, ListMusic, Search } from 'lucide-react';
import { useDownloadedTracksLive, usePlaylistsLive } from '@/hooks/useLibrary';
import { tabForPath, TAB_HREF, type MainTab } from './navigation';

const TABS: Array<{ tab: MainTab; label: string; Icon: typeof Search }> = [
  { tab: 'search', label: 'Buscar', Icon: Search },
  { tab: 'playlists', label: 'Playlists', Icon: ListMusic },
  { tab: 'downloads', label: 'Baixadas', Icon: FolderDown },
  { tab: 'support', label: 'Apoiar', Icon: HandHeart },
];

export function NavigationTabBar() {
  const active = tabForPath(usePathname());
  const playlists = usePlaylistsLive();
  const downloads = useDownloadedTracksLive();
  const badge: Partial<Record<MainTab, number>> = {
    playlists: playlists ? playlists.filter((p) => !p.isSystem).length : 0,
    downloads: downloads?.length ?? 0,
  };
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 flex h-14 border-t border-border-subtle bg-background md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {TABS.map(({ tab, label, Icon }) => {
        const isActive = active === tab;
        const count = badge[tab] ?? 0;
        return (
          <Link
            key={tab}
            href={TAB_HREF[tab]}
            aria-current={isActive ? 'page' : undefined}
            className={`press relative flex flex-1 flex-col items-center justify-center gap-[3px] text-badge tracking-[0.1px] transition-colors duration-150 ease-out-sonary ${isActive ? 'font-semibold text-text' : 'font-normal text-secondary hover:text-text'}`}
          >
            <span className="relative flex h-6 w-8 items-center justify-center">
              <Icon size={22} strokeWidth={isActive ? 2.5 : 1.8} aria-hidden />
              {count > 0 ? (
                <span className={`tabular absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-text ${isActive ? 'bg-brand-hover' : 'bg-[rgba(255,255,255,0.22)]'}`}>
                  {count > 99 ? '99+' : count}
                </span>
              ) : null}
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
