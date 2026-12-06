import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { runSearchTest } from '../src/services/embeddings/search.service.js';
import { searchTestHandler } from '../src/controllers/search.controller.js';
import type { GeminiEmbeddingClient } from '../src/services/embeddings/embedding.client.js';

const rpcMock = vi.fn();
const docsSelectMock = vi.fn();

vi.mock('../src/config/supabase.js', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({
    rpc: (fn: string, params: Record<string, unknown>) => rpcMock(fn, params),
    from: (table: string) => {
      if (table === 'documents') {
        return {
          select: () => ({
            eq: (_col: string, ownerId: string) => ({
              in: (_inCol: string, ids: string[]) => docsSelectMock(ownerId, ids),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

const unitVector = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));

describe('search test service & controller', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    docsSelectMock.mockReset();
  });

  it('enforces owner isolation in vector mode and resolves document titles', async () => {
    const ownerA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const ownerB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

    rpcMock.mockResolvedValue({
      data: [
        {
          id: 'chunk-a',
          document_id: 'doc-a',
          owner_id: ownerA,
          chunk_index: 0,
          page_start: 2,
          page_end: 2,
          content: 'Creta SX(O) comes with panoramic sunroof.',
          embedding_model: 'gemini-embedding-001',
          vehicle_model: 'creta',
          model_year: 2024,
          variant: 'SX(O)',
          token_estimate: 10,
          similarity: 0.9123,
        },
        {
          // Even if a rogue row were returned by RPC, service filters owner_id === ownerA.
          id: 'chunk-b',
          document_id: 'doc-b',
          owner_id: ownerB,
          chunk_index: 0,
          page_start: 1,
          page_end: 1,
          content: 'Secret user B brochure',
          embedding_model: 'gemini-embedding-001',
          vehicle_model: 'i20',
          model_year: 2024,
          variant: null,
          token_estimate: 5,
          similarity: 0.99,
        },
      ],
      error: null,
    });
    docsSelectMock.mockResolvedValue({
      data: [{ id: 'doc-a', display_name: 'Creta 2024 Brochure' }],
      error: null,
    });

    const mockClient = {
      model: 'gemini-embedding-001',
      dimensions: 768,
      embedQuery: vi.fn().mockResolvedValue(unitVector),
    } as unknown as GeminiEmbeddingClient;

    const response = await runSearchTest(
      ownerA,
      { query: 'panoramic sunroof', topK: 5, mode: 'vector' },
      { client: mockClient },
    );

    expect(rpcMock).toHaveBeenCalledWith(
      'match_chunks',
      expect.objectContaining({
        filter_owner: ownerA,
        match_count: 5,
      }),
    );
    expect(response.results).toHaveLength(1);
    expect(response.results[0]).toMatchObject({
      documentId: 'doc-a',
      documentName: 'Creta 2024 Brochure',
      pageStart: 2,
      similarity: 0.9123,
    });
    expect(response.embeddingModel).toBe('gemini-embedding-001');
  });

  it('supports hybrid mode calling hybrid_search_chunks', async () => {
    const ownerA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    rpcMock.mockResolvedValue({ data: [], error: null });

    const mockClient = {
      model: 'gemini-embedding-001',
      dimensions: 768,
      embedQuery: vi.fn().mockResolvedValue(unitVector),
    } as unknown as GeminiEmbeddingClient;

    const response = await runSearchTest(
      ownerA,
      { query: 'ADAS level 2', topK: 3, mode: 'hybrid', model: 'creta' },
      { client: mockClient },
    );

    expect(rpcMock).toHaveBeenCalledWith(
      'hybrid_search_chunks',
      expect.objectContaining({
        query_text: 'ADAS level 2',
        match_count: 3,
        filter_owner: ownerA,
        filter_model: 'creta',
      }),
    );
    expect(response.mode).toBe('hybrid');
    expect(response.totalMatches).toBe(0);
  });

  it('rejects unauthenticated requests and short queries in searchTestHandler', async () => {
    const nextUnauth = vi.fn();
    await searchTestHandler(
      { body: { query: 'Creta sunroof' } } as Request,
      {} as Response,
      nextUnauth as unknown as NextFunction,
    );
    expect(nextUnauth).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 401, code: 'UNAUTHORIZED' }),
    );

    const nextInvalid = vi.fn();
    await searchTestHandler(
      {
        user: { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' },
        body: { query: 'hi' },
      } as unknown as Request,
      {} as Response,
      nextInvalid as unknown as NextFunction,
    );
    expect(nextInvalid).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
    );
  });
});
