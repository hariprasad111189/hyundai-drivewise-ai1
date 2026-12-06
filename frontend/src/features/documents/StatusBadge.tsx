import type { DocumentStatus } from '@/services/documents-api';
import { STATUS_BADGE_CLASS, STATUS_LABELS } from './statusStyles';
import { cn } from '@/lib/utils';

export function StatusBadge({ status }: { status: DocumentStatus }) {
  return (
    <span
      data-testid={`status-badge-${status}`}
      className={cn(
        'inline-flex rounded-md px-2 py-0.5 text-xs font-medium',
        STATUS_BADGE_CLASS[status],
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
