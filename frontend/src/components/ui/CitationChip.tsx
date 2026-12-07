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
    <span className="group/chip relative inline-flex">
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

      {citation.excerpt ? (
        <span
          role="tooltip"
          className="pointer-events-none invisible absolute bottom-full left-0 z-30 mb-1.5 w-64 rounded-lg border border-border bg-popover p-2.5 text-left text-[11px] leading-relaxed text-popover-foreground opacity-0 shadow-lg transition-opacity duration-150 group-hover/chip:visible group-hover/chip:opacity-100 group-focus-within/chip:visible group-focus-within/chip:opacity-100"
        >
          <span className="block font-semibold text-foreground">
            {citation.documentName}
            {citation.pageStart != null ? ` · p.${citation.pageStart}` : ''}
          </span>
          <span className="mt-1 block line-clamp-3 text-muted-foreground">{citation.excerpt}</span>
        </span>
      ) : null}
    </span>
  );
}
