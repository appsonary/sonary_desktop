/** "Adicionar à playlist": lista playlists com marcação de duplicata e criação rápida. */
import { Check, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { addTrackToPlaylist, createPlaylist, isTrackInPlaylist } from '@/services/db/playlists';
import { ensurePersistence } from '@/services/storage/quota';
import { usePlaylistsLive } from '@/hooks/useLibrary';
import { toast, useUiStore } from '@/stores/uiStore';
import { PlaylistCover } from './PlaylistCover';

export function AddToPlaylistDialog() {
  const track = useUiStore((s) => s.addToPlaylistTrack);
  const setTrack = useUiStore((s) => s.setAddToPlaylistTrack);
  const playlists = usePlaylistsLive() ?? [];
  const [already, setAlready] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (!track) return;
    let cancelled = false;
    setCreating(false);
    setNewName('');
    void Promise.all(playlists.map(async (p) => ((await isTrackInPlaylist(p.id, track.id)) ? p.id : null))).then((ids) => {
      if (!cancelled) setAlready(new Set(ids.filter(Boolean) as string[]));
    });
    return () => {
      cancelled = true;
    };
    // playlists.length: refaz ao criar uma nova
  }, [track, playlists.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!track) return null;

  const add = async (playlistId: string, name: string) => {
    void ensurePersistence();
    if (already.has(playlistId)) {
      toast(`"${track.title}" já está em ${name}`, 'info');
      return;
    }
    await addTrackToPlaylist(playlistId, track);
    toast(`Adicionada a ${name}`, 'success');
    setTrack(null);
  };

  const createAndAdd = async () => {
    const pl = await createPlaylist(newName);
    await add(pl.id, pl.name);
  };

  return (
    <Dialog open={Boolean(track)} onOpenChange={(o) => !o && setTrack(null)} title="Adicionar à playlist" variant="sheet">
      <p className="mb-3 truncate text-caption text-secondary">{track.title}</p>
      {creating ? (
        <form
          className="mb-3 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void createAndAdd();
          }}
        >
          <TextField label="Nome da nova playlist" className="flex-1" autoFocus value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} placeholder="Minha Playlist" />
          <Button type="submit" variant="primary">
            Criar
          </Button>
        </form>
      ) : (
        <button type="button" onClick={() => setCreating(true)} className="press mb-1 flex min-h-14 w-full items-center gap-3 rounded-card px-2 text-left hover:bg-hover">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-card bg-elevated">
            <Plus size={22} aria-hidden />
          </span>
          <span className="text-track font-semibold">Nova Playlist</span>
        </button>
      )}
      <ul className="flex flex-col">
        {playlists.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => void add(p.id, p.name)} className="press flex min-h-14 w-full items-center gap-3 rounded-card px-2 text-left hover:bg-hover">
              <PlaylistCover playlist={p} size={48} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-track font-semibold text-text">{p.name}</span>
                <span className="text-caption text-secondary">
                  {p.trackCount} {p.trackCount === 1 ? 'faixa' : 'faixas'}
                </span>
              </span>
              {already.has(p.id) ? <Check size={18} className="text-success" aria-label="Já adicionada" /> : null}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
