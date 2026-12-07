import {
  ArrowRight,
  BarChart3,
  BookmarkCheck,
  CarFront,
  ChevronDown,
  Compass,
  Cpu,
  Database,
  FileSearch,
  FileUp,
  FlaskConical,
  GitCompareArrows,
  Menu,
  MessageSquareText,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { m, useScroll, useTransform } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AnimatedGauge,
  FadeIn,
  Marquee,
  ParallaxLayer,
  Reveal,
  Stagger,
  StaggerItem,
  TiltCard,
  usePrefersReducedMotion,
} from '@/components/motion';
import { BrandMark } from '@/components/ui/BrandMark';
import { VehicleIllustration } from '@/components/ui/VehicleIllustration';
import { getNamedImage } from '@/constants/images';
import { useOptionalAuth } from '@/features/authentication/AuthProvider';
import { EvidenceBadge } from '@/features/chatbot/EvidenceBadge';
import { BrochureDemoSection } from '@/features/landing/BrochureDemoSection';
import { HeroCarousel } from '@/features/landing/HeroCarousel';
import { useTheme } from '@/features/theme/ThemeProvider';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { label: 'Models', href: '#models' },
  { label: 'Why DriveWise', href: '#why-different' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Capabilities', href: '#features' },
];

const COVERED_MODELS = [
  {
    slug: 'alcazar',
    name: 'Hyundai Alcazar',
    category: 'Three-Row SUV',
    summary: 'Explore cabin layout, safety suites, and multi-variant brochure details.',
  },
  {
    slug: 'creta',
    name: 'Hyundai Creta',
    category: 'Compact SUV',
    summary: 'Inspect powertrain options, trim matrices, and grounded brochure citations.',
  },
  {
    slug: 'i20',
    name: 'Hyundai i20',
    category: 'Hatchback',
    summary: 'Review infotainment, safety features, and variant differences from PDFs.',
  },
  {
    slug: 'aura',
    name: 'Hyundai Aura',
    category: 'Compact Sedan',
    summary: 'Compare fuel types, comfort equipment, and documented variant coverage.',
  },
];

const DIFFERENTIATORS = [
  {
    icon: ShieldCheck,
    title: 'Zero Fabricated Specs',
    description:
      'Every technical attribute and feature claim must originate from your uploaded brochure chunks.',
  },
  {
    icon: FileSearch,
    title: 'Page-Level Citations',
    description:
      'Inspect exact [S#] source tags, document names, page numbers, and verbatim PDF excerpts.',
  },
  {
    icon: Compass,
    title: 'Deterministic Scoring',
    description:
      'Smart Car Finder computes transparent weighted criterion scores in code — never invented by an LLM.',
  },
  {
    icon: ShieldAlert,
    title: 'Honest Refusals',
    description:
      'When pricing or unindexed models are missing from your library, DriveWise discloses gaps openly.',
  },
];

const PIPELINE_STEPS = [
  {
    icon: FileUp,
    title: 'Upload PDF',
    detail: 'Store brochures in a private owner-scoped bucket with strict file checks.',
  },
  {
    icon: FileSearch,
    title: 'Extract',
    detail: 'Parse clean page text while preserving exact page numbers and headings.',
  },
  {
    icon: Database,
    title: 'Embed',
    detail: 'Generate semantic vectors and store chunks inside PostgreSQL pgvector.',
  },
  {
    icon: Cpu,
    title: 'Retrieve',
    detail: 'Blend vector similarity and full-text ranking with confidence thresholds.',
  },
  {
    icon: BookmarkCheck,
    title: 'Answer with Citations',
    detail: 'Deliver grounded answers with [S#] page previews or explicit refusals.',
  },
];

const BENTO_CAPABILITIES = [
  {
    icon: MessageSquareText,
    title: 'AI Consultant',
    description:
      'Conversational RAG assistant with follow-up rewriting, evidence badges, and citation inspection.',
    span: 'lg:col-span-2',
    miniVisual: 'chat',
  },
  {
    icon: CarFront,
    title: 'Vehicle Explorer',
    description: 'Category-by-category specs and variant matrices extracted from your brochures.',
    span: 'lg:col-span-1',
    miniVisual: 'explorer',
  },
  {
    icon: GitCompareArrows,
    title: 'Comparison Studio',
    description:
      'Side-by-side model and trim comparisons with highlighted differences and PDF print.',
    span: 'lg:col-span-1',
    miniVisual: 'compare',
  },
  {
    icon: Compass,
    title: 'Smart Car Finder',
    description:
      'Preference-driven ranking across seating, fuel, transmission, and priorities with trade-offs.',
    span: 'lg:col-span-2',
    miniVisual: 'finder',
  },
  {
    icon: BookmarkCheck,
    title: 'My Garage',
    description: 'Shortlist vehicles, save comparisons, and revisit recent recommendations.',
    span: 'lg:col-span-1',
    miniVisual: 'garage',
  },
  {
    icon: BarChart3,
    title: 'RAG Analytics',
    description: 'Inspect real indexing coverage, retrieval latency, and confidence distributions.',
    span: 'lg:col-span-1',
    miniVisual: 'analytics',
  },
  {
    icon: FlaskConical,
    title: 'Evidence Test Lab',
    description:
      'Run anti-hallucination and prompt-injection checks against your live indexed brochures.',
    span: 'lg:col-span-1',
    miniVisual: 'testlab',
  },
];

const TECH_STACK = [
  'React 19',
  'TypeScript',
  'Tailwind CSS v4',
  'Motion',
  'Express 5 API',
  'PostgreSQL + pgvector',
  'Supabase Auth & Storage',
  'Gemini Chat & Embeddings',
  'Playwright + Vitest',
];

function BentoMiniVisual({ kind }: { kind: string }) {
  return (
    <div
      aria-hidden
      className="mt-4 flex h-12 items-center gap-2 rounded-lg border border-border/80 bg-background/70 px-3"
    >
      {kind === 'chat' ? (
        <>
          <span className="h-2 w-16 rounded-full bg-sky-400/50" />
          <span className="h-2 w-10 rounded-full bg-slate-500/40" />
          <span className="ml-auto rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] text-primary">
            [S1]
          </span>
        </>
      ) : kind === 'finder' ? (
        <div className="flex w-full items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-3/4 rounded-full bg-sky-400" />
          </div>
          <div className="h-2 w-1/3 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-2/3 rounded-full bg-emerald-400" />
          </div>
        </div>
      ) : (
        <svg viewBox="0 0 120 24" className="h-6 w-full text-sky-400/70" fill="none">
          <path
            d="M4 18 L28 12 L52 15 L78 7 L116 10"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="78" cy="7" r="2.5" fill="currentColor" />
        </svg>
      )}
    </div>
  );
}

export function LandingPage() {
  useDocumentTitle();
  const { theme, toggleTheme } = useTheme();
  const auth = useOptionalAuth();
  const reduced = usePrefersReducedMotion();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const pipelineRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress: pageProgress } = useScroll();
  const { scrollYProgress: pipelineProgress } = useScroll({
    target: pipelineRef,
    offset: ['start 0.8', 'end 0.45'],
  });
  const lineScale = useTransform(pipelineProgress, [0, 1], [0, 1]);

  const ctaBg = getNamedImage('cta-road');
  const modelExploreTarget = auth?.session ? '/vehicles' : '/register';

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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

      {/* 1. Transparent-to-Solid Sticky Nav + Scroll Progress */}
      <header
        className={cn(
          'fixed top-0 right-0 left-0 z-40 transition-all duration-200',
          scrolled
            ? 'border-b border-border/80 bg-background/90 backdrop-blur-md'
            : 'border-b border-transparent bg-transparent text-white',
        )}
      >
        {!reduced ? (
          <m.div
            aria-hidden
            style={{ scaleX: pageProgress, transformOrigin: '0% 50%' }}
            className="h-0.5 w-full bg-sky-400"
          />
        ) : null}

        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span
              className={cn(
                'font-heading text-sm font-bold tracking-[0.16em] uppercase',
                scrolled ? 'text-foreground' : 'text-white',
              )}
            >
              DriveWise
            </span>
          </Link>

          <nav
            aria-label="Primary landing navigation"
            className="hidden items-center gap-6 md:flex"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={cn(
                  'text-xs font-medium transition-colors',
                  scrolled
                    ? 'text-muted-foreground hover:text-foreground'
                    : 'text-slate-200 hover:text-white',
                )}
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/status"
              className={cn(
                'text-xs font-medium transition-colors',
                scrolled
                  ? 'text-muted-foreground hover:text-foreground'
                  : 'text-slate-200 hover:text-white',
              )}
            >
              API Status
            </Link>
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className={cn(
                'inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border transition-colors',
                scrolled
                  ? 'border-border bg-card text-foreground hover:bg-muted'
                  : 'border-slate-700/80 bg-slate-900/60 text-slate-100 hover:bg-slate-800',
              )}
            >
              {theme === 'dark' ? (
                <Sun className="size-4" aria-hidden />
              ) : (
                <Moon className="size-4" aria-hidden />
              )}
            </button>
            <Link
              to="/login"
              className={cn(
                'inline-flex min-h-10 items-center rounded-lg border px-4 py-2 text-xs font-semibold transition-colors',
                scrolled
                  ? 'border-border bg-card text-foreground hover:bg-muted'
                  : 'border-slate-600/80 bg-slate-900/60 text-white hover:bg-slate-800',
              )}
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className="inline-flex min-h-10 items-center rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
            >
              Get started
            </Link>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className={cn(
                'inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border',
                scrolled
                  ? 'border-border bg-card text-foreground'
                  : 'border-slate-700 bg-slate-900/70 text-white',
              )}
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
              className={cn(
                'inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border',
                scrolled
                  ? 'border-border bg-card text-foreground'
                  : 'border-slate-700 bg-slate-900/70 text-white',
              )}
            >
              {mobileMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <div
            id="landing-mobile-menu"
            className="border-t border-border bg-card px-4 py-4 text-card-foreground md:hidden"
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
        {/* 2. Split Hero */}
        <section className="relative flex min-h-svh items-center overflow-hidden bg-[#040916] pt-20 pb-20 text-slate-100">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12">
            <FadeIn className="space-y-6 lg:col-span-6" duration={0.55}>
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/35 bg-sky-500/10 px-3.5 py-1 text-xs font-medium text-sky-200 backdrop-blur-sm">
                <Sparkles className="size-3.5 text-sky-300" aria-hidden />
                Cockpit RAG Automotive Workspace
              </div>

              <h1 className="font-heading text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
                Hyundai DriveWise AI
              </h1>
              <p className="font-heading text-lg font-medium text-sky-200 sm:text-2xl">
                Your Intelligent Guide to the Perfect Hyundai.
              </p>
              <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                Upload PDF brochures, ask natural-language questions, compare trims and models, and
                score vehicles for your driving needs — with every fact linked to its source page.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/register"
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-sky-500 px-6 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-sky-500/20 transition-colors hover:bg-sky-400"
                >
                  Get Started
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex min-h-11 items-center rounded-lg border border-slate-600 bg-slate-900/70 px-6 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:border-slate-400 hover:bg-slate-800/80"
                >
                  Log in
                </Link>
                <Link
                  to="/chat"
                  className="inline-flex min-h-11 items-center px-3 py-2 text-xs font-semibold text-sky-200 underline-offset-4 hover:text-white hover:underline"
                >
                  Start Consulting
                </Link>
              </div>
            </FadeIn>

            <div className="space-y-5 lg:col-span-6">
              <HeroCarousel />
              <ParallaxLayer offset={24}>
                <div className="rounded-2xl border border-sky-400/25 bg-slate-950/75 p-4 shadow-2xl backdrop-blur-md sm:p-5">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <span className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-sky-200 uppercase">
                      Example
                    </span>
                    <span className="text-[11px] text-slate-400">HUD Telemetry Preview</span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-4 rounded-xl border border-slate-800/90 bg-slate-900/60 p-4">
                    <AnimatedGauge
                      value={92}
                      label="Citation Grounding"
                      valueLabel="Cited"
                      size={92}
                      isExample
                    />
                    <AnimatedGauge
                      value={76}
                      label="Preference Fit"
                      valueLabel="Ranked"
                      tone="emerald"
                      size={92}
                      isExample
                    />
                  </div>

                  <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                    <VehicleIllustration slug="hero" className="h-24 text-sky-200" />
                  </div>

                  <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                    Illustrative HUD cluster — live metrics populate from your own uploaded PDFs.
                  </p>
                </div>
              </ParallaxLayer>
            </div>
          </div>

          <a
            href="#models"
            className="absolute bottom-6 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 text-[11px] font-medium tracking-widest text-slate-300 uppercase transition-colors hover:text-white"
          >
            Scroll
            <ChevronDown className="size-3.5" aria-hidden />
          </a>
        </section>

        {/* 3. Interactive Brochure Demo Band */}
        <BrochureDemoSection />

        {/* 4. Model Showcase */}
        <section id="models" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
                  Model Showcase
                </p>
                <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  Four Hyundai workspaces ready for your brochures
                </h2>
                <p className="text-sm text-muted-foreground">
                  Every model card uses original body-style vector silhouettes. Specifications
                  appear only after you index a PDF.
                </p>
              </div>
              <Link
                to="/vehicles"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                Explore Vehicles
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
          </Reveal>

          <Stagger className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {COVERED_MODELS.map((model) => (
              <StaggerItem key={model.slug}>
                <TiltCard className="group flex h-full flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-(--shadow-card) transition-colors hover:border-primary/40">
                  <div>
                    <div className="rounded-xl border border-slate-800/80 bg-[#050b18] p-4">
                      <VehicleIllustration slug={model.slug} className="h-24 text-sky-200" />
                    </div>
                    <p className="mt-4 text-[11px] font-semibold tracking-wider text-primary uppercase">
                      {model.category}
                    </p>
                    <h3 className="mt-1 inline-block font-heading text-lg font-bold text-card-foreground">
                      {model.name}
                      <span
                        aria-hidden
                        className="mt-0.5 block h-0.5 w-0 bg-primary transition-all duration-300 group-hover:w-full"
                      />
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {model.summary}
                    </p>
                  </div>
                  <Link
                    to={modelExploreTarget}
                    className="mt-5 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors group-hover:border-primary/40 group-hover:text-primary"
                  >
                    Explore
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </TiltCard>
              </StaggerItem>
            ))}
          </Stagger>
        </section>

        {/* 5. Why It's Different */}
        <section id="why-different" className="border-y border-border bg-muted/30 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <Reveal className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
                Evidence-Based Automotive Intelligence
              </p>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Built to verify facts, never guess them
              </h2>
            </Reveal>

            <Stagger className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {DIFFERENTIATORS.map((item) => {
                const Icon = item.icon;
                return (
                  <StaggerItem key={item.title}>
                    <article className="h-full rounded-2xl border border-border bg-card p-6 shadow-(--shadow-card)">
                      <div className="inline-flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                        <Icon className="size-5" aria-hidden />
                      </div>
                      <h3 className="mt-4 font-heading text-base font-semibold text-card-foreground">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {item.description}
                      </p>
                    </article>
                  </StaggerItem>
                );
              })}
            </Stagger>
          </div>
        </section>

        {/* 6. How It Works */}
        <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <Reveal className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
              How It Works
            </p>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Five transparent stages from PDF to cited answer
            </h2>
          </Reveal>

          <div ref={pipelineRef} className="relative mt-10">
            {/* Progressive SVG pipeline track (desktop & motion-enabled) */}
            {!reduced ? (
              <div
                aria-hidden
                className="pointer-events-none absolute top-9 right-8 left-8 hidden h-1 overflow-hidden rounded-full bg-border lg:block"
              >
                <m.div
                  style={{ scaleX: lineScale, transformOrigin: '0% 50%' }}
                  className="h-full w-full bg-sky-400"
                />
              </div>
            ) : null}

            <ol className="relative z-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {PIPELINE_STEPS.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li
                    key={step.title}
                    className="rounded-2xl border border-border bg-card p-5 shadow-(--shadow-card) transition-colors hover:border-primary/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex size-9 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-500/10 text-primary">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="font-mono text-xs font-semibold text-muted-foreground">
                        0{index + 1}
                      </span>
                    </div>
                    <h3 className="mt-4 font-heading text-sm font-semibold text-card-foreground">
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {step.detail}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* 7. Capabilities Bento Grid */}
        <section id="features" className="border-y border-border bg-muted/30 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <Reveal className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
                Capabilities
              </p>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Seven integrated cockpit modules
              </h2>
            </Reveal>

            <Stagger className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {BENTO_CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <StaggerItem key={cap.title} className={cap.span}>
                    <article className="group flex h-full flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-(--shadow-card) transition-transform duration-200 hover:-translate-y-0.5 hover:border-primary/40">
                      <div>
                        <div className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                          <Icon className="size-5" aria-hidden />
                        </div>
                        <h3 className="mt-4 font-heading text-base font-semibold text-card-foreground">
                          {cap.title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                          {cap.description}
                        </p>
                      </div>
                      <BentoMiniVisual kind={cap.miniVisual} />
                    </article>
                  </StaggerItem>
                );
              })}
            </Stagger>
          </div>
        </section>

        {/* 8. Trust & Honesty */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <Reveal>
            <div className="grid items-center gap-8 rounded-2xl border border-border bg-card p-6 shadow-(--shadow-card) sm:p-8 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-6">
                <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
                  Trust & Transparency
                </p>
                <h2 className="font-heading text-2xl font-bold tracking-tight text-card-foreground">
                  Clear boundaries on every AI response
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  AI recommendations are labelled clearly as advisory suggestions — not official
                  Hyundai advice. Vehicle pricing and warranty answers require an uploaded price
                  list or warranty PDF; missing information is always disclosed.
                </p>
              </div>
              <div className="space-y-3 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-4">
                  <EvidenceBadge status="documented" />
                  <span className="text-xs text-muted-foreground">
                    Verified inline brochure citations
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-4">
                  <EvidenceBadge status="partial" />
                  <span className="text-xs text-muted-foreground">
                    Missing brochure details disclosed explicitly
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-4">
                  <EvidenceBadge status="not_found" />
                  <span className="text-xs text-muted-foreground">
                    Pricing requires an uploaded price list
                  </span>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* 9. Tech Stack Marquee + Final CTA */}
        <section className="border-t border-border bg-muted/20 py-10">
          <div className="mx-auto max-w-6xl space-y-4 px-4 sm:px-6">
            <p className="text-center text-xs font-semibold tracking-[0.18em] text-muted-foreground uppercase">
              Built With Modern Full-Stack & Vector Infrastructure
            </p>
            <Marquee items={TECH_STACK} />
          </div>
        </section>

        <section className="relative overflow-hidden bg-[#050b18] py-16 text-white sm:py-20">
          {ctaBg ? (
            <picture className="pointer-events-none absolute inset-0">
              <source type="image/avif" srcSet={ctaBg.avifSrcSet} sizes="100vw" />
              <source type="image/webp" srcSet={ctaBg.webpSrcSet} sizes="100vw" />
              <img
                src={ctaBg.fallbackSrc}
                alt=""
                width={ctaBg.width}
                height={ctaBg.height}
                loading="lazy"
                className="h-full w-full object-cover opacity-30"
              />
            </picture>
          ) : null}
          <div
            aria-hidden
            className="cockpit-grid pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(56,189,248,0.18),_transparent_65%)]"
          />
          <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center gap-5 px-4 text-center sm:px-6">
            <h2 className="font-heading text-2xl font-bold tracking-tight sm:text-4xl">
              Ready to inspect your Hyundai brochures?
            </h2>
            <p className="max-w-xl text-sm text-slate-300">
              Create an account, upload your PDFs, and start exploring citation-backed comparisons
              in minutes.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                to="/register"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-sky-500 px-6 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400"
              >
                Create free account
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                to="/status"
                className="inline-flex min-h-11 items-center rounded-lg border border-slate-600 bg-slate-900/70 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Check API Status
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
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
