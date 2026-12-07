import { cn } from '@/lib/utils';

export type LoadingSkeletonVariant = 'cards' | 'table' | 'chat' | 'detail';

export function LoadingSkeleton({
  variant = 'cards',
  count = 4,
  className,
  label = 'Loading content',
}: {
  variant?: LoadingSkeletonVariant;
  count?: number;
  className?: string;
  label?: string;
}) {
  if (variant === 'table') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className={cn(
          'overflow-hidden rounded-xl border border-border bg-card p-4 shadow-xs',
          className,
        )}
      >
        <div className="mb-3 h-4 w-48 animate-pulse rounded bg-muted" />
        <div className="space-y-2.5">
          {Array.from({ length: count }).map((_, idx) => (
            <div key={idx} className="grid grid-cols-4 gap-3">
              <div className="h-8 animate-pulse rounded bg-muted/80" />
              <div className="h-8 animate-pulse rounded bg-muted/70" />
              <div className="h-8 animate-pulse rounded bg-muted/80" />
              <div className="h-8 animate-pulse rounded bg-muted/60" />
            </div>
          ))}
        </div>
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  if (variant === 'chat') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className={cn('space-y-4 p-4', className)}
      >
        <div className="ml-auto h-12 w-2/3 animate-pulse rounded-2xl bg-primary/15" />
        <div className="mr-auto h-28 w-4/5 animate-pulse rounded-2xl border border-border bg-card" />
        <div className="ml-auto h-10 w-1/2 animate-pulse rounded-2xl bg-primary/15" />
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  if (variant === 'detail') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className={cn('space-y-5', className)}
      >
        <div className="h-16 w-full animate-pulse rounded-xl bg-muted" />
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-32 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
        <div className="h-56 w-full animate-pulse rounded-xl bg-muted" />
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={cn('grid gap-4 sm:grid-cols-2 lg:grid-cols-4', className)}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="h-32 animate-pulse rounded-xl border border-border bg-card p-5">
          <div className="h-3 w-24 rounded bg-muted" />
          <div className="mt-4 h-7 w-20 rounded bg-muted" />
          <div className="mt-3 h-3 w-32 rounded bg-muted/70" />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}
