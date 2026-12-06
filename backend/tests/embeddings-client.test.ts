import { describe, expect, it, vi } from 'vitest';
import {
  GeminiEmbeddingClient,
  MAX_EMBEDDING_INPUT_CHARS,
  TokenBucketLimiter,
  l2Normalize,
  prepareEmbeddingInput,
  validateAndNormalizeEmbedding,
} from '../src/services/embeddings/embedding.client.js';
import { EmbeddingApiError, EmbeddingValidationError } from '../src/services/embeddings/errors.js';

function makeVector(dims: number, fill = 1): number[] {
  return Array.from({ length: dims }, () => fill);
}

describe('embedding client validation & normalization', () => {
  it('L2-normalizes vectors to unit length', () => {
    const raw = [3, 4, ...makeVector(766, 0)];
    const normalized = l2Normalize(raw);
    const norm = Math.sqrt(normalized.reduce((acc, v) => acc + v * v, 0));

    expect(norm).toBeCloseTo(1, 6);
    expect(normalized[0]).toBeCloseTo(0.6, 6);
    expect(normalized[1]).toBeCloseTo(0.8, 6);
  });

  it('rejects wrong dimensions, NaN, and all-zero vectors', () => {
    expect(() => validateAndNormalizeEmbedding(makeVector(512, 1), 768)).toThrow(
      EmbeddingValidationError,
    );

    const withNaN = makeVector(768, 1);
    withNaN[10] = Number.NaN;
    expect(() => validateAndNormalizeEmbedding(withNaN, 768)).toThrow(EmbeddingValidationError);

    expect(() => validateAndNormalizeEmbedding(makeVector(768, 0), 768)).toThrow(
      EmbeddingValidationError,
    );
  });

  it('truncates oversized input safely without dropping', () => {
    const oversized = 'Hyundai Creta '.repeat(700);
    expect(oversized.length).toBeGreaterThan(MAX_EMBEDDING_INPUT_CHARS);
    const prepared = prepareEmbeddingInput(oversized);
    expect(prepared.length).toBeLessThanOrEqual(MAX_EMBEDDING_INPUT_CHARS);
    expect(prepared.length).toBeGreaterThan(MAX_EMBEDDING_INPUT_CHARS * 0.6);
  });
});

describe('TokenBucketLimiter', () => {
  it('waits when tokens are exhausted and refills over time', async () => {
    let clock = 1_000;
    const sleeps: number[] = [];
    const limiter = new TokenBucketLimiter(60, {
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    });

    for (let i = 0; i < 60; i += 1) {
      await limiter.acquire();
    }
    expect(sleeps).toHaveLength(0);

    await limiter.acquire();
    expect(sleeps.length).toBe(1);
    expect(sleeps[0]).toBeGreaterThanOrEqual(1_000);
  });
});

describe('GeminiEmbeddingClient retries and error handling', () => {
  it('retries on 429 honoring Retry-After and succeeds', async () => {
    const sleeps: number[] = [];
    const embedContent = vi
      .fn()
      .mockRejectedValueOnce({
        status: 429,
        message: '429 RESOURCE_EXHAUSTED',
        headers: { 'retry-after': '2' },
      })
      .mockResolvedValueOnce({
        embeddings: [{ values: makeVector(768, 2) }],
      });

    const client = new GeminiEmbeddingClient({
      apiKey: 'test-key',
      model: 'gemini-embedding-001',
      dimensions: 768,
      maxRetries: 3,
      requestsPerMinute: 120,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      sdk: { models: { embedContent } },
    });

    const stats = { apiRequests: 0, retries: 0 };
    const [vec] = await client.embedDocuments(['Creta SX(O) specs'], stats);

    expect(embedContent).toHaveBeenCalledTimes(2);
    expect(sleeps).toEqual([2000]);
    expect(stats.apiRequests).toBe(2);
    expect(stats.retries).toBe(1);
    expect(vec).toHaveLength(768);
    const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
    expect(norm).toBeCloseTo(1, 6);
  });

  it('does not retry permanent invalid API key errors', async () => {
    const embedContent = vi.fn().mockRejectedValue({
      status: 401,
      message: 'API_KEY_INVALID',
    });

    const client = new GeminiEmbeddingClient({
      apiKey: 'bad-key',
      model: 'gemini-embedding-001',
      dimensions: 768,
      maxRetries: 5,
      sleep: async () => undefined,
      sdk: { models: { embedContent } },
    });

    await expect(client.embedQuery('Creta price')).rejects.toBeInstanceOf(EmbeddingApiError);
    expect(embedContent).toHaveBeenCalledTimes(1);
  });
});
