import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

export type SelectProps = Omit<ComponentPropsWithoutRef<'select'>, 'size'> & {
  size?: 'default' | 'sm';
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, size = 'default', children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={cn(
          'w-full rounded-lg border border-input bg-background text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 [&>option]:bg-popover [&>option]:text-popover-foreground',
          size === 'sm' ? 'min-h-9 px-2.5 py-1.5 text-xs' : 'min-h-10 px-3 py-2 text-sm',
          className,
        )}
        {...props}
      >
        {children}
      </select>
    );
  },
);

Select.displayName = 'Select';
