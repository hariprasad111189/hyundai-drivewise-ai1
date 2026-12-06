import { getSupabaseAdmin } from '../config/supabase.js';
import type {
  DocumentRow,
  DocumentStats,
  ProcessingJobRow,
} from '../types/documents.js';
import type { ListDocumentsQuery, UpdateDocumentBody } from '../validators/document.validators.js';

/**
 * All queries filter by owner_id even though the admin (service-role) client
 * bypasses RLS. This keeps ownership enforcement in application code so a bug
 * or missing RLS policy cannot leak another user's documents.
 */

export async function findVehicleIdBySlug(slug: string): Promise<string | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('vehicles')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to look up vehicle: ${error.message}`);
  }

  return data?.id ?? null;
}

export async function findDocumentByOwnerAndHash(
  ownerId: string,
  fileHash: string,
): Promise<DocumentRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .select('*')
    .eq('owner_id', ownerId)
    .eq('file_hash', fileHash)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to check duplicate document: ${error.message}`);
  }

  return (data as DocumentRow | null) ?? null;
}

export async function insertDocument(
  row: Omit<DocumentRow, 'created_at' | 'updated_at'>,
): Promise<DocumentRow> {
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .insert(row)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to insert document: ${error?.message ?? 'unknown'}`);
  }

  return data as DocumentRow;
}

export async function insertProcessingJob(input: {
  documentId: string;
  status: ProcessingJobRow['status'];
  attempt: number;
  metrics?: Record<string, unknown>;
}): Promise<ProcessingJobRow> {
  const { data, error } = await getSupabaseAdmin()
    .from('document_processing_jobs')
    .insert({
      document_id: input.documentId,
      status: input.status,
      attempt: input.attempt,
      metrics: input.metrics ?? {},
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to insert processing job: ${error?.message ?? 'unknown'}`);
  }

  return data as ProcessingJobRow;
}

export async function findDocumentForOwner(
  documentId: string,
  ownerId: string,
): Promise<DocumentRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load document: ${error.message}`);
  }

  return (data as DocumentRow | null) ?? null;
}

export async function findLatestJob(documentId: string): Promise<ProcessingJobRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('document_processing_jobs')
    .select('*')
    .eq('document_id', documentId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load latest job: ${error.message}`);
  }

  return (data as ProcessingJobRow | null) ?? null;
}

export async function listJobsForDocument(documentId: string): Promise<ProcessingJobRow[]> {
  const { data, error } = await getSupabaseAdmin()
    .from('document_processing_jobs')
    .select('*')
    .eq('document_id', documentId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to list jobs: ${error.message}`);
  }

  return (data as ProcessingJobRow[]) ?? [];
}

export async function listDocumentsForOwner(
  ownerId: string,
  query: ListDocumentsQuery,
): Promise<{ items: DocumentRow[]; total: number }> {
  const from = (query.page - 1) * query.pageSize;
  const to = from + query.pageSize - 1;

  let builder = getSupabaseAdmin()
    .from('documents')
    .select('*', { count: 'exact' })
    .eq('owner_id', ownerId);

  if (query.status) {
    builder = builder.eq('status', query.status);
  }
  if (query.model) {
    builder = builder.eq('vehicle_model', query.model);
  }
  if (query.category) {
    builder = builder.eq('category', query.category);
  }
  if (query.q) {
    const escaped = query.q.replace(/[%_,]/g, '\\$&');
    builder = builder.or(
      `display_name.ilike.%${escaped}%,original_filename.ilike.%${escaped}%`,
    );
  }

  builder =
    query.sort === 'created_at_asc'
      ? builder.order('created_at', { ascending: true })
      : builder.order('created_at', { ascending: false });

  const { data, error, count } = await builder.range(from, to);

  if (error) {
    throw new Error(`Failed to list documents: ${error.message}`);
  }

  return {
    items: (data as DocumentRow[]) ?? [],
    total: count ?? 0,
  };
}

export async function updateDocumentForOwner(
  documentId: string,
  ownerId: string,
  patch: UpdateDocumentBody & { vehicle_id?: string | null },
): Promise<DocumentRow> {
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .update(patch)
    .eq('id', documentId)
    .eq('owner_id', ownerId)
    .select('*')
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to update document: ${error.message}`);
  }
  if (!data) {
    throw new Error('Document not found for owner');
  }

  return data as DocumentRow;
}

export async function resetDocumentForReprocess(
  documentId: string,
  ownerId: string,
): Promise<DocumentRow> {
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .update({
      status: 'pending',
      progress: 0,
      error_message: null,
      page_count: null,
      chunk_count: null,
    })
    .eq('id', documentId)
    .eq('owner_id', ownerId)
    .select('*')
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to reset document: ${error.message}`);
  }
  if (!data) {
    throw new Error('Document not found for owner');
  }

  return data as DocumentRow;
}

export async function resetDocumentForRetryEmbeddings(
  documentId: string,
  ownerId: string,
): Promise<DocumentRow> {
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .update({
      status: 'pending',
      progress: 55,
      error_message: null,
    })
    .eq('id', documentId)
    .eq('owner_id', ownerId)
    .select('*')
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to queue embedding retry: ${error.message}`);
  }
  if (!data) {
    throw new Error('Document not found for owner');
  }

  return data as DocumentRow;
}

export async function deleteDocumentForOwner(
  documentId: string,
  ownerId: string,
): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .delete()
    .eq('id', documentId)
    .eq('owner_id', ownerId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to delete document: ${error.message}`);
  }

  return Boolean(data);
}

export async function getDocumentStatsForOwner(ownerId: string): Promise<DocumentStats> {
  const { data, error } = await getSupabaseAdmin()
    .from('documents')
    .select('status, file_size_bytes')
    .eq('owner_id', ownerId);

  if (error) {
    throw new Error(`Failed to load document stats: ${error.message}`);
  }

  const rows = data ?? [];
  const by_status: Record<string, number> = {};
  let total_storage_bytes = 0;

  for (const row of rows) {
    const status = String(row.status);
    by_status[status] = (by_status[status] ?? 0) + 1;
    total_storage_bytes += Number(row.file_size_bytes ?? 0);
  }

  return {
    total: rows.length,
    by_status,
    total_storage_bytes,
  };
}
