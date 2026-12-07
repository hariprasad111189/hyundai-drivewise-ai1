import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

export type TextareaProps = ComponentPropsWithoutRef<'textarea'> & {
  size?: 'default' | 'sm';
};

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, size = 'default', ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={cn(
          'w-full rounded-lg border border-input bg-background text-foreground placeholder:text-muted-foreground caret-primary selection:bg-primary selection:text-primary-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50',
          size === 'sm' ? 'min-h-20 px-2.5 py-1.5 text-xs' : 'min-h-24 px-3 py-2 text-sm',
          className,
        )}
        {...props}
      />
    );
  },
);

Textarea.displayName = 'Textarea';
