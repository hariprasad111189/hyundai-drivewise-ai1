import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { usePrefersReducedMotion } from './MotionProvider';

export function Reveal({
  children,
  delay = 0,
  duration = 0.45,
  y = 18,
  className,
}: {
  children: ReactNode;
  delay?: number;
  duration?: number;
  y?: number;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <m.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: Math.min(duration, 0.7), delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </m.div>
  );
}
