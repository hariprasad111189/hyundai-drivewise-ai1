import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { PdfProcessingError } from '../services/pdf/errors.js';
import { EmbeddingApiError, EmbeddingValidationError } from '../services/embeddings/errors.js';
import { embedChunksForDocument } from '../services/embeddings/embedding.service.js';
import { extractPdfPages } from '../services/pdf/extractor.js';
import { cleanPages } from '../services/pdf/cleaner.js';
import { chunkPages } from '../services/pdf/chunker.js';
import { detectMetadata } from '../services/pdf/metadata-detector.js';
import {
  claimNextProcessingJob,
  deletePagesAndChunks,
  downloadBrochurePdf,
  findDocumentById,
  finishProcessingJob,
  insertDocumentChunks,
  insertDocumentPages,
  requeueStaleProcessingJobs,
  updateDocumentProcessingState,
  verifyDocumentEmbeddings,
} from '../repositories/processing.repository.js';
import type { ProcessingJobRow } from '../types/documents.js';

const POLL_INTERVAL_MS = 3_000;
const MAX_ATTEMPTS = 3;

type WorkerOptions = {
  concurrency?: number;
  pollIntervalMs?: number;
  enabled?: boolean;
};

let kickResolver: (() => void) | null = null;
let stopping = false;
let running = false;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let active = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function waitForKickOrTimeout(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      kickResolver = null;
      resolve();
    }, ms);

    kickResolver = () => {
      clearTimeout(timer);
      kickResolver = null;
      resolve();
    };
  });
}

/** Wake the worker immediately after upload/reprocess. */
export function kickDocumentWorker(): void {
  if (kickResolver) {
    kickResolver();
  }
}

function backoffMs(attempt: number): number {
  return Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt - 1));
}

async function withProcessingTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new PdfProcessingError(
              'PDF_EXTRACT_FAILED',
              `Document processing exceeded ${Math.round(timeoutMs / 1000)}s limit`,
              false,
            ),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

async function runExtractionStage(document: {
  id: string;
  owner_id: string;
  storage_path: string;
  display_name: string;
  vehicle_model: string | null;
  model_year: number | null;
  category: string;
}) {
  let pdfBuffer: Buffer | null = await downloadBrochurePdf(document.storage_path);
  const extractionStarted = Date.now();
  const rawPages = await extractPdfPages(pdfBuffer);
  // Allow GC to reclaim raw PDF bytes before cleaning, chunking, and embedding.
  pdfBuffer = null;
  const extractionMs = Date.now() - extractionStarted;

  await updateDocumentProcessingState(document.id, {
    status: 'extracting',
    progress: 40,
  });

  const cleaned = cleanPages(
    rawPages.map((page) => ({ pageNumber: page.pageNumber, text: page.text })),
  );

  await updateDocumentProcessingState(document.id, {
    status: 'processing',
    progress: 55,
  });

  const detected = detectMetadata(
    cleaned.map((page) => ({ pageNumber: page.pageNumber, text: page.cleanedText })),
  );
  const variantTokens = detected.variants.map((v) => v.value);

  const chunkingStarted = Date.now();
  const chunks = chunkPages(
    cleaned.map((page) => ({
      pageNumber: page.pageNumber,
      text: page.cleanedText,
      isEmpty: page.isEmpty,
    })),
    {
      displayName: document.display_name,
      vehicleModel: document.vehicle_model,
      modelYear: document.model_year,
      category: document.category,
    },
    {
      chunkSize: env.CHUNK_SIZE,
      chunkOverlap: env.CHUNK_OVERLAP,
      variantTokens,
    },
  );
  const chunkingMs = Date.now() - chunkingStarted;

  // Idempotent replace of prior extraction output.
  await deletePagesAndChunks(document.id);
  await insertDocumentPages(
    document.id,
    cleaned.map((page) => ({
      pageNumber: page.pageNumber,
      text: page.cleanedText,
      charCount: page.charCount,
      isEmpty: page.isEmpty,
    })),
  );

  await insertDocumentChunks(document.id, document.owner_id, chunks, {
    vehicleModel: document.vehicle_model,
    modelYear: document.model_year,
  });

  const emptyPages = cleaned.filter((page) => page.isEmpty).length;
  const emptyRatio = cleaned.length > 0 ? emptyPages / cleaned.length : 0;
  const avgChunkChars =
    chunks.length > 0
      ? Math.round(chunks.reduce((sum, c) => sum + c.content.length, 0) / chunks.length)
      : 0;
  const warnings: string[] = [];
  if (emptyRatio > 0.4) {
    warnings.push('ocr_recommended');
  }

  return {
    cleanedCount: cleaned.length,
    chunkCount: chunks.length,
    extractionMetrics: {
      pages: cleaned.length,
      empty_pages: emptyPages,
      empty_page_ratio: Number(emptyRatio.toFixed(3)),
      chunk_count: chunks.length,
      avg_chunk_chars: avgChunkChars,
      extraction_ms: extractionMs,
      chunking_ms: chunkingMs,
      detected_metadata: detected,
      warnings,
    },
  };
}

async function processJob(job: ProcessingJobRow): Promise<void> {
  const started = Date.now();
  const document = await findDocumentById(job.document_id);
  if (!document) {
    await finishProcessingJob(job.id, {
      status: 'failed',
      error_message: 'Document not found for job',
      metrics: { permanent: true },
    });
    return;
  }

  let chunkStageCompleted = job.metrics?.mode === 'embeddings_only';
  let expectedChunkCount = document.chunk_count ?? 0;
  let extractionMetrics: Record<string, unknown> = {
    mode: chunkStageCompleted ? 'embeddings_only' : 'full',
  };

  try {
    await withProcessingTimeout(
      (async () => {
        if (!chunkStageCompleted) {
          await updateDocumentProcessingState(document.id, {
            status: 'extracting',
            progress: 10,
            error_message: null,
          });

          const stageResult = await runExtractionStage(document);
          expectedChunkCount = stageResult.chunkCount;
          extractionMetrics = stageResult.extractionMetrics;

          await updateDocumentProcessingState(document.id, {
            status: 'chunked',
            progress: 60,
            page_count: stageResult.cleanedCount,
            chunk_count: stageResult.chunkCount,
            error_message: null,
          });
          chunkStageCompleted = true;
        }

        await updateDocumentProcessingState(document.id, {
          status: 'generating_embeddings',
          progress: 60,
          error_message: null,
        });

        const embeddingMetrics = await embedChunksForDocument(document.id, job.id, {
          startProgress: 60,
          endProgress: 95,
        });

        await updateDocumentProcessingState(document.id, {
          status: 'indexing',
          progress: 95,
        });

        const verification = await verifyDocumentEmbeddings(document.id);
        if (
          verification.embedded_chunks !== verification.total_chunks ||
          (expectedChunkCount > 0 && verification.embedded_chunks !== expectedChunkCount)
        ) {
          throw new Error(
            `Embedding verification mismatch: ${verification.embedded_chunks}/${verification.total_chunks} embedded`,
          );
        }

        const metrics = {
          ...extractionMetrics,
          ...embeddingMetrics,
          total_ms: Date.now() - started,
        };

        await updateDocumentProcessingState(document.id, {
          status: 'completed',
          progress: 100,
          error_message: null,
        });

        await finishProcessingJob(job.id, {
          status: 'completed',
          metrics,
        });

        logger.info(
          {
            documentId: document.id,
            jobId: job.id,
            embeddedChunks: embeddingMetrics.embedded_chunks,
            reusedEmbeddings: embeddingMetrics.reused_embeddings,
            model: embeddingMetrics.embedding_model,
          },
          'Document processing and embedding completed',
        );
      })(),
      env.DOCUMENT_PROCESSING_TIMEOUT_MS,
    );
  } catch (error) {
    const permanent =
      error instanceof PdfProcessingError ||
      error instanceof EmbeddingApiError ||
      error instanceof EmbeddingValidationError
        ? error.permanent
        : false;
    const message =
      error instanceof Error
        ? error.message
        : 'Document processing failed';

    const attempts = job.attempt;
    const shouldRetry = !permanent && attempts < MAX_ATTEMPTS;

    if (shouldRetry) {
      await updateDocumentProcessingState(document.id, {
        status: 'pending',
        progress: chunkStageCompleted ? 55 : 0,
        error_message: `Retrying after error: ${message}`,
      });
      await finishProcessingJob(job.id, {
        status: 'failed',
        error_message: message,
        metrics: {
          retryable: true,
          attempt: attempts,
          ...(chunkStageCompleted ? { mode: 'embeddings_only' } : {}),
        },
      });

      // Re-queue a fresh job after backoff (preserving any already-embedded chunks).
      await sleep(backoffMs(attempts));
      const { insertProcessingJob } = await import(
        '../repositories/document.repository.js'
      );
      await insertProcessingJob({
        documentId: document.id,
        status: 'queued',
        attempt: attempts,
        metrics: chunkStageCompleted ? { mode: 'embeddings_only' } : {},
      });
      kickDocumentWorker();
      return;
    }

    await updateDocumentProcessingState(document.id, {
      status: 'failed',
      ...(chunkStageCompleted ? {} : { progress: 0 }),
      error_message: message,
    });
    await finishProcessingJob(job.id, {
      status: 'failed',
      error_message: message,
      metrics: {
        ...extractionMetrics,
        permanent,
        attempt: attempts,
        total_ms: Date.now() - started,
      },
    });

    logger.error({ err: error, documentId: document.id, jobId: job.id }, 'Document processing failed');
  }
}

async function tick(): Promise<void> {
  if (active || stopping) return;
  active = true;
  try {
    const job = await claimNextProcessingJob();
    if (job) {
      await processJob(job);
    }
  } catch (error) {
    logger.error({ err: error }, 'Document worker tick failed');
  } finally {
    active = false;
  }
}

async function loop(pollIntervalMs: number): Promise<void> {
  while (!stopping) {
    await tick();
    if (stopping) break;
    await waitForKickOrTimeout(pollIntervalMs);
  }
}

export async function startDocumentWorker(options: WorkerOptions = {}): Promise<void> {
  // Tests stay off unless explicitly enabled: true.
  if (options.enabled === false) return;
  if (env.NODE_ENV === 'test' && options.enabled !== true) return;
  if (running) return;

  running = true;
  stopping = false;
  const pollIntervalMs = options.pollIntervalMs ?? POLL_INTERVAL_MS;

  try {
    const requeued = await requeueStaleProcessingJobs(10);
    if (requeued > 0) {
      logger.info({ requeued }, 'Requeued stale processing jobs');
    }
  } catch (error) {
    logger.warn({ err: error }, 'Unable to requeue stale jobs on worker start');
  }

  logger.info({ pollIntervalMs }, 'Document processing worker started');
  void loop(pollIntervalMs);
}

export async function stopDocumentWorker(): Promise<void> {
  stopping = true;
  kickDocumentWorker();
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  // Wait briefly for in-flight job.
  const deadline = Date.now() + 15_000;
  while (active && Date.now() < deadline) {
    await sleep(100);
  }
  running = false;
  logger.info('Document processing worker stopped');
}
