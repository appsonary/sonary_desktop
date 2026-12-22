import { Link } from '@/lib/navigation';
import { UserRound } from 'lucide-react';
import type { ArtistSearchResult } from '@/media-provider/contracts';
import { artistHref } from '@/components/tracks/trackActions';

export function ArtistAvatar({ artist, iconSize, className = '' }: { artist: ArtistSearchResult; iconSize: number; className?: string }) {
  return artist.thumbnailUrl ? (
    <img referrerPolicy="no-referrer" src={artist.thumbnailUrl} alt="" loading="lazy" className={`shrink-0 rounded-full object-cover ${className}`} />
  ) : (
    <span className={`flex shrink-0 items-center justify-center rounded-full bg-elevated text-muted ${className}`}>
      <UserRound size={iconSize} aria-hidden />
    </span>
  );
}

/**
 * App (ArtistResultsSection): item 82 px, avatar 72 com anel 1.5 px rgba(220,38,38,.55) + respiro 2 px, nome 12.5/500.
 * No desktop (md+) o card cresce para 144 px com subtítulo (DESIGN §3.4).
 */
export function ArtistCard({ artist }: { artist: ArtistSearchResult }) {
  return (
    <Link href={artistHref(artist.name, artist.id)} className="press group flex w-[82px] shrink-0 flex-col items-center gap-2 rounded-card text-center md:w-36">
      <span className="relative aspect-square w-[72px] overflow-hidden rounded-full border-[1.5px] border-[rgba(220,38,38,0.55)] bg-card p-0.5 md:w-full">
        {artist.thumbnailUrl ? (
          <img referrerPolicy="no-referrer" src={artist.thumbnailUrl} alt="" loading="lazy" className="h-full w-full rounded-full object-cover transition-transform duration-300 ease-out-sonary group-hover:scale-105" />
        ) : (
          <span className="flex h-full w-full items-center justify-center rounded-full bg-elevated text-muted">
            <UserRound size={36} aria-hidden />
          </span>
        )}
      </span>
      <span className="w-full truncate text-[12.5px] font-medium text-text md:text-track md:font-semibold">{artist.name}</span>
      {artist.subtitle ? <span className="-mt-1.5 hidden w-full truncate text-caption text-secondary md:block">{artist.subtitle}</span> : null}
    </Link>
  );
}

export function ArtistResultsSection({ artists, title = 'Artistas', className = '' }: { artists: ArtistSearchResult[]; title?: string; className?: string }) {
  if (!artists || artists.length === 0) return null;
  return (
    <section aria-label={title} className={`flex flex-col gap-3 ${className}`}>
      <h2 className="text-[20px] leading-[26px] font-extrabold tracking-[-0.2px] text-text md:text-section">{title}</h2>
      <div className="scrollbar-none -mx-4 flex gap-3.5 overflow-x-auto px-4 pb-1 md:gap-4">
        {artists.map((a) => (
          <ArtistCard key={a.id} artist={a} />
        ))}
      </div>
    </section>
  );
}
