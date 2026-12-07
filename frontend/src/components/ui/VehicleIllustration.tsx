import { useState } from 'react';
import { LICENSED_VEHICLE_MEDIA } from '@/constants/media';
import { cn } from '@/lib/utils';

export type VehicleIllustrationVariant = 'alcazar' | 'creta' | 'i20' | 'aura' | 'hero' | string;

const SILHOUETTE_PATHS: Record<string, { roof: string; wheelFront: number; wheelRear: number; tag: string }> = {
  alcazar: {
    roof: 'M24 94 C34 92 50 76 76 62 L144 52 C178 49 204 56 226 68 L266 74 C279 77 286 85 288 94 Z',
    wheelFront: 230,
    wheelRear: 74,
    tag: '3-Row SUV Silhouette',
  },
  creta: {
    roof: 'M28 94 C40 90 56 74 84 61 L148 53 C176 51 200 58 220 70 L262 76 C275 79 282 86 284 94 Z',
    wheelFront: 226,
    wheelRear: 78,
    tag: 'Compact SUV Silhouette',
  },
  i20: {
    roof: 'M34 94 C44 90 62 76 92 64 L146 57 C174 56 196 63 214 75 L254 80 C268 83 276 88 278 94 Z',
    wheelFront: 222,
    wheelRear: 82,
    tag: 'Hatchback Silhouette',
  },
  aura: {
    roof: 'M26 94 C36 90 56 80 86 65 L142 56 C170 55 194 64 214 75 L264 78 C276 81 282 87 284 94 Z',
    wheelFront: 226,
    wheelRear: 78,
    tag: 'Compact Sedan Silhouette',
  },
  hero: {
    roof: 'M22 94 C34 90 52 72 82 58 L152 48 C186 46 212 56 232 69 L270 75 C282 78 288 85 290 94 Z',
    wheelFront: 232,
    wheelRear: 74,
    tag: 'Abstract Automotive Telemetry',
  },
};

export function VehicleIllustration({
  slug,
  alt,
  className,
  showGrid = true,
}: {
  slug: VehicleIllustrationVariant;
  alt?: string;
  className?: string;
  showGrid?: boolean;
}) {
  const key = slug.toLowerCase();
  const licensedSrc = LICENSED_VEHICLE_MEDIA[key] ?? null;
  const [imgFailed, setImgFailed] = useState(false);

  if (licensedSrc && !imgFailed) {
    return (
      <img
        src={licensedSrc}
        alt={alt ?? `${slug} illustration`}
        onError={() => setImgFailed(true)}
        className={cn('h-full w-full rounded-lg object-cover', className)}
      />
    );
  }

  const shape = SILHOUETTE_PATHS[key] ?? SILHOUETTE_PATHS.hero;

  return (
    <svg
      viewBox="0 0 312 128"
      fill="none"
      role={alt ? 'img' : undefined}
      aria-label={alt ?? shape.tag}
      aria-hidden={alt ? undefined : true}
      className={cn('w-full select-none', className)}
    >
      <defs>
        <linearGradient id={`dw-car-${key}`} x1="24" y1="48" x2="288" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#38BDF8" stopOpacity="0.28" />
          <stop offset="1" stopColor="#2563EB" stopOpacity="0.08" />
        </linearGradient>
        <linearGradient id={`dw-stroke-${key}`} x1="24" y1="48" x2="288" y2="94" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#38BDF8" />
          <stop offset="0.6" stopColor="#60A5FA" />
          <stop offset="1" stopColor="#93C5FD" />
        </linearGradient>
      </defs>

      {showGrid ? (
        <g stroke="currentColor" strokeOpacity="0.08" strokeWidth="1">
          <line x1="0" y1="32" x2="312" y2="32" />
          <line x1="0" y1="64" x2="312" y2="64" />
          <line x1="0" y1="96" x2="312" y2="96" />
          <line x1="64" y1="0" x2="64" y2="128" />
          <line x1="156" y1="0" x2="156" y2="128" />
          <line x1="248" y1="0" x2="248" y2="128" />
        </g>
      ) : null}

      {/* Road horizon line */}
      <line
        x1="12"
        y1="106"
        x2="300"
        y2="106"
        stroke="#38BDF8"
        strokeOpacity="0.35"
        strokeWidth="1.5"
        strokeDasharray="6 6"
      />

      {/* Abstract body fill & silhouette */}
      <path d={shape.roof} fill={`url(#dw-car-${key})`} stroke={`url(#dw-stroke-${key})`} strokeWidth="2.2" strokeLinejoin="round" />

      {/* Glasshouse accent curve */}
      <path
        d="M88 64 L148 56 C172 55 192 60 208 69 H82 Z"
        fill="#38BDF8"
        fillOpacity="0.16"
        stroke="#7DD3FC"
        strokeOpacity="0.55"
        strokeWidth="1.2"
      />

      {/* Wheels */}
      {[shape.wheelRear, shape.wheelFront].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="96" r="14" fill="#081226" stroke="#38BDF8" strokeWidth="2.4" />
          <circle cx={cx} cy="96" r="6" fill="#0F2140" stroke="#93C5FD" strokeWidth="1.4" />
        </g>
      ))}
    </svg>
  );
}
