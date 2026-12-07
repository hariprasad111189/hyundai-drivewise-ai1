import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ApiError } from '@/services/api';
import { fetchHealth } from '@/services/health';

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${hrs}h ${mins}m ${secs}s`;
}

export function StatusPage() {
  useDocumentTitle('API Status');
  const { data, error, isLoading, isFetching, refetch, isError } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    retry: 1,
  });

  return (
    <div className="min-h-svh bg-[#020617] px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="text-sm text-sky-300 hover:text-sky-200">
          ← Back to landing
        </Link>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight">API status</h1>
        <p className="mt-2 text-slate-400">Live health check against the DriveWise backend.</p>

        <div className="mt-8 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
          {isLoading && <p className="text-slate-300">Checking health endpoint…</p>}

          {isError && (
            <div className="space-y-4">
              <p className="font-medium text-rose-300">Unable to reach the API</p>
              <p className="text-sm text-slate-400">
                {error instanceof ApiError
                  ? `${error.code}: ${error.message}`
                  : 'Unexpected error while fetching /api/health'}
              </p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="rounded-md bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
              >
                Retry
              </button>
            </div>
          )}

          {data && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-3 py-1 text-sm font-medium text-emerald-300">
                  {data.status}
                </span>
                {isFetching && <span className="text-xs text-slate-500">Refreshing…</span>}
              </div>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-xs tracking-wide text-slate-500 uppercase">Service</dt>
                  <dd className="mt-1 text-slate-100">{data.service}</dd>
                </div>
                <div>
                  <dt className="text-xs tracking-wide text-slate-500 uppercase">Environment</dt>
                  <dd className="mt-1 text-slate-100">{data.environment}</dd>
                </div>
                <div>
                  <dt className="text-xs tracking-wide text-slate-500 uppercase">Version</dt>
                  <dd className="mt-1 text-slate-100">{data.version}</dd>
                </div>
                <div>
                  <dt className="text-xs tracking-wide text-slate-500 uppercase">Uptime</dt>
                  <dd className="mt-1 text-slate-100">{formatUptime(data.uptimeSeconds)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs tracking-wide text-slate-500 uppercase">Timestamp</dt>
                  <dd className="mt-1 text-slate-100">{new Date(data.timestamp).toLocaleString()}</dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => void refetch()}
                className="rounded-md border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:border-slate-400"
              >
                Refresh
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
