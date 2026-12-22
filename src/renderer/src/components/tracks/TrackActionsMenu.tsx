import { ArrowDownToLine, FileAudio, Heart, HeartOff, ListEnd, ListPlus, ListStart, MoreVertical, Radio, Trash2, UserRound } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { DropdownMenu, type MenuItem } from '@/components/ui/DropdownMenu';
import { getOrchestrator } from '@/services/player/runtime';
import { addToQueue, artistHref, exportFile, openAddToPlaylist, playNext, saveOffline, toggleFavorite, type TrackLike } from './trackActions';
import { extractTrackMetadata } from '@/shared/trackMetadata';

export interface TrackActionsMenuProps {
  track: TrackLike;
  isFavorite?: boolean;
  isDownloaded?: boolean;
  /** item extra no topo (ex.: "Remover da playlist") */
  extra?: Array<MenuItem | 'separator'>;
  onRemove?: () => void;
  removeLabel?: string;
  showRadio?: boolean;
  size?: number;
}

/** Tocar a seguir, Fim da fila, Adicionar à playlist, Curtir, Salvar offline, Baixar .m4a, Ir para o artista. */
export function TrackActionsMenu({ track, isFavorite, isDownloaded, extra = [], onRemove, removeLabel = 'Remover', showRadio = false, size = 44 }: TrackActionsMenuProps) {
  const router = useRouter();
  const artistName = extractTrackMetadata(track.title, track.artist).primaryArtist || track.artist;
  const items: Array<MenuItem | 'separator'> = [
    ...extra,
    { key: 'next', label: 'Tocar a seguir', icon: <ListStart size={18} />, onSelect: () => playNext(track) },
    { key: 'end', label: 'Adicionar ao fim da fila', icon: <ListEnd size={18} />, onSelect: () => addToQueue(track) },
    { key: 'playlist', label: 'Adicionar à playlist', icon: <ListPlus size={18} />, onSelect: () => openAddToPlaylist(track) },
    {
      key: 'fav',
      label: isFavorite ? 'Descurtir' : 'Curtir',
      icon: isFavorite ? <HeartOff size={18} /> : <Heart size={18} />,
      onSelect: () => void toggleFavorite(track),
    },
    'separator',
    {
      key: 'offline',
      label: isDownloaded ? 'Salva offline' : 'Salvar offline',
      icon: <ArrowDownToLine size={18} />,
      disabled: isDownloaded,
      onSelect: () => void saveOffline(track),
    },
    { key: 'export', label: 'Baixar arquivo .m4a', icon: <FileAudio size={18} />, onSelect: () => void exportFile(track) },
    ...(showRadio
      ? [{ key: 'radio', label: 'Iniciar rádio', icon: <Radio size={18} />, onSelect: () => void getOrchestrator().startArtistRadio(artistName, undefined, track.title) } as MenuItem]
      : []),
    { key: 'artist', label: 'Ir para o artista', icon: <UserRound size={18} />, onSelect: () => router.push(artistHref(artistName)) },
    ...(onRemove ? (['separator', { key: 'remove', label: removeLabel, icon: <Trash2 size={18} />, danger: true, onSelect: onRemove }] as Array<MenuItem | 'separator'>) : []),
  ];
  return (
    <DropdownMenu
      label={`Ações para ${track.title}`}
      items={items}
      trigger={
        <button
          type="button"
          aria-label={`Mais opções para ${track.title}`}
          onClick={(e) => e.stopPropagation()}
          className="press inline-flex shrink-0 items-center justify-center rounded-full text-secondary hover:bg-additive hover:text-text"
          style={{ width: size, height: size }}
        >
          <MoreVertical size={20} />
        </button>
      }
    />
  );
}
