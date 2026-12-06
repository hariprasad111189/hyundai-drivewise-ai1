import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeContentHash,
  embedChunksForDocument,
} from '../src/services/embeddings/embedding.service.js';
import type { GeminiEmbeddingClient } from '../src/services/embeddings/embedding.client.js';

type StoredChunk = {
  id: string;
  document_id: string;
  owner_id: string;
  chunk_index: number;
  content: string;
  content_hash: string;
  embedding: string | null;
  embedding_model: string | null;
};

let store: StoredChunk[] = [];
const rpcMock = vi.fn();
const docUpdateMock = vi.fn();

vi.mock('../src/config/supabase.js', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({
    rpc: (fn: string, args: Record<string, unknown>) => rpcMock(fn, args),
    from: (table: string) => {
      if (table === 'documents') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'doc-1', owner_id: 'owner-1', chunk_count: store.length },
                error: null,
              }),
            }),
          }),
          update: (patch: Record<string, unknown>) => ({
            eq: async () => {
              docUpdateMock(patch);
              return { error: null };
            },
          }),
        };
      }

      if (table === 'document_chunks') {
        return {
          select: (_cols: string, opts?: { count?: string; head?: boolean }) => {
            if (opts?.head) {
              return {
                eq: (_col: string, docId: string) =>
                  Promise.resolve({
                    count: store.filter((c) => c.document_id === docId).length,
                    error: null,
                  }),
              };
            }

            // Pending NULL chunks query OR owner cache query
            const filters: {
              docId?: string;
              ownerId?: string;
              model?: string;
              isNull?: boolean;
              notNull?: boolean;
              hashes?: string[];
            } = {};

            const builder = {
              eq(col: string, val: string) {
                if (col === 'document_id') filters.docId = val;
                if (col === 'owner_id') filters.ownerId = val;
                if (col === 'embedding_model') filters.model = val;
                return builder;
              },
              is(col: string, val: null) {
                if (col === 'embedding' && val === null) filters.isNull = true;
                return builder;
              },
              not(col: string, op: string, val: null) {
                if (col === 'embedding' && op === 'is' && val === null) filters.notNull = true;
                return builder;
              },
              in(col: string, vals: string[]) {
                if (col === 'content_hash') filters.hashes = vals;
                return Promise.resolve({
                  data: store.filter(
                    (c) =>
                      (!filters.ownerId || c.owner_id === filters.ownerId) &&
                      (!filters.model || c.embedding_model === filters.model) &&
                      (!filters.notNull || c.embedding !== null) &&
                      (!filters.hashes || filters.hashes.includes(c.content_hash)),
                  ),
                  error: null,
                });
              },
              order() {
                return Promise.resolve({
                  data: store
                    .filter(
                      (c) =>
                        (!filters.docId || c.document_id === filters.docId) &&
                        (!filters.isNull || c.embedding === null),
                    )
                    .sort((a, b) => a.chunk_index - b.chunk_index),
                  error: null,
                });
              },
            };
            return builder;
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

function makeUnitVec(seed: number): number[] {
  const arr = Array.from({ length: 768 }, (_, i) => (i === 0 ? seed : 0.01));
  const norm = Math.sqrt(arr.reduce((s, v) => s + v * v, 0));
  return arr.map((v) => v / norm);
}

describe('embedChunksForDocument', () => {
  beforeEach(() => {
    store = [];
    rpcMock.mockReset();
    docUpdateMock.mockReset();

    rpcMock.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'set_chunk_embeddings') {
        const ids = args.chunk_ids as string[];
        const embeddings = args.embeddings as string[];
        const model = args.model as string;
        for (let i = 0; i < ids.length; i += 1) {
          const row = store.find((c) => c.id === ids[i]);
          if (row) {
            row.embedding = embeddings[i];
            row.embedding_model = model;
          }
        }
        return { data: ids.length, error: null };
      }
      return { data: null, error: null };
    });
  });

  it('batches NULL chunks only, skips already-embedded chunks, and updates progress', async () => {
    store = [
      {
        id: 'c0',
        document_id: 'doc-1',
        owner_id: 'owner-1',
        chunk_index: 0,
        content: 'Already embedded chunk',
        content_hash: computeContentHash('Already embedded chunk'),
        embedding: '[0.1,0.2]',
        embedding_model: 'gemini-embedding-001',
      },
      {
        id: 'c1',
        document_id: 'doc-1',
        owner_id: 'owner-1',
        chunk_index: 1,
        content: 'Chunk one text',
        content_hash: computeContentHash('Chunk one text'),
        embedding: null,
        embedding_model: null,
      },
      {
        id: 'c2',
        document_id: 'doc-1',
        owner_id: 'owner-1',
        chunk_index: 2,
        content: 'Chunk two text',
        content_hash: computeContentHash('Chunk two text'),
        embedding: null,
        embedding_model: null,
      },
      {
        id: 'c3',
        document_id: 'doc-1',
        owner_id: 'owner-1',
        chunk_index: 3,
        content: 'Chunk three text',
        content_hash: computeContentHash('Chunk three text'),
        embedding: null,
        embedding_model: null,
      },
    ];

    const embedDocuments = vi.fn(async (texts: string[], stats?: { apiRequests: number; retries: number }) => {
      if (stats) stats.apiRequests += 1;
      return texts.map((_, idx) => makeUnitVec(idx + 1));
    });

    const mockClient = {
      model: 'gemini-embedding-001',
      dimensions: 768,
      embedDocuments,
    } as unknown as GeminiEmbeddingClient;

    const metrics = await embedChunksForDocument('doc-1', 'job-1', {
      client: mockClient,
      batchSize: 2,
    });

    // Only 3 NULL chunks embedded across 2 batches (size 2 + size 1)
    expect(embedDocuments).toHaveBeenCalledTimes(2);
    expect(embedDocuments).toHaveBeenNthCalledWith(1, ['Chunk one text', 'Chunk two text'], expect.any(Object));
    expect(embedDocuments).toHaveBeenNthCalledWith(2, ['Chunk three text'], expect.any(Object));
    expect(metrics.embedded_chunks).toBe(4);
    expect(metrics.api_requests).toBe(2);
    expect(store.every((c) => c.embedding !== null)).toBe(true);
    expect(docUpdateMock).toHaveBeenCalledWith({ progress: 95 });
  });

  it('reuses existing owner embeddings with identical content_hash and model without calling API', async () => {
    const sharedText = 'Identical Hyundai Creta disclaimer text';
    const hash = computeContentHash(sharedText);

    store = [
      {
        id: 'other-doc-chunk',
        document_id: 'doc-old',
        owner_id: 'owner-1',
        chunk_index: 0,
        content: sharedText,
        content_hash: hash,
        embedding: `[${makeUnitVec(5).join(',')}]`,
        embedding_model: 'gemini-embedding-001',
      },
      {
        id: 'c-new',
        document_id: 'doc-1',
        owner_id: 'owner-1',
        chunk_index: 0,
        content: sharedText,
        content_hash: hash,
        embedding: null,
        embedding_model: null,
      },
    ];

    const embedDocuments = vi.fn();
    const mockClient = {
      model: 'gemini-embedding-001',
      dimensions: 768,
      embedDocuments,
    } as unknown as GeminiEmbeddingClient;

    const metrics = await embedChunksForDocument('doc-1', 'job-2', {
      client: mockClient,
      batchSize: 20,
    });

    expect(embedDocuments).not.toHaveBeenCalled();
    expect(metrics.reused_embeddings).toBe(1);
    expect(metrics.api_requests).toBe(0);
    expect(store[1]?.embedding).toBe(store[0]?.embedding);
  });
});
