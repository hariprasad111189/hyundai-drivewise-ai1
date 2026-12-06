import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { formatBytes } from '@/features/documents/statusStyles';
import { fetchDocumentStats } from '@/services/documents-api';

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p>
    </div>
  );
}

export function DashboardPage() {
  const statsQuery = useQuery({
    queryKey: ['document-stats'],
    queryFn: fetchDocumentStats,
  });

  const stats = statsQuery.data;
  const pending = stats?.by_status.pending ?? 0;
  const completed = stats?.by_status.completed ?? 0;
  const failed = stats?.by_status.failed ?? 0;
  const processing =
    (stats?.by_status.processing ?? 0) +
    (stats?.by_status.extracting ?? 0) +
    (stats?.by_status.generating_embeddings ?? 0) +
    (stats?.by_status.indexing ?? 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
          <p className="text-slate-600">Your brochure library at a glance.</p>
        </div>
        <Link
          to="/documents"
          className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
        >
          Open Brochure Library
        </Link>
      </div>

      {statsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-xl bg-slate-200/70" />
          ))}
        </div>
      ) : null}

      {statsQuery.isError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700" role="alert">
          <p>
            {statsQuery.error instanceof Error
              ? statsQuery.error.message
              : 'Unable to load document stats'}
          </p>
          <button
            type="button"
            className="mt-3 rounded-md border border-rose-300 px-3 py-1.5"
            onClick={() => void statsQuery.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {stats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total documents" value={String(stats.total)} />
          <StatCard label="Pending / processing" value={String(pending + processing)} />
          <StatCard label="Completed" value={String(completed)} />
          <StatCard label="Failed" value={String(failed)} />
          <StatCard
            label="Storage used"
            value={formatBytes(stats.total_storage_bytes)}
          />
        </div>
      ) : null}
    </div>
  );
}
