/**
 * Início com conteúdo do próprio usuário: "Continuar ouvindo" (faixa ativa, sessão restaurada ou a última do
 * histórico), "Suas playlists" e "Escolhas rápidas" (histórico; o clique inicia o rádio da faixa).
 * Só monta depois de hidratar: tudo vem do IndexedDB.
 */
import { Link } from '@/lib/navigation';
import { Pause, Play, Shuffle } from 'lucide-react';
import type { TrackSummary } from '@/media-provider/contracts';
import { FAVORITES_PLAYLIST_ID } from '@/hooks/useLibrary';
import { useArtworkLyricsPalette } from '@/hooks/useArtworkPalette';
import { useLocalAssetUrl } from '@/hooks/useLocalAssetUrl';
import { PlaylistCover } from '@/components/library/PlaylistCover';
import { useLiveProgress } from '@/components/player/Scrubber';
import { TrackActionsMenu } from '@/components/tracks/TrackActionsMenu';
import { TrackThumb } from '@/components/tracks/TrackThumb';
import { artistHref, asSummary, playCollection, playTrack, type TrackLike } from '@/components/tracks/trackActions';
import { Button } from '@/components/ui/Button';
import type { HistoryTrackItem, PlaylistSummary } from '@/services/db/types';
import { getEngine } from '@/services/player/runtime';
import { formatTime, formatTrackCount } from '@/shared/format';
import { extractTrackMetadata } from '@/shared/trackMetadata';
import { selectDisplayTrack, selectIsPlaying, usePlayerStore } from '@/stores/playerStore';

const MAX_PLAYLISTS = 6;
const MAX_PICKS = 12;

export const historyToTrack = (h: HistoryTrackItem): TrackSummary =>
  asSummary({ id: h.trackId, title: h.title, artist: h.artist, duration: h.duration, thumbnailUrl: h.thumbnailUrl });

/** Isolado: useLiveProgress atualiza ~10×/s e não deve re-renderizar o card inteiro. */
function PositionText({ playing }: { playing: boolean }) {
  const { position, duration } = useLiveProgress(true);
  if (position <= 0 || duration <= 0) return null;
  return (
    <p className="tabular text-caption text-secondary">
      {playing ? 'Em' : 'Parou em'} {formatTime(position)} de {formatTime(duration)}
    </p>
  );
}

function ContinueCard({ recent }: { recent: TrackSummary[] }) {
  const current = usePlayerStore(selectDisplayTrack);
  const playing = usePlayerStore(selectIsPlaying);
  const queue = usePlayerStore((s) => s.queue);
  const activeIndex = usePlayerStore((s) => s.activeIndex);
  const track: TrackLike | undefined = current ?? recent[0];
  const artUrl = useLocalAssetUrl(track?.thumbnailUrl);
  const palette = useArtworkLyricsPalette(track?.thumbnailUrl, artUrl);
  if (!track) return null;

  const upcoming = activeIndex >= 0 ? queue.slice(activeIndex + 1, activeIndex + 4) : [];
  const side: TrackLike[] = upcoming.length > 0 ? upcoming : recent.filter((t) => t.id !== track.id).slice(0, 3);
  const artistName = extractTrackMetadata(track.title, track.artist).primaryArtist || track.artist;
  const playRecent = (t: TrackLike, i: number) => playTrack(t, i, { context: { type: 'search', tracks: recent } });

  return (
    <section
      aria-labelledby="continue-title"
      className="flex gap-4 overflow-hidden rounded-dialog p-3 transition-colors duration-[450ms] md:gap-7 md:p-7"
      style={{ background: `linear-gradient(100deg, ${palette.topColor}, ${palette.bottomColor})` }}
    >
      <TrackThumb src={track.thumbnailUrl} size={200} rounded={8} className="!h-24 !w-24 md:!h-[200px] md:!w-[200px]" />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 md:gap-2">
        <h2 id="continue-title" className="text-caption font-medium text-text">
          Continuar ouvindo
        </h2>
        <p className="line-clamp-2 text-card font-extrabold tracking-[-0.02em] break-words text-text md:text-[40px] md:leading-[50px]">{track.title}</p>
        <Link href={artistHref(artistName)} className="max-w-full self-start truncate text-caption text-text hover:underline md:text-track">
          {track.artist}
        </Link>
        {current ? <PositionText playing={playing} /> : null}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            className="md:h-11 md:px-5 md:text-track"
            icon={playing ? <Pause size={16} className="fill-inverse" aria-hidden /> : <Play size={16} className="fill-inverse" aria-hidden />}
            onClick={() => (current ? void getEngine().togglePlayback() : playRecent(track, 0))}
          >
            {playing ? 'Pausar' : 'Continuar'}
          </Button>
          {recent.length > 1 ? (
            <Button size="sm" className="max-md:hidden md:h-11 md:px-5 md:text-track" icon={<Shuffle size={16} aria-hidden />} title="Embaralhar o que você ouviu há pouco" onClick={() => playCollection(recent, { shuffle: true })}>
              Aleatório
            </Button>
          ) : null}
        </div>
      </div>
      {side.length > 0 ? (
        <div className="hidden w-[300px] shrink-0 flex-col justify-center gap-1 xl:flex">
          <h3 className="px-2 pb-1 text-caption font-medium text-text">{upcoming.length > 0 ? 'A seguir' : 'Ouvidas há pouco'}</h3>
          {side.map((t, i) => (
            <button
              key={`${t.id}-${i}`}
              type="button"
              aria-label={`Ouvir ${t.title}`}
              onClick={() => (upcoming.length > 0 ? void getEngine().skipToIndex(activeIndex + 1 + i) : playRecent(t, i))}
              className="press flex min-h-14 items-center gap-3 rounded-card px-2 text-left hover:bg-additive"
            >
              <TrackThumb src={t.thumbnailUrl} size={44} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-track font-medium text-text">{t.title}</span>
                <span className="truncate text-caption text-secondary">{t.artist}</span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function PlaylistShelf({ playlists }: { playlists: PlaylistSummary[] }) {
  if (playlists.length === 0) return null;
  return (
    <section aria-labelledby="home-playlists-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="home-playlists-title" className="text-section font-bold text-text">
          Suas playlists
        </h2>
        <Link href="/playlists" className="press inline-flex min-h-11 items-center text-track font-medium text-secondary hover:text-text">
          Ver biblioteca
        </Link>
      </div>
      <ul className="scrollbar-none -mx-4 flex gap-4 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-4 md:gap-5 md:overflow-visible md:px-0 xl:grid-cols-6">
        {playlists.map((p) => (
          <li key={p.id} className="w-[148px] shrink-0 md:w-auto">
            <Link href={`/playlist/${p.id}`} className="press group flex flex-col gap-0.5">
              <PlaylistCover playlist={p} className="mb-2 transition-opacity duration-150 group-hover:opacity-85" />
              <span className="truncate text-track font-bold text-text">{p.name}</span>
              <span className="tabular truncate text-caption text-secondary">{formatTrackCount(p.trackCount)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecentPicks({ picks, favoriteIds, downloadedIds }: { picks: TrackSummary[]; favoriteIds: Set<string>; downloadedIds: Set<string> }) {
  if (picks.length === 0) return null;
  return (
    <section aria-labelledby="home-picks-title" className="flex flex-col gap-3">
      <div>
        <h2 id="home-picks-title" className="text-section font-bold text-text">
          Escolhas rápidas
        </h2>
        <p className="text-track text-secondary">Clique em uma faixa para iniciar o rádio</p>
      </div>
      <ul className="grid gap-x-5 gap-y-1 md:grid-cols-2 xl:grid-cols-3">
        {picks.map((t, i) => (
          <li key={t.id} className="flex min-h-[60px] min-w-0 items-center rounded-card pr-1 transition-colors duration-150 ease-out-sonary hover:bg-additive">
            <button type="button" aria-label={`Tocar ${t.title}`} onClick={() => playTrack(t, i, { context: { type: 'search', tracks: picks } })} className="press flex min-w-0 flex-1 items-center gap-3 rounded-card p-1.5 text-left">
              <TrackThumb src={t.thumbnailUrl} size={48} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-track font-medium text-text">{t.title}</span>
                <span className="truncate text-caption text-secondary">{t.artist}</span>
              </span>
            </button>
            <TrackActionsMenu track={t} isFavorite={favoriteIds.has(t.id)} isDownloaded={downloadedIds.has(t.id)} showRadio />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HomeDashboard({
  history,
  playlists,
  favoriteIds,
  downloadedIds,
}: {
  history: HistoryTrackItem[];
  playlists: PlaylistSummary[];
  favoriteIds: Set<string>;
  downloadedIds: Set<string>;
}) {
  const currentId = usePlayerStore((s) => selectDisplayTrack(s)?.id);
  const recent = history.map(historyToTrack);
  const heroId = currentId ?? recent[0]?.id;
  // Curtidas vazias não ocupam espaço no Início
  const shelf = playlists.filter((p) => p.id !== FAVORITES_PLAYLIST_ID || p.trackCount > 0).slice(0, MAX_PLAYLISTS);
  return (
    <>
      <ContinueCard recent={recent} />
      <PlaylistShelf playlists={shelf} />
      <RecentPicks picks={recent.filter((t) => t.id !== heroId).slice(0, MAX_PICKS)} favoriteIds={favoriteIds} downloadedIds={downloadedIds} />
    </>
  );
}
