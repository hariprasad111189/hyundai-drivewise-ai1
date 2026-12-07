import { getSupabaseAdmin } from '../../config/supabase.js';

type DocRow = {
  id: string;
  display_name: string;
  vehicle_model: string | null;
  status: string;
  page_count: number | null;
  chunk_count: number | null;
  file_size_bytes: number | null;
  created_at: string;
};

type PageRow = {
  document_id: string;
  is_empty: boolean;
};

type ChunkMetaRow = {
  document_id: string;
  vehicle_model: string | null;
  embedding_model: string | null;
};

type JobMetaRow = {
  document_id: string;
  status: string;
  started_at: string | null;
  finished_at: string | null;
  metrics: Record<string, unknown> | null;
  created_at: string;
};

type ConversationRow = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

type AiLogRow = {
  kind: string;
  model: string;
  success: boolean;
  error_code: string | null;
  latency_ms: number;
  retrieved_count: number | null;
  top_similarity: number | null;
  evidence_status: string | null;
  created_at: string;
};

type TraceMessageRow = {
  created_at: string;
  metadata: Record<string, unknown> | null;
};

const PROCESSING_STATUS_SET = new Set([
  'pending',
  'processing',
  'extracting',
  'chunked',
  'generating_embeddings',
  'indexing',
]);

export function computeDashboardAnalytics(input: {
  documents: DocRow[];
  chunks: ChunkMetaRow[];
  recentConversations: ConversationRow[];
  savedComparisonsCount: number;
  aiRequestsLast7Days: number;
}) {
  let completed = 0;
  let failed = 0;
  let processing = 0;
  let extractedPages = 0;
  let storageBytes = 0;

  for (const doc of input.documents) {
    if (doc.status === 'completed') completed += 1;
    else if (doc.status === 'failed') failed += 1;
    else if (PROCESSING_STATUS_SET.has(doc.status)) processing += 1;

    extractedPages += doc.page_count ?? 0;
    storageBytes += doc.file_size_bytes ?? 0;
  }

  const indexedChunks = input.chunks.length;
  const embeddedChunks = input.chunks.filter((c) => c.embedding_model != null).length;
  const embeddingModels = Array.from(
    new Set(
      input.chunks
        .map((c) => c.embedding_model)
        .filter((m): m is string => Boolean(m && m.trim())),
    ),
  );

  const recentUploads = [...input.documents]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 5)
    .map((d) => ({
      id: d.id,
      displayName: d.display_name,
      vehicleModel: d.vehicle_model,
      status: d.status,
      pageCount: d.page_count ?? 0,
      chunkCount: d.chunk_count ?? 0,
      createdAt: d.created_at,
    }));

  return {
    totals: {
      documents: input.documents.length,
      completed,
      failed,
      processing,
    },
    extractedPages,
    indexedChunks,
    embeddedChunks,
    embeddingModels,
    storageBytes,
    recentUploads,
    recentConversations: input.recentConversations.slice(0, 5),
    savedComparisonsCount: input.savedComparisonsCount,
    aiRequestsLast7Days: input.aiRequestsLast7Days,
  };
}

function extractProcessingTimeMs(job: JobMetaRow | undefined): number | null {
  if (!job) return null;
  const metrics = job.metrics ?? {};
  const candidate =
    typeof metrics.totalMs === 'number'
      ? metrics.totalMs
      : typeof metrics.durationMs === 'number'
        ? metrics.durationMs
        : null;
  if (candidate != null && Number.isFinite(candidate)) return Math.round(candidate);
  if (job.started_at && job.finished_at) {
    const diff = Date.parse(job.finished_at) - Date.parse(job.started_at);
    return Number.isFinite(diff) && diff >= 0 ? Math.round(diff) : null;
  }
  return null;
}

export function computeDocumentAnalytics(input: {
  documents: DocRow[];
  pages: PageRow[];
  chunks: ChunkMetaRow[];
  jobs: JobMetaRow[];
}) {
  const emptyPagesByDoc = new Map<string, { total: number; empty: number }>();
  for (const p of input.pages) {
    const cur = emptyPagesByDoc.get(p.document_id) ?? { total: 0, empty: 0 };
    cur.total += 1;
    if (p.is_empty) cur.empty += 1;
    emptyPagesByDoc.set(p.document_id, cur);
  }

  const chunkStatsByDoc = new Map<string, { total: number; embedded: number }>();
  const modelMap = new Map<string, { chunkCount: number; embeddedCount: number }>();
  for (const c of input.chunks) {
    const cur = chunkStatsByDoc.get(c.document_id) ?? { total: 0, embedded: 0 };
    cur.total += 1;
    if (c.embedding_model != null) cur.embedded += 1;
    chunkStatsByDoc.set(c.document_id, cur);

    const modelKey = c.vehicle_model?.toLowerCase() || 'unassigned';
    const mCur = modelMap.get(modelKey) ?? { chunkCount: 0, embeddedCount: 0 };
    mCur.chunkCount += 1;
    if (c.embedding_model != null) mCur.embeddedCount += 1;
    modelMap.set(modelKey, mCur);
  }

  const latestJobByDoc = new Map<string, JobMetaRow>();
  for (const j of [...input.jobs].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    if (!latestJobByDoc.has(j.document_id)) {
      latestJobByDoc.set(j.document_id, j);
    }
  }

  const statusCounts = new Map<string, number>();
  const documents = input.documents.map((doc) => {
    statusCounts.set(doc.status, (statusCounts.get(doc.status) ?? 0) + 1);
    const pgStats = emptyPagesByDoc.get(doc.id);
    const pageCount = doc.page_count ?? pgStats?.total ?? 0;
    const emptyPagesCount = pgStats?.empty ?? 0;
    const emptyPageRatio =
      pageCount > 0 ? Number((emptyPagesCount / pageCount).toFixed(4)) : 0;

    const chStats = chunkStatsByDoc.get(doc.id);
    const chunkCount = chStats?.total ?? doc.chunk_count ?? 0;
    const embeddedChunks = chStats?.embedded ?? 0;
    const embeddedPercent =
      chunkCount > 0 ? Number(((embeddedChunks / chunkCount) * 100).toFixed(1)) : 0;

    return {
      id: doc.id,
      displayName: doc.display_name,
      vehicleModel: doc.vehicle_model,
      status: doc.status,
      pageCount,
      emptyPagesCount,
      emptyPageRatio,
      chunkCount,
      embeddedChunks,
      embeddedPercent,
      processingTimeMs: extractProcessingTimeMs(latestJobByDoc.get(doc.id)),
      createdAt: doc.created_at,
    };
  });

  const chunksPerModel = Array.from(modelMap.entries())
    .map(([vehicleModel, counts]) => ({ vehicleModel, ...counts }))
    .sort((a, b) => b.chunkCount - a.chunkCount);

  const documentsByStatus = Array.from(statusCounts.entries())
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count);

  return { documents, chunksPerModel, documentsByStatus };
}

export function computeRetrievalAnalytics(input: {
  windowDays: number;
  logs: AiLogRow[];
  assistantMessages: TraceMessageRow[];
}) {
  const totalRequests = input.logs.length;
  const successCount = input.logs.filter((l) => l.success).length;
  const successRate =
    totalRequests > 0 ? Number(((successCount / totalRequests) * 100).toFixed(1)) : 0;

  const latencies = input.logs.map((l) => l.latency_ms).sort((a, b) => a - b);
  const avgLatencyMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length)
      : 0;
  const p95LatencyMs =
    latencies.length > 0
      ? latencies[Math.min(latencies.length - 1, Math.floor(0.95 * (latencies.length - 1)))]
      : 0;

  const retrievedValues = input.logs
    .map((l) => l.retrieved_count)
    .filter((v): v is number => typeof v === 'number');
  const avgRetrievedCount =
    retrievedValues.length > 0
      ? Number((retrievedValues.reduce((s, v) => s + v, 0) / retrievedValues.length).toFixed(2))
      : 0;

  const simValues = input.logs
    .map((l) => l.top_similarity)
    .filter((v): v is number => typeof v === 'number');
  const avgTopSimilarity =
    simValues.length > 0
      ? Number((simValues.reduce((s, v) => s + v, 0) / simValues.length).toFixed(4))
      : 0;

  const dayMap = new Map<string, { date: string; total: number; success: number; failed: number }>();
  const kindMap = new Map<string, number>();
  const errorMap = new Map<string, number>();
  const evidenceDist = { documented: 0, partial: 0, not_found: 0 };

  for (const log of input.logs) {
    const day = log.created_at.slice(0, 10);
    const dCur = dayMap.get(day) ?? { date: day, total: 0, success: 0, failed: 0 };
    dCur.total += 1;
    if (log.success) dCur.success += 1;
    else dCur.failed += 1;
    dayMap.set(day, dCur);

    kindMap.set(log.kind, (kindMap.get(log.kind) ?? 0) + 1);
    if (!log.success && log.error_code) {
      errorMap.set(log.error_code, (errorMap.get(log.error_code) ?? 0) + 1);
    }
  }

  // Evidence distribution prefers persisted assistant message traces, or falls back to chat/test_lab logs
  if (input.assistantMessages.length > 0) {
    for (const msg of input.assistantMessages) {
      const es = msg.metadata?.evidenceStatus;
      if (es === 'documented') evidenceDist.documented += 1;
      else if (es === 'partial') evidenceDist.partial += 1;
      else if (es === 'not_found') evidenceDist.not_found += 1;
    }
  } else {
    for (const log of input.logs) {
      if (log.evidence_status === 'documented') evidenceDist.documented += 1;
      else if (log.evidence_status === 'partial') evidenceDist.partial += 1;
      else if (log.evidence_status === 'not_found') evidenceDist.not_found += 1;
    }
  }

  const lowConfidenceCount = evidenceDist.partial + evidenceDist.not_found;

  return {
    windowDays: input.windowDays,
    totalRequests,
    requestsPerDay: Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    successRate,
    avgLatencyMs,
    p95LatencyMs,
    avgRetrievedCount,
    avgTopSimilarity,
    evidenceStatusDistribution: evidenceDist,
    requestsByKind: Array.from(kindMap.entries()).map(([kind, count]) => ({ kind, count })),
    failedErrorCodes: Array.from(errorMap.entries())
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count),
    lowConfidenceCount,
  };
}

export async function getUserDashboardAnalytics(userId: string) {
  const admin = getSupabaseAdmin();
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [docsRes, chunksRes, convsRes, savedCompRes, ai7Res] = await Promise.all([
    admin
      .from('documents')
      .select('id, display_name, vehicle_model, status, page_count, chunk_count, file_size_bytes, created_at')
      .eq('owner_id', userId)
      .order('created_at', { ascending: false }),
    admin
      .from('document_chunks')
      .select('document_id, vehicle_model, embedding_model')
      .eq('owner_id', userId),
    admin
      .from('conversations')
      .select('id, title, created_at, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(5),
    admin
      .from('saved_comparisons')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
    admin
      .from('ai_request_logs')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', sevenDaysAgo),
  ]);

  if (docsRes.error) throw new Error(`Failed to load documents analytics: ${docsRes.error.message}`);
  if (chunksRes.error) throw new Error(`Failed to load chunk analytics: ${chunksRes.error.message}`);
  if (convsRes.error) throw new Error(`Failed to load recent conversations: ${convsRes.error.message}`);
  if (savedCompRes.error) throw new Error(`Failed to load saved comparison count: ${savedCompRes.error.message}`);

  return computeDashboardAnalytics({
    documents: (docsRes.data as DocRow[] | null) ?? [],
    chunks: (chunksRes.data as ChunkMetaRow[] | null) ?? [],
    recentConversations: (convsRes.data as ConversationRow[] | null) ?? [],
    savedComparisonsCount: savedCompRes.count ?? 0,
    aiRequestsLast7Days: ai7Res.error ? 0 : (ai7Res.count ?? 0),
  });
}

export async function getUserDocumentAnalytics(userId: string) {
  const admin = getSupabaseAdmin();
  const { data: docs, error: docsErr } = await admin
    .from('documents')
    .select('id, display_name, vehicle_model, status, page_count, chunk_count, file_size_bytes, created_at')
    .eq('owner_id', userId)
    .order('created_at', { ascending: false });

  if (docsErr) throw new Error(`Failed to load document analytics: ${docsErr.message}`);
  const docRows = (docs as DocRow[] | null) ?? [];
  const docIds = docRows.map((d) => d.id);

  if (docIds.length === 0) {
    return computeDocumentAnalytics({ documents: [], pages: [], chunks: [], jobs: [] });
  }

  const [pagesRes, chunksRes, jobsRes] = await Promise.all([
    admin.from('document_pages').select('document_id, is_empty').in('document_id', docIds),
    admin
      .from('document_chunks')
      .select('document_id, vehicle_model, embedding_model')
      .eq('owner_id', userId),
    admin
      .from('document_processing_jobs')
      .select('document_id, status, started_at, finished_at, metrics, created_at')
      .in('document_id', docIds),
  ]);

  if (pagesRes.error) throw new Error(`Failed to load document pages: ${pagesRes.error.message}`);
  if (chunksRes.error) throw new Error(`Failed to load chunks: ${chunksRes.error.message}`);
  if (jobsRes.error) throw new Error(`Failed to load processing jobs: ${jobsRes.error.message}`);

  return computeDocumentAnalytics({
    documents: docRows,
    pages: (pagesRes.data as PageRow[] | null) ?? [],
    chunks: (chunksRes.data as ChunkMetaRow[] | null) ?? [],
    jobs: (jobsRes.data as JobMetaRow[] | null) ?? [],
  });
}

export async function getUserRetrievalAnalytics(userId: string, windowDays = 7) {
  const admin = getSupabaseAdmin();
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000).toISOString();

  const [logsRes, convsRes] = await Promise.all([
    admin
      .from('ai_request_logs')
      .select('kind, model, success, error_code, latency_ms, retrieved_count, top_similarity, evidence_status, created_at')
      .eq('user_id', userId)
      .gte('created_at', since)
      .order('created_at', { ascending: true }),
    admin.from('conversations').select('id').eq('user_id', userId),
  ]);

  const logs = logsRes.error ? [] : ((logsRes.data as AiLogRow[] | null) ?? []);
  const convIds = ((convsRes.data as { id: string }[] | null) ?? []).map((c) => c.id);

  let assistantMessages: TraceMessageRow[] = [];
  if (convIds.length > 0) {
    const msgsRes = await admin
      .from('messages')
      .select('created_at, metadata')
      .in('conversation_id', convIds)
      .eq('role', 'assistant')
      .gte('created_at', since);

    if (!msgsRes.error) {
      assistantMessages = (msgsRes.data as TraceMessageRow[] | null) ?? [];
    }
  }

  return computeRetrievalAnalytics({
    windowDays,
    logs,
    assistantMessages,
  });
}
