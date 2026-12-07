import { AlertTriangle, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Retry',
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-rose-300 bg-rose-50 p-5 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-200',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-xs leading-relaxed opacity-90">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <div>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-100 dark:hover:bg-rose-900/60"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            {retryLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
