import { useQuery } from '@tanstack/react-query';
import { Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTheme } from '@/features/theme/ThemeProvider';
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
  const { theme, toggleTheme } = useTheme();
  const { data, error, isLoading, isFetching, refetch, isError } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    retry: 1,
  });

  return (
    <div className="cockpit-grid min-h-svh bg-background px-6 py-10 text-foreground">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between">
          <Link to="/" className="text-sm font-medium text-primary hover:underline">
            ← Back to landing
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
          >
            {theme === 'dark' ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
          </button>
        </div>

        <h1 className="mt-6 font-heading text-3xl font-bold tracking-tight text-foreground">
          API status
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Live health check against the DriveWise backend.
        </p>

        <div className="hud-glow mt-8 rounded-2xl border border-border bg-card p-6">
          {isLoading ? <p className="text-muted-foreground">Checking health endpoint…</p> : null}

          {isError ? (
            <div className="space-y-4">
              <p className="font-medium text-rose-600 dark:text-rose-400">Unable to reach the API</p>
              <p className="text-sm text-muted-foreground">
                {error instanceof ApiError
                  ? `${error.code}: ${error.message}`
                  : 'Unexpected error while fetching /api/health'}
              </p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="min-h-10 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                Retry
              </button>
            </div>
          ) : null}

          {data ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-3 py-1 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                  {data.status}
                </span>
                {isFetching ? <span className="text-xs text-muted-foreground">Refreshing…</span> : null}
              </div>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-xs tracking-wide text-muted-foreground uppercase">Service</dt>
                  <dd className="mt-1 font-medium text-foreground">{data.service}</dd>
                </div>
                <div>
                  <dt className="text-xs tracking-wide text-muted-foreground uppercase">Environment</dt>
                  <dd className="mt-1 font-medium text-foreground">{data.environment}</dd>
                </div>
                <div>
                  <dt className="text-xs tracking-wide text-muted-foreground uppercase">Version</dt>
                  <dd className="mt-1 font-medium text-foreground">{data.version}</dd>
                </div>
                <div>
                  <dt className="text-xs tracking-wide text-muted-foreground uppercase">Uptime</dt>
                  <dd className="mt-1 font-medium text-foreground">{formatUptime(data.uptimeSeconds)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs tracking-wide text-muted-foreground uppercase">Timestamp</dt>
                  <dd className="mt-1 font-medium text-foreground">{new Date(data.timestamp).toLocaleString()}</dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => void refetch()}
                className="min-h-10 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                Refresh
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
