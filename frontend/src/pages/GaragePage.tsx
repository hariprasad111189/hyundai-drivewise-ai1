import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PageHeader } from '@/components/ui/PageHeader';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { deleteGarageVehicle, fetchGarageSummary } from '@/services/garage-api';
import { deleteRecommendation } from '@/services/recommendations-api';
import { deleteSavedComparison } from '@/services/vehicles-api';

type GarageTab = 'vehicles' | 'comparisons' | 'recommendations' | 'recent';

export function GaragePage() {
  useDocumentTitle('My Garage');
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
      <PageHeader
        title="My Garage"
        description="Your saved Hyundai vehicles, comparisons, recommendations, and recently viewed models."
        actions={
          <>
            <Link
              to="/vehicles"
              className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted"
            >
              Browse Vehicles
            </Link>
            <Link
              to="/finder"
              className="inline-flex min-h-10 items-center rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              Open Smart Car Finder
            </Link>
          </>
        }
      />

      <div role="tablist" aria-label="Garage sections" className="flex flex-wrap gap-2 border-b border-border pb-3">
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
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-10 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === key
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-card text-foreground hover:bg-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {summaryQuery.isLoading ? (
        <LoadingSkeleton variant="cards" count={3} label="Loading garage items" />
      ) : null}

      {summaryQuery.isError ? (
        <ErrorState
          title="Unable to load garage"
          message={summaryQuery.error instanceof Error ? summaryQuery.error.message : 'Unable to load garage'}
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : null}

      {data && tab === 'vehicles' ? (
        data.savedVehicles.length === 0 ? (
          <EmptyState
            title="No saved vehicles yet"
            description="Save a model from Vehicle Explorer or Smart Car Finder."
            actionLabel="Browse Vehicles"
            actionTo="/vehicles"
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.savedVehicles.map((sv) => (
              <div
                key={sv.id}
                className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xs"
              >
                <div>
                  <h2 className="font-heading text-base font-semibold text-foreground capitalize">
                    Hyundai {sv.vehicle_slug}
                  </h2>
                  {sv.variant_name ? (
                    <span className="mt-1 inline-block rounded bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                      Variant: {sv.variant_name}
                    </span>
                  ) : null}
                  {sv.note ? <p className="mt-2 text-xs text-muted-foreground">{sv.note}</p> : null}
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Saved {new Date(sv.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="mt-4 flex gap-2">
                  <Link
                    to={`/vehicles/${sv.vehicle_slug}`}
                    className="inline-flex min-h-10 flex-1 items-center justify-center rounded-md bg-primary px-3 py-1.5 text-center text-xs font-semibold text-primary-foreground hover:opacity-90"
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
                    className="min-h-10 rounded-md border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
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
          <EmptyState
            title="No saved comparisons yet"
            description="Save one from Comparison Studio to revisit it quickly."
            actionLabel="Open Comparison Studio"
            actionTo="/compare"
          />
        ) : (
          <div className="space-y-2">
            {data.savedComparisons.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 text-xs"
              >
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {c.title || c.payload?.slugs?.join(' vs ')}
                  </p>
                  <p className="text-muted-foreground">
                    {c.payload?.slugs?.map((s) => s.toUpperCase()).join(' vs ')} ·{' '}
                    {new Date(c.created_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    to={`/compare?models=${encodeURIComponent((c.payload?.slugs ?? []).join(','))}`}
                    className="inline-flex min-h-9 items-center rounded-md border border-sky-300 bg-accent px-3 py-1.5 font-semibold text-accent-foreground hover:opacity-90"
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
                    className="min-h-9 rounded-md border border-rose-300 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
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
          <EmptyState
            title="No recommendations yet"
            description="Run the Smart Car Finder wizard to score Hyundai models for your needs."
            actionLabel="Open Smart Car Finder"
            actionTo="/finder"
          />
        ) : (
          <div className="space-y-2">
            {data.recommendations.map((rec) => {
              const top = rec.payload?.ranking?.[0];
              return (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 text-xs"
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {top ? `#1 ${top.brand} ${top.model} (${top.matchPercent}%)` : 'No indexed winner'}
                    </p>
                    <p className="text-muted-foreground">
                      Candidates: {rec.payload?.candidates?.join(', ')} ·{' '}
                      {new Date(rec.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      to="/finder"
                      className="inline-flex min-h-9 items-center rounded-md border border-sky-300 bg-accent px-3 py-1.5 font-semibold text-accent-foreground hover:opacity-90"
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
                      className="min-h-9 rounded-md border border-rose-300 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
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
          <EmptyState
            title="No recently viewed vehicles yet"
            description="Open any model in Vehicle Explorer to track it here."
            actionLabel="Open Vehicle Explorer"
            actionTo="/vehicles"
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.recentViews.map((rv) => (
              <Link
                key={rv.id}
                to={`/vehicles/${rv.vehicle_slug}`}
                className="rounded-xl border border-border bg-card p-4 text-xs transition-colors hover:border-primary/50"
              >
                <p className="text-sm font-semibold text-foreground capitalize">
                  Hyundai {rv.vehicle_slug}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Viewed {new Date(rv.viewed_at).toLocaleString()}
                </p>
              </Link>
            ))}
          </div>
        )
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Remove item?"
        description={confirmDelete ? `Delete "${confirmDelete.label}" from My Garage?` : ''}
        confirmLabel="Delete"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
