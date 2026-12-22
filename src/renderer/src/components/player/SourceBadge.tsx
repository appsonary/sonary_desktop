/** Selo discreto: a faixa está tocando do arquivo salvo. */
import { CheckCircle2 } from 'lucide-react';
import { Tooltip } from '@/components/ui/Tooltip';
import { usePlayerStore } from '@/stores/playerStore';

export function SourceBadge() {
  if (usePlayerStore((s) => s.source?.kind) !== 'offline') return null;
  return (
    <Tooltip label="Tocando do armazenamento offline">
      <span className="inline-flex" data-testid="source-badge-offline">
        <CheckCircle2 size={12} className="text-success" aria-label="Offline" />
      </span>
    </Tooltip>
  );
}
