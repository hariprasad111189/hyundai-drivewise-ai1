import type { EvidenceStatus } from '@/services/chat-api';
import { cn } from '@/lib/utils';

const CONFIG: Record<EvidenceStatus, { label: string; className: string }> = {
  documented: {
    label: 'Documented',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  partial: {
    label: 'Partially documented',
    className: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  not_found: {
    label: 'Not in uploaded brochures',
    className: 'bg-rose-100 text-rose-800 border-rose-200',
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
