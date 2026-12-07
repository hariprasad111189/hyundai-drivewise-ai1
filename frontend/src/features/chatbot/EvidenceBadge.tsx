import type { EvidenceStatus } from '@/services/chat-api';
import { cn } from '@/lib/utils';

const CONFIG: Record<EvidenceStatus, { label: string; className: string }> = {
  documented: {
    label: 'Documented',
    className:
      'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-500/40',
  },
  partial: {
    label: 'Partially documented',
    className:
      'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/40',
  },
  not_found: {
    label: 'Not in uploaded brochures',
    className:
      'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-500/40',
  },
};

export function EvidenceBadge({ status }: { status: EvidenceStatus }) {
  const item = CONFIG[status] ?? CONFIG.partial;
  return (
    <span
      data-testid={`evidence-badge-${status}`}
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
        item.className,
      )}
    >
      {item.label}
    </span>
  );
}
