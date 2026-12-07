import { supabase } from './supabase';

const DEFAULT_BASE_URL = 'http://localhost:4000';
const DEFAULT_TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(status: number, code: string, message: string, retryable?: boolean) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryable =
      typeof retryable === 'boolean'
        ? retryable
        : status === 0 || status === 408 || status === 429 || status >= 500;
  }
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiFailure {
  success: false;
  error: {
    code: string;
    message: string;
    retryable?: boolean;
  };
}

type ApiEnvelope<T> = ApiSuccess<T> | ApiFailure;

function getBaseUrl(): string {
  return import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || DEFAULT_BASE_URL;
}

async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

async function handleUnauthorized(): Promise<void> {
  await supabase.auth.signOut();
  const path = window.location.pathname;
  if (!path.startsWith('/login') && !path.startsWith('/register')) {
    window.location.assign('/login');
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const token = await getAccessToken();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${getBaseUrl()}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });

    let body: ApiEnvelope<T> | null = null;
    try {
      body = (await response.json()) as ApiEnvelope<T>;
    } catch {
      throw new ApiError(response.status, 'INVALID_JSON', 'Server returned a non-JSON response');
    }

    if (response.status === 401) {
      await handleUnauthorized();
      const code = body && !body.success ? body.error.code : 'UNAUTHORIZED';
      const message =
        body && !body.success ? body.error.message : 'Authentication required';
      throw new ApiError(401, code, message, false);
    }

    if (!response.ok || !body.success) {
      const code = body && !body.success ? body.error.code : 'HTTP_ERROR';
      const message =
        body && !body.success
          ? body.error.message
          : `Request failed with status ${response.status}`;
      const retryable = body && !body.success ? body.error.retryable : undefined;
      throw new ApiError(response.status, code, message, retryable);
    }

    return body.data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError(408, 'TIMEOUT', 'Request timed out. Please try again.', true);
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the API', true);
  } finally {
    clearTimeout(timeout);
  }
}
