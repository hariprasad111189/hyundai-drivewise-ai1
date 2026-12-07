import type { CitationItem } from '@/services/chat-api';
import { cn } from '@/lib/utils';

export function CitationChip({
  citation,
  onSelect,
  showDetails = false,
  className,
}: {
  citation: CitationItem;
  onSelect: (citation: CitationItem) => void;
  showDetails?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(citation)}
      title={`${citation.documentName}${citation.pageStart != null ? ` (page ${citation.pageStart})` : ''}`}
      className={cn(
        'inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-900 transition-colors hover:bg-sky-100 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25',
        className,
      )}
    >
      <span className="font-mono">[{citation.sourceId}]</span>
      {showDetails ? (
        <span className="max-w-[14rem] truncate font-normal">
          {citation.documentName}
          {citation.pageStart != null ? ` p.${citation.pageStart}` : ''}
        </span>
      ) : null}
    </button>
  );
}
