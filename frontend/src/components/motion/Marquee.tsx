import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { usePrefersReducedMotion } from './MotionProvider';

export function Marquee({
  items,
  renderItem,
  className,
}: {
  items: string[];
  renderItem?: (item: string, index: number) => ReactNode;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();

  const renderChip = (item: string, index: number) =>
    renderItem ? (
      renderItem(item, index)
    ) : (
      <span
        key={`${item}-${index}`}
        className="shrink-0 rounded-full border border-border bg-card px-4 py-1.5 text-xs font-medium text-foreground shadow-xs"
      >
        {item}
      </span>
    );

  if (reduced) {
    return (
      <div className={cn('flex flex-wrap items-center gap-2.5', className)}>
        {items.map((item, idx) => renderChip(item, idx))}
      </div>
    );
  }

  return (
    <div className={cn('marquee-group relative overflow-hidden py-1', className)}>
      <div className="animate-drivewise-marquee flex w-max items-center gap-3">
        {items.map((item, idx) => renderChip(item, idx))}
        <div aria-hidden className="flex items-center gap-3">
          {items.map((item, idx) => renderChip(item, idx + items.length))}
        </div>
      </div>
    </div>
  );
}
