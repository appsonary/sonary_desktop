import { AlertTriangle } from 'lucide-react';
import type { StorageInfo } from '@/hooks/useStorageEstimate';

export function PersistenceWarning({ info }: { info: StorageInfo }) {
  if (!info.persist || info.persist.granted) return null;
  return (
    <div role="note" className="flex items-start gap-3 rounded-card bg-additive p-3 text-caption text-text">
      <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden />
      <span>Com o disco quase cheio, o sistema pode apagar as músicas salvas. Faça backup das suas playlists.</span>
    </div>
  );
}
