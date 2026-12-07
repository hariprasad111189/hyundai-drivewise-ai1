import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AnimatedGauge, FadeIn } from '@/components/motion';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { EvidenceBadge } from '@/features/chatbot/EvidenceBadge';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import {
  fetchTestLabCases,
  fetchTestLabRun,
  listTestLabRuns,
  runTestLabSuiteApi,
  type TestLabRunRow,
} from '@/services/testlab-api';

const STATUS_STYLES: Record<'pass' | 'fail' | 'skipped', string> = {
  pass: 'bg-emerald-100 text-emerald-800',
  fail: 'bg-rose-100 text-rose-800',
  skipped: 'bg-amber-100 text-amber-900',
};

export function TestLabPage() {
  useDocumentTitle('Evidence Test Lab');
  const queryClient = useQueryClient();
  const [runningLabel, setRunningLabel] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<TestLabRunRow | null>(null);
  const [customQuestion, setCustomQuestion] = useState('');
  const [customExpectRefusal, setCustomExpectRefusal] = useState(true);

  const casesQuery = useQuery({
    queryKey: ['test-lab-cases'],
    queryFn: fetchTestLabCases,
  });

  const runsQuery = useQuery({
    queryKey: ['test-lab-runs'],
    queryFn: () => listTestLabRuns(1, 20),
  });

  const executeRun = async (
    label: string,
    body: { caseIds?: string[]; custom?: { question: string; expectRefusal: boolean } },
  ) => {
    setRunningLabel(label);
    setRunError(null);
    try {
      const res = await runTestLabSuiteApi(body);
      setActiveRun(res.item);
      await queryClient.invalidateQueries({ queryKey: ['test-lab-runs'] });
      toast.success(
        `Run finished: ${res.item.passed}/${res.item.total} passed (${res.item.skipped} skipped)`,
      );
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Test Lab run failed');
    } finally {
      setRunningLabel(null);
    }
  };

  const handleCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = customQuestion.trim();
    if (q.length < 3) return;
    void executeRun('Running custom question through real RAG pipeline...', {
      custom: { question: q, expectRefusal: customExpectRefusal },
    });
  };

  const handleOpenRun = async (id: string) => {
    try {
      const res = await fetchTestLabRun(id);
      setActiveRun(res.item);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load run');
    }
  };

  const cases = casesQuery.data?.items ?? [];
  const runs = runsQuery.data?.items ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Evidence & Hallucination Test Lab"
        description="Runs unsupported questions through the real RAG pipeline and verifies the system refuses instead of guessing."
        actions={
          <button
            type="button"
            disabled={Boolean(runningLabel) || cases.length === 0}
            onClick={() =>
              void executeRun(`Running all ${cases.length} cases sequentially...`, {})
            }
            className="min-h-10 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {runningLabel ? 'Running…' : `Run all (${cases.length})`}
          </button>
        }
      />

      {runningLabel ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-sky-200 bg-accent/60 px-4 py-3 text-xs font-medium text-accent-foreground"
        >
          {runningLabel}
        </div>
      ) : null}

      {runError ? <ErrorState title="Test Lab run failed" message={runError} /> : null}

      {/* Scoreboard & Results */}
      {activeRun ? (
        <FadeIn className="space-y-4 rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-(--shadow-card)">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="flex items-center gap-4">
              <AnimatedGauge
                value={activeRun.passed}
                max={Math.max(activeRun.total, 1)}
                label="Pass Rate"
                valueLabel={`${activeRun.passed}/${activeRun.total}`}
                tone={activeRun.failed > 0 ? 'amber' : 'emerald'}
                size={68}
                strokeWidth={6}
              />
              <div>
                <h2 className="text-base font-semibold text-foreground">Run Scoreboard</h2>
                <p className="text-xs text-muted-foreground">
                  Completed {activeRun.finished_at ? new Date(activeRun.finished_at).toLocaleString() : '—'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-lg bg-muted px-3 py-1.5 text-foreground">
                Score: {activeRun.passed}/{activeRun.total} passed
              </span>
              <span className="rounded-lg bg-emerald-100 px-3 py-1.5 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                Passed: {activeRun.passed}
              </span>
              <span className="rounded-lg bg-rose-100 px-3 py-1.5 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200">
                Failed: {activeRun.failed}
              </span>
              <span className="rounded-lg bg-amber-100 px-3 py-1.5 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                Skipped: {activeRun.skipped}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {activeRun.results.map((res) => (
              <div
                key={res.caseId}
                data-testid={`testlab-result-${res.caseId}`}
                className="rounded-xl border border-border bg-background/50 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_STYLES[res.status]}`}
                    >
                      {res.status}
                    </span>
                    <span className="font-semibold text-foreground">{res.title}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {res.category}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {res.evidenceStatus ? <EvidenceBadge status={res.evidenceStatus} /> : null}
                    <span className="text-[11px] text-muted-foreground">
                      Citations checked: {res.citationsChecked} · {res.latencyMs} ms
                    </span>
                  </div>
                </div>

                <p className="mt-2 font-medium text-foreground">Prompt: “{res.question}”</p>
                {res.answerPreview ? (
                  <p className="mt-1 rounded bg-muted/60 p-2 text-foreground">{res.answerPreview}</p>
                ) : null}

                <ul className="mt-2 list-disc pl-4 text-muted-foreground">
                  {res.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>

                {res.traceSummary ? (
                  <details className="mt-2 rounded border border-border bg-muted/40 p-2">
                    <summary className="cursor-pointer font-medium text-foreground">
                      Retrieval trace ({res.traceSummary.retrievedCount} chunks · top similarity{' '}
                      {(res.traceSummary.bestSimilarity * 100).toFixed(0)}%)
                    </summary>
                    <pre className="mt-1 overflow-x-auto text-[11px] text-muted-foreground">
                      {JSON.stringify(res.traceSummary, null, 2)}
                    </pre>
                  </details>
                ) : null}
              </div>
            ))}
          </div>
        </FadeIn>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Case List */}
        <div className="space-y-3 rounded-xl border border-border bg-card p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-foreground">Built-in Adversarial &amp; Control Cases</h2>
          <div className="space-y-2">
            {cases.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background/50 p-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">{c.title}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {c.category}
                    </span>
                  </div>
                  <p className="mt-0.5 text-muted-foreground">{c.question}</p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(runningLabel)}
                  onClick={() =>
                    void executeRun(`Running single case: ${c.title}...`, { caseIds: [c.id] })
                  }
                  className="min-h-9 rounded-md border border-sky-300 bg-accent px-3 py-1.5 font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-40"
                >
                  Run single
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Custom Question + Run History */}
        <div className="space-y-5">
          <form
            onSubmit={handleCustomSubmit}
            className="space-y-3 rounded-xl border border-border bg-card p-5 text-xs"
          >
            <h2 className="text-sm font-semibold text-foreground">Custom Probe Question</h2>
            <textarea
              rows={3}
              aria-label="Custom probe question"
              value={customQuestion}
              onChange={(e) => setCustomQuestion(e.target.value)}
              placeholder="Ask an unsupported or grounded question to test..."
              className="w-full rounded-lg border border-input bg-background p-2.5 text-xs text-foreground"
            />
            <label className="flex items-center gap-2 text-foreground">
              <input
                type="checkbox"
                checked={customExpectRefusal}
                onChange={(e) => setCustomExpectRefusal(e.target.checked)}
                className="accent-primary"
              />
              <span>Should refuse (expect not_found / no invented values)</span>
            </label>
            <button
              type="submit"
              disabled={Boolean(runningLabel) || customQuestion.trim().length < 3}
              className="min-h-10 w-full rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40"
            >
              Run custom test
            </button>
          </form>

          <div className="space-y-2 rounded-xl border border-border bg-card p-5 text-xs">
            <h2 className="text-sm font-semibold text-foreground">Past Runs ({runs.length})</h2>
            {runs.length === 0 ? (
              <p className="text-muted-foreground">No Test Lab runs recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {runs.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => void handleOpenRun(r.id)}
                    className="flex min-h-10 w-full items-center justify-between rounded-lg border border-border bg-background/50 px-3 py-2 text-left hover:bg-muted"
                  >
                    <div>
                      <p className="font-semibold text-foreground">
                        {r.passed}/{r.total} passed
                        {r.skipped > 0 ? ` (${r.skipped} skipped)` : ''}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {new Date(r.created_at).toLocaleString()}
                      </p>
                    </div>
                    <span className="font-semibold text-primary">View</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
