import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';

const embedQueryMock = vi.fn();

vi.mock('../src/config/env.js', async () => {
  const actual = await vi.importActual<typeof import('../src/config/env.js')>('../src/config/env.js');
  return {
    ...actual,
    env: {
      ...actual.env,
      GEMINI_API_KEY: 'test-gemini-key',
    },
  };
});

vi.mock('../src/config/supabase.js', () => ({
  isSupabaseConfigured: () => false,
  getSupabaseAdmin: vi.fn(),
}));

vi.mock('../src/services/embeddings/embedding.client.js', () => ({
  getEmbeddingClient: () => ({
    embedQuery: (...args: unknown[]) => embedQueryMock(...args),
  }),
}));

describe('GET /api/ready gemini check', () => {
  beforeEach(async () => {
    embedQueryMock.mockReset();
    const { resetGeminiReadyCacheForTest } = await import('../src/controllers/health.controller.js');
    resetGeminiReadyCacheForTest();
  });

  it('caches gemini ok status for 5 minutes without repeating API calls', async () => {
    embedQueryMock.mockResolvedValue([1, 0, 0]);
    const { getReady } = await import('../src/controllers/health.controller.js');

    const payloads: unknown[] = [];
    const makeRes = () =>
      ({
        status: () => ({
          json: (body: unknown) => payloads.push(body),
        }),
        json: (body: unknown) => payloads.push(body),
      }) as unknown as Response;

    await getReady({} as Request, makeRes());
    await getReady({} as Request, makeRes());

    expect(embedQueryMock).toHaveBeenCalledTimes(1);
    expect((payloads[0] as { data: { checks: { gemini: string } } }).data.checks.gemini).toBe('ok');
    expect((payloads[1] as { data: { checks: { gemini: string } } }).data.checks.gemini).toBe('ok');
  });

  it('reports error when gemini readiness probe fails', async () => {
    embedQueryMock.mockRejectedValue(new Error('Invalid key'));
    const { getReady } = await import('../src/controllers/health.controller.js');

    const payloads: unknown[] = [];
    const res = {
      status: () => ({
        json: (body: unknown) => payloads.push(body),
      }),
      json: (body: unknown) => payloads.push(body),
    } as unknown as Response;

    await getReady({} as Request, res);
    expect((payloads[0] as { data: { checks: { gemini: string } } }).data.checks.gemini).toBe(
      'error',
    );
  });

  it('reports not_configured when GEMINI_API_KEY is absent', async () => {
    const { env } = await import('../src/config/env.js');
    const previous = env.GEMINI_API_KEY;
    env.GEMINI_API_KEY = undefined;
    try {
      const { getReady } = await import('../src/controllers/health.controller.js');
      const payloads: unknown[] = [];
      const res = {
        status: () => ({
          json: (body: unknown) => payloads.push(body),
        }),
        json: (body: unknown) => payloads.push(body),
      } as unknown as Response;

      await getReady({} as Request, res);
      expect((payloads[0] as { data: { checks: { gemini: string } } }).data.checks.gemini).toBe(
        'not_configured',
      );
      expect(embedQueryMock).not.toHaveBeenCalled();
    } finally {
      env.GEMINI_API_KEY = previous;
    }
  });
});
