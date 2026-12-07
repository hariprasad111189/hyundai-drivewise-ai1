import { FileText, Info, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Reveal, usePrefersReducedMotion } from '@/components/motion';
import { EvidenceBadge } from '@/features/chatbot/EvidenceBadge';

const SAMPLE_QUESTION = 'How does DriveWise verify brochure features for a selected trim?';
const SAMPLE_ANSWER =
  'Each feature listed in your workspace is extracted directly from your uploaded brochure pages and anchored with inline citation tags so you can open the exact source page before deciding.';

const BADGE_EXPLANATIONS = [
  {
    status: 'documented' as const,
    title: 'Documented',
    detail: 'Every key claim is backed by verified citations from your indexed brochure pages.',
  },
  {
    status: 'partial' as const,
    title: 'Partial',
    detail: 'Some parts were found in the uploaded files while missing details are clearly flagged.',
  },
  {
    status: 'not_found' as const,
    title: 'Not Found',
    detail: 'No matching brochure evidence was retrieved; the assistant refuses instead of guessing.',
  },
];

export function BrochureDemoSection() {
  const reduced = usePrefersReducedMotion();
  const [typedLen, setTypedLen] = useState(() => (reduced ? SAMPLE_QUESTION.length : 0));
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);

  useEffect(() => {
    if (reduced) {
      setTypedLen(SAMPLE_QUESTION.length);
      return;
    }
    setTypedLen(0);
    const id = window.setInterval(() => {
      setTypedLen((prev) => {
        if (prev >= SAMPLE_QUESTION.length) {
          window.clearInterval(id);
          return prev;
        }
        return prev + 1;
      });
    }, 28);
    return () => window.clearInterval(id);
  }, [reduced]);

  const showAnswer = reduced || typedLen >= SAMPLE_QUESTION.length;

  return (
    <section className="relative border-y border-border bg-muted/30 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal>
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-primary uppercase">
                <Sparkles className="size-3.5" aria-hidden />
                Example — shape of a real answer
              </span>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Ask anything about your brochure
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Every response pairs a grounded summary with an explicit evidence badge and
                clickable citation tags. Hover or focus any badge below to see what it guarantees.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {BADGE_EXPLANATIONS.map((item) => {
                  const open = activeTooltip === item.status;
                  return (
                    <div
                      key={item.status}
                      className="relative"
                      onMouseEnter={() => setActiveTooltip(item.status)}
                      onMouseLeave={() => setActiveTooltip(null)}
                    >
                      <button
                        type="button"
                        onFocus={() => setActiveTooltip(item.status)}
                        onBlur={() => setActiveTooltip(null)}
                        onClick={() =>
                          setActiveTooltip((curr) => (curr === item.status ? null : item.status))
                        }
                        aria-describedby={`badge-tip-${item.status}`}
                        className="inline-flex items-center gap-1 rounded-full focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <EvidenceBadge status={item.status} />
                        <Info className="size-3.5 text-muted-foreground" aria-hidden />
                      </button>
                      {open ? (
                        <div
                          id={`badge-tip-${item.status}`}
                          role="tooltip"
                          className="absolute bottom-full left-0 z-30 mb-2 w-64 rounded-xl border border-border bg-popover p-3 text-xs text-popover-foreground shadow-xl"
                        >
                          <p className="font-semibold text-foreground">{item.title}</p>
                          <p className="mt-1 leading-relaxed text-muted-foreground">{item.detail}</p>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="hud-glow rounded-2xl border border-border bg-card p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                  <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-primary uppercase">
                    Example
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Illustrative layout — no real brochure specs
                  </span>
                </div>

                {/* Typing question bubble */}
                <div className="mt-4 flex justify-end">
                  <div className="max-w-md rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-xs font-medium text-primary-foreground sm:text-sm">
                    <span>{SAMPLE_QUESTION.slice(0, typedLen)}</span>
                    {!showAnswer ? (
                      <span aria-hidden className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-current align-middle" />
                    ) : null}
                  </div>
                </div>

                {/* Cited assistant response */}
                <div className="mt-4 rounded-2xl rounded-bl-sm border border-border bg-background/80 p-4 transition-opacity duration-300">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      DriveWise AI Consultant
                    </span>
                    <EvidenceBadge status="documented" />
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {SAMPLE_ANSWER}{' '}
                    <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                      [S1]
                    </span>
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground">
                      <FileText className="size-3.5 text-primary" aria-hidden />
                      Sample Brochure PDF • Cited Excerpt
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
