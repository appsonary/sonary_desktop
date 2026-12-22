/** Coluna "Artistas" da busca no desktop: artista principal em destaque + demais em linhas compactas. */
import { Link } from '@/lib/navigation';
import { Radio } from 'lucide-react';
import type { ArtistSearchResult } from '@/media-provider/contracts';
import { getOrchestrator } from '@/services/player/runtime';
import { artistHref } from '@/components/tracks/trackActions';
import { Button } from '@/components/ui/Button';
import { ArtistAvatar } from './ArtistResultsSection';

const MAX_OTHERS = 6;

export function ArtistListRow({ artist }: { artist: ArtistSearchResult }) {
  return (
    <Link href={artistHref(artist.name, artist.id)} className="press flex min-h-[72px] items-center gap-3 rounded-card px-2 hover:bg-additive">
      <ArtistAvatar artist={artist} iconSize={24} className="h-14 w-14" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-track font-medium text-text">{artist.name}</span>
        <span className="truncate text-caption text-secondary">{artist.subtitle || 'Artista'}</span>
      </span>
    </Link>
  );
}

export function ArtistColumn({ artists }: { artists: ArtistSearchResult[] }) {
  const [main, ...others] = artists;
  if (!main) return null;
  return (
    <section aria-label="Artistas" className="hidden flex-col gap-3 lg:flex">
      <h2 className="text-section font-bold text-text">Artistas</h2>
      <div className="flex flex-col items-start gap-4 rounded-dialog bg-additive p-5">
        <Link href={artistHref(main.name, main.id)} className="press flex max-w-full flex-col gap-4">
          <ArtistAvatar artist={main} iconSize={56} className="h-[148px] w-[148px]" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-display font-bold text-text">{main.name}</span>
            <span className="truncate text-track text-secondary">{main.subtitle || 'Artista'}</span>
          </span>
        </Link>
        <Button variant="primary" icon={<Radio size={18} aria-hidden />} onClick={() => void getOrchestrator().startArtistRadio(main.name, main.id)}>
          Rádio do artista
        </Button>
      </div>
      {others.slice(0, MAX_OTHERS).map((a) => (
        <ArtistListRow key={a.id} artist={a} />
      ))}
    </section>
  );
}
