/**
 * /artist/[id] (§7.10): hero com banner, nome, "Artista • …", Tocar tudo / Aleatório / Rádio do artista;
 * Populares (expande via /api/artist/[songsBrowseId]/tracks); "Sobre o artista" (bio + relacionados); Álbuns e singles.
 */
import { ArrowLeft, Play, Radio, RefreshCw, Shuffle } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { useState } from 'react';
import type { TrackSummary } from '@/media-provider/contracts';
import { getArtistProfile, getArtistTopTracks } from '@/services/catalogClient';
import { getOrchestrator } from '@/services/player/runtime';
import { useAsyncResource } from '@/hooks/useCatalog';
import { useDownloadedIds, useFavoriteIds } from '@/hooks/useLiveIds';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Skeleton } from '@/components/visual/Skeleton';
import { CardRowSkeleton } from '@/components/visual/CardSkeleton';
import { TrackRowSkeleton } from '@/components/visual/TrackRowSkeleton';
import { TrackRow } from '@/components/tracks/TrackRow';
import { playCollection, playTrack } from '@/components/tracks/trackActions';
import { ArtistListRow } from '@/components/search/ArtistColumn';
import { ReleaseCarousel } from './ReleaseCarousel';

const MAX_RELATED = 5;

export function ArtistProfileView({ id, name }: { id: string; name?: string }) {
  const router = useRouter();
  const channelId = id === 'by-name' ? undefined : id;
  const profile = useAsyncResource(`artist:${id}:${name ?? ''}`, (signal, fresh) => getArtistProfile(name ?? '', channelId, { signal, fresh }));
  const [expanded, setExpanded] = useState<TrackSummary[] | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);
  const [allRelated, setAllRelated] = useState(false);
  const favoriteIds = useFavoriteIds();
  const downloadedIds = useDownloadedIds();
  const p = profile.data;

  const popular = expanded ?? p?.topTracks ?? [];
  const shown = expanded ? popular : popular.slice(0, 5);

  const expand = async () => {
    if (!p) return;
    if (!p.songsBrowseId) {
      setExpanded(p.topTracks);
      return;
    }
    setLoadingMore(true);
    try {
      const more = await getArtistTopTracks(p.songsBrowseId, p.songsBrowseParams, p.name);
      setExpanded(more.length > 0 ? more : p.topTracks);
    } catch {
      setExpanded(p.topTracks);
    } finally {
      setLoadingMore(false);
    }
  };

  if (profile.loading && !p) {
    return (
      <div className="flex flex-col gap-6 px-4 pb-10 pt-4 md:px-8" aria-busy="true">
        <Skeleton className="h-56 w-full md:h-72" rounded="card" />
        <Skeleton className="h-8 w-1/2" />
        <TrackRowSkeleton rows={5} />
        <CardRowSkeleton />
      </div>
    );
  }

  if (profile.error || !p) {
    const notFound = profile.error && /artista/i.test(profile.error);
    return (
      <div className="flex flex-col items-center gap-4 px-6 py-20 text-center">
        <p className="text-track text-secondary">{notFound ? 'Não foi possível carregar os dados do artista.' : profile.error}</p>
        <Button icon={<RefreshCw size={16} />} onClick={profile.reload}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  const tracksForPlay = expanded ?? p.topTracks;
  const releases = [...new Map([...p.albums, ...p.singles].map((r) => [r.browseId, r])).values()];
  const related = allRelated ? (p.relatedArtists ?? []) : (p.relatedArtists ?? []).slice(0, MAX_RELATED);
  const hasAbout = Boolean(p.bio) || related.length > 0;
  return (
    <article className="relative pb-10">
      <header className="relative h-64 overflow-hidden md:h-[380px]">
        {p.bannerUrl || p.avatarUrl ? <img referrerPolicy="no-referrer" src={p.bannerUrl || p.avatarUrl} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_25%]" /> : null}
        <div aria-hidden className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, rgba(3,3,3,0.2) 0%, rgba(3,3,3,0.55) 55%, #030303 100%)' }} />
        <div className="absolute left-2 top-[calc(8px+env(safe-area-inset-top))]">
          <IconButton label="Voltar" onClick={() => router.back()} className="bg-[rgba(0,0,0,0.5)]">
            <ArrowLeft size={22} />
          </IconButton>
        </div>
        <div className="absolute inset-x-0 bottom-0 flex items-end gap-4 px-[18px] pb-3.5 md:px-8">
          <div className="min-w-0">
            <h1 className="line-clamp-2 text-[34px] leading-[38px] font-extrabold tracking-[-0.03em] break-words text-text [text-shadow:0_2px_8px_rgba(0,0,0,0.45)] pb-1 md:text-[56px] md:leading-[62px] xl:text-hero xl:leading-[76px]">{p.name}</h1>
            <p className="mt-[5px] truncate text-track font-medium text-text">{p.subtitle || ['Artista', p.monthlyListenersText || p.subscriberCountText].filter(Boolean).join(' • ')}</p>
          </div>
        </div>
      </header>

      <div className="flex flex-col gap-8 px-4 md:px-8">
        <div className="flex flex-wrap gap-2.5 pt-2 md:pt-5">
          <Button variant="primary" size="lg" icon={<Play size={18} className="fill-inverse" aria-hidden />} disabled={tracksForPlay.length === 0} onClick={() => playCollection(tracksForPlay)}>
            Tocar
          </Button>
          <Button size="lg" icon={<Shuffle size={18} aria-hidden />} disabled={tracksForPlay.length === 0} onClick={() => playCollection(tracksForPlay, { shuffle: true })}>
            Aleatório
          </Button>
          <Button size="lg" icon={<Radio size={18} aria-hidden />} onClick={() => void getOrchestrator().startArtistRadio(p.name, p.channelId)}>
            Rádio do artista
          </Button>
        </div>

        <div className={`flex flex-col gap-8 ${hasAbout ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start' : ''}`}>
        {popular.length > 0 ? (
          <section aria-labelledby="popular-title" className="flex min-w-0 flex-col gap-1">
            <h2 id="popular-title" className="mb-2 text-section font-bold text-text">
              Populares
            </h2>
            {shown.map((t, i) => (
              <TrackRow
                key={t.id}
                track={t}
                index={i}
                showIndex
                onPlay={() => playTrack(t, i, { resetQueueForPlaylist: true, context: { type: 'playlist', tracks: popular } })}
                isFavorite={favoriteIds.has(t.id)}
                isDownloaded={downloadedIds.has(t.id)}
              />
            ))}
            {!expanded && (p.songsBrowseId || p.topTracks.length > 5) ? (
              <div>
                <Button size="sm" variant="ghost" onClick={() => void expand()} disabled={loadingMore}>
                  {loadingMore ? 'Carregando…' : 'Ver mais'}
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}

          {hasAbout ? (
            <section aria-labelledby="bio-title" className="rounded-dialog bg-card p-5">
              <h2 id="bio-title" className="mb-2 text-section font-bold text-text">
                Sobre o artista
              </h2>
              {p.bio ? (
                <>
                  <p className={`text-track whitespace-pre-line text-secondary ${bioOpen ? '' : 'line-clamp-6'}`}>{p.bio}</p>
                  <button type="button" aria-expanded={bioOpen} onClick={() => setBioOpen((o) => !o)} className="press min-h-11 text-caption font-bold text-text">
                    {bioOpen ? 'Mostrar menos' : 'Mostrar mais'}
                  </button>
                </>
              ) : null}
              {related.length > 0 ? (
                <>
                  <h3 className="mt-2 mb-1 text-card font-bold text-text">Artistas relacionados</h3>
                  <div className="-mx-2 flex flex-col">
                    {related.map((a) => (
                      <ArtistListRow key={a.id} artist={a} />
                    ))}
                  </div>
                  {!allRelated && (p.relatedArtists?.length ?? 0) > MAX_RELATED ? (
                    <button type="button" onClick={() => setAllRelated(true)} className="press min-h-11 text-caption font-bold text-text">
                      Ver todos
                    </button>
                  ) : null}
                </>
              ) : null}
            </section>
          ) : null}
        </div>

        <ReleaseCarousel title="Álbuns e singles" items={releases} artist={p.name} />
      </div>
    </article>
  );
}

