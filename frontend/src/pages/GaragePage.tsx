import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { deleteGarageVehicle, fetchGarageSummary } from '@/services/garage-api';
import { deleteRecommendation } from '@/services/recommendations-api';
import { deleteSavedComparison } from '@/services/vehicles-api';

type GarageTab = 'vehicles' | 'comparisons' | 'recommendations' | 'recent';

export function GaragePage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<GarageTab>('vehicles');
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'vehicle' | 'comparison' | 'recommendation';
    id: string;
    label: string;
  } | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['garage-summary'],
    queryFn: fetchGarageSummary,
  });

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.kind === 'vehicle') {
        await deleteGarageVehicle(confirmDelete.id);
      } else if (confirmDelete.kind === 'comparison') {
        await deleteSavedComparison(confirmDelete.id);
      } else {
        await deleteRecommendation(confirmDelete.id);
      }
      setConfirmDelete(null);
      await queryClient.invalidateQueries({ queryKey: ['garage-summary'] });
      toast.success('Removed from My Garage');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const data = summaryQuery.data;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">My Garage</h1>
          <p className="text-sm text-slate-600">
            Your saved Hyundai vehicles, comparisons, recommendations, and recently viewed models.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/vehicles"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Browse Vehicles
          </Link>
          <Link
            to="/finder"
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            Open Smart Car Finder
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ['vehicles', `Vehicles (${data?.savedVehicles.length ?? 0})`],
            ['comparisons', `Comparisons (${data?.savedComparisons.length ?? 0})`],
            ['recommendations', `Recommendations (${data?.recommendations.length ?? 0})`],
            ['recent', `Recently viewed (${data?.recentViews.length ?? 0})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === key
                ? 'bg-sky-600 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {summaryQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-xl bg-slate-200/70" />
          ))}
        </div>
      ) : null}

      {summaryQuery.isError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {summaryQuery.error instanceof Error ? summaryQuery.error.message : 'Unable to load garage'}
        </div>
      ) : null}

      {data && tab === 'vehicles' ? (
        data.savedVehicles.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No saved vehicles yet. Save a model from Vehicle Explorer or Smart Car Finder.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.savedVehicles.map((sv) => (
              <div key={sv.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 capitalize">
                    Hyundai {sv.vehicle_slug}
                  </h2>
                  {sv.variant_name ? (
                    <span className="mt-1 inline-block rounded bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                      Variant: {sv.variant_name}
                    </span>
                  ) : null}
                  {sv.note ? <p className="mt-2 text-xs text-slate-600">{sv.note}</p> : null}
                  <p className="mt-2 text-[11px] text-slate-400">
                    Saved {new Date(sv.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="mt-4 flex gap-2">
                  <Link
                    to={`/vehicles/${sv.vehicle_slug}`}
                    className="flex-1 rounded-md bg-sky-600 px-3 py-1.5 text-center text-xs font-medium text-white hover:bg-sky-500"
                  >
                    Open
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({
                        kind: 'vehicle',
                        id: sv.id,
                        label: `Hyundai ${sv.vehicle_slug}`,
                      })
                    }
                    className="rounded-md border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : null}

      {data && tab === 'comparisons' ? (
        data.savedComparisons.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No saved comparisons yet. Save one from Comparison Studio.
          </div>
        ) : (
          <div className="space-y-2">
            {data.savedComparisons.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {c.title || c.payload?.slugs?.join(' vs ')}
                  </p>
                  <p className="text-slate-500">
                    {c.payload?.slugs?.map((s) => s.toUpperCase()).join(' vs ')} ·{' '}
                    {new Date(c.created_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    to={`/compare?models=${encodeURIComponent((c.payload?.slugs ?? []).join(','))}`}
                    className="rounded-md border border-sky-300 bg-sky-50 px-3 py-1.5 font-medium text-sky-800 hover:bg-sky-100"
                  >
                    Open in Compare
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({
                        kind: 'comparison',
                        id: c.id,
                        label: c.title || 'Saved comparison',
                      })
                    }
                    className="rounded-md border border-rose-200 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : null}

      {data && tab === 'recommendations' ? (
        data.recommendations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No recommendations yet. Run the Smart Car Finder wizard to get started.
          </div>
        ) : (
          <div className="space-y-2">
            {data.recommendations.map((rec) => {
              const top = rec.payload?.ranking?.[0];
              return (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {top ? `#1 ${top.brand} ${top.model} (${top.matchPercent}%)` : 'No indexed winner'}
                    </p>
                    <p className="text-slate-500">
                      Candidates: {rec.payload?.candidates?.join(', ')} ·{' '}
                      {new Date(rec.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      to="/finder"
                      className="rounded-md border border-sky-300 bg-sky-50 px-3 py-1.5 font-medium text-sky-800 hover:bg-sky-100"
                    >
                      Open Finder
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'recommendation',
                          id: rec.id,
                          label: top ? `${top.brand} ${top.model} recommendation` : 'Recommendation',
                        })
                      }
                      className="rounded-md border border-rose-200 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : null}

      {data && tab === 'recent' ? (
        data.recentViews.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No recently viewed vehicles yet. Open any model in Vehicle Explorer.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.recentViews.map((rv) => (
              <Link
                key={rv.id}
                to={`/vehicles/${rv.vehicle_slug}`}
                className="rounded-xl border border-slate-200 bg-white p-4 text-xs transition hover:border-sky-300"
              >
                <p className="text-sm font-semibold text-slate-900 capitalize">
                  Hyundai {rv.vehicle_slug}
                </p>
                <p className="mt-1 text-slate-500">
                  Viewed {new Date(rv.viewed_at).toLocaleString()}
                </p>
              </Link>
            ))}
          </div>
        )
      ) : null}

      {confirmDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-sm font-semibold text-slate-900">Remove item?</h2>
            <p className="mt-1 text-xs text-slate-600">
              Delete <strong>{confirmDelete.label}</strong> from My Garage?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded bg-rose-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
