import { m, useScroll, useTransform } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { usePrefersReducedMotion } from './MotionProvider';

export function ParallaxLayer({
  children,
  offset = 36,
  className,
}: {
  children: ReactNode;
  offset?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const y = useTransform(scrollYProgress, [0, 1], [-offset, offset]);

  if (reduced) {
    return (
      <div ref={ref} data-parallax-disabled="true" className={className}>
        {children}
      </div>
    );
  }

  return (
    <div ref={ref} data-parallax-disabled="false" className={className}>
      <m.div style={{ y }}>{children}</m.div>
    </div>
  );
}
