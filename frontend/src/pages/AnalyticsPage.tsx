import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { formatBytes } from '@/features/documents/statusStyles';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import {
  fetchAnalyticsDashboard,
  fetchAnalyticsDocuments,
  fetchAnalyticsRetrieval,
} from '@/services/analytics-api';

const PIE_COLORS = ['#10b981', '#0ea5e9', '#f43f5e', '#94a3b8'];

export function AnalyticsPage() {
  useDocumentTitle('RAG Analytics');
  const [windowDays, setWindowDays] = useState<7 | 30>(7);

  const dashQuery = useQuery({
    queryKey: ['analytics-dashboard'],
    queryFn: fetchAnalyticsDashboard,
  });

  const docsQuery = useQuery({
    queryKey: ['analytics-documents'],
    queryFn: fetchAnalyticsDocuments,
  });

  const retrievalQuery = useQuery({
    queryKey: ['analytics-retrieval', windowDays],
    queryFn: () => fetchAnalyticsRetrieval(windowDays),
  });

  const isLoading = dashQuery.isLoading || docsQuery.isLoading || retrievalQuery.isLoading;
  const errorObj = dashQuery.error ?? docsQuery.error ?? retrievalQuery.error;

  const dash = dashQuery.data;
  const docs = docsQuery.data;
  const ret = retrievalQuery.data;

  const overallEmbeddedPct =
    dash && dash.indexedChunks > 0
      ? `${((dash.embeddedChunks / dash.indexedChunks) * 100).toFixed(1)}%`
      : '0%';

  const evidenceData = ret
    ? [
        { name: 'Documented', value: ret.evidenceStatusDistribution.documented },
        { name: 'Partial', value: ret.evidenceStatusDistribution.partial },
        { name: 'Not found', value: ret.evidenceStatusDistribution.not_found },
      ].filter((d) => d.value > 0)
    : [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="RAG Analytics"
        description="Real-time metrics computed strictly from your indexed brochures, chunks, and AI request telemetry."
        actions={
          <div className="inline-flex rounded-lg border border-border bg-card p-1">
            {([7, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setWindowDays(days)}
                className={`min-h-8 rounded-md px-3 py-1 text-xs font-semibold ${
                  windowDays === days
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                Last {days} days
              </button>
            ))}
          </div>
        }
      />

      {isLoading ? <LoadingSkeleton variant="cards" count={8} label="Loading analytics metrics" /> : null}

      {errorObj ? (
        <ErrorState
          title="Unable to load analytics"
          message={errorObj instanceof Error ? errorObj.message : 'Unable to load analytics'}
        />
      ) : null}

      {dash && docs && ret ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Documents" value={String(dash.totals.documents)} />
            <StatCard
              label="Completed / Failed"
              value={`${dash.totals.completed} / ${dash.totals.failed}`}
              sub={`${dash.totals.processing} processing`}
            />
            <StatCard
              label="Pages & Chunks"
              value={`${dash.extractedPages} / ${dash.indexedChunks}`}
              sub={`${dash.embeddedChunks} embedded`}
            />
            <StatCard
              label="Embedded Coverage"
              value={overallEmbeddedPct}
              sub={formatBytes(dash.storageBytes)}
            />
            <StatCard
              label={`AI Requests (${windowDays}d)`}
              value={String(ret.totalRequests)}
              sub={`${ret.successRate}% success`}
            />
            <StatCard
              label="Avg / P95 Latency"
              value={`${ret.avgLatencyMs} / ${ret.p95LatencyMs} ms`}
            />
            <StatCard
              label="Avg Retrieved / Sim"
              value={`${ret.avgRetrievedCount} / ${(ret.avgTopSimilarity * 100).toFixed(0)}%`}
            />
            <StatCard
              label="Low-Confidence Answers"
              value={String(ret.lowConfidenceCount)}
              sub="Partial + Not found"
            />
          </div>

          <div
            role="note"
            className="rounded-xl border border-sky-200 bg-accent/60 px-4 py-3 text-xs text-accent-foreground dark:border-sky-500/30"
          >
            <strong>How to read evidence status:</strong>{' '}
            <em>Documented</em> means retrieved brochure chunks supported the answer with verified
            citations; <em>Partial</em> means some requested details or models were missing;{' '}
            <em>Not found</em> means the system safely refused because no supporting brochure text
            passed confidence checks.
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-foreground">Documents by status</h2>
              {docs.documentsByStatus.length === 0 ? (
                <p className="py-12 text-center text-xs text-muted-foreground">No documents uploaded yet.</p>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={docs.documentsByStatus}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#0284c7" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-foreground">Chunks by vehicle model</h2>
              {docs.chunksPerModel.length === 0 ? (
                <p className="py-12 text-center text-xs text-muted-foreground">No indexed chunks yet.</p>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={docs.chunksPerModel}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="vehicleModel" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="chunkCount" name="Total chunks" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="embeddedCount" name="Embedded" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-foreground">
                AI requests per day ({windowDays}d)
              </h2>
              {ret.requestsPerDay.length === 0 ? (
                <p className="py-12 text-center text-xs text-muted-foreground">No AI requests recorded in window.</p>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={ret.requestsPerDay}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="total" stroke="#0284c7" strokeWidth={2} />
                      <Line type="monotone" dataKey="failed" stroke="#f43f5e" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-foreground">
                Evidence-status distribution
              </h2>
              {evidenceData.length === 0 ? (
                <p className="py-12 text-center text-xs text-muted-foreground">No chat or Test Lab traces in window.</p>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={evidenceData}
                        dataKey="value"
                        nameKey="name"
                        outerRadius={80}
                        label
                      >
                        {evidenceData.map((entry, idx) => (
                          <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Per-document table */}
          <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Per-document metrics</h2>
            {docs.documents.length === 0 ? (
              <p className="text-xs text-muted-foreground">No documents to display.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-border text-xs">
                  <thead className="bg-muted/60 text-left font-semibold text-muted-foreground uppercase">
                    <tr>
                      <th className="px-3 py-2">Document</th>
                      <th className="px-3 py-2">Model</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Pages</th>
                      <th className="px-3 py-2">Empty ratio</th>
                      <th className="px-3 py-2">Chunks</th>
                      <th className="px-3 py-2">Embedded %</th>
                      <th className="px-3 py-2">Processing time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {docs.documents.map((doc) => (
                      <tr key={doc.id} className="even:bg-muted/20">
                        <td className="px-3 py-2 font-medium text-foreground">{doc.displayName}</td>
                        <td className="px-3 py-2 capitalize text-muted-foreground">
                          {doc.vehicleModel ?? '—'}
                        </td>
                        <td className="px-3 py-2">{doc.status}</td>
                        <td className="px-3 py-2">{doc.pageCount}</td>
                        <td className="px-3 py-2">{(doc.emptyPageRatio * 100).toFixed(1)}%</td>
                        <td className="px-3 py-2">{doc.chunkCount}</td>
                        <td className="px-3 py-2">{doc.embeddedPercent}%</td>
                        <td className="px-3 py-2">
                          {doc.processingTimeMs != null ? `${doc.processingTimeMs} ms` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
