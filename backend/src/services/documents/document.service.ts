import { createHash, randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/error-handler.js';
import { writeAuditLog } from '../audit.js';
import { logger } from '../../utils/logger.js';
import { kickDocumentWorker } from '../../jobs/document-worker.js';
import {
  findDocumentByOwnerAndHash,
  findDocumentForOwner,
  findLatestJob,
  findVehicleIdBySlug,
  getDocumentStatsForOwner,
  insertDocument,
  insertProcessingJob,
  listDocumentsForOwner,
  listJobsForDocument,
  deleteDocumentForOwner,
  resetDocumentForReprocess,
  resetDocumentForRetryEmbeddings,
  updateDocumentForOwner,
} from '../../repositories/document.repository.js';
import {
  findPageForOwner,
  getEmbeddingSummariesForDocuments,
  getEmbeddingSummaryForDocument,
  listChunksForOwner,
  listPagesForOwner,
} from '../../repositories/processing.repository.js';
import type {
  DocumentDto,
  DocumentListResult,
  DocumentStats,
  DocumentStatusDto,
  ProcessingJobRow,
} from '../../types/documents.js';
import { PROCESSING_STATUSES } from '../../types/documents.js';
import type {
  ListDocumentsQuery,
  UpdateDocumentBody,
  UploadFields,
} from '../../validators/document.validators.js';

const BROCHURES_BUCKET = 'brochures';
const SIGNED_URL_TTL_SECONDS = 60 * 60;

function toDto(
  row: Awaited<ReturnType<typeof findDocumentForOwner>> & object,
  latestJob?: ProcessingJobRow | null,
  embeddingSummary?: { embedded_chunks: number; embedding_model: string | null },
): DocumentDto {
  return {
    id: row.id,
    owner_id: row.owner_id,
    vehicle_id: row.vehicle_id,
    original_filename: row.original_filename,
    display_name: row.display_name,
    vehicle_model: row.vehicle_model,
    model_year: row.model_year,
    variant_coverage: row.variant_coverage,
    category: row.category,
    storage_path: row.storage_path,
    file_size_bytes: row.file_size_bytes,
    mime_type: row.mime_type,
    file_hash: row.file_hash,
    status: row.status,
    progress: row.progress,
    page_count: row.page_count,
    chunk_count: row.chunk_count,
    error_message: row.error_message,
    published_date: row.published_date,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...(latestJob !== undefined ? { latest_job: latestJob } : {}),
    ...(embeddingSummary !== undefined
      ? {
          embedded_chunks: embeddingSummary.embedded_chunks,
          embedding_model: embeddingSummary.embedding_model,
        }
      : {}),
  };
}

function sanitizeDisplayFilename(name: string): string {
  const base = name.replace(/[/\\]/g, '_').replace(/[^\w.\- ()[\]]+/g, '_').trim();
  return base.slice(0, 180) || 'document.pdf';
}

function assertPdfMagicBytes(buffer: Buffer): void {
  const header = buffer.subarray(0, 5).toString('utf8');
  if (header !== '%PDF-') {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'File content is not a valid PDF');
  }
}

function isInProgress(status: string): boolean {
  return PROCESSING_STATUSES.includes(status as (typeof PROCESSING_STATUSES)[number]);
}

export function validateUploadFile(file: Express.Multer.File | undefined): Express.Multer.File {
  if (!file) {
    throw new AppError(400, 'VALIDATION_ERROR', 'File is required');
  }

  const maxBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new AppError(
      413,
      'PAYLOAD_TOO_LARGE',
      `File exceeds maximum size of ${env.MAX_UPLOAD_MB}MB`,
    );
  }

  const original = file.originalname || '';
  if (original.includes('\0')) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Filename contains invalid characters');
  }
  if (!original.toLowerCase().endsWith('.pdf')) {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Only .pdf files are allowed');
  }

  if (file.mimetype !== 'application/pdf') {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Declared MIME type must be application/pdf');
  }

  if (!file.buffer || file.buffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'File is empty');
  }

  assertPdfMagicBytes(file.buffer);
  return file;
}

export async function uploadDocument(input: {
  ownerId: string;
  file: Express.Multer.File;
  fields: UploadFields;
}): Promise<DocumentDto> {
  const file = validateUploadFile(input.file);
  const fileHash = createHash('sha256').update(file.buffer).digest('hex');

  const existing = await findDocumentByOwnerAndHash(input.ownerId, fileHash);
  if (existing) {
    throw new AppError(409, 'DUPLICATE_DOCUMENT', `Duplicate file already uploaded as ${existing.id}`);
  }

  const documentId = randomUUID();
  const storagePath = `${input.ownerId}/${documentId}.pdf`;
  const originalFilename = sanitizeDisplayFilename(file.originalname);
  const displayName =
    input.fields.display_name?.trim() ||
    originalFilename.replace(/\.pdf$/i, '') ||
    'Untitled brochure';

  const vehicleSlug = input.fields.model === 'other' ? null : input.fields.model;
  const vehicleId = vehicleSlug ? await findVehicleIdBySlug(vehicleSlug) : null;

  const admin = getSupabaseAdmin();
  const { error: uploadError } = await admin.storage
    .from(BROCHURES_BUCKET)
    .upload(storagePath, file.buffer, {
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadError) {
    throw new AppError(500, 'STORAGE_UPLOAD_FAILED', `Storage upload failed: ${uploadError.message}`);
  }

  try {
    const row = await insertDocument({
      id: documentId,
      owner_id: input.ownerId,
      vehicle_id: vehicleId,
      original_filename: originalFilename,
      display_name: displayName,
      vehicle_model: input.fields.model,
      model_year: input.fields.model_year ?? null,
      variant_coverage: input.fields.variant_coverage ?? null,
      category: input.fields.category ?? 'brochure',
      storage_path: storagePath,
      file_size_bytes: file.size,
      mime_type: 'application/pdf',
      file_hash: fileHash,
      status: 'pending',
      progress: 0,
      page_count: null,
      chunk_count: null,
      error_message: null,
      published_date: input.fields.published_date ?? null,
    });

    // Job status uses schema value "queued" (equivalent to a pending queue slot).
    const job = await insertProcessingJob({
      documentId: row.id,
      status: 'queued',
      attempt: 0,
    });

    await writeAuditLog({
      userId: input.ownerId,
      action: 'document.upload',
      entityType: 'document',
      entityId: row.id,
      metadata: {
        storage_path: storagePath,
        file_hash: fileHash,
        vehicle_model: input.fields.model,
        category: input.fields.category ?? 'brochure',
      },
    });

    kickDocumentWorker();
    return toDto(row, job);
  } catch (error) {
    const { error: removeError } = await admin.storage.from(BROCHURES_BUCKET).remove([storagePath]);
    if (removeError) {
      logger.error(
        { err: removeError, storagePath },
        'Failed to clean up storage object after DB insert failure',
      );
    }
    throw error instanceof AppError
      ? error
      : new AppError(
          500,
          'DOCUMENT_CREATE_FAILED',
          error instanceof Error ? error.message : 'Failed to create document',
        );
  }
}

export async function listDocuments(
  ownerId: string,
  query: ListDocumentsQuery,
): Promise<DocumentListResult> {
  const { items, total } = await listDocumentsForOwner(ownerId, query);
  const idsWithChunks = items.filter((d) => (d.chunk_count ?? 0) > 0).map((d) => d.id);
  const summaries =
    idsWithChunks.length > 0
      ? await getEmbeddingSummariesForDocuments(idsWithChunks)
      : new Map<string, { embedded_chunks: number; embedding_model: string | null }>();

  return {
    items: items.map((row) =>
      toDto(row, undefined, summaries.get(row.id) ?? { embedded_chunks: 0, embedding_model: null }),
    ),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

export async function getDocument(ownerId: string, documentId: string): Promise<DocumentDto> {
  const row = await findDocumentForOwner(documentId, ownerId);
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }
  const latestJob = await findLatestJob(documentId);
  const embeddingSummary =
    (row.chunk_count ?? 0) > 0
      ? await getEmbeddingSummaryForDocument(documentId)
      : { embedded_chunks: 0, embedding_model: null };
  return toDto(row, latestJob, embeddingSummary);
}

export async function getDocumentStatus(
  ownerId: string,
  documentId: string,
): Promise<DocumentStatusDto> {
  const row = await findDocumentForOwner(documentId, ownerId);
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }
  const summary =
    (row.chunk_count ?? 0) > 0
      ? await getEmbeddingSummaryForDocument(documentId)
      : { embedded_chunks: 0, embedding_model: null };
  return {
    status: row.status,
    progress: row.progress,
    page_count: row.page_count,
    chunk_count: row.chunk_count,
    embedded_chunks: summary.embedded_chunks,
    embedding_model: summary.embedding_model,
    error_message: row.error_message,
  };
}

async function createSignedUrl(
  ownerId: string,
  documentId: string,
  download: boolean,
): Promise<{ url: string; expires_in: number }> {
  const row = await findDocumentForOwner(documentId, ownerId);
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  const options = download
    ? {
        download: row.original_filename || `${row.display_name}.pdf`,
      }
    : undefined;

  const { data, error } = await getSupabaseAdmin()
    .storage.from(BROCHURES_BUCKET)
    .createSignedUrl(row.storage_path, SIGNED_URL_TTL_SECONDS, options);

  if (error || !data?.signedUrl) {
    throw new AppError(
      500,
      'SIGNED_URL_FAILED',
      `Unable to create signed URL: ${error?.message ?? 'unknown'}`,
    );
  }

  return { url: data.signedUrl, expires_in: SIGNED_URL_TTL_SECONDS };
}

export function getPreviewUrl(ownerId: string, documentId: string) {
  return createSignedUrl(ownerId, documentId, false);
}

export function getDownloadUrl(ownerId: string, documentId: string) {
  return createSignedUrl(ownerId, documentId, true);
}

export async function updateDocument(
  ownerId: string,
  documentId: string,
  body: UpdateDocumentBody,
): Promise<DocumentDto> {
  const existing = await findDocumentForOwner(documentId, ownerId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  const patch: UpdateDocumentBody & { vehicle_id?: string | null } = { ...body };

  if (body.vehicle_model !== undefined) {
    patch.vehicle_id =
      body.vehicle_model === 'other' ? null : await findVehicleIdBySlug(body.vehicle_model);
  }

  const updated = await updateDocumentForOwner(documentId, ownerId, patch);

  await writeAuditLog({
    userId: ownerId,
    action: 'document.update',
    entityType: 'document',
    entityId: documentId,
    metadata: body,
  });

  return toDto(updated);
}

export async function reprocessDocument(
  ownerId: string,
  documentId: string,
): Promise<DocumentDto> {
  const existing = await findDocumentForOwner(documentId, ownerId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  if (isInProgress(existing.status)) {
    throw new AppError(409, 'CONFLICT', 'Document is currently processing');
  }

  if (
    existing.status !== 'completed' &&
    existing.status !== 'failed' &&
    existing.status !== 'chunked'
  ) {
    throw new AppError(
      409,
      'CONFLICT',
      'Reprocess is only allowed when status is chunked, completed, or failed',
    );
  }

  const latest = await findLatestJob(documentId);
  const nextAttempt = (latest?.attempt ?? 0) + 1;

  const updated = await resetDocumentForReprocess(documentId, ownerId);
  const job = await insertProcessingJob({
    documentId,
    status: 'queued',
    attempt: nextAttempt,
  });

  await writeAuditLog({
    userId: ownerId,
    action: 'document.reprocess',
    entityType: 'document',
    entityId: documentId,
    metadata: { attempt: nextAttempt },
  });

  kickDocumentWorker();
  return toDto(updated, job);
}

export async function retryEmbeddings(
  ownerId: string,
  documentId: string,
): Promise<DocumentDto> {
  const existing = await findDocumentForOwner(documentId, ownerId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  if (isInProgress(existing.status)) {
    throw new AppError(409, 'CONFLICT', 'Document is currently processing');
  }

  if (existing.status !== 'failed' && existing.status !== 'chunked') {
    throw new AppError(
      409,
      'CONFLICT',
      'Retry embeddings is only allowed when status is chunked or failed',
    );
  }

  if (!existing.chunk_count || existing.chunk_count < 1) {
    throw new AppError(
      409,
      'CONFLICT',
      'No extracted chunks exist yet; run full reprocess instead',
    );
  }

  const latest = await findLatestJob(documentId);
  const nextAttempt = (latest?.attempt ?? 0) + 1;

  const updated = await resetDocumentForRetryEmbeddings(documentId, ownerId);
  const job = await insertProcessingJob({
    documentId,
    status: 'queued',
    attempt: nextAttempt,
    metrics: { mode: 'embeddings_only' },
  });

  await writeAuditLog({
    userId: ownerId,
    action: 'document.retry_embeddings',
    entityType: 'document',
    entityId: documentId,
    metadata: { attempt: nextAttempt },
  });

  kickDocumentWorker();
  return toDto(updated, job);
}

export async function listDocumentPages(
  ownerId: string,
  documentId: string,
  page = 1,
  pageSize = 20,
): Promise<{
  items: {
    page_number: number;
    text: string;
    char_count: number;
    is_empty: boolean;
  }[];
  page: number;
  pageSize: number;
  total: number;
}> {
  const existing = await findDocumentForOwner(documentId, ownerId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  const result = await listPagesForOwner(documentId, ownerId, page, pageSize);
  return {
    items: result.items.map((row) => ({
      page_number: row.page_number,
      text: row.text,
      char_count: row.char_count,
      is_empty: row.is_empty,
    })),
    page,
    pageSize,
    total: result.total,
  };
}

export async function getDocumentPage(
  ownerId: string,
  documentId: string,
  pageNumber: number,
): Promise<{
  page_number: number;
  text: string;
  char_count: number;
  is_empty: boolean;
}> {
  const existing = await findDocumentForOwner(documentId, ownerId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  const row = await findPageForOwner(documentId, ownerId, pageNumber);
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Page not found');
  }

  return {
    page_number: row.page_number,
    text: row.text,
    char_count: row.char_count,
    is_empty: row.is_empty,
  };
}

export async function listDocumentChunks(
  ownerId: string,
  documentId: string,
  page = 1,
  pageSize = 20,
): Promise<{
  items: {
    chunk_index: number;
    page_start: number | null;
    page_end: number | null;
    content: string;
    variant: string | null;
    embedded: boolean;
  }[];
  page: number;
  pageSize: number;
  total: number;
}> {
  const existing = await findDocumentForOwner(documentId, ownerId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  const result = await listChunksForOwner(documentId, ownerId, page, pageSize);
  return {
    items: result.items.map((row) => ({
      chunk_index: row.chunk_index,
      page_start: row.page_start,
      page_end: row.page_end,
      content: row.content,
      variant: row.variant,
      embedded: row.embedding != null,
    })),
    page,
    pageSize,
    total: result.total,
  };
}

export async function deleteDocument(
  ownerId: string,
  documentId: string,
): Promise<{ deleted: true; storage_deleted: boolean; storage_error: string | null }> {
  const existing = await findDocumentForOwner(documentId, ownerId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  if (isInProgress(existing.status)) {
    throw new AppError(409, 'CONFLICT', 'Cannot delete a document while it is processing');
  }

  let storageDeleted = false;
  let storageError: string | null = null;

  const { error: removeError } = await getSupabaseAdmin()
    .storage.from(BROCHURES_BUCKET)
    .remove([existing.storage_path]);

  if (removeError) {
    storageError = removeError.message;
    logger.error(
      { err: removeError, storagePath: existing.storage_path, documentId },
      'Storage deletion failed during document delete',
    );
  } else {
    storageDeleted = true;
  }

  const deleted = await deleteDocumentForOwner(documentId, ownerId);
  if (!deleted) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  await writeAuditLog({
    userId: ownerId,
    action: 'document.delete',
    entityType: 'document',
    entityId: documentId,
    metadata: {
      storage_path: existing.storage_path,
      storage_deleted: storageDeleted,
      storage_error: storageError,
    },
  });

  return {
    deleted: true,
    storage_deleted: storageDeleted,
    storage_error: storageError,
  };
}

export async function getDocumentHistory(
  ownerId: string,
  documentId: string,
): Promise<ProcessingJobRow[]> {
  const existing = await findDocumentForOwner(documentId, ownerId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }
  return listJobsForDocument(documentId);
}

export async function getDocumentStats(ownerId: string): Promise<DocumentStats> {
  return getDocumentStatsForOwner(ownerId);
}
