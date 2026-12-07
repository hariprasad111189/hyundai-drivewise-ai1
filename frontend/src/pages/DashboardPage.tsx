import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { formatBytes } from '@/features/documents/statusStyles';
import { fetchAnalyticsDashboard } from '@/services/analytics-api';
import { fetchGarageSummary } from '@/services/garage-api';

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p>
      {sub ? <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p> : null}
    </div>
  );
}

export function DashboardPage() {
  const dashQuery = useQuery({
    queryKey: ['analytics-dashboard'],
    queryFn: fetchAnalyticsDashboard,
  });

  const garageQuery = useQuery({
    queryKey: ['garage-summary'],
    queryFn: fetchGarageSummary,
  });

  const dash = dashQuery.data;
  const garage = garageQuery.data;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-600">
            Real-time overview of your brochure library, AI conversations, comparisons, and garage.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/finder"
            className="rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100"
          >
            Smart Car Finder
          </Link>
          <Link
            to="/chat"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Ask AI Consultant
          </Link>
          <Link
            to="/documents"
            className="rounded-md bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500"
          >
            Brochure Library
          </Link>
        </div>
      </div>

      {dashQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-xl bg-slate-200/70" />
          ))}
        </div>
      ) : null}

      {dashQuery.isError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700" role="alert">
          <p>
            {dashQuery.error instanceof Error
              ? dashQuery.error.message
              : 'Unable to load dashboard stats'}
          </p>
          <button
            type="button"
            className="mt-3 rounded-md border border-rose-300 px-3 py-1.5 text-xs"
            onClick={() => void dashQuery.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {dash ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Brochures"
              value={String(dash.totals.documents)}
              sub={`${dash.totals.completed} completed · ${dash.totals.failed} failed`}
            />
            <StatCard
              label="Pages & Chunks"
              value={`${dash.extractedPages} / ${dash.indexedChunks}`}
              sub={`${dash.embeddedChunks} embedded`}
            />
            <StatCard
              label="Saved Comparisons"
              value={String(dash.savedComparisonsCount)}
              sub={formatBytes(dash.storageBytes)}
            />
            <StatCard
              label="AI Requests (7d)"
              value={String(dash.aiRequestsLast7Days)}
              sub={dash.embeddingModels.join(', ') || 'No embeddings yet'}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Recent uploads */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Recent Uploads</h2>
                <Link to="/documents" className="text-xs font-medium text-sky-700 hover:underline">
                  View all
                </Link>
              </div>
              {dash.recentUploads.length === 0 ? (
                <p className="text-xs text-slate-500">No documents uploaded yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {dash.recentUploads.map((d) => (
                    <li key={d.id} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-medium text-slate-900">{d.displayName}</p>
                        <p className="text-[11px] text-slate-500 capitalize">
                          {d.vehicleModel ?? 'unassigned'} · {d.pageCount} pages · {d.chunkCount} chunks
                        </p>
                      </div>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                        {d.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Recent conversations */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Recent Conversations</h2>
                <Link to="/history" className="text-xs font-medium text-sky-700 hover:underline">
                  View history
                </Link>
              </div>
              {dash.recentConversations.length === 0 ? (
                <p className="text-xs text-slate-500">No conversations yet. Ask AI Consultant a question.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {dash.recentConversations.map((c) => (
                    <li key={c.id} className="py-2">
                      <Link
                        to={`/chat/${c.id}`}
                        className="block truncate font-medium text-slate-900 hover:text-sky-700"
                      >
                        {c.title}
                      </Link>
                      <p className="text-[11px] text-slate-500">
                        Updated {new Date(c.updated_at).toLocaleString()}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Saved comparisons */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Saved Comparisons</h2>
                <Link to="/compare" className="text-xs font-medium text-sky-700 hover:underline">
                  Comparison Studio
                </Link>
              </div>
              {(garage?.savedComparisons ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">No saved comparisons yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {(garage?.savedComparisons ?? []).slice(0, 5).map((sc) => (
                    <li key={sc.id} className="flex items-center justify-between py-2">
                      <span className="font-medium text-slate-900">
                        {sc.title || sc.payload?.slugs?.join(' vs ')}
                      </span>
                      <Link
                        to={`/compare?models=${encodeURIComponent((sc.payload?.slugs ?? []).join(','))}`}
                        className="text-sky-700 hover:underline"
                      >
                        Open
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Recently viewed */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Recently Viewed Vehicles</h2>
                <Link to="/garage" className="text-xs font-medium text-sky-700 hover:underline">
                  My Garage
                </Link>
              </div>
              {(garage?.recentViews ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">No recently viewed models yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(garage?.recentViews ?? []).slice(0, 6).map((rv) => (
                    <Link
                      key={rv.id}
                      to={`/vehicles/${rv.vehicle_slug}`}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 capitalize hover:border-sky-300"
                    >
                      Hyundai {rv.vehicle_slug}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
