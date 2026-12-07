import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

export type InputProps = Omit<ComponentPropsWithoutRef<'input'>, 'size'> & {
  size?: 'default' | 'sm';
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, size = 'default', type = 'text', ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          'w-full rounded-lg border border-input bg-background text-foreground placeholder:text-muted-foreground caret-primary selection:bg-primary selection:text-primary-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50',
          size === 'sm' ? 'min-h-9 px-2.5 py-1.5 text-xs' : 'min-h-10 px-3 py-2 text-sm',
          className,
        )}
        {...props}
      />
    );
  },
);

Input.displayName = 'Input';
