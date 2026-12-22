import { ArrowDownToLine, ArrowUpDown, MoreVertical, Pencil, Shuffle, Trash2 } from 'lucide-react';
import { DropdownMenu, type MenuItem } from '@/components/ui/DropdownMenu';

export function PlaylistOptionsMenu({
  isSystem,
  onEdit,
  onDelete,
  onReorder,
  onDownload,
  onShuffle,
  reorderActive,
}: {
  isSystem: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onReorder: () => void;
  onDownload: () => void;
  onShuffle: () => void;
  reorderActive: boolean;
}) {
  const items: Array<MenuItem | 'separator'> = [
    { key: 'edit', label: isSystem ? 'Editar descrição' : 'Editar playlist', icon: <Pencil size={18} />, onSelect: onEdit },
    { key: 'reorder', label: reorderActive ? 'Concluir reordenação' : 'Reordenar faixas', icon: <ArrowUpDown size={18} />, onSelect: onReorder },
    { key: 'shuffle', label: 'Tocar em ordem aleatória', icon: <Shuffle size={18} />, onSelect: onShuffle },
    { key: 'download', label: 'Baixar playlist', icon: <ArrowDownToLine size={18} />, onSelect: onDownload },
    ...(!isSystem ? (['separator', { key: 'delete', label: 'Excluir playlist', icon: <Trash2 size={18} />, danger: true, onSelect: onDelete }] as Array<MenuItem | 'separator'>) : []),
  ];
  return (
    <DropdownMenu
      label="Opções da playlist"
      items={items}
      trigger={
        <button type="button" aria-label="Opções da playlist" className="press inline-flex h-11 w-11 items-center justify-center rounded-full text-text hover:bg-additive">
          <MoreVertical size={22} />
        </button>
      }
    />
  );
}
