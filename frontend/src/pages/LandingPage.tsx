import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookmarkCheck,
  CarFront,
  Compass,
  Cpu,
  Database,
  FileSearch,
  FileUp,
  GitCompareArrows,
  Menu,
  MessageSquareText,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandMark';
import { VehicleIllustration } from '@/components/ui/VehicleIllustration';
import { EvidenceBadge } from '@/features/chatbot/EvidenceBadge';
import { useTheme } from '@/features/theme/ThemeProvider';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

const NAV_LINKS = [
  { label: 'Capabilities', href: '#features' },
  { label: 'Models', href: '#models' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Architecture', href: '#architecture' },
];

const CAPABILITIES = [
  {
    icon: MessageSquareText,
    title: 'AI Consultant Chat',
    description:
      'Ask natural-language questions across your uploaded PDFs with conversation memory, page citations, and transparent evidence badges.',
  },
  {
    icon: CarFront,
    title: 'Vehicle Explorer',
    description:
      'Browse Alcazar, Creta, i20, and Aura workspaces where specifications and variant matrices are extracted directly from indexed brochures.',
  },
  {
    icon: GitCompareArrows,
    title: 'Comparison Studio',
    description:
      'Compare models or trims side by side across structured categories, inspect citation chips, and export print-ready reports.',
  },
  {
    icon: Compass,
    title: 'Smart Car Finder',
    description:
      'Score models deterministically from your family size, usage, fuel, transmission, and priorities — backed by cited brochure facts.',
  },
  {
    icon: FileSearch,
    title: 'Brochure Library & Vector Search',
    description:
      'Upload PDFs, inspect extracted text and chunk status, and run live similarity tests across your pgvector document index.',
  },
  {
    icon: ShieldCheck,
    title: 'Evidence Test Lab & Garage',
    description:
      'Save shortlisted vehicles and comparisons in My Garage and verify refusal behavior against ungrounded prompts in Test Lab.',
  },
];

const COVERED_MODELS = [
  {
    slug: 'alcazar',
    name: 'Hyundai Alcazar',
    category: '3-Row SUV',
    summary: 'Supports multi-variant feature extraction and three-row configuration queries.',
  },
  {
    slug: 'creta',
    name: 'Hyundai Creta',
    category: 'Compact SUV',
    summary: 'Supports powertrain, safety, and trim comparisons grounded in indexed PDFs.',
  },
  {
    slug: 'i20',
    name: 'Hyundai i20',
    category: 'Hatchback',
    summary: 'Supports cabin tech, dimension, and equipment verification from brochures.',
  },
  {
    slug: 'aura',
    name: 'Hyundai Aura',
    category: 'Compact Sedan',
    summary: 'Supports fuel-type, comfort, and variant coverage extracted from PDFs.',
  },
];

const PIPELINE_STEPS = [
  {
    icon: FileUp,
    title: 'Upload PDF',
    detail: 'Store official brochures or spec sheets in your private library.',
  },
  {
    icon: FileSearch,
    title: 'Extract & Chunk',
    detail: 'Parse page text with preserved page numbers and section context.',
  },
  {
    icon: Database,
    title: 'Vector Embeddings',
    detail: 'Generate semantic embeddings and index chunks in PostgreSQL pgvector.',
  },
  {
    icon: Cpu,
    title: 'Hybrid Retrieval',
    detail: 'Match queries against relevant vehicle chunks with strict thresholds.',
  },
  {
    icon: BookmarkCheck,
    title: 'Cited Response',
    detail: 'Return grounded answers with clickable [S#] page previews or clear refusals.',
  },
];

const TECH_STACK = [
  'React',
  'TypeScript',
  'Tailwind CSS',
  'Express API',
  'PostgreSQL + pgvector',
  'Supabase Auth & Storage',
  'Gemini Chat Model',
  'Gemini Embeddings',
];

export function LandingPage() {
  useDocumentTitle();
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-svh bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>

      {/* 1. Sticky Top Bar */}
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="font-heading text-sm font-bold tracking-[0.16em] text-foreground uppercase">
              DriveWise
            </span>
          </Link>

          <nav aria-label="Primary landing navigation" className="hidden items-center gap-6 md:flex">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/status"
              className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              API Status
            </Link>
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted"
            >
              {theme === 'dark' ? (
                <Sun className="size-4" aria-hidden />
              ) : (
                <Moon className="size-4" aria-hidden />
              )}
            </button>
            <Link
              to="/login"
              className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Get started
            </Link>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border bg-card text-foreground"
            >
              {theme === 'dark' ? (
                <Sun className="size-4" aria-hidden />
              ) : (
                <Moon className="size-4" aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-menu"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border bg-card text-foreground"
            >
              {mobileMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <div
            id="landing-mobile-menu"
            className="border-t border-border bg-card px-4 py-4 md:hidden"
          >
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
                >
                  {item.label}
                </a>
              ))}
              <Link
                to="/status"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                API Status
              </Link>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground"
                >
                  Get started
                </Link>
              </div>
            </nav>
          </div>
        ) : null}
      </header>

      <main id="main-content">
        {/* 2. Hero Section */}
        <section className="relative overflow-hidden bg-[#081226] text-slate-100">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(56,189,248,0.22),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(37,99,235,0.18),_transparent_50%)]"
          />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-200">
                <Sparkles className="size-3.5 text-sky-300" aria-hidden />
                Document-Grounded Automotive RAG Workspace
              </div>

              <h1 className="font-heading text-3xl font-bold tracking-tight text-white sm:text-5xl">
                Hyundai DriveWise AI
              </h1>
              <p className="font-heading text-lg font-medium text-sky-200 sm:text-xl">
                Your Intelligent Guide to the Perfect Hyundai.
              </p>
              <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                Upload PDF brochures, ask natural-language questions, compare trims and models, and
                score vehicles for your driving profile — with every answer tied directly to cited
                brochure pages.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/chat"
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400"
                >
                  Start Consulting
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link
                  to="/vehicles"
                  className="inline-flex min-h-11 items-center rounded-lg border border-slate-600 bg-slate-900/60 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:border-slate-400 hover:bg-slate-800/80"
                >
                  Explore Vehicles
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-5 shadow-2xl backdrop-blur">
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-sky-200 uppercase">
                    Example
                  </span>
                  <span className="text-[11px] text-slate-400">Preview of response layout</span>
                </div>

                <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <VehicleIllustration slug="hero" className="h-28 text-sky-200" />
                </div>

                <div className="mt-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-200">Grounded Answer Card</span>
                    <EvidenceBadge status="documented" />
                  </div>
                  <p className="leading-relaxed text-slate-300">
                    Answers summarize only facts retrieved from your indexed brochures and attach
                    clickable page references such as{' '}
                    <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sky-200">
                      [S1]
                    </span>{' '}
                    so you can inspect the exact PDF page.
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Illustrative example layout — no live figures or brochure specs shown until you
                    upload PDFs.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Core Capabilities */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold tracking-widest text-primary uppercase">
              Core Capabilities
            </p>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Built for verifiable automotive research
            </h2>
            <p className="text-sm text-muted-foreground">
              Every workspace module reads directly from your uploaded documents and deterministic
              matching rules.
            </p>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <article
                  key={cap.title}
                  className="rounded-xl border border-border bg-card p-6 shadow-xs transition-shadow duration-150 hover:shadow-md"
                >
                  <div className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <Icon className="size-5" aria-hidden />
                  </div>
                  <h3 className="mt-4 font-heading text-base font-semibold text-card-foreground">
                    {cap.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {cap.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 4. Hyundai Models Covered */}
        <section id="models" className="border-y border-border bg-muted/40 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-semibold tracking-widest text-primary uppercase">
                  Vehicle Catalog
                </p>
                <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  Hyundai models supported
                </h2>
                <p className="text-sm text-muted-foreground">
                  Upload your brochures to unlock structured feature tables, variant matrices, and
                  side-by-side comparisons.
                </p>
              </div>
              <Link
                to="/vehicles"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                Open Vehicle Explorer
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {COVERED_MODELS.map((model) => (
                <article
                  key={model.slug}
                  className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-xs"
                >
                  <div>
                    <div className="rounded-lg bg-[#081226] p-3">
                      <VehicleIllustration slug={model.slug} className="h-24 text-sky-200" />
                    </div>
                    <p className="mt-4 text-[11px] font-semibold tracking-wider text-primary uppercase">
                      {model.category}
                    </p>
                    <h3 className="mt-1 font-heading text-base font-bold text-card-foreground">
                      {model.name}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {model.summary}
                    </p>
                  </div>
                  <Link
                    to={`/vehicles/${model.slug}`}
                    className="mt-4 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                  >
                    Inspect Model
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Evidence & Grounding Guarantee */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="grid items-center gap-8 rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-6">
              <p className="text-xs font-semibold tracking-widest text-primary uppercase">
                Anti-Hallucination Design
              </p>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-card-foreground">
                Explicit evidence status on every response
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                DriveWise never fills specification gaps from memory. If an uploaded brochure does
                not cover a requested detail, the assistant explicitly states what is missing instead
                of guessing.
              </p>
            </div>
            <div className="space-y-3 lg:col-span-6">
              <div className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <EvidenceBadge status="documented" />
                  <span className="text-xs text-muted-foreground">
                    All key claims cite retrieved chunks
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <EvidenceBadge status="partial" />
                  <span className="text-xs text-muted-foreground">
                    Some details found; gaps clearly disclosed
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <EvidenceBadge status="not_found" />
                  <span className="text-xs text-muted-foreground">
                    Refuses cleanly when brochures lack the answer
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. How It Works */}
        <section id="how-it-works" className="border-t border-border bg-muted/40 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold tracking-widest text-primary uppercase">
                How It Works
              </p>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Five transparent steps from PDF to cited answer
              </h2>
            </div>

            <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {PIPELINE_STEPS.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li
                    key={step.title}
                    className="rounded-xl border border-border bg-card p-5 shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex size-8 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="font-mono text-xs font-semibold text-muted-foreground">
                        0{index + 1}
                      </span>
                    </div>
                    <h3 className="mt-3 font-heading text-sm font-semibold text-card-foreground">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {step.detail}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* 7. Built With / Technical Stack */}
        <section id="architecture" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-border bg-card p-6 sm:p-8">
            <div className="max-w-xl space-y-2">
              <p className="text-xs font-semibold tracking-widest text-primary uppercase">
                Technical Architecture
              </p>
              <h2 className="font-heading text-xl font-bold tracking-tight text-card-foreground sm:text-2xl">
                Built with modern full-stack web & vector infrastructure
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Inspect live backend health or sign in to test retrieval, comparisons, and RAG
                analytics directly.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                {TECH_STACK.map((tech) => (
                  <span
                    key={tech}
                    className="rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-foreground"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                to="/status"
                className="inline-flex min-h-10 items-center rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                Check API Status
              </Link>
              <Link
                to="/login"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                Open Workspace
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* 8. Footer */}
      <footer className="border-t border-border bg-card py-8 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-1">
            <p className="font-semibold text-foreground">Hyundai DriveWise AI</p>
            <p>
              Independent technical assessment project. Not affiliated with or endorsed by Hyundai
              Motor India.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/status" className="hover:text-foreground">
              Status
            </Link>
            <Link to="/login" className="hover:text-foreground">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-foreground">
              Create account
            </Link>
            <a href="#main-content" className="hover:text-foreground">
              Back to top
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
