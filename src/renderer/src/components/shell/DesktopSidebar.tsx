/**
 * DesktopSidebar (≥ 768 px): 72 ↔ 240 px, estado em app_settings.sidebar_collapsed.
 * Itens: Início & Busca, Biblioteca, Músicas Salvas ("Salvas"), Apoiar + bloco Playlists + CTA Android.
 */
import { Link, usePathname } from '@/lib/navigation';
import { FolderDown, HandHeart, Heart, Library, Menu, Plug, Plus, Search } from 'lucide-react';
import { setJsonSetting, SETTINGS_KEYS } from '@/services/db/settings';
import { getPlaylistById } from '@/services/db/playlists';
import { FAVORITES_PLAYLIST_ID, usePlaylistsLive } from '@/hooks/useLibrary';
import { useExtensionStore } from '@/stores/extensionStore';
import { useUiStore } from '@/stores/uiStore';
import { Tooltip } from '@/components/ui/Tooltip';
import { IconButton } from '@/components/ui/IconButton';
import { formatTrackCount } from '@/shared/format';
import { PlaylistCover } from '@/components/library/PlaylistCover';
import { AndroidAppCta } from './AndroidAppCta';
import { BrandLogo } from './BrandHeader';
import { tabForPath, type MainTab } from './navigation';

const ITEMS: Array<{ tab: MainTab; href: string; label: string; short: string; Icon: typeof Search }> = [
  { tab: 'search', href: '/', label: 'Início & Busca', short: 'Início', Icon: Search },
  { tab: 'playlists', href: '/playlists', label: 'Biblioteca', short: 'Biblioteca', Icon: Library },
  { tab: 'downloads', href: '/downloads', label: 'Músicas Salvas', short: 'Salvas', Icon: FolderDown },
  { tab: 'support', href: '/support', label: 'Apoiar', short: 'Apoiar', Icon: HandHeart },
];

function PlaylistLabel({ name, count }: { name: string; count: number }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-track font-medium">{name}</span>
      <span className="tabular truncate text-caption text-secondary">{formatTrackCount(count)}</span>
    </span>
  );
}

export function DesktopSidebar({ className = '' }: { className?: string }) {
  const pathname = usePathname();
  const active = tabForPath(pathname);
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const setCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const openCreate = useUiStore((s) => s.setCreatePlaylistOpen);
  const openSource = useUiStore((s) => s.setSourceOpen);
  const sourceStatus = useExtensionStore((s) => s.status);
  const playlists = usePlaylistsLive() ?? [];
  const userPlaylists = playlists.filter((p) => !p.isSystem);
  const favoritesCount = playlists.find((p) => p.id === FAVORITES_PLAYLIST_ID)?.trackCount ?? 0;

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    void setJsonSetting(SETTINGS_KEYS.sidebarCollapsed, next);
  };

  const wrap = (label: string, node: React.ReactElement) => (collapsed ? <Tooltip label={label} side="right">{node}</Tooltip> : node);

  return (
    <aside
      aria-label="Barra lateral"
      className={`sticky top-0 h-dvh flex-col border-r border-border bg-background pb-[calc(var(--player-bar-h)+8px)] transition-[width] duration-200 ease-out-sonary ${className}`}
      style={{ width: collapsed ? 72 : 240 }}
    >
      <div className={`mb-2 flex h-16 shrink-0 items-center gap-3 ${collapsed ? 'justify-center' : 'px-4'}`}>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          aria-expanded={!collapsed}
          className="press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text hover:bg-additive"
        >
          <Menu size={22} />
        </button>
        {!collapsed ? (
          <Link href="/" className="press">
            <BrandLogo height={34} />
          </Link>
        ) : null}
      </div>

      <nav aria-label="Navegação principal" className={`flex flex-col gap-1.5 ${collapsed ? 'items-center px-1.5' : 'px-4'}`}>
        {ITEMS.map(({ tab, href, label, short, Icon }) => {
          const isActive = active === tab;
          return (
            <div key={tab}>
              {wrap(
                label,
                <Link
                  href={href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`press flex items-center rounded-card ${
                    collapsed ? 'w-[60px] flex-col justify-center gap-1 px-1 py-2.5 text-micro' : 'h-11 gap-4 px-3 text-track'
                  } ${isActive ? 'bg-additive font-bold text-text' : 'font-medium text-secondary hover:bg-[rgba(255,255,255,0.06)] hover:text-text'}`}
                >
                  <Icon size={22} aria-hidden />
                  <span className={collapsed ? 'truncate' : ''}>{collapsed ? short : label}</span>
                </Link>
              )}
            </div>
          );
        })}
      </nav>

      <div className={`my-4 h-px bg-border-subtle ${collapsed ? 'mx-1.5' : 'mx-4'}`} />

      <div className="flex min-h-0 flex-1 flex-col">
        {!collapsed ? (
          <div className="flex items-center justify-between pb-1 pl-7 pr-4">
            <h2 className="text-track font-bold text-text">Playlists</h2>
            <IconButton label="Nova Playlist" tooltip size={44} onClick={() => openCreate(true)}>
              <Plus size={18} className="text-secondary" aria-hidden />
            </IconButton>
          </div>
        ) : null}
        <div className={`scrollbar-none flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto ${collapsed ? 'px-1.5' : 'px-4'}`}>
          {collapsed ? (
            <div className="flex justify-center">
              <Tooltip label="Nova Playlist" side="right">
                <button type="button" aria-label="Nova Playlist" onClick={() => openCreate(true)} className="press inline-flex h-11 w-11 items-center justify-center rounded-card hover:bg-additive">
                  <Plus size={18} className="text-secondary" aria-hidden />
                </button>
              </Tooltip>
            </div>
          ) : null}
          {wrap(
            'Músicas Curtidas',
            <Link
              href={`/playlist/${FAVORITES_PLAYLIST_ID}`}
              aria-current={pathname === `/playlist/${FAVORITES_PLAYLIST_ID}` ? 'page' : undefined}
              onMouseEnter={() => void getPlaylistById(FAVORITES_PLAYLIST_ID)}
              className={`press flex min-h-[52px] items-center rounded-card text-text ${collapsed ? 'justify-center' : 'gap-3 px-3'} ${
                pathname === `/playlist/${FAVORITES_PLAYLIST_ID}` ? 'bg-additive' : 'hover:bg-[rgba(255,255,255,0.06)]'
              }`}
            >
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-track bg-brand">
                <Heart size={16} className="fill-text text-text" aria-hidden />
              </span>
              {!collapsed ? <PlaylistLabel name="Músicas Curtidas" count={favoritesCount} /> : <span className="sr-only">Músicas Curtidas</span>}
            </Link>
          )}
          {userPlaylists.map((p) => {
            const href = `/playlist/${p.id}`;
            const isActive = pathname === href;
            return (
              <div key={p.id}>
                {wrap(
                  p.name,
                  <Link
                    href={href}
                    aria-current={isActive ? 'page' : undefined}
                    onMouseEnter={() => void getPlaylistById(p.id)}
                    className={`press flex min-h-[52px] items-center rounded-card text-text ${collapsed ? 'justify-center' : 'gap-3 px-3'} ${
                      isActive ? 'bg-additive' : 'hover:bg-[rgba(255,255,255,0.06)]'
                    }`}
                  >
                    <PlaylistCover playlist={p} size={36} />
                    {!collapsed ? <PlaylistLabel name={p.name} count={p.trackCount} /> : <span className="sr-only">{p.name}</span>}
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className={`flex flex-col gap-2 ${collapsed ? 'px-1.5 pt-2' : 'px-4 pt-3'}`}>
        {wrap(
          'Fonte de músicas',
          <button
            type="button"
            aria-label={collapsed ? 'Fonte de músicas' : undefined}
            onClick={() => openSource(true)}
            className={`press flex h-11 items-center rounded-card text-track font-medium text-secondary hover:bg-[rgba(255,255,255,0.06)] hover:text-text ${collapsed ? 'justify-center' : 'gap-4 px-3'}`}
          >
            <span className="relative">
              <Plug size={22} aria-hidden />
              {sourceStatus !== 'active' && sourceStatus !== 'loading' ? <span aria-hidden className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-brand" /> : null}
            </span>
            {!collapsed ? 'Fonte de músicas' : null}
          </button>
        )}
        <AndroidAppCta variant="sidebar" collapsed={collapsed} />
      </div>
    </aside>
  );
}
