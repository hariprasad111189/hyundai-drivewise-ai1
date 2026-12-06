import { createHash } from 'node:crypto';
import { env } from '../../config/env.js';
import { getSupabaseAdmin, isSupabaseConfigured } from '../../config/supabase.js';
import { logger } from '../../utils/logger.js';
import {
  getEmbeddingClient,
  type EmbedCallStats,
  type GeminiEmbeddingClient,
} from './embedding.client.js';
import { EmbeddingValidationError } from './errors.js';

export type EmbeddingJobMetrics = {
  embedding_model: string;
  dimensions: number;
  embedded_chunks: number;
  reused_embeddings: number;
  api_requests: number;
  embedding_ms: number;
  retries: number;
};

type ChunkToEmbedRow = {
  id: string;
  chunk_index: number;
  content: string;
  content_hash: string | null;
};

type CachedChunkEmbeddingRow = {
  content_hash: string;
  embedding: string | number[];
};

export function computeContentHash(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

export function formatPgVectorLiteral(vector: number[]): string {
  if (vector.length === 0) {
    throw new EmbeddingValidationError('Cannot serialize empty embedding vector');
  }
  for (let i = 0; i < vector.length; i += 1) {
    if (!Number.isFinite(vector[i])) {
      throw new EmbeddingValidationError(`Non-finite embedding value at index ${i}`);
    }
  }
  return `[${vector.join(',')}]`;
}

function normalizeCachedEmbeddingLiteral(raw: string | number[]): string {
  if (typeof raw === 'string') {
    return raw;
  }
  return formatPgVectorLiteral(raw);
}

/**
 * Startup check: verify public.document_chunks.embedding vector dimension equals
 * EMBEDDING_DIMENSIONS. Skipped in tests.
 */
export async function verifyEmbeddingVectorDimension(): Promise<void> {
  if (env.NODE_ENV === 'test' || !isSupabaseConfigured()) {
    return;
  }

  try {
    const { data, error } = await getSupabaseAdmin().rpc('get_chunk_embedding_dimension');
    if (error) {
      logger.warn(
        { err: error.message },
        'Unable to verify database vector dimension (ensure migration 008_embeddings.sql is applied)',
      );
      return;
    }

    const dbDim = Number(data);
    if (!Number.isFinite(dbDim) || dbDim <= 0) {
      logger.warn({ dbDim }, 'Could not determine document_chunks.embedding dimension');
      return;
    }

    if (dbDim !== env.EMBEDDING_DIMENSIONS) {
      logger.error(
        {
          databaseDimension: dbDim,
          configuredDimension: env.EMBEDDING_DIMENSIONS,
        },
        `Embedding dimension mismatch: database vector(${dbDim}) does not match EMBEDDING_DIMENSIONS=${env.EMBEDDING_DIMENSIONS}`,
      );
    } else {
      logger.info(
        { dimensions: dbDim, model: env.GEMINI_EMBEDDING_MODEL },
        'Verified database pgvector embedding dimension',
      );
    }
  } catch (error) {
    logger.warn({ err: error }, 'Startup embedding dimension check failed');
  }
}

/**
 * Idempotently embed all chunks for a document WHERE embedding IS NULL,
 * reusing existing owner embeddings with matching content_hash + embedding_model.
 */
export async function embedChunksForDocument(
  documentId: string,
  _jobId?: string,
  options?: {
    client?: GeminiEmbeddingClient;
    batchSize?: number;
    startProgress?: number;
    endProgress?: number;
  },
): Promise<EmbeddingJobMetrics> {
  const started = Date.now();
  const client = options?.client ?? getEmbeddingClient();
  const batchSize = Math.max(1, options?.batchSize ?? env.EMBEDDING_BATCH_SIZE);
  const startProgress = options?.startProgress ?? 60;
  const endProgress = options?.endProgress ?? 95;
  const admin = getSupabaseAdmin();

  const { data: doc, error: docError } = await admin
    .from('documents')
    .select('id, owner_id, chunk_count')
    .eq('id', documentId)
    .maybeSingle();

  if (docError || !doc) {
    throw new Error(`Failed to load document for embedding: ${docError?.message ?? 'not found'}`);
  }

  const ownerId = doc.owner_id as string;

  const { count: totalCountRaw, error: totalErr } = await admin
    .from('document_chunks')
    .select('id', { count: 'exact', head: true })
    .eq('document_id', documentId);

  if (totalErr) {
    throw new Error(`Failed to count document chunks: ${totalErr.message}`);
  }

  const { data: pendingRows, error: pendingError } = await admin
    .from('document_chunks')
    .select('id, chunk_index, content, content_hash')
    .eq('document_id', documentId)
    .is('embedding', null)
    .order('chunk_index', { ascending: true });

  if (pendingError) {
    throw new Error(`Failed to load unembedded chunks: ${pendingError.message}`);
  }

  const pending = (pendingRows as ChunkToEmbedRow[] | null) ?? [];
  const totalChunks = totalCountRaw ?? pending.length;
  let embeddedSoFar = Math.max(0, totalChunks - pending.length);
  let reusedEmbeddings = 0;
  const stats: EmbedCallStats = { apiRequests: 0, retries: 0 };

  if (pending.length === 0) {
    return {
      embedding_model: client.model,
      dimensions: client.dimensions,
      embedded_chunks: totalChunks,
      reused_embeddings: 0,
      api_requests: 0,
      embedding_ms: Date.now() - started,
      retries: 0,
    };
  }

  const sessionHashCache = new Map<string, string>();

  for (let i = 0; i < pending.length; i += batchSize) {
    const batch = pending.slice(i, i + batchSize);
    const hashes = batch.map((row) => row.content_hash ?? computeContentHash(row.content));
    const uniqueMissingHashes = Array.from(
      new Set(hashes.filter((h) => !sessionHashCache.has(h))),
    );

    if (uniqueMissingHashes.length > 0) {
      const { data: cachedRows, error: cacheError } = await admin
        .from('document_chunks')
        .select('content_hash, embedding')
        .eq('owner_id', ownerId)
        .eq('embedding_model', client.model)
        .not('embedding', 'is', null)
        .in('content_hash', uniqueMissingHashes);

      if (cacheError) {
        throw new Error(`Failed to query cached chunk embeddings: ${cacheError.message}`);
      }

      for (const cached of (cachedRows as CachedChunkEmbeddingRow[] | null) ?? []) {
        if (cached.content_hash && cached.embedding && !sessionHashCache.has(cached.content_hash)) {
          sessionHashCache.set(
            cached.content_hash,
            normalizeCachedEmbeddingLiteral(cached.embedding),
          );
        }
      }
    }

    const literalsByIdx: (string | null)[] = batch.map((_, idx) => {
      const hash = hashes[idx];
      return sessionHashCache.get(hash) ?? null;
    });

    const apiIndices: number[] = [];
    const apiHashSeenInBatch = new Map<string, number>();
    const textsToEmbed: string[] = [];

    for (let idx = 0; idx < batch.length; idx += 1) {
      if (literalsByIdx[idx] !== null) {
        reusedEmbeddings += 1;
        continue;
      }
      const hash = hashes[idx];
      if (apiHashSeenInBatch.has(hash)) {
        // Deduplicate within the same batch too.
        continue;
      }
      apiHashSeenInBatch.set(hash, textsToEmbed.length);
      apiIndices.push(idx);
      textsToEmbed.push(batch[idx].content);
    }

    if (textsToEmbed.length > 0) {
      const vectors = await client.embedDocuments(textsToEmbed, stats);
      for (let k = 0; k < apiIndices.length; k += 1) {
        const batchIdx = apiIndices[k];
        const hash = hashes[batchIdx];
        const literal = formatPgVectorLiteral(vectors[k]);
        sessionHashCache.set(hash, literal);
      }

      for (let idx = 0; idx < batch.length; idx += 1) {
        if (literalsByIdx[idx] === null) {
          const literal = sessionHashCache.get(hashes[idx]);
          if (!literal) {
            throw new Error('Missing generated embedding vector for chunk');
          }
          literalsByIdx[idx] = literal;
          if (!apiIndices.includes(idx)) {
            reusedEmbeddings += 1;
          }
        }
      }
    }

    const chunkIds = batch.map((row) => row.id);
    const embeddings = literalsByIdx as string[];

    const { error: rpcError } = await admin.rpc('set_chunk_embeddings', {
      chunk_ids: chunkIds,
      embeddings,
      model: client.model,
    });

    if (rpcError) {
      throw new Error(`Failed to persist chunk embeddings: ${rpcError.message}`);
    }

    embeddedSoFar += batch.length;

    const ratio = totalChunks > 0 ? Math.min(1, embeddedSoFar / totalChunks) : 1;
    const progress = Math.round(startProgress + ratio * (endProgress - startProgress));
    await admin
      .from('documents')
      .update({ progress })
      .eq('id', documentId);
  }

  return {
    embedding_model: client.model,
    dimensions: client.dimensions,
    embedded_chunks: embeddedSoFar,
    reused_embeddings: reusedEmbeddings,
    api_requests: stats.apiRequests,
    embedding_ms: Date.now() - started,
    retries: stats.retries,
  };
}
