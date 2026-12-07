import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FadeIn } from '@/components/motion';
import { BrandMark } from '@/components/ui/BrandMark';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page Not Found');

  return (
    <div className="cockpit-grid relative flex min-h-svh flex-col items-center justify-center bg-background px-6 py-12 text-foreground">
      <FadeIn className="hud-glow w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center">
        <div className="mx-auto flex w-fit items-center gap-2.5">
          <BrandMark />
          <span className="font-heading text-sm font-semibold tracking-wider text-primary uppercase">
            DriveWise
          </span>
        </div>
        <div className="mx-auto mt-6 flex size-12 items-center justify-center rounded-full border border-sky-400/30 bg-sky-500/10 text-primary">
          <Compass className="size-6" aria-hidden />
        </div>
        <p className="mt-4 font-mono text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          404 · Route Not Found
        </p>
        <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight text-foreground">
          Page not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          The page you requested does not exist or may have moved.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to Home
          </Link>
          <Link
            to="/dashboard"
            className="inline-flex min-h-10 items-center rounded-lg border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
          >
            Open Dashboard
          </Link>
        </div>
      </FadeIn>
    </div>
  );
}
