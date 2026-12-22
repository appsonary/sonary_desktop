/**
 * Criar / editar playlist (nome, descrição, capa via CoverCropModal, remover capa).
 * Em `__favorites__` só a descrição é editável (paridade).
 */
import { ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { TextArea, TextField } from '@/components/ui/TextField';
import { createPlaylist, updatePlaylist, FAVORITES_PLAYLIST_ID } from '@/services/db/playlists';
import { deletePlaylistCover, savePlaylistCover } from '@/services/storage/covers';
import { ensurePersistence } from '@/services/storage/quota';
import type { PlaylistSummary } from '@/services/db/types';
import { toast, useUiStore } from '@/stores/uiStore';
import { PlaylistCover } from './PlaylistCover';
import { CoverCropModal } from './CoverCropModal';

export function CreatePlaylistDialog() {
  const open = useUiStore((s) => s.createPlaylistOpen);
  const setOpen = useUiStore((s) => s.setCreatePlaylistOpen);
  const router = useRouter();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setName('');
  }, [open]);
  const submit = async () => {
    setBusy(true);
    try {
      void ensurePersistence();
      const pl = await createPlaylist(name);
      toast(`Playlist "${pl.name}" criada`, 'success');
      setOpen(false);
      router.push(`/playlist/${pl.id}`);
    } catch {
      toast('Não foi possível criar a playlist.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Nova Playlist"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void submit()}>
            Criar
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <TextField label="Nome" placeholder="Minha Playlist" value={name} maxLength={120} autoFocus onChange={(e) => setName(e.target.value)} />
      </form>
    </Dialog>
  );
}

export function EditPlaylistDialog({ playlist, open, onOpenChange }: { playlist: PlaylistSummary; open: boolean; onOpenChange: (o: boolean) => void }) {
  const isFav = playlist.id === FAVORITES_PLAYLIST_ID;
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description ?? '');
  const [pendingCover, setPendingCover] = useState<{ blob: Blob; preview: string } | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(playlist.name);
    setDescription(playlist.description ?? '');
    setPendingCover(null);
    setRemoveCover(false);
  }, [open, playlist.name, playlist.description]);

  useEffect(() => () => {
    if (pendingCover) URL.revokeObjectURL(pendingCover.preview);
  }, [pendingCover]);

  const save = async () => {
    setBusy(true);
    try {
      void ensurePersistence();
      await updatePlaylist(playlist.id, name, description);
      if (!isFav && pendingCover) await savePlaylistCover(playlist.id, pendingCover.blob);
      else if (!isFav && removeCover) await deletePlaylistCover(playlist.id);
      toast('Playlist atualizada', 'success');
      onOpenChange(false);
    } catch {
      toast('Não foi possível salvar a playlist.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const coverPreview = pendingCover ? (
    <img src={pendingCover.preview} alt="Nova capa" className="h-28 w-28 rounded-card object-cover" />
  ) : (
    <div className="h-28 w-28">
      <PlaylistCover playlist={removeCover ? { ...playlist, hasCustomCover: false, thumbnailUrl: playlist.coverThumbnails[0] ?? null } : playlist} size={112} />
    </div>
  );

  return (
    <>
      <Dialog
        open={open && !cropFile}
        onOpenChange={onOpenChange}
        title={isFav ? 'Editar Músicas Curtidas' : 'Editar playlist'}
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => void save()}>
              Salvar
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {!isFav ? (
            <div className="flex items-center gap-4">
              {coverPreview}
              <div className="flex flex-col gap-2">
                <Button size="sm" icon={<ImagePlus size={16} />} onClick={() => fileInput.current?.click()}>
                  Escolher capa
                </Button>
                {(playlist.hasCustomCover && !removeCover) || pendingCover ? (
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<Trash2 size={16} />}
                    onClick={() => {
                      setPendingCover(null);
                      setRemoveCover(true);
                    }}
                  >
                    Remover capa
                  </Button>
                ) : null}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    if (f.size > 15 * 1024 * 1024) {
                      toast('Imagem muito grande (máx. 15 MB).', 'error');
                      return;
                    }
                    setCropFile(f);
                  }}
                />
              </div>
            </div>
          ) : null}
          <TextField label="Nome" value={isFav ? 'Músicas Curtidas' : name} disabled={isFav} maxLength={120} onChange={(e) => setName(e.target.value)} />
          <TextArea label="Descrição" value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
        </div>
      </Dialog>
      {cropFile ? (
        <CoverCropModal
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onConfirm={(blob) => {
            setCropFile(null);
            setRemoveCover(false);
            setPendingCover({ blob, preview: URL.createObjectURL(blob) });
          }}
        />
      ) : null}
    </>
  );
}
