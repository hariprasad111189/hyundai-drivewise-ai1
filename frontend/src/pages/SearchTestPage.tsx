import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/select';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ApiError } from '@/services/api';
import {
  runSearchTest,
  type SearchTestMode,
  type SearchTestResponse,
  type VehicleModel,
} from '@/services/documents-api';

const MODEL_OPTIONS: { value: '' | VehicleModel; label: string }[] = [
  { value: '', label: 'All models' },
  { value: 'alcazar', label: 'Alcazar' },
  { value: 'creta', label: 'Creta' },
  { value: 'i20', label: 'i20' },
  { value: 'aura', label: 'Aura' },
];

function similarityBarClass(score: number): string {
  if (score >= 0.8) return 'bg-emerald-500';
  if (score >= 0.7) return 'bg-sky-500';
  return 'bg-amber-500';
}

export function SearchTestPage() {
  useDocumentTitle('Search Test');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<SearchTestMode>('vector');
  const [topK, setTopK] = useState(5);
  const [model, setModel] = useState<'' | VehicleModel>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SearchTestResponse | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setError('Enter at least 3 characters to run a retrieval check.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await runSearchTest({
        query: trimmed,
        topK,
        mode,
        model: model || undefined,
      });
      setData(response);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Search test failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Brochure Library', to: '/documents' },
          { label: 'Search Test' },
        ]}
        title="Embedding Search Test"
        badge={
          <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            Developer / Verification Tool
          </span>
        }
        description="Verify pgvector and hybrid chunk retrieval against your own uploaded brochures. This is a diagnostic tool, not the AI Consultant chat."
        actions={
          <Link
            to="/documents"
            className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted"
          >
            Back to Brochure Library
          </Link>
        }
      />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-(--shadow-card)"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-sm sm:col-span-2 lg:col-span-4">
            <span className="block font-medium text-foreground">Search query (3–300 characters)</span>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Creta SX(O) panoramic sunroof and ADAS features"
              maxLength={300}
            />
          </label>

          <div className="space-y-1 text-sm">
            <span className="block font-medium text-foreground">Retrieval mode</span>
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
              {(['vector', 'hybrid'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setMode(option)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    mode === option
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <label className="space-y-1 text-sm">
            <span className="block font-medium text-foreground">Top-K results</span>
            <Select
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
            >
              {[1, 2, 3, 5, 8, 10].map((k) => (
                <option key={k} value={k}>
                  Top {k}
                </option>
              ))}
            </Select>
          </label>

          <label className="space-y-1 text-sm">
            <span className="block font-medium text-foreground">Vehicle model (optional)</span>
            <Select
              value={model}
              onChange={(e) => setModel(e.target.value as '' | VehicleModel)}
            >
              {MODEL_OPTIONS.map((item) => (
                <option key={item.label} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="min-h-10 w-full rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {loading ? 'Searching…' : 'Run search test'}
            </button>
          </div>
        </div>
      </form>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-200"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div data-testid="search-test-loading" className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-24 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : null}

      {!loading && data ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs text-muted-foreground">
            <span>
              Matches: <strong className="text-foreground">{data.totalMatches}</strong> · Mode:{' '}
              <strong className="text-foreground uppercase">{data.mode}</strong>
            </span>
            <span>
              Model: <strong className="text-foreground">{data.embeddingModel}</strong> · Latency:{' '}
              <strong className="text-foreground">{data.latencyMs} ms</strong>
            </span>
          </div>

          {data.results.length === 0 ? (
            <div
              data-testid="search-test-empty"
              className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground"
            >
              No matching chunks met the similarity threshold for your documents. Try a broader
              query or switch to <strong className="text-foreground">hybrid</strong> mode.
            </div>
          ) : (
            <ul className="space-y-3">
              {data.results.map((item, index) => {
                const pct = Math.min(100, Math.max(0, Math.round(item.similarity * 100)));
                return (
                  <li
                    key={`${item.documentId}-${item.pageStart ?? 0}-${index}`}
                    className="rounded-2xl border border-border bg-card p-4 shadow-(--shadow-card)"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-medium text-foreground">{item.documentName}</h2>
                        <p className="mt-0.5 text-xs text-muted-foreground capitalize">
                          {item.vehicleModel ?? 'Unspecified model'}
                          {item.modelYear ? ` · ${item.modelYear}` : ''}
                          {item.pageStart != null
                            ? ` · page ${item.pageStart}${
                                item.pageEnd && item.pageEnd !== item.pageStart
                                  ? `–${item.pageEnd}`
                                  : ''
                              }`
                            : ''}
                        </p>
                      </div>
                      <div className="w-44 text-right">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>Similarity</span>
                          <span className="font-mono font-semibold text-foreground">
                            {(item.similarity * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full rounded-full ${similarityBarClass(item.similarity)}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 rounded-lg border border-border bg-background p-3 font-mono text-xs leading-relaxed text-foreground">
                      {item.contentPreview}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
