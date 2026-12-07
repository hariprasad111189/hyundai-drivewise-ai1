import { ChevronLeft, ChevronRight } from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from '@/components/motion';
import { VehicleIllustration } from '@/components/ui/VehicleIllustration';
import { getHeroImages, type OptimizedImageAsset } from '@/constants/images';
import { cn } from '@/lib/utils';

const FALLBACK_SLIDES = [
  {
    id: 'cockpit-telemetry',
    label: 'Cockpit Telemetry Scene',
    slug: 'hero',
    caption: 'Document-grounded RAG telemetry',
  },
  {
    id: 'suv-silhouette',
    label: 'SUV Architecture Scene',
    slug: 'alcazar',
    caption: 'Multi-variant feature matrix',
  },
  {
    id: 'compact-silhouette',
    label: 'Hatchback & Sedan Scene',
    slug: 'i20',
    caption: 'Deterministic preference scoring',
  },
] as const;

export function HeroCarousel({
  imagesOverride,
}: {
  imagesOverride?: OptimizedImageAsset[] | null;
}) {
  const reduced = usePrefersReducedMotion();
  const images = imagesOverride === undefined ? getHeroImages() : imagesOverride;
  const totalSlides = images ? images.length : FALLBACK_SLIDES.length;

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (reduced || paused || totalSlides <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % totalSlides);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [reduced, paused, totalSlides]);

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % totalSlides);

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="DriveWise Cockpit showcase"
      tabIndex={0}
      data-carousel-paused={paused || reduced ? 'true' : 'false'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goPrev();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          goNext();
        }
      }}
      className="absolute inset-0 overflow-hidden focus:outline-none"
    >
      {images ? (
        images.map((img, idx) => {
          const active = idx === activeIndex;
          return (
            <m.div
              key={img.slug}
              aria-hidden={!active}
              initial={false}
              animate={{
                opacity: active ? 1 : 0,
                scale: reduced ? 1 : active ? 1.04 : 1,
              }}
              transition={{
                opacity: { duration: reduced ? 0.01 : 0.7 },
                scale: { duration: reduced ? 0.01 : 1.15, ease: 'easeOut' },
              }}
              className="pointer-events-none absolute inset-0"
            >
              <picture>
                <source type="image/avif" srcSet={img.avifSrcSet} sizes="100vw" />
                <source type="image/webp" srcSet={img.webpSrcSet} sizes="100vw" />
                <img
                  src={img.fallbackSrc}
                  alt={`Hyundai DriveWise cockpit visual ${idx + 1}`}
                  width={img.width}
                  height={img.height}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  fetchPriority={idx === 0 ? 'high' : 'low'}
                  className="h-full w-full object-cover"
                />
              </picture>
            </m.div>
          );
        })
      ) : (
        <div data-testid="hero-svg-fallback" className="absolute inset-0 bg-[#040a17]">
          {FALLBACK_SLIDES.map((slide, idx) => {
            const active = idx === activeIndex;
            return (
              <m.div
                key={slide.id}
                aria-hidden={!active}
                initial={false}
                animate={{
                  opacity: active ? 1 : 0,
                  scale: reduced ? 1 : active ? 1.02 : 1,
                }}
                transition={{ duration: reduced ? 0.01 : 0.6 }}
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="cockpit-grid absolute inset-0 opacity-70" />
                <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_28%,_rgba(56,189,248,0.22),_transparent_56%),radial-gradient(ellipse_at_25%_78%,_rgba(37,99,235,0.2),_transparent_52%)]" />
                <div className="relative mx-auto w-full max-w-5xl px-8 opacity-25">
                  <VehicleIllustration slug={slide.slug} className="h-72 text-sky-300" />
                </div>
              </m.div>
            );
          })}
        </div>
      )}

      {/* Dark gradient scrim for WCAG AA legibility */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#040916]/80 via-[#050b18]/75 to-[#050b18]/95"
      />

      {/* Carousel controls */}
      {totalSlides > 1 ? (
        <div className="pointer-events-auto absolute right-4 bottom-6 z-20 flex items-center gap-2 sm:right-8">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous hero slide"
            className="inline-flex size-9 items-center justify-center rounded-full border border-slate-700/80 bg-slate-950/70 text-slate-200 backdrop-blur-sm transition-colors hover:border-sky-400/60 hover:text-white"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>

          <div className="flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 backdrop-blur-sm">
            {Array.from({ length: totalSlides }, (_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                aria-current={idx === activeIndex ? 'true' : undefined}
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  idx === activeIndex ? 'w-5 bg-sky-400' : 'w-1.5 bg-slate-600 hover:bg-slate-400',
                )}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={goNext}
            aria-label="Next hero slide"
            className="inline-flex size-9 items-center justify-center rounded-full border border-slate-700/80 bg-slate-950/70 text-slate-200 backdrop-blur-sm transition-colors hover:border-sky-400/60 hover:text-white"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
