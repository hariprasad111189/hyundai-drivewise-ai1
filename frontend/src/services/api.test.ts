import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch, resetColdStartStateForTest, shouldRetryQuery } from './api';

const toastInfoMock = vi.fn();
const toastDismissMock = vi.fn();

vi.mock('sonner', () => ({
  toast: {
    info: (...args: unknown[]) => toastInfoMock(...args),
    dismiss: (...args: unknown[]) => toastDismissMock(...args),
  },
}));

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'tok-1' } } }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
  },
}));

describe('apiFetch free-tier cold start handling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetColdStartStateForTest();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows waking-up toast after >5s and supports slow first request up to 90s', async () => {
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve({
              ok: true,
              status: 200,
              json: async () => ({ success: true, data: { status: 'ok' } }),
            });
          }, 12_000);
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const promise = apiFetch<{ status: string }>('/api/health');

    await vi.advanceTimersByTimeAsync(5_100);
    expect(toastInfoMock).toHaveBeenCalledWith(
      'The server is waking up (free hosting). This can take up to a minute.',
      expect.objectContaining({ id: 'drivewise-cold-start-notice' }),
    );

    await vi.advanceTimersByTimeAsync(7_500);
    const result = await promise;
    expect(result).toEqual({ status: 'ok' });
    expect(toastDismissMock).toHaveBeenCalledWith('drivewise-cold-start-notice');
  });

  it('automatically retries once on an initial transient cold-start failure', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network down while spinning up'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { ok: true } }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const promise = apiFetch<{ ok: boolean }>('/api/auth/me');
    await vi.advanceTimersByTimeAsync(300);

    const data = await promise;
    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not automatically retry client errors such as authentication rate limits', () => {
    expect(shouldRetryQuery(0, new ApiError(401, 'UNAUTHORIZED', 'Unauthorized'))).toBe(false);
    expect(shouldRetryQuery(0, new ApiError(429, 'RATE_LIMIT_EXCEEDED', 'Rate limited'))).toBe(
      false,
    );
    expect(shouldRetryQuery(0, new ApiError(500, 'INTERNAL_SERVER_ERROR', 'Unavailable'))).toBe(
      true,
    );
    expect(shouldRetryQuery(3, new ApiError(500, 'INTERNAL_SERVER_ERROR', 'Unavailable'))).toBe(
      false,
    );
  });
});
