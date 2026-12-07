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
import { formatBytes } from '@/features/documents/statusStyles';
import {
  fetchAnalyticsDashboard,
  fetchAnalyticsDocuments,
  fetchAnalyticsRetrieval,
} from '@/services/analytics-api';

const PIE_COLORS = ['#10b981', '#0ea5e9', '#f43f5e', '#94a3b8'];

function KpiCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{label}</p>
      <p className="mt-1.5 text-2xl font-bold text-slate-900">{value}</p>
      {sub ? <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p> : null}
    </div>
  );
}

export function AnalyticsPage() {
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">RAG Analytics</h1>
          <p className="text-sm text-slate-600">
            Real-time metrics computed strictly from your indexed brochures, chunks, and AI
            request telemetry.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
          {([7, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setWindowDays(days)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                windowDays === days
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              Last {days} days
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-200/70" />
          ))}
        </div>
      ) : null}

      {errorObj ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {errorObj instanceof Error ? errorObj.message : 'Unable to load analytics'}
        </div>
      ) : null}

      {dash && docs && ret ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Documents" value={String(dash.totals.documents)} />
            <KpiCard
              label="Completed / Failed"
              value={`${dash.totals.completed} / ${dash.totals.failed}`}
              sub={`${dash.totals.processing} processing`}
            />
            <KpiCard
              label="Pages & Chunks"
              value={`${dash.extractedPages} / ${dash.indexedChunks}`}
              sub={`${dash.embeddedChunks} embedded`}
            />
            <KpiCard
              label="Embedded Coverage"
              value={overallEmbeddedPct}
              sub={formatBytes(dash.storageBytes)}
            />
            <KpiCard
              label={`AI Requests (${windowDays}d)`}
              value={String(ret.totalRequests)}
              sub={`${ret.successRate}% success`}
            />
            <KpiCard
              label="Avg / P95 Latency"
              value={`${ret.avgLatencyMs} / ${ret.p95LatencyMs} ms`}
            />
            <KpiCard
              label="Avg Retrieved / Sim"
              value={`${ret.avgRetrievedCount} / ${(ret.avgTopSimilarity * 100).toFixed(0)}%`}
            />
            <KpiCard
              label="Low-Confidence Answers"
              value={String(ret.lowConfidenceCount)}
              sub="Partial + Not found"
            />
          </div>

          <div
            role="note"
            className="rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-950"
          >
            <strong>How to read evidence status:</strong>{' '}
            <em>Documented</em> means retrieved brochure chunks supported the answer with verified
            citations; <em>Partial</em> means some requested details or models were missing;{' '}
            <em>Not found</em> means the system safely refused because no supporting brochure text
            passed confidence checks.
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Documents by status</h2>
              {docs.documentsByStatus.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">No documents uploaded yet.</p>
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

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Chunks by vehicle model</h2>
              {docs.chunksPerModel.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">No indexed chunks yet.</p>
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

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                AI requests per day ({windowDays}d)
              </h2>
              {ret.requestsPerDay.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">No AI requests recorded in window.</p>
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

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Evidence-status distribution
              </h2>
              {evidenceData.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">No chat or Test Lab traces in window.</p>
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
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Per-document metrics</h2>
            {docs.documents.length === 0 ? (
              <p className="text-xs text-slate-500">No documents to display.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-semibold text-slate-600 uppercase">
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
                  <tbody className="divide-y divide-slate-100">
                    {docs.documents.map((doc) => (
                      <tr key={doc.id}>
                        <td className="px-3 py-2 font-medium text-slate-900">{doc.displayName}</td>
                        <td className="px-3 py-2 capitalize text-slate-600">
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
