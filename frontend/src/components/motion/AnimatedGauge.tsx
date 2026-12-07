import { m } from 'motion/react';
import { cn } from '@/lib/utils';
import { usePrefersReducedMotion } from './MotionProvider';

export function AnimatedGauge({
  value,
  max = 100,
  label,
  valueLabel,
  size = 96,
  strokeWidth = 7,
  tone = 'primary',
  isExample = false,
  className,
}: {
  value: number;
  max?: number;
  label: string;
  valueLabel?: string;
  size?: number;
  strokeWidth?: number;
  tone?: 'primary' | 'emerald' | 'amber';
  isExample?: boolean;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const clamped = Math.max(0, Math.min(max, value));
  const ratio = max > 0 ? clamped / max : 0;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - ratio);

  const strokeColor =
    tone === 'emerald'
      ? 'stroke-emerald-400'
      : tone === 'amber'
        ? 'stroke-amber-400'
        : 'stroke-sky-400';

  return (
    <div className={cn('inline-flex flex-col items-center gap-1.5', className)}>
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            className="stroke-slate-700/40 dark:stroke-slate-700/60"
          />
          {reduced ? (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={targetOffset}
              className={strokeColor}
            />
          ) : (
            <m.circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              whileInView={{ strokeDashoffset: targetOffset }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className={strokeColor}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-heading text-sm font-bold text-foreground tabular-nums">
            {valueLabel ?? `${Math.round(ratio * 100)}%`}
          </span>
        </div>
      </div>
      <div className="flex flex-col items-center gap-0.5 text-center">
        <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
        {isExample ? (
          <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-sky-300 uppercase">
            Example
          </span>
        ) : null}
      </div>
    </div>
  );
}
