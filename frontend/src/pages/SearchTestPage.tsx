import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Embedding Search Test
            </h1>
            <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-slate-700 uppercase">
              Developer / Verification Tool
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Verify pgvector and hybrid chunk retrieval against your own uploaded brochures. This is a
            diagnostic tool, not the AI Consultant chat.
          </p>
        </div>
        <Link
          to="/documents"
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to Brochure Library
        </Link>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-sm sm:col-span-2 lg:col-span-4">
            <span className="font-medium text-slate-700">Search query (3–300 characters)</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Creta SX(O) panoramic sunroof and ADAS features"
              maxLength={300}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="space-y-1 text-sm">
            <span className="block font-medium text-slate-700">Retrieval mode</span>
            <div className="inline-flex rounded-md border border-slate-300 p-0.5">
              {(['vector', 'hybrid'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setMode(option)}
                  className={`rounded px-3 py-1 text-xs font-medium capitalize ${
                    mode === option
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <label className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">Top-K results</span>
            <select
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              {[1, 2, 3, 5, 8, 10].map((k) => (
                <option key={k} value={k}>
                  Top {k}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">Vehicle model (optional)</span>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value as '' | VehicleModel)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              {MODEL_OPTIONS.map((item) => (
                <option key={item.label} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {loading ? 'Searching…' : 'Run search test'}
            </button>
          </div>
        </div>
      </form>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div data-testid="search-test-loading" className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-24 animate-pulse rounded-xl bg-slate-200/70" />
          ))}
        </div>
      ) : null}

      {!loading && data ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            <span>
              Matches: <strong className="text-slate-900">{data.totalMatches}</strong> · Mode:{' '}
              <strong className="text-slate-900 uppercase">{data.mode}</strong>
            </span>
            <span>
              Model: <strong className="text-slate-900">{data.embeddingModel}</strong> · Latency:{' '}
              <strong className="text-slate-900">{data.latencyMs} ms</strong>
            </span>
          </div>

          {data.results.length === 0 ? (
            <div
              data-testid="search-test-empty"
              className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600"
            >
              No matching chunks met the similarity threshold for your documents. Try a broader
              query or switch to <strong>hybrid</strong> mode.
            </div>
          ) : (
            <ul className="space-y-3">
              {data.results.map((item, index) => {
                const pct = Math.min(100, Math.max(0, Math.round(item.similarity * 100)));
                return (
                  <li
                    key={`${item.documentId}-${item.pageStart ?? 0}-${index}`}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-medium text-slate-900">{item.documentName}</h2>
                        <p className="mt-0.5 text-xs text-slate-500 capitalize">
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
                        <div className="flex items-center justify-between text-xs text-slate-600">
                          <span>Similarity</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {(item.similarity * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${similarityBarClass(item.similarity)}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 rounded-lg bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800">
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
