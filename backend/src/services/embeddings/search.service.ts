import { env } from '../../config/env.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import type { SearchTestBody } from '../../validators/search.validators.js';
import { getEmbeddingClient, type GeminiEmbeddingClient } from './embedding.client.js';
import { formatPgVectorLiteral } from './embedding.service.js';

export type SearchTestResultItem = {
  documentId: string;
  documentName: string;
  vehicleModel: string | null;
  modelYear: number | null;
  pageStart: number | null;
  pageEnd: number | null;
  similarity: number;
  contentPreview: string;
  ftsRank?: number;
  rrfScore?: number;
};

export type SearchTestResponse = {
  results: SearchTestResultItem[];
  embeddingModel: string;
  latencyMs: number;
  totalMatches: number;
  mode: 'vector' | 'hybrid';
};

type RawMatchRow = {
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
  fts_rank?: number;
  rrf_score?: number;
};

function makePreview(content: string, maxLen = 360): string {
  const cleaned = content.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trimEnd()}…`;
}

/**
 * Developer verification retrieval endpoint (not the chat module).
 * Enforces owner isolation server-side via filter_owner + document lookup.
 */
export async function runSearchTest(
  ownerId: string,
  input: SearchTestBody,
  options?: { client?: GeminiEmbeddingClient },
): Promise<SearchTestResponse> {
  const started = Date.now();
  const client = options?.client ?? getEmbeddingClient();
  const queryVector = await client.embedQuery(input.query);
  const vectorLiteral = formatPgVectorLiteral(queryVector);
  const admin = getSupabaseAdmin();

  const filterModel = input.model?.trim() ? input.model.trim().toLowerCase() : null;

  let rows: RawMatchRow[] = [];
  if (input.mode === 'hybrid') {
    const { data, error } = await admin.rpc('hybrid_search_chunks', {
      query_text: input.query,
      query_embedding: vectorLiteral,
      match_count: input.topK,
      filter_owner: ownerId,
      filter_model: filterModel,
    });
    if (error) {
      throw new Error(`Hybrid search failed: ${error.message}`);
    }
    rows = ((data as RawMatchRow[] | null) ?? []).filter((r) => r.owner_id === ownerId);
  } else {
    const { data, error } = await admin.rpc('match_chunks', {
      query_embedding: vectorLiteral,
      match_count: input.topK,
      similarity_threshold: env.SIMILARITY_THRESHOLD,
      filter_owner: ownerId,
      filter_model: filterModel,
      filter_document_ids: null,
    });
    if (error) {
      throw new Error(`Vector search failed: ${error.message}`);
    }
    rows = ((data as RawMatchRow[] | null) ?? []).filter((r) => r.owner_id === ownerId);
  }

  const documentIds = Array.from(new Set(rows.map((r) => r.document_id)));
  const docNameMap = new Map<string, string>();
  if (documentIds.length > 0) {
    const { data: docs, error: docErr } = await admin
      .from('documents')
      .select('id, display_name')
      .eq('owner_id', ownerId)
      .in('id', documentIds);

    if (docErr) {
      throw new Error(`Failed to resolve document titles: ${docErr.message}`);
    }
    for (const doc of (docs as { id: string; display_name: string }[] | null) ?? []) {
      docNameMap.set(doc.id, doc.display_name);
    }
  }

  const results: SearchTestResultItem[] = rows.map((row) => ({
    documentId: row.document_id,
    documentName: docNameMap.get(row.document_id) ?? 'Untitled brochure',
    vehicleModel: row.vehicle_model,
    modelYear: row.model_year,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    similarity: Number(Number(row.similarity ?? 0).toFixed(4)),
    contentPreview: makePreview(row.content),
    ...(row.fts_rank !== undefined ? { ftsRank: Number(Number(row.fts_rank).toFixed(4)) } : {}),
    ...(row.rrf_score !== undefined ? { rrfScore: Number(Number(row.rrf_score).toFixed(4)) } : {}),
  }));

  return {
    results,
    embeddingModel: client.model,
    latencyMs: Date.now() - started,
    totalMatches: results.length,
    mode: input.mode,
  };
}
