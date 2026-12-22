import { Skeleton } from './Skeleton';

/** Linhas de skeleton: max(10, ceil((vh − 210)/68)) — calculado só no cliente (EC-7: SSR usa 10). */
export function TrackRowSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Carregando músicas" className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-[68px] items-center gap-3 px-2" aria-hidden>
          <Skeleton className="h-12 w-12 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-3.5" style={{ width: `${55 + ((i * 17) % 35)}%` }} />
            <Skeleton className="h-3" style={{ width: `${30 + ((i * 11) % 25)}%` }} />
          </div>
          <Skeleton className="h-3 w-9" />
        </div>
      ))}
    </div>
  );
}

export function skeletonRowsForViewport(vh: number): number {
  return Math.max(10, Math.ceil((vh - 210) / 68));
}
