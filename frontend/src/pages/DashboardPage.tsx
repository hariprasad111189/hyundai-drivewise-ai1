import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Circle,
  Compass,
  FileText,
  GitCompareArrows,
  MessageSquareText,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AnimatedGauge, CountUp, Stagger, StaggerItem } from '@/components/motion';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionCard } from '@/components/ui/SectionCard';
import { StatCard } from '@/components/ui/StatCard';
import { useAuth } from '@/features/authentication/AuthProvider';
import { formatBytes } from '@/features/documents/statusStyles';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { fetchAnalyticsDashboard } from '@/services/analytics-api';
import { fetchGarageSummary } from '@/services/garage-api';

export function DashboardPage() {
  useDocumentTitle('Dashboard');
  const { profile } = useAuth();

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
  const displayName = profile?.full_name?.trim().split(' ')[0];

  const checklist = dash
    ? [
        {
          id: 'upload',
          done: dash.totals.completed > 0,
          label: 'Upload & index at least one Hyundai PDF brochure',
          to: '/documents',
          cta: 'Brochure Library',
        },
        {
          id: 'chat',
          done: dash.recentConversations.length > 0 || dash.aiRequestsLast7Days > 0,
          label: 'Ask your first grounded question in AI Consultant',
          to: '/chat',
          cta: 'Open Chat',
        },
        {
          id: 'compare',
          done: dash.savedComparisonsCount > 0,
          label: 'Compare Hyundai models or trims side by side',
          to: '/compare',
          cta: 'Compare',
        },
        {
          id: 'garage',
          done: (garage?.savedVehicles.length ?? 0) > 0 || (garage?.recommendations.length ?? 0) > 0,
          label: 'Save a vehicle or Smart Car Finder recommendation to My Garage',
          to: '/finder',
          cta: 'Smart Car Finder',
        },
      ]
    : [];

  const completedSteps = checklist.filter((item) => item.done).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title={displayName ? `Welcome back, ${displayName}` : 'Dashboard'}
        description="Real-time overview of your brochure library, AI conversations, comparisons, and garage."
        actions={
          <>
            <Link
              to="/finder"
              className="inline-flex min-h-10 items-center rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-900 transition-colors hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
            >
              Smart Car Finder
            </Link>
            <Link
              to="/chat"
              className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              Ask AI Consultant
            </Link>
            <Link
              to="/documents"
              className="inline-flex min-h-10 items-center rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Brochure Library
            </Link>
          </>
        }
      />

      {dashQuery.isLoading ? <LoadingSkeleton variant="cards" count={5} label="Loading dashboard overview" /> : null}

      {dashQuery.isError ? (
        <ErrorState
          title="Unable to load dashboard stats"
          message={
            dashQuery.error instanceof Error
              ? dashQuery.error.message
              : 'Unable to load dashboard stats'
          }
          onRetry={() => void dashQuery.refetch()}
        />
      ) : null}

      {garageQuery.isError ? (
        <ErrorState
          title="Unable to load saved items"
          message={
            garageQuery.error instanceof Error
              ? garageQuery.error.message
              : 'Unable to load saved comparisons and recently viewed vehicles'
          }
          onRetry={() => void garageQuery.refetch()}
        />
      ) : null}

      {dash ? (
        <>
          <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <StaggerItem>
              <StatCard
                label="Brochures"
                value={<CountUp value={dash.totals.documents} />}
                sub={`${dash.totals.completed} ready · ${dash.totals.processing} processing · ${dash.totals.failed} failed`}
                icon={<FileText className="size-4" />}
              />
            </StaggerItem>
            <StaggerItem>
              <StatCard
                label="PDF pages extracted"
                value={<CountUp value={dash.extractedPages} />}
                sub="Pages read from your brochures"
                icon={<Compass className="size-4" />}
              />
            </StaggerItem>
            <StaggerItem>
              <StatCard
                label="Search chunks"
                value={<CountUp value={dash.indexedChunks} />}
                sub={`${dash.embeddedChunks} vector embeddings ready`}
                icon={<Compass className="size-4" />}
              />
            </StaggerItem>
            <StaggerItem>
              <StatCard
                label="Saved Comparisons"
                value={<CountUp value={dash.savedComparisonsCount} />}
                sub="Comparison snapshots saved"
                icon={<GitCompareArrows className="size-4" />}
              />
            </StaggerItem>
            <StaggerItem>
              <StatCard
                label="AI requests (last 7 days)"
                value={<CountUp value={dash.aiRequestsLast7Days} />}
                sub="Recorded requests from your account"
                icon={<MessageSquareText className="size-4" />}
              />
            </StaggerItem>
          </Stagger>

          {checklist.length > 0 && completedSteps < checklist.length ? (
            <SectionCard
              title="Getting started"
              description="Complete these workspace steps using real documents in your account."
              actions={
                <div className="flex items-center gap-3">
                  <AnimatedGauge
                    value={completedSteps}
                    max={checklist.length}
                    label="Progress"
                    valueLabel={`${completedSteps}/${checklist.length}`}
                    size={54}
                    strokeWidth={5}
                  />
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
                    {completedSteps} / {checklist.length} done
                  </span>
                </div>
              }
            >
              <ul className="grid gap-2.5 sm:grid-cols-2">
                {checklist.map((step) => (
                  <li
                    key={step.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/70 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {step.done ? (
                        <CheckCircle2
                          className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-hidden
                        />
                      ) : (
                        <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                      <span
                        className={`text-xs ${
                          step.done
                            ? 'text-muted-foreground line-through'
                            : 'font-medium text-foreground'
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>
                    <Link
                      to={step.to}
                      className="shrink-0 text-xs font-semibold text-primary hover:underline"
                    >
                      {step.cta}
                    </Link>
                  </li>
                ))}
              </ul>
            </SectionCard>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Recent uploads */}
            <SectionCard
              title="Recent Uploads"
              description={`Brochure storage used: ${formatBytes(dash.storageBytes)}.`}
              actions={
                <Link
                  to="/documents"
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  View all
                </Link>
              }
            >
              {dash.recentUploads.length === 0 ? (
                <p className="text-xs text-muted-foreground">No documents uploaded yet.</p>
              ) : (
                <ul className="divide-y divide-border/70 text-xs">
                  {dash.recentUploads.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{d.displayName}</p>
                        <p className="text-[11px] text-muted-foreground capitalize">
                          {d.vehicleModel ?? 'unassigned'} · {d.pageCount} pages · {d.chunkCount} chunks
                        </p>
                      </div>
                      <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-foreground">
                        {d.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>

            {/* Recent conversations */}
            <SectionCard
              title="Recent Conversations"
              actions={
                <Link to="/history" className="text-xs font-semibold text-primary hover:underline">
                  View history
                </Link>
              }
            >
              {dash.recentConversations.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No conversations yet. Ask AI Consultant a question.
                </p>
              ) : (
                <ul className="divide-y divide-border/70 text-xs">
                  {dash.recentConversations.map((c) => (
                    <li key={c.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        to={`/chat/${c.id}`}
                        className="block truncate font-medium text-foreground hover:text-primary"
                      >
                        {c.title}
                      </Link>
                      <p className="text-[11px] text-muted-foreground">
                        Updated {new Date(c.updated_at).toLocaleString()}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>

            {/* Saved comparisons */}
            <SectionCard
              title="Saved Comparisons"
              actions={
                <Link to="/compare" className="text-xs font-semibold text-primary hover:underline">
                  Comparison Studio
                </Link>
              }
            >
              {(garage?.savedComparisons ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {garageQuery.isError
                    ? 'Saved comparisons could not be loaded.'
                    : 'No saved comparisons yet.'}
                </p>
              ) : (
                <ul className="divide-y divide-border/70 text-xs">
                  {(garage?.savedComparisons ?? []).slice(0, 5).map((sc) => (
                    <li key={sc.id} className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                      <span className="truncate font-medium text-foreground">
                        {sc.title || sc.payload?.slugs?.join(' vs ')}
                      </span>
                      <Link
                        to={`/compare?models=${encodeURIComponent((sc.payload?.slugs ?? []).join(','))}`}
                        className="shrink-0 font-semibold text-primary hover:underline"
                      >
                        Open
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>

            {/* Recently viewed */}
            <SectionCard
              title="Recently Viewed Vehicles"
              actions={
                <Link to="/garage" className="text-xs font-semibold text-primary hover:underline">
                  My Garage
                </Link>
              }
            >
              {(garage?.recentViews ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {garageQuery.isError
                    ? 'Recently viewed vehicles could not be loaded.'
                    : 'No recently viewed models yet.'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(garage?.recentViews ?? []).slice(0, 6).map((rv) => (
                    <Link
                      key={rv.id}
                      to={`/vehicles/${rv.vehicle_slug}`}
                      className="inline-flex min-h-10 items-center rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground capitalize transition-colors hover:border-primary/50 hover:bg-muted"
                    >
                      Hyundai {rv.vehicle_slug}
                    </Link>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </>
      ) : null}
    </div>
  );
}
