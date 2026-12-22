import { Link } from '@/lib/navigation';
import { Disc3 } from 'lucide-react';
import type { ArtistAlbumSummary } from '@/media-provider/contracts';

export function albumHref(a: ArtistAlbumSummary, artist?: string): string {
  const qs = new URLSearchParams();
  if (a.title) qs.set('title', a.title);
  if (artist) qs.set('artist', artist);
  if (a.year) qs.set('year', a.year);
  if (a.type) qs.set('type', a.type);
  if (a.thumbnailUrl?.startsWith('https://')) qs.set('thumb', a.thumbnailUrl);
  return `/album/${encodeURIComponent(a.browseId)}?${qs.toString()}`;
}

export function ReleaseCarousel({ title, items, artist }: { title: string; items: ArtistAlbumSummary[]; artist?: string }) {
  if (!items || items.length === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-section font-bold text-text">{title}</h2>
      <div className="scrollbar-none -mx-4 flex gap-4 overflow-x-auto px-4 pb-1 md:-mx-8 md:px-8">
        {items.map((a) => (
          <Link key={a.browseId} href={albumHref(a, artist)} className="press group flex w-36 shrink-0 flex-col gap-2 md:w-44">
            <span className="relative aspect-square w-full overflow-hidden rounded-card bg-card">
              {a.thumbnailUrl ? (
                <img referrerPolicy="no-referrer" src={a.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-muted">
                  <Disc3 size={32} aria-hidden />
                </span>
              )}
            </span>
            <span className="truncate text-track font-bold text-text">{a.title}</span>
            <span className="-mt-1.5 truncate text-caption text-secondary">{[a.type === 'single' ? 'Single' : a.type === 'ep' ? 'EP' : 'Álbum', a.year].filter(Boolean).join(' • ')}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
