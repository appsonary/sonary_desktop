/** Rotas da interface (as mesmas do Sonary Web) dentro do AppShell, que nunca é remontado. */
import { Component, type ReactNode } from 'react';
import { AlbumDetailView } from '@/components/album/AlbumDetailView';
import { ArtistProfileView } from '@/components/artist/ArtistProfileView';
import { DownloadsView } from '@/components/downloads/DownloadsView';
import { LibrarySection } from '@/components/library/LibrarySection';
import { PlaylistDetailView } from '@/components/library/PlaylistDetailView';
import { SearchHub } from '@/components/search/SearchHub';
import { AppShell } from '@/components/shell/AppShell';
import { SupportSection } from '@/components/support/SupportSection';
import { Link, usePathname, useSearchParams } from '@/lib/navigation';

const ACTION = 'press inline-flex h-11 items-center rounded-full bg-text px-5 text-track font-bold text-inverse';

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-section font-bold text-text">{title}</h1>
      {children}
    </div>
  );
}

class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Message title="Algo deu errado">
        <p className="max-w-sm text-track text-secondary">Não foi possível exibir esta página. A reprodução continua normalmente.</p>
        <button type="button" onClick={() => this.setState({ failed: false })} className={ACTION}>
          Tentar novamente
        </button>
      </Message>
    );
  }
}

function Page() {
  const pathname = usePathname();
  const params = useSearchParams();
  const [, section, rawId] = pathname.split('/');
  const id = rawId ? decodeURIComponent(rawId) : '';
  const param = (name: string) => params.get(name)?.slice(0, 500) || undefined;

  if (section === '' || section === 'search') return <SearchHub />;
  if (section === 'playlists') return <LibrarySection />;
  if (section === 'downloads') return <DownloadsView />;
  if (section === 'support') return <SupportSection />;
  if (section === 'playlist' && id) return <PlaylistDetailView key={id} id={id} />;
  if (section === 'artist' && id) return <ArtistProfileView key={`${id}:${param('name') ?? ''}`} id={id} name={param('name')} />;
  if (section === 'album' && id) {
    const type = param('type');
    const thumb = param('thumb');
    const meta = {
      title: param('title'),
      artist: param('artist'),
      year: param('year'),
      type: type === 'single' || type === 'ep' || type === 'album' ? type : undefined,
      thumbnailUrl: thumb?.startsWith('https://') ? thumb : undefined,
    } as const;
    return <AlbumDetailView key={id} id={id} meta={meta} />;
  }
  return (
    <Message title="Página não encontrada">
      <Link href="/" className={ACTION}>
        Voltar ao início
      </Link>
    </Message>
  );
}

export function App() {
  const pathname = usePathname();
  return (
    <AppShell>
      <PageBoundary key={pathname === '/search' ? '/' : pathname}>
        <Page />
      </PageBoundary>
    </AppShell>
  );
}
