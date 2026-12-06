import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const claimNext = vi.fn();
const requeueStale = vi.fn();
const findDocumentById = vi.fn();
const updateState = vi.fn();
const finishJob = vi.fn();
const deletePagesAndChunks = vi.fn();
const insertPages = vi.fn();
const insertChunks = vi.fn();
const downloadPdf = vi.fn();
const insertProcessingJob = vi.fn();
const verifyEmbeddings = vi.fn();
const embedChunksForDocument = vi.fn();

vi.mock('../src/repositories/processing.repository.js', () => ({
  claimNextProcessingJob: (...args: unknown[]) => claimNext(...args),
  requeueStaleProcessingJobs: (...args: unknown[]) => requeueStale(...args),
  findDocumentById: (...args: unknown[]) => findDocumentById(...args),
  updateDocumentProcessingState: (...args: unknown[]) => updateState(...args),
  finishProcessingJob: (...args: unknown[]) => finishJob(...args),
  deletePagesAndChunks: (...args: unknown[]) => deletePagesAndChunks(...args),
  insertDocumentPages: (...args: unknown[]) => insertPages(...args),
  insertDocumentChunks: (...args: unknown[]) => insertChunks(...args),
  downloadBrochurePdf: (...args: unknown[]) => downloadPdf(...args),
  verifyDocumentEmbeddings: (...args: unknown[]) => verifyEmbeddings(...args),
}));

vi.mock('../src/services/embeddings/embedding.service.js', () => ({
  embedChunksForDocument: (...args: unknown[]) => embedChunksForDocument(...args),
}));

vi.mock('../src/repositories/document.repository.js', () => ({
  insertProcessingJob: (...args: unknown[]) => insertProcessingJob(...args),
}));

async function tinyPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([300, 400]);
  page.drawText('Alcazar brochure content for worker test.', { x: 24, y: 360, size: 12, font });
  return Buffer.from(await pdf.save());
}

describe('document worker pipeline', () => {
  beforeEach(() => {
    vi.resetModules();
    claimNext.mockReset();
    requeueStale.mockReset();
    findDocumentById.mockReset();
    updateState.mockReset();
    finishJob.mockReset();
    deletePagesAndChunks.mockReset();
    insertPages.mockReset();
    insertChunks.mockReset();
    downloadPdf.mockReset();
    insertProcessingJob.mockReset();
    verifyEmbeddings.mockReset();
    embedChunksForDocument.mockReset();
    requeueStale.mockResolvedValue(0);
    verifyEmbeddings.mockResolvedValue({ total_chunks: 1, embedded_chunks: 1 });
    embedChunksForDocument.mockResolvedValue({
      embedding_model: 'gemini-embedding-001',
      dimensions: 768,
      embedded_chunks: 1,
      reused_embeddings: 0,
      api_requests: 1,
      embedding_ms: 12,
      retries: 0,
    });
  });

  it('transitions pending job through extracting, chunked, generating_embeddings, indexing to completed', async () => {
    const buffer = await tinyPdf();
    const job = {
      id: 'job-1',
      document_id: 'doc-1',
      status: 'running',
      attempt: 1,
      started_at: new Date().toISOString(),
      finished_at: null,
      error_message: null,
      metrics: {},
      created_at: new Date().toISOString(),
    };
    const document = {
      id: 'doc-1',
      owner_id: 'owner-1',
      vehicle_id: null,
      original_filename: 'a.pdf',
      display_name: 'Alcazar',
      vehicle_model: 'alcazar',
      model_year: 2024,
      variant_coverage: null,
      category: 'brochure',
      storage_path: 'owner-1/doc-1.pdf',
      file_size_bytes: buffer.length,
      mime_type: 'application/pdf',
      file_hash: 'abc',
      status: 'pending',
      progress: 0,
      page_count: null,
      chunk_count: null,
      error_message: null,
      published_date: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    claimNext.mockResolvedValueOnce(job).mockResolvedValueOnce(job).mockResolvedValue(null);
    findDocumentById.mockResolvedValue(document);
    downloadPdf.mockResolvedValue(buffer);
    deletePagesAndChunks.mockResolvedValue(undefined);
    insertPages.mockResolvedValue(undefined);
    insertChunks.mockResolvedValue(undefined);
    updateState.mockResolvedValue(undefined);
    finishJob.mockResolvedValue(undefined);

    const { startDocumentWorker, stopDocumentWorker, kickDocumentWorker } = await import(
      '../src/jobs/document-worker.js'
    );

    // Force-enabled path for test by calling process via kick after temporarily starting.
    // Worker skips auto-start when NODE_ENV=test; invoke claim loop manually via exported kick + internal tick.
    // Use dynamic import of process through start with enabled override.
    await startDocumentWorker({ enabled: true, pollIntervalMs: 50 });
    kickDocumentWorker();
    await new Promise((r) => setTimeout(r, 200));
    kickDocumentWorker();
    await new Promise((r) => setTimeout(r, 200));
    await stopDocumentWorker();

    expect(deletePagesAndChunks).toHaveBeenCalled();
    expect(insertPages).toHaveBeenCalled();
    expect(insertChunks).toHaveBeenCalled();
    expect(updateState).toHaveBeenCalledWith(
      'doc-1',
      expect.objectContaining({ status: 'chunked', progress: 60 }),
    );
    expect(updateState).toHaveBeenCalledWith(
      'doc-1',
      expect.objectContaining({ status: 'generating_embeddings', progress: 60 }),
    );
    expect(updateState).toHaveBeenCalledWith(
      'doc-1',
      expect.objectContaining({ status: 'indexing', progress: 95 }),
    );
    expect(updateState).toHaveBeenCalledWith(
      'doc-1',
      expect.objectContaining({ status: 'completed', progress: 100 }),
    );
    expect(finishJob).toHaveBeenCalledWith(
      'job-1',
      expect.objectContaining({ status: 'completed' }),
    );
  });

  it('keeps partial chunks and sets failed when embedding fails permanently', async () => {
    const buffer = await tinyPdf();
    const { EmbeddingApiError } = await import('../src/services/embeddings/errors.js');
    const job = {
      id: 'job-3',
      document_id: 'doc-3',
      status: 'running',
      attempt: 1,
      started_at: new Date().toISOString(),
      finished_at: null,
      error_message: null,
      metrics: {},
      created_at: new Date().toISOString(),
    };
    findDocumentById.mockResolvedValue({
      id: 'doc-3',
      owner_id: 'owner-1',
      vehicle_id: null,
      original_filename: 'a.pdf',
      display_name: 'Alcazar',
      vehicle_model: 'alcazar',
      model_year: 2024,
      variant_coverage: null,
      category: 'brochure',
      storage_path: 'owner-1/doc-3.pdf',
      file_size_bytes: buffer.length,
      mime_type: 'application/pdf',
      file_hash: 'abc',
      status: 'pending',
      progress: 0,
      page_count: null,
      chunk_count: null,
      error_message: null,
      published_date: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    claimNext.mockResolvedValueOnce(job).mockResolvedValue(null);
    downloadPdf.mockResolvedValue(buffer);
    deletePagesAndChunks.mockResolvedValue(undefined);
    insertPages.mockResolvedValue(undefined);
    insertChunks.mockResolvedValue(undefined);
    updateState.mockResolvedValue(undefined);
    finishJob.mockResolvedValue(undefined);
    embedChunksForDocument.mockRejectedValue(
      new EmbeddingApiError('EMBEDDING_CONFIG_ERROR', 'Invalid GEMINI_API_KEY', true),
    );

    const { startDocumentWorker, stopDocumentWorker, kickDocumentWorker } = await import(
      '../src/jobs/document-worker.js'
    );
    await startDocumentWorker({ enabled: true, pollIntervalMs: 50 });
    kickDocumentWorker();
    await new Promise((r) => setTimeout(r, 250));
    await stopDocumentWorker();

    // Only wiped once before extraction; never wiped after embedding failed.
    expect(deletePagesAndChunks).toHaveBeenCalledTimes(1);
    expect(updateState).toHaveBeenCalledWith(
      'doc-3',
      expect.objectContaining({ status: 'failed', error_message: 'Invalid GEMINI_API_KEY' }),
    );
  });

  it('sets failed status with message for permanent PDF errors', async () => {
    const job = {
      id: 'job-2',
      document_id: 'doc-2',
      status: 'running',
      attempt: 1,
      started_at: new Date().toISOString(),
      finished_at: null,
      error_message: null,
      metrics: {},
      created_at: new Date().toISOString(),
    };
    findDocumentById.mockResolvedValue({
      id: 'doc-2',
      owner_id: 'owner-1',
      vehicle_id: null,
      original_filename: 'bad.pdf',
      display_name: 'Bad',
      vehicle_model: 'creta',
      model_year: 2024,
      variant_coverage: null,
      category: 'brochure',
      storage_path: 'owner-1/doc-2.pdf',
      file_size_bytes: 10,
      mime_type: 'application/pdf',
      file_hash: 'bad',
      status: 'pending',
      progress: 0,
      page_count: null,
      chunk_count: null,
      error_message: null,
      published_date: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    claimNext.mockResolvedValueOnce(job).mockResolvedValue(null);
    downloadPdf.mockResolvedValue(Buffer.from('not-a-pdf'));
    updateState.mockResolvedValue(undefined);
    finishJob.mockResolvedValue(undefined);

    const { startDocumentWorker, stopDocumentWorker, kickDocumentWorker } = await import(
      '../src/jobs/document-worker.js'
    );
    await startDocumentWorker({ enabled: true, pollIntervalMs: 50 });
    kickDocumentWorker();
    await new Promise((r) => setTimeout(r, 200));
    await stopDocumentWorker();

    expect(updateState).toHaveBeenCalledWith(
      'doc-2',
      expect.objectContaining({ status: 'failed' }),
    );
    expect(finishJob).toHaveBeenCalledWith(
      'job-2',
      expect.objectContaining({ status: 'failed' }),
    );
  });
});
