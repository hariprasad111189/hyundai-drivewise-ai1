import { Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AnimatedGauge, FadeIn } from '@/components/motion';
import { BrandMark } from '@/components/ui/BrandMark';
import { VehicleIllustration } from '@/components/ui/VehicleIllustration';
import { getNamedImage } from '@/constants/images';
import { useTheme } from '@/features/theme/ThemeProvider';

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { theme, toggleTheme } = useTheme();
  const bgImage = getNamedImage('auth-cockpit');

  return (
    <div className="grid min-h-svh bg-background text-foreground lg:grid-cols-12">
      {/* Left Cockpit Visual Panel */}
      <aside className="relative hidden overflow-hidden border-r border-slate-800/80 bg-[#050b18] text-slate-100 lg:col-span-6 lg:flex lg:flex-col lg:justify-between lg:p-10">
        {bgImage ? (
          <picture className="pointer-events-none absolute inset-0">
            <source type="image/avif" srcSet={bgImage.avifSrcSet} sizes="50vw" />
            <source type="image/webp" srcSet={bgImage.webpSrcSet} sizes="50vw" />
            <img
              src={bgImage.fallbackSrc}
              alt=""
              width={bgImage.width}
              height={bgImage.height}
              className="h-full w-full object-cover opacity-35"
            />
          </picture>
        ) : null}
        <div
          aria-hidden
          className="cockpit-grid pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(56,189,248,0.22),_transparent_60%),linear-gradient(180deg,_rgba(5,11,24,0.72),_rgba(5,11,24,0.94))]"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark className="size-8" />
            <span className="font-heading text-sm font-bold tracking-[0.2em] text-sky-300 uppercase">
              DriveWise
            </span>
          </Link>
          <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-sky-200 uppercase">
            Cockpit Workspace
          </span>
        </div>

        <div className="relative z-10 my-auto space-y-6 py-8">
          <p className="text-xs font-semibold tracking-[0.18em] text-sky-300 uppercase">
            Evidence-First Automotive Research
          </p>
          <h2 className="font-heading text-3xl leading-tight font-bold text-white">
            Every brochure claim, verified down to the page.
          </h2>
          <p className="max-w-md text-sm leading-relaxed text-slate-300">
            Upload official Hyundai brochures, inspect hybrid retrieval scores, and compare trims
            side by side with zero fabricated specifications.
          </p>

          <div className="rounded-2xl border border-slate-700/70 bg-slate-900/70 p-5 backdrop-blur-sm">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <VehicleIllustration slug="hero" className="h-24 text-sky-200" />
              </div>
              <AnimatedGauge
                value={85}
                label="Groundedness"
                valueLabel="Cited"
                size={84}
                isExample
              />
            </div>
          </div>
        </div>

        <p className="relative z-10 text-[11px] text-slate-400">
          Independent technical assessment project. Not affiliated with or endorsed by Hyundai Motor
          India.
        </p>
      </aside>

      {/* Right Form Panel */}
      <div className="relative flex flex-col justify-between px-4 py-6 sm:px-8 lg:col-span-6 lg:px-12">
        <header className="mx-auto flex w-full max-w-md items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 lg:hidden">
            <BrandMark className="size-7" />
            <span className="font-heading text-sm font-bold tracking-[0.18em] text-primary uppercase">
              DriveWise
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <Link
              to="/"
              className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Home
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted"
            >
              {theme === 'dark' ? (
                <Sun className="size-4" aria-hidden />
              ) : (
                <Moon className="size-4" aria-hidden />
              )}
            </button>
          </div>
        </header>

        <main className="mx-auto my-auto w-full max-w-md py-8">
          <FadeIn>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {title}
            </h1>
            {subtitle ? <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p> : null}

            <div className="mt-7 rounded-2xl border border-border bg-card p-6 shadow-(--shadow-card)">
              {children}
            </div>
          </FadeIn>
        </main>

        <footer className="mx-auto w-full max-w-md text-center text-[11px] text-muted-foreground lg:text-left">
          Independent technical assessment project. Not affiliated with or endorsed by Hyundai Motor
          India.
        </footer>
      </div>
    </div>
  );
}
