import { Skeleton } from './Skeleton';

export function CardSkeleton({ circular = false }: { circular?: boolean }) {
  return (
    <div className="flex w-36 shrink-0 flex-col gap-2 md:w-40" aria-hidden>
      <Skeleton className="aspect-square w-full" rounded={circular ? 'full' : 'card'} />
      <Skeleton className="h-3.5 w-4/5" />
      <Skeleton className="h-3 w-3/5" />
    </div>
  );
}

export function CardRowSkeleton({ count = 6, circular = false }: { count?: number; circular?: boolean }) {
  return (
    <div className="scrollbar-none flex gap-4 overflow-hidden" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <CardSkeleton key={i} circular={circular} />
      ))}
    </div>
  );
}
