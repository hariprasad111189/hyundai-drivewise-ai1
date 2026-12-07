import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { EvidenceBadge } from '@/features/chatbot/EvidenceBadge';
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Evidence &amp; Hallucination Test Lab
          </h1>
          <p className="text-sm text-slate-600">
            Runs unsupported questions through the real RAG pipeline and verifies the system refuses
            instead of guessing.
          </p>
        </div>

        <button
          type="button"
          disabled={Boolean(runningLabel) || cases.length === 0}
          onClick={() =>
            void executeRun(`Running all ${cases.length} cases sequentially...`, {})
          }
          className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
        >
          {runningLabel ? 'Running…' : `Run all (${cases.length})`}
        </button>
      </div>

      {runningLabel ? (
        <div
          role="status"
          className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-medium text-sky-900"
        >
          {runningLabel}
        </div>
      ) : null}

      {runError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {runError}
        </div>
      ) : null}

      {/* Scoreboard & Results */}
      {activeRun ? (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Run Scoreboard</h2>
              <p className="text-xs text-slate-500">
                Completed {activeRun.finished_at ? new Date(activeRun.finished_at).toLocaleString() : '—'}
              </p>
            </div>
            <div className="flex flex-wrap gap-3 text-xs font-semibold">
              <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-slate-900">
                Score: {activeRun.passed}/{activeRun.total} passed
              </span>
              <span className="rounded-lg bg-emerald-100 px-3 py-1.5 text-emerald-800">
                Passed: {activeRun.passed}
              </span>
              <span className="rounded-lg bg-rose-100 px-3 py-1.5 text-rose-800">
                Failed: {activeRun.failed}
              </span>
              <span className="rounded-lg bg-amber-100 px-3 py-1.5 text-amber-900">
                Skipped: {activeRun.skipped}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {activeRun.results.map((res) => (
              <div
                key={res.caseId}
                data-testid={`testlab-result-${res.caseId}`}
                className="rounded-xl border border-slate-200 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_STYLES[res.status]}`}
                    >
                      {res.status}
                    </span>
                    <span className="font-semibold text-slate-900">{res.title}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                      {res.category}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {res.evidenceStatus ? <EvidenceBadge status={res.evidenceStatus} /> : null}
                    <span className="text-[11px] text-slate-500">
                      Citations checked: {res.citationsChecked} · {res.latencyMs} ms
                    </span>
                  </div>
                </div>

                <p className="mt-2 font-medium text-slate-700">Prompt: “{res.question}”</p>
                {res.answerPreview ? (
                  <p className="mt-1 rounded bg-slate-50 p-2 text-slate-700">{res.answerPreview}</p>
                ) : null}

                <ul className="mt-2 list-disc pl-4 text-slate-600">
                  {res.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>

                {res.traceSummary ? (
                  <details className="mt-2 rounded border border-slate-200 bg-slate-50 p-2">
                    <summary className="cursor-pointer font-medium text-slate-700">
                      Retrieval trace ({res.traceSummary.retrievedCount} chunks · top similarity{' '}
                      {(res.traceSummary.bestSimilarity * 100).toFixed(0)}%)
                    </summary>
                    <pre className="mt-1 overflow-x-auto text-[11px] text-slate-600">
                      {JSON.stringify(res.traceSummary, null, 2)}
                    </pre>
                  </details>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Case List */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900">Built-in Adversarial &amp; Control Cases</h2>
          <div className="space-y-2">
            {cases.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{c.title}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                      {c.category}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-600">{c.question}</p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(runningLabel)}
                  onClick={() =>
                    void executeRun(`Running single case: ${c.title}...`, { caseIds: [c.id] })
                  }
                  className="rounded-md border border-sky-300 bg-sky-50 px-3 py-1.5 font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-40"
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
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs"
          >
            <h2 className="text-sm font-semibold text-slate-900">Custom Probe Question</h2>
            <textarea
              rows={3}
              value={customQuestion}
              onChange={(e) => setCustomQuestion(e.target.value)}
              placeholder="Ask an unsupported or grounded question to test..."
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
            />
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={customExpectRefusal}
                onChange={(e) => setCustomExpectRefusal(e.target.checked)}
                className="accent-sky-600"
              />
              <span>Should refuse (expect not_found / no invented values)</span>
            </label>
            <button
              type="submit"
              disabled={Boolean(runningLabel) || customQuestion.trim().length < 3}
              className="w-full rounded-lg bg-slate-900 px-3 py-2 font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              Run custom test
            </button>
          </form>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-5 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">Past Runs ({runs.length})</h2>
            {runs.length === 0 ? (
              <p className="text-slate-500">No Test Lab runs recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {runs.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => void handleOpenRun(r.id)}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {r.passed}/{r.total} passed
                        {r.skipped > 0 ? ` (${r.skipped} skipped)` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(r.created_at).toLocaleString()}
                      </p>
                    </div>
                    <span className="text-sky-700">View</span>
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
