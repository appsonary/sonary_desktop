/**
 * Aba RELACIONADOS (§7.9): "Sobre o artista" (getArtistProfile, link /artist/…), "Você também pode gostar"
 * (tocar/adicionar à fila) e card "Rádio de <artista>" com badge "Mix Contínuo".
 */
import { Link } from '@/lib/navigation';
import { ListPlus, Radio, RefreshCw } from 'lucide-react';
import { getArtistProfile, getRelatedContent } from '@/services/catalogClient';
import { getOrchestrator } from '@/services/player/runtime';
import { useAsyncResource } from '@/hooks/useCatalog';
import { extractTrackMetadata } from '@/shared/trackMetadata';
import { TrackThumb } from '@/components/tracks/TrackThumb';
import { addToQueue, artistHref, playTrack } from '@/components/tracks/trackActions';
import { TrackRowSkeleton } from '@/components/visual/TrackRowSkeleton';
import { Button } from '@/components/ui/Button';

export function RelatedPanel({ trackId, title, artist }: { trackId: string; title: string; artist: string }) {
  const related = useAsyncResource(`related:${trackId}`, (signal, fresh) => getRelatedContent(trackId, title, artist, { signal, fresh }));
  const artistName = extractTrackMetadata(title, artist).primaryArtist || artist;
  const profile = useAsyncResource(artistName ? `artist:${artistName}` : null, (signal) => getArtistProfile(artistName, undefined, { signal }));
  const tracks = related.data?.relatedTracks ?? [];
  const prompt = related.data?.artistRadioPrompt;

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-4 py-4">
      {profile.data ? (
        <Link href={artistHref(profile.data.name, profile.data.channelId)} className="press flex items-center gap-4 rounded-dialog bg-additive p-4 hover:bg-[rgba(255,255,255,0.16)]">
          <TrackThumb src={profile.data.avatarUrl} size={56} rounded={9999} />
          <div className="min-w-0">
            <p className="text-caption font-medium text-secondary">Sobre o artista</p>
            <p className="truncate text-card font-bold text-text">{profile.data.name}</p>
            <p className="line-clamp-2 text-caption text-secondary">{profile.data.subtitle || profile.data.bio || 'Ver perfil, populares e álbuns'}</p>
          </div>
        </Link>
      ) : null}

      <button
        type="button"
        onClick={() => void getOrchestrator().startArtistRadio(artistName, profile.data?.channelId, title)}
        className="press flex items-center gap-4 rounded-dialog bg-additive p-4 text-left hover:bg-[rgba(255,255,255,0.16)]"
      >
        <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-card bg-additive">
          <Radio size={24} className="text-text" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-card font-bold text-text">{prompt?.title || `Rádio de ${artistName}`}</span>
            <span className="shrink-0 rounded-full bg-brand-hover px-2 py-0.5 text-micro font-bold text-text">Mix Contínuo</span>
          </span>
          <span className="block truncate text-caption text-secondary">{prompt?.subtitle || 'Descobertas e faixas similares'}</span>
        </span>
      </button>

      <section aria-labelledby="related-title">
        <h3 id="related-title" className="mb-2 text-track font-bold text-text">
          Você também pode gostar
        </h3>
        {related.loading ? (
          <TrackRowSkeleton rows={5} />
        ) : related.error ? (
          <div className="flex flex-col items-start gap-2 text-caption text-secondary">
            <p>{related.error}</p>
            <Button size="sm" icon={<RefreshCw size={14} />} onClick={related.reload}>
              Tentar novamente
            </Button>
          </div>
        ) : tracks.length === 0 ? (
          <p className="text-caption text-secondary">Nenhuma recomendação por enquanto.</p>
        ) : (
          <ul className="flex flex-col">
            {tracks.slice(0, 20).map((t, i) => (
              <li key={t.id} className="flex items-center gap-1 rounded-card pr-1 hover:bg-additive">
                <button
                  type="button"
                  onClick={() => playTrack(t, i, { context: { type: 'search', tracks } })}
                  className="press flex min-w-0 flex-1 items-center gap-3 rounded-card px-2 py-2 text-left"
                  aria-label={`Tocar ${t.title}`}
                >
                  <TrackThumb src={t.thumbnailUrl} size={44} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-track font-semibold text-text">{t.title}</span>
                    <span className="truncate text-caption text-secondary">{t.artist}</span>
                  </span>
                </button>
                <button type="button" aria-label={`Adicionar ${t.title} à fila`} onClick={() => addToQueue(t)} className="press inline-flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-additive hover:text-text">
                  <ListPlus size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
