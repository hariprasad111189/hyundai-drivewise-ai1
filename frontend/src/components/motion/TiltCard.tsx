import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { usePrefersReducedMotion } from './MotionProvider';

export function TiltCard({
  children,
  maxTilt = 6,
  className,
}: {
  children: ReactNode;
  maxTilt?: number;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const [isCoarse, setIsCoarse] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    setIsCoarse(window.matchMedia('(pointer: coarse)').matches);
  }, []);

  const disabled = reduced || isCoarse;

  const handleMove = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (disabled) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      setTilt({
        rx: Number((-py * maxTilt * 2).toFixed(2)),
        ry: Number((px * maxTilt * 2).toFixed(2)),
      });
    },
    [disabled, maxTilt],
  );

  const handleLeave = useCallback(() => {
    setTilt({ rx: 0, ry: 0 });
  }, []);

  return (
    <div
      data-tilt-disabled={disabled ? 'true' : 'false'}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={
        disabled
          ? undefined
          : {
              transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            }
      }
      className={cn(className)}
    >
      {children}
    </div>
  );
}
