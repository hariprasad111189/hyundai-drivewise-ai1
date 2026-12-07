import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/ui/BrandMark';

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-svh flex-col bg-slate-950 text-slate-100">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(37,99,235,0.28),_transparent_55%)]"
      />
      <header className="relative z-10 mx-auto flex w-full max-w-md items-center justify-between px-6 py-6">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandMark className="size-7" />
          <span className="font-heading text-sm font-semibold tracking-[0.2em] text-sky-300 uppercase">
            DriveWise
          </span>
        </Link>
      </header>
      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col px-6 pb-12">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-white">{title}</h1>
        {subtitle ? <p className="mt-2 text-sm text-slate-400">{subtitle}</p> : null}
        <div className="mt-8 rounded-xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl backdrop-blur">
          {children}
        </div>
        <p className="mt-6 text-center text-[11px] text-slate-400">
          Independent technical assessment project. Not affiliated with or endorsed by Hyundai Motor
          India.
        </p>
      </main>
    </div>
  );
}
