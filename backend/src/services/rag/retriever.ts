import { env } from '../../config/env.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { getEmbeddingClient, type GeminiEmbeddingClient } from '../embeddings/embedding.client.js';
import { formatPgVectorLiteral } from '../embeddings/embedding.service.js';
import type {
  QueryUnderstandingResult,
  RetrievalConfidence,
  RetrievedChunk,
} from './types.js';

export type RetrievalErrorCode = 'RETRIEVAL_FAILED' | 'DOCUMENT_LOOKUP_FAILED';

export class RetrievalError extends Error {
  readonly code: RetrievalErrorCode;
  readonly cause?: unknown;

  constructor(code: RetrievalErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'RetrievalError';
    this.code = code;
    this.cause = cause;
  }
}

type HybridRow = {
  id: string;
  document_id: string;
  owner_id: string;
  chunk_index: number;
  page_start: number | null;
  page_end: number | null;
  content: string;
  embedding_model: string | null;
  vehicle_model: string | null;
  model_year: number | null;
  variant: string | null;
  token_estimate: number | null;
  similarity: number;
  fts_rank: number;
  rrf_score: number;
};

function normalizeChunkKey(content: string): string {
  return content
    .replace(/^\[[^\]]+\]\s*/m, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

async function queryHybridForModel(input: {
  queryText: string;
  vectorLiteral: string;
  matchCount: number;
  ownerId: string;
  filterModel: string | null;
}): Promise<HybridRow[]> {
  const { data, error } = await getSupabaseAdmin().rpc('hybrid_search_chunks', {
    query_text: input.queryText,
    query_embedding: input.vectorLiteral,
    match_count: input.matchCount,
    filter_owner: input.ownerId,
    filter_model: input.filterModel,
  });

  if (error) {
    throw new RetrievalError(
      'RETRIEVAL_FAILED',
      `Hybrid retrieval failed: ${error.message}`,
      error,
    );
  }

  return ((data as HybridRow[] | null) ?? []).filter((row) => row.owner_id === input.ownerId);
}

export function computeRetrievalConfidence(
  chunks: RetrievedChunk[],
  requestedModels: string[],
): RetrievalConfidence {
  const sortedScores = chunks.map((c) => c.similarity).sort((a, b) => b - a);
  const bestScore = sortedScores[0] ?? 0;
  const top3 = sortedScores.slice(0, 3);
  const top3MeanScore =
    top3.length > 0 ? top3.reduce((sum, s) => sum + s, 0) / top3.length : 0;

  const modelCoverage: Record<string, number> = {};
  for (const model of requestedModels) {
    modelCoverage[model] = 0;
  }
  for (const chunk of chunks) {
    const model = chunk.vehicleModel?.toLowerCase();
    if (model) {
      modelCoverage[model] = (modelCoverage[model] ?? 0) + 1;
    }
  }

  const missingModels = requestedModels.filter((m) => (modelCoverage[m] ?? 0) === 0);

  return {
    bestScore: Number(bestScore.toFixed(4)),
    top3MeanScore: Number(top3MeanScore.toFixed(4)),
    modelCoverage,
    missingModels,
  };
}

export async function retrieveRelevantChunks(
  ownerId: string,
  understanding: QueryUnderstandingResult,
  options?: {
    embeddingClient?: GeminiEmbeddingClient;
    minSimilarity?: number;
    topK?: number;
    perModelTopK?: number;
  },
): Promise<{
  chunks: RetrievedChunk[];
  confidence: RetrievalConfidence;
  embeddingModel: string;
}> {
  const embeddingClient = options?.embeddingClient ?? getEmbeddingClient();
  const minSimilarity = options?.minSimilarity ?? env.RAG_MIN_SIMILARITY;
  const topK = options?.topK ?? env.RAG_TOP_K;
  const perModelTopK = options?.perModelTopK ?? env.RAG_PER_MODEL_TOP_K;

  const queryVector = await embeddingClient.embedQuery(understanding.rewrittenQuery);
  const vectorLiteral = formatPgVectorLiteral(queryVector);

  const requestedModels = understanding.detectedModels;
  const isMultiModel =
    requestedModels.length >= 2 ||
    (understanding.intent === 'comparison' && requestedModels.length >= 1);

  let rawRows: HybridRow[] = [];
  if (isMultiModel) {
    const perModelBatches = await Promise.all(
      requestedModels.map((model) =>
        queryHybridForModel({
          queryText: understanding.rewrittenQuery,
          vectorLiteral,
          matchCount: perModelTopK,
          ownerId,
          filterModel: model,
        }),
      ),
    );
    rawRows = perModelBatches.flat();
  } else {
    rawRows = await queryHybridForModel({
      queryText: understanding.rewrittenQuery,
      vectorLiteral,
      matchCount: topK,
      ownerId,
      filterModel: requestedModels.length === 1 ? requestedModels[0] : null,
    });
  }

  // Deduplicate by chunk id and normalized content fingerprint, keeping best score.
  const dedupedById = new Map<string, HybridRow>();
  for (const row of rawRows) {
    const existing = dedupedById.get(row.id);
    if (!existing || row.rrf_score > existing.rrf_score) {
      dedupedById.set(row.id, row);
    }
  }

  const sortedCandidates = Array.from(dedupedById.values())
    .filter((row) => row.similarity >= minSimilarity)
    .sort((a, b) => b.rrf_score - a.rrf_score || b.similarity - a.similarity);

  const seenContentKeys = new Set<string>();
  const uniqueRows: HybridRow[] = [];
  for (const row of sortedCandidates) {
    const key = normalizeChunkKey(row.content);
    if (seenContentKeys.has(key)) continue;
    seenContentKeys.add(key);
    uniqueRows.push(row);
  }

  const maxCap = isMultiModel ? requestedModels.length * perModelTopK : topK;
  const capped = uniqueRows.slice(0, maxCap);

  const docIds = Array.from(new Set(capped.map((r) => r.document_id)));
  const docNameMap = new Map<string, string>();
  if (docIds.length > 0) {
    const { data: docs, error: docError } = await getSupabaseAdmin()
      .from('documents')
      .select('id, display_name')
      .eq('owner_id', ownerId)
      .in('id', docIds);

    if (docError) {
      throw new RetrievalError(
        'DOCUMENT_LOOKUP_FAILED',
        `Failed to resolve retrieved document names: ${docError.message}`,
        docError,
      );
    }
    for (const doc of (docs as { id: string; display_name: string }[] | null) ?? []) {
      docNameMap.set(doc.id, doc.display_name);
    }
  }

  const chunks: RetrievedChunk[] = capped.map((row, index) => ({
    sourceId: `S${index + 1}`,
    chunkId: row.id,
    documentId: row.document_id,
    documentName: docNameMap.get(row.document_id) ?? 'Untitled brochure',
    vehicleModel: row.vehicle_model,
    modelYear: row.model_year,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    similarity: Number(Number(row.similarity ?? 0).toFixed(4)),
    ftsRank: Number(Number(row.fts_rank ?? 0).toFixed(4)),
    rrfScore: Number(Number(row.rrf_score ?? 0).toFixed(4)),
    content: row.content,
    variant: row.variant,
  }));

  const confidence = computeRetrievalConfidence(chunks, requestedModels);

  return {
    chunks,
    confidence,
    embeddingModel: embeddingClient.model,
  };
}
