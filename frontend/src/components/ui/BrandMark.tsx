import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={cn('size-8 shrink-0', className)}
    >
      <rect width="40" height="40" rx="10" fill="#0B1933" />
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="9.25" stroke="#38BDF8" strokeOpacity="0.32" />
      <path
        d="M7 25.5C9.4 21.4 13.6 16.5 20 15.5C25.5 14.6 29.8 17.4 33 21.3"
        stroke="#38BDF8"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path d="M9 27.5H31" stroke="#E2E8F0" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.75" />
      <circle cx="13.5" cy="27.5" r="2.2" fill="#0B1933" stroke="#38BDF8" strokeWidth="1.6" />
      <circle cx="27.5" cy="27.5" r="2.2" fill="#0B1933" stroke="#38BDF8" strokeWidth="1.6" />
    </svg>
  );
}
