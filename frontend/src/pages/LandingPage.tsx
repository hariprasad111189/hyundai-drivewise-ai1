import { Link } from 'react-router-dom';

export function LandingPage() {
  return (
    <div className="relative flex min-h-svh flex-col overflow-hidden bg-[#020617] text-slate-100">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(37,99,235,0.35),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(14,165,233,0.18),_transparent_45%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:linear-gradient(rgba(148,163,184,0.35)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.35)_1px,transparent_1px)] [background-size:48px_48px]"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <p className="text-sm font-semibold tracking-[0.2em] text-sky-300 uppercase">DriveWise</p>
        <div className="flex items-center gap-3">
          <Link
            to="/login"
            className="rounded-md px-3 py-2 text-sm text-sky-100 transition hover:bg-sky-500/10"
          >
            Login
          </Link>
          <Link
            to="/register"
            className="rounded-md border border-sky-400/40 px-4 py-2 text-sm text-sky-100 transition hover:border-sky-300 hover:bg-sky-500/10"
          >
            Get Started
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 pb-16 pt-8">
        <p className="mb-4 text-sm font-medium tracking-[0.18em] text-sky-300/90 uppercase">
          Automotive intelligence
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-5xl md:text-6xl">
          Hyundai DriveWise AI
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-slate-300 sm:text-xl">
          Your Intelligent Guide to the Perfect Hyundai.
        </p>
        <div className="mt-10 flex flex-wrap gap-4">
          <Link
            to="/register"
            className="rounded-md bg-sky-500 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            Get Started
          </Link>
          <Link
            to="/login"
            className="rounded-md border border-slate-600 px-5 py-3 text-sm font-medium text-slate-200 transition hover:border-slate-400"
          >
            Login
          </Link>
        </div>
      </main>

      <footer
        id="disclaimer"
        className="relative z-10 border-t border-slate-800/80 bg-slate-950/70 px-6 py-6 backdrop-blur"
      >
        <p className="mx-auto max-w-6xl text-sm leading-relaxed text-slate-400">
          Independent technical assessment project. Not affiliated with or endorsed by Hyundai Motor
          India.
        </p>
      </footer>
    </div>
  );
}
