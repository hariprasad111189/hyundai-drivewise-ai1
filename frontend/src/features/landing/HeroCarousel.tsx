import { ChevronLeft, ChevronRight } from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from '@/components/motion';
import { ResponsiveImage } from '@/components/ui/ResponsiveImage';
import { VehicleIllustration } from '@/components/ui/VehicleIllustration';
import {
  getNamedImage,
  HERO_PHOTO_SLIDES,
  isCutoutImage,
  type OptimizedImageAsset,
} from '@/constants/images';
import { cn } from '@/lib/utils';

const FALLBACK_SLIDES = [
  {
    id: 'cockpit-telemetry',
    slug: 'hero',
    alt: 'Automotive telemetry illustration',
    caption: 'Document-grounded RAG telemetry',
    image: null,
  },
  {
    id: 'suv-silhouette',
    slug: 'alcazar',
    alt: 'Hyundai Alcazar vehicle illustration',
    caption: 'Multi-variant feature matrix',
    image: null,
  },
  {
    id: 'compact-silhouette',
    slug: 'i20',
    alt: 'Hyundai i20 vehicle illustration',
    caption: 'Deterministic preference scoring',
    image: null,
  },
] as const;

type HeroSlide = {
  id: string;
  slug: string;
  alt: string;
  caption: string;
  image: OptimizedImageAsset | null;
};

function getDefaultSlides(): HeroSlide[] {
  return HERO_PHOTO_SLIDES.map((slide) => ({
    id: slide.id,
    slug: slide.model,
    alt: slide.alt,
    caption: slide.caption,
    image: getNamedImage(slide.imageName),
  }));
}

function getOverrideSlides(images: OptimizedImageAsset[]): HeroSlide[] {
  return images.map((image) => {
    const slide = HERO_PHOTO_SLIDES.find((candidate) => candidate.imageName === image.slug);
    return {
      id: image.slug,
      slug: slide?.model ?? 'hero',
      alt: slide?.alt ?? 'Hyundai vehicle photo',
      caption: slide?.caption ?? 'Hyundai vehicle',
      image,
    };
  });
}

export function HeroCarousel({
  imagesOverride,
}: {
  imagesOverride?: OptimizedImageAsset[] | null;
}) {
  const reduced = usePrefersReducedMotion();
  const slides =
    imagesOverride === undefined
      ? getDefaultSlides()
      : imagesOverride && imagesOverride.length > 0
        ? getOverrideSlides(imagesOverride)
        : FALLBACK_SLIDES;
  const totalSlides = slides.length;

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
  const activeSlide = slides[activeIndex];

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
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          goPrev();
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          goNext();
        }
      }}
      className="min-w-0 space-y-3 focus:outline-none"
    >
      <div
        data-testid="hero-photo"
        className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-100 via-white to-slate-200 shadow-xl"
      >
        {slides.map((slide, index) => {
          const active = index === activeIndex;
          return (
            <m.div
              key={slide.id}
              aria-hidden={!active}
              initial={false}
              animate={{ opacity: active ? 1 : 0 }}
              transition={{ duration: reduced ? 0.01 : 0.7 }}
              className="pointer-events-none absolute inset-0"
            >
              {slide.image && isCutoutImage(slide.image.slug) ? (
                <div
                  aria-hidden
                  className="absolute inset-x-[18%] bottom-[10%] h-4 rounded-[50%] bg-slate-900/20 blur-md"
                />
              ) : null}
              <ResponsiveImage
                asset={slide.image}
                alt={slide.alt}
                sizes="(min-width: 1024px) 50vw, 100vw"
                loading={index === 0 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : 'low'}
                className="relative z-10 h-full w-full object-contain"
                fallback={
                  <div
                    data-testid={index === 0 ? 'hero-svg-fallback' : undefined}
                    className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-100 via-white to-slate-200 p-6"
                  >
                    <VehicleIllustration
                      slug={slide.slug}
                      alt={slide.alt}
                      showGrid={false}
                      className="h-full max-h-60 w-full text-slate-500"
                    />
                  </div>
                }
              />
            </m.div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          data-testid="hero-photo-caption"
          className="min-w-0 text-sm font-semibold text-foreground"
        >
          {activeSlide.caption}
        </p>
        {totalSlides > 1 ? (
          <div
            role="group"
            aria-label="Hero carousel controls"
            className="flex shrink-0 items-center gap-2"
          >
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous hero slide"
              className="inline-flex size-9 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>

            <div className="flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1.5">
              {slides.map((slide, index) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  aria-label={`Go to slide ${index + 1}`}
                  aria-current={index === activeIndex ? 'true' : undefined}
                  className={cn(
                    'h-1.5 rounded-full transition-all',
                    index === activeIndex
                      ? 'w-5 bg-primary'
                      : 'w-1.5 bg-muted-foreground/50 hover:bg-muted-foreground',
                  )}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={goNext}
              aria-label="Next hero slide"
              className="inline-flex size-9 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
