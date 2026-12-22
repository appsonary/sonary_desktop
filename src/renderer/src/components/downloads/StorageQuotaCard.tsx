import { HardDrive } from 'lucide-react';
import { PersistenceWarning } from './PersistenceWarning';
import type { StorageInfo } from '@/hooks/useStorageEstimate';
import { formatMegabytes } from '@/shared/format';

const GB = 1024 ** 3;
const formatSize = (bytes: number) => (bytes >= GB ? `${(bytes / GB).toFixed(1).replace('.', ',')} GB` : formatMegabytes(bytes));

export function StorageQuotaCard({ info }: { info: StorageInfo }) {
  const est = info.estimate;
  const available = Boolean(est?.available);
  const pct = available && est ? Math.min(100, (est.usage / Math.max(1, est.quota)) * 100) : 0;
  return (
    <section aria-label="Armazenamento" className="flex flex-col gap-4 rounded-dialog bg-card p-5">
      <div className="flex items-center gap-3">
        <HardDrive size={20} className="text-secondary" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-card font-bold text-text">Armazenamento offline</h2>
          <p className="tabular text-caption text-secondary">
            {est === null
              ? 'Calculando…'
              : available && est
                ? `${formatSize(est.usage)} usados de ${formatSize(est.quota)}`
                : 'Uso de armazenamento indisponível'}
          </p>
        </div>
      </div>
      {available ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-additive" role="progressbar" aria-label="Uso do armazenamento" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <div className={`h-full rounded-full ${pct > 90 ? 'bg-danger' : pct > 75 ? 'bg-warning' : 'bg-text'}`} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      <PersistenceWarning info={info} />
    </section>
  );
}
