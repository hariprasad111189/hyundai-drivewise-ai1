import { getSupabaseAdmin } from '../config/supabase.js';
import type { DocumentRow, DocumentStatus, ProcessingJobRow } from '../types/documents.js';
import type { DocumentChunkDraft } from '../services/pdf/chunker.js';
import { computeContentHash } from '../services/embeddings/embedding.service.js';

export type DocumentPageRow = {
  id: string;
  document_id: string;
  page_number: number;
  text: string;
  char_count: number;
  is_empty: boolean;
  created_at: string;
};

export type DocumentChunkRow = {
  id: string;
  document_id: string;
  owner_id: string;
  chunk_index: number;
  page_start: number | null;
  page_end: number | null;
  content: string;
  embedding: number[] | null;
  embedding_model: string | null;
  vehicle_model: string | null;
  model_year: number | null;
  variant: string | null;
  token_estimate: number | null;
  created_at: string;
};

export async function claimNextProcessingJob(): Promise<ProcessingJobRow | null> {
  const { data, error } = await getSupabaseAdmin().rpc('claim_next_processing_job');
  if (error) {
    throw new Error(`Failed to claim processing job: ${error.message}`);
  }
  const rows = (data as ProcessingJobRow[] | null) ?? [];
  return rows[0] ?? null;
}

export async function requeueStaleProcessingJobs(staleMinutes = 10): Promise<number> {
  const { data, error } = await getSupabaseAdmin().rpc('requeue_stale_processing_jobs', {
    stale_minutes: staleMinutes,
  });
  if (error) {
    throw new Error(`Failed to requeue stale jobs: ${error.message}`);
  }
  return Number(data ?? 0);
}

export async function findDocumentById(documentId: string): Promise<DocumentRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load document: ${error.message}`);
  }
  return (data as DocumentRow | null) ?? null;
}

export async function updateDocumentProcessingState(
  documentId: string,
  patch: {
    status?: DocumentStatus;
    progress?: number;
    page_count?: number | null;
    chunk_count?: number | null;
    error_message?: string | null;
  },
): Promise<void> {
  const { error } = await getSupabaseAdmin()
    .from('documents')
    .update(patch)
    .eq('id', documentId);

  if (error) {
    throw new Error(`Failed to update document processing state: ${error.message}`);
  }
}

export async function finishProcessingJob(
  jobId: string,
  patch: {
    status: ProcessingJobRow['status'];
    error_message?: string | null;
    metrics?: Record<string, unknown>;
  },
): Promise<void> {
  const { error } = await getSupabaseAdmin()
    .from('document_processing_jobs')
    .update({
      status: patch.status,
      error_message: patch.error_message ?? null,
      metrics: patch.metrics ?? {},
      finished_at: new Date().toISOString(),
    })
    .eq('id', jobId);

  if (error) {
    throw new Error(`Failed to finish processing job: ${error.message}`);
  }
}

export async function deletePagesAndChunks(documentId: string): Promise<void> {
  const admin = getSupabaseAdmin();
  const { error: chunkError } = await admin
    .from('document_chunks')
    .delete()
    .eq('document_id', documentId);
  if (chunkError) {
    throw new Error(`Failed to delete document chunks: ${chunkError.message}`);
  }

  const { error: pageError } = await admin
    .from('document_pages')
    .delete()
    .eq('document_id', documentId);
  if (pageError) {
    throw new Error(`Failed to delete document pages: ${pageError.message}`);
  }
}

export async function insertDocumentPages(
  documentId: string,
  pages: { pageNumber: number; text: string; charCount: number; isEmpty: boolean }[],
): Promise<void> {
  if (pages.length === 0) return;

  const rows = pages.map((page) => ({
    document_id: documentId,
    page_number: page.pageNumber,
    text: page.text,
    char_count: page.charCount,
    is_empty: page.isEmpty,
  }));

  const { error } = await getSupabaseAdmin().from('document_pages').insert(rows);
  if (error) {
    throw new Error(`Failed to insert document pages: ${error.message}`);
  }
}

export async function insertDocumentChunks(
  documentId: string,
  ownerId: string,
  chunks: DocumentChunkDraft[],
  meta: { vehicleModel: string | null; modelYear: number | null },
  batchSize = 50,
): Promise<void> {
  if (chunks.length === 0) return;

  for (let i = 0; i < chunks.length; i += batchSize) {
    const slice = chunks.slice(i, i + batchSize);
    const rows = slice.map((chunk) => ({
      document_id: documentId,
      owner_id: ownerId,
      chunk_index: chunk.chunkIndex,
      page_start: chunk.pageStart,
      page_end: chunk.pageEnd,
      content: chunk.content,
      content_hash: computeContentHash(chunk.content),
      embedding: null,
      embedding_model: null,
      vehicle_model: meta.vehicleModel,
      model_year: meta.modelYear,
      variant: chunk.variant,
      token_estimate: chunk.tokenEstimate,
    }));

    const { error } = await getSupabaseAdmin().from('document_chunks').insert(rows);
    if (error) {
      throw new Error(`Failed to insert document chunks: ${error.message}`);
    }
  }
}

export async function downloadBrochurePdf(storagePath: string): Promise<Buffer> {
  const { data, error } = await getSupabaseAdmin().storage.from('brochures').download(storagePath);
  if (error || !data) {
    throw new Error(`Failed to download PDF from storage: ${error?.message ?? 'unknown'}`);
  }
  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function listPagesForOwner(
  documentId: string,
  ownerId: string,
  page: number,
  pageSize: number,
): Promise<{ items: DocumentPageRow[]; total: number }> {
  const owned = await findDocumentById(documentId);
  if (!owned || owned.owner_id !== ownerId) {
    return { items: [], total: 0 };
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, error, count } = await getSupabaseAdmin()
    .from('document_pages')
    .select('*', { count: 'exact' })
    .eq('document_id', documentId)
    .order('page_number', { ascending: true })
    .range(from, to);

  if (error) {
    throw new Error(`Failed to list pages: ${error.message}`);
  }

  return {
    items: (data as DocumentPageRow[]) ?? [],
    total: count ?? 0,
  };
}

export async function findPageForOwner(
  documentId: string,
  ownerId: string,
  pageNumber: number,
): Promise<DocumentPageRow | null> {
  const owned = await findDocumentById(documentId);
  if (!owned || owned.owner_id !== ownerId) {
    return null;
  }

  const { data, error } = await getSupabaseAdmin()
    .from('document_pages')
    .select('*')
    .eq('document_id', documentId)
    .eq('page_number', pageNumber)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load page: ${error.message}`);
  }

  return (data as DocumentPageRow | null) ?? null;
}

export async function listChunksForOwner(
  documentId: string,
  ownerId: string,
  page: number,
  pageSize: number,
): Promise<{ items: DocumentChunkRow[]; total: number }> {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, error, count } = await getSupabaseAdmin()
    .from('document_chunks')
    .select('*', { count: 'exact' })
    .eq('document_id', documentId)
    .eq('owner_id', ownerId)
    .order('chunk_index', { ascending: true })
    .range(from, to);

  if (error) {
    throw new Error(`Failed to list chunks: ${error.message}`);
  }

  return {
    items: (data as DocumentChunkRow[]) ?? [],
    total: count ?? 0,
  };
}

export async function verifyDocumentEmbeddings(
  documentId: string,
): Promise<{ total_chunks: number; embedded_chunks: number }> {
  const { data, error } = await getSupabaseAdmin().rpc('verify_document_embeddings', {
    target_document_id: documentId,
  });

  if (error) {
    throw new Error(`Failed to verify document embeddings: ${error.message}`);
  }

  const rows = (data as { total_chunks: number; embedded_chunks: number }[] | null) ?? [];
  return rows[0] ?? { total_chunks: 0, embedded_chunks: 0 };
}

export async function getEmbeddingSummaryForDocument(
  documentId: string,
): Promise<{ embedded_chunks: number; embedding_model: string | null }> {
  const admin = getSupabaseAdmin();
  const { count, error: countError } = await admin
    .from('document_chunks')
    .select('id', { count: 'exact', head: true })
    .eq('document_id', documentId)
    .not('embedding', 'is', null);

  if (countError) {
    throw new Error(`Failed to count embedded chunks: ${countError.message}`);
  }

  const { data: modelRow, error: modelError } = await admin
    .from('document_chunks')
    .select('embedding_model')
    .eq('document_id', documentId)
    .not('embedding_model', 'is', null)
    .limit(1)
    .maybeSingle();

  if (modelError) {
    throw new Error(`Failed to load embedding model: ${modelError.message}`);
  }

  return {
    embedded_chunks: count ?? 0,
    embedding_model: (modelRow?.embedding_model as string | null | undefined) ?? null,
  };
}

export async function getEmbeddingSummariesForDocuments(
  documentIds: string[],
): Promise<Map<string, { embedded_chunks: number; embedding_model: string | null }>> {
  const map = new Map<string, { embedded_chunks: number; embedding_model: string | null }>();
  if (documentIds.length === 0) return map;

  const { data, error } = await getSupabaseAdmin()
    .from('document_chunks')
    .select('document_id, embedding_model')
    .in('document_id', documentIds)
    .not('embedding', 'is', null);

  if (error) {
    throw new Error(`Failed to load embedding summaries: ${error.message}`);
  }

  for (const row of (data as { document_id: string; embedding_model: string | null }[] | null) ?? []) {
    const entry = map.get(row.document_id) ?? { embedded_chunks: 0, embedding_model: null };
    entry.embedded_chunks += 1;
    if (!entry.embedding_model && row.embedding_model) {
      entry.embedding_model = row.embedding_model;
    }
    map.set(row.document_id, entry);
  }

  return map;
}
