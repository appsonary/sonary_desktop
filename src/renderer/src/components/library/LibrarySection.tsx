/** /playlists (§7.10): banner "Músicas Curtidas", filtro por nome, grid de playlists (mosaico) e quick-create inline. */
import { Link } from '@/lib/navigation';
import { Heart, Play, Plus, Search, Shuffle } from 'lucide-react';
import { useState } from 'react';
import { FAVORITES_PLAYLIST_ID, usePlaylistDetailLive, usePlaylistsLive } from '@/hooks/useLibrary';
import { createPlaylist } from '@/services/db/playlists';
import { ensurePersistence } from '@/services/storage/quota';
import { formatTotalDuration, formatTrackCount } from '@/shared/format';
import { Button } from '@/components/ui/Button';
import { playCollection } from '@/components/tracks/trackActions';
import { CardSkeleton } from '@/components/visual/CardSkeleton';
import { BrandHeader } from '@/components/shell/BrandHeader';
import { toast } from '@/stores/uiStore';
import { PlaylistCover } from './PlaylistCover';

function FavoritesBanner() {
  const detail = usePlaylistDetailLive(FAVORITES_PLAYLIST_ID);
  const tracks = (detail?.tracks ?? []).map((t) => ({ id: t.trackId, title: t.title, artist: t.artist, duration: t.duration, thumbnailUrl: t.thumbnailUrl }));
  const empty = tracks.length === 0;
  return (
    <section
      aria-label="Músicas Curtidas"
      className="flex flex-wrap items-center gap-4 rounded-dialog p-4 md:gap-6 md:p-6"
      style={{ background: 'linear-gradient(100deg, #D60000 0%, #6E000D 45%, #260006 100%)' }}
    >
      <Link href={`/playlist/${FAVORITES_PLAYLIST_ID}`} className="press flex min-w-0 flex-1 items-center gap-4 rounded-card max-md:basis-full md:gap-6">
        <span aria-hidden className="inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-card bg-[rgba(255,255,255,0.16)] md:h-24 md:w-24">
          <Heart className="h-7 w-7 fill-text text-text md:h-10 md:w-10" />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-card font-bold text-text md:text-display">Músicas Curtidas</span>
          <span className="tabular text-caption text-text md:text-track">
            {detail === undefined
              ? 'Carregando…'
              : empty
                ? 'Toque no coração de uma música para guardá-la aqui'
                : `${formatTrackCount(tracks.length)}${detail && detail.totalDuration > 0 ? ` • ${formatTotalDuration(detail.totalDuration)}` : ''}`}
          </span>
        </span>
      </Link>
      {!empty ? (
        <div className="flex gap-2">
          <Button icon={<Shuffle size={18} aria-hidden />} onClick={() => playCollection(tracks, { shuffle: true, playlistId: FAVORITES_PLAYLIST_ID })}>
            Aleatório
          </Button>
          <Button variant="primary" icon={<Play size={18} className="fill-inverse" aria-hidden />} onClick={() => playCollection(tracks, { playlistId: FAVORITES_PLAYLIST_ID })}>
            Tocar
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export function LibrarySection() {
  const playlists = usePlaylistsLive();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [filter, setFilter] = useState('');
  const own = playlists?.filter((p) => !p.isSystem);
  const needle = filter.trim().toLowerCase();
  const shown = needle ? own?.filter((p) => p.name.toLowerCase().includes(needle)) : own;

  const quickCreate = async () => {
    if (!name.trim()) return;
    try {
      void ensurePersistence();
      const pl = await createPlaylist(name.trim());
      toast(`Playlist "${pl.name}" criada`, 'success');
      setName('');
      setCreating(false);
    } catch {
      toast('Não foi possível criar a playlist.', 'error');
    }
  };

  return (
    <div className="relative">
      <BrandHeader />
      <div className="mx-auto flex max-w-[1400px] flex-col gap-7 px-4 pb-8 pt-3 md:px-8 md:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-section font-extrabold tracking-[-0.02em] text-text md:text-page">Sua Biblioteca</h1>
          <div className="flex items-center gap-3 max-md:w-full">
            {own && own.length > 0 ? (
              <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-border-subtle bg-additive px-4 focus-within:border-[rgba(255,255,255,0.35)] md:w-[260px] md:flex-none">
                <Search size={16} className="shrink-0 text-secondary" aria-hidden />
                <input
                  type="search"
                  aria-label="Buscar playlists"
                  placeholder="Buscar playlists"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-[16px] text-text outline-none placeholder:text-secondary md:text-track"
                />
              </label>
            ) : null}
            {!creating ? (
              <Button variant="primary" icon={<Plus size={18} aria-hidden />} onClick={() => setCreating(true)}>
                Nova playlist
              </Button>
            ) : null}
          </div>
        </div>
        {creating ? (
          <form
            className="flex flex-wrap items-center gap-2.5 rounded-dialog bg-card p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void quickCreate();
            }}
          >
            <input
              autoFocus
              aria-label="Nome da nova playlist"
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome da playlist"
              className="h-11 min-w-0 flex-1 rounded-chip border border-border-subtle bg-elevated px-3 text-track text-text outline-none focus:border-[rgba(255,255,255,0.35)]"
            />
            {/* App: Cancelar texto 13.5/600; Criar pill branca 13.5/700 (desabilitada a 35%) */}
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="press inline-flex h-11 items-center rounded-full px-2.5 text-[13.5px] font-semibold text-secondary hover:bg-additive hover:text-text"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="press relative inline-flex h-[34px] items-center rounded-full bg-text px-[18px] text-[13.5px] font-bold text-inverse after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] hover:opacity-90 disabled:pointer-events-none disabled:opacity-35"
            >
              Criar
            </button>
          </form>
        ) : null}
        <FavoritesBanner />
        {own && own.length > 0 ? (
          <h2 className="tabular -mb-3 text-section font-bold text-text">
            {own.length} {own.length === 1 ? 'playlist' : 'playlists'}
          </h2>
        ) : null}
        {shown === undefined ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 6 }, (_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-track text-secondary">{needle ? `Nenhuma playlist com “${filter.trim()}”.` : 'Você ainda não criou nenhuma playlist.'}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:gap-x-6 lg:grid-cols-5" aria-label="Playlists">
            {shown.map((p) => (
              <li key={p.id}>
                <Link href={`/playlist/${p.id}`} className="press group flex flex-col gap-2">
                  <PlaylistCover playlist={p} className="transition-transform duration-300 group-hover:scale-[1.02]" />
                  <span className="truncate text-track font-bold text-text">{p.name}</span>
                  <span className="-mt-1.5 truncate text-caption text-secondary">
                    {formatTrackCount(p.trackCount)}
                    {p.totalDuration > 0 ? ` • ${formatTotalDuration(p.totalDuration)}` : ''}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
