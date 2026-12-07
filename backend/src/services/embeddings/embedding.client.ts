import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { redactSensitiveText } from '../../utils/redact.js';
import { EmbeddingApiError, EmbeddingValidationError } from './errors.js';

export const MAX_EMBEDDING_INPUT_CHARS = 7_500;
const REQUEST_TIMEOUT_MS = 30_000;

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export interface EmbedCallStats {
  apiRequests: number;
  retries: number;
}

export interface GenAiEmbeddingsSdk {
  models: {
    embedContent: (params: {
      model: string;
      contents: string | string[];
      config?: {
        outputDimensionality?: number;
        taskType?: string;
        abortSignal?: AbortSignal;
      };
    }) => Promise<{
      embeddings?: Array<{ values?: number[] }>;
    }>;
  };
}

/**
 * Simple in-process token-bucket rate limiter to respect Gemini RPM quotas.
 */
export class TokenBucketLimiter {
  private tokens: number;
  private lastRefillMs: number;
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly now: () => number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(
    requestsPerMinute: number,
    options?: {
      now?: () => number;
      sleep?: (ms: number) => Promise<void>;
    },
  ) {
    const rpm = Math.max(1, requestsPerMinute);
    this.capacity = rpm;
    this.tokens = rpm;
    this.refillPerMs = rpm / 60_000;
    this.now = options?.now ?? (() => Date.now());
    this.sleepFn =
      options?.sleep ??
      ((ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }));
    this.lastRefillMs = this.now();
  }

  private refill(): void {
    const current = this.now();
    const elapsed = Math.max(0, current - this.lastRefillMs);
    if (elapsed > 0) {
      this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerMs);
      this.lastRefillMs = current;
    }
  }

  async acquire(): Promise<void> {
    while (true) {
      this.refill();
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      const deficit = 1 - this.tokens;
      const waitMs = Math.max(10, Math.ceil(deficit / this.refillPerMs));
      await this.sleepFn(waitMs);
    }
  }
}

/**
 * L2-normalize a vector. Required by Gemini gemini-embedding-001 when using
 * reduced Matryoshka dimensions (< 3072, e.g. 768) so cosine similarity is exact.
 */
export function l2Normalize(vector: number[]): number[] {
  let sumSquares = 0;
  for (const value of vector) {
    sumSquares += value * value;
  }
  const norm = Math.sqrt(sumSquares);
  if (!Number.isFinite(norm) || norm === 0) {
    throw new EmbeddingValidationError('Embedding vector cannot be all zeros');
  }
  return vector.map((value) => value / norm);
}

/**
 * Validate dimensionality, finiteness, and non-zero norm, then L2-normalize.
 */
export function validateAndNormalizeEmbedding(
  values: unknown,
  expectedDimensions: number,
): number[] {
  if (!Array.isArray(values)) {
    throw new EmbeddingValidationError('Embedding response did not return a numeric array');
  }
  if (values.length !== expectedDimensions) {
    throw new EmbeddingValidationError(
      `Expected ${expectedDimensions} embedding dimensions, received ${values.length}`,
    );
  }

  const numeric: number[] = [];
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new EmbeddingValidationError(`Embedding contains non-finite value at index ${i}`);
    }
    numeric.push(v);
  }

  return l2Normalize(numeric);
}

/**
 * Safely truncate oversized text to stay within gemini-embedding-001's 2,048-token limit.
 */
export function prepareEmbeddingInput(text: string, maxChars = MAX_EMBEDDING_INPUT_CHARS): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return ' ';
  }
  if (trimmed.length <= maxChars) {
    return trimmed;
  }

  const slice = trimmed.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const safeSlice = lastSpace > maxChars * 0.6 ? slice.slice(0, lastSpace) : slice;
  logger.warn(
    { originalChars: trimmed.length, truncatedChars: safeSlice.length },
    'Truncated oversized text before embedding generation',
  );
  return safeSlice;
}

function parseRetryAfterMs(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as Record<string, unknown>;
  const headers =
    (record.headers as Record<string, unknown> | undefined) ??
    ((record.response as Record<string, unknown> | undefined)?.headers as
      | Record<string, unknown>
      | undefined);

  const rawHeader =
    headers?.['retry-after'] ??
    headers?.['Retry-After'] ??
    (typeof headers?.get === 'function'
      ? (headers as { get: (name: string) => string | null }).get('retry-after')
      : undefined);

  if (typeof rawHeader === 'number' && Number.isFinite(rawHeader) && rawHeader > 0) {
    return rawHeader * 1000;
  }
  if (typeof rawHeader === 'string') {
    const seconds = Number(rawHeader);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.ceil(seconds * 1000);
    }
    const dateMs = Date.parse(rawHeader);
    if (Number.isFinite(dateMs)) {
      return Math.max(0, dateMs - Date.now());
    }
  }
  return undefined;
}

function extractStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as Record<string, unknown>;
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  if (
    record.response &&
    typeof record.response === 'object' &&
    typeof (record.response as Record<string, unknown>).status === 'number'
  ) {
    return (record.response as Record<string, unknown>).status as number;
  }
  const msg = record.message;
  if (typeof msg === 'string') {
    const match = /\b(400|401|403|404|429|500|502|503|504)\b/.exec(msg);
    if (match) return Number(match[1]);
  }
  return undefined;
}

function classifyEmbeddingError(error: unknown): EmbeddingApiError {
  if (error instanceof EmbeddingApiError) return error;

  const status = extractStatusCode(error);
  const rawMessage = error instanceof Error ? error.message : String(error);
  const safeMessage = redactSensitiveText(rawMessage);
  const retryAfterMs = parseRetryAfterMs(error);

  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit|too many requests/i.test(safeMessage)) {
    return new EmbeddingApiError(
      'EMBEDDING_RATE_LIMITED',
      `Gemini embedding rate limited: ${safeMessage}`,
      false,
      retryAfterMs,
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED/i.test(safeMessage)
  ) {
    return new EmbeddingApiError(
      'EMBEDDING_CONFIG_ERROR',
      'Gemini API authentication failed. Verify GEMINI_API_KEY.',
      true,
    );
  }

  if (status === 400 || status === 404 || /INVALID_ARGUMENT|NOT_FOUND/i.test(safeMessage)) {
    return new EmbeddingApiError(
      'EMBEDDING_API_ERROR',
      `Gemini embedding request rejected: ${safeMessage}`,
      true,
    );
  }

  if (
    (status != null && status >= 500) ||
    /AbortError|timeout|timed out|ECONNRESET|ETIMEDOUT|ENOTFOUND|fetch failed/i.test(safeMessage)
  ) {
    return new EmbeddingApiError(
      'EMBEDDING_API_ERROR',
      `Transient Gemini embedding error: ${safeMessage}`,
      false,
      retryAfterMs,
    );
  }

  return new EmbeddingApiError(
    'EMBEDDING_API_ERROR',
    `Gemini embedding error: ${safeMessage}`,
    false,
    retryAfterMs,
  );
}

export type EmbeddingClientOptions = {
  apiKey?: string;
  model?: string;
  dimensions?: number;
  maxRetries?: number;
  requestsPerMinute?: number;
  timeoutMs?: number;
  sdk?: GenAiEmbeddingsSdk;
  limiter?: TokenBucketLimiter;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
};

export class GeminiEmbeddingClient {
  readonly model: string;
  readonly dimensions: number;
  private readonly apiKey: string | undefined;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;
  private readonly limiter: TokenBucketLimiter;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly randomFn: () => number;
  private sdk: GenAiEmbeddingsSdk | null;

  constructor(options: EmbeddingClientOptions = {}) {
    this.apiKey = options.apiKey ?? env.GEMINI_API_KEY;
    this.model = options.model ?? env.GEMINI_EMBEDDING_MODEL;
    this.dimensions = options.dimensions ?? env.EMBEDDING_DIMENSIONS;
    this.maxRetries = options.maxRetries ?? env.EMBEDDING_MAX_RETRIES;
    this.timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    this.sleepFn =
      options.sleep ??
      ((ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }));
    this.randomFn = options.random ?? Math.random;
    this.limiter =
      options.limiter ??
      new TokenBucketLimiter(
        options.requestsPerMinute ?? env.EMBEDDING_REQUESTS_PER_MINUTE,
        { sleep: this.sleepFn },
      );
    this.sdk = options.sdk ?? null;
  }

  private getSdk(): GenAiEmbeddingsSdk {
    if (this.sdk) {
      return this.sdk;
    }
    if (!this.apiKey) {
      throw new EmbeddingApiError(
        'EMBEDDING_CONFIG_ERROR',
        'GEMINI_API_KEY is not configured.',
        true,
      );
    }
    this.sdk = new GoogleGenAI({ apiKey: this.apiKey }) as unknown as GenAiEmbeddingsSdk;
    return this.sdk;
  }

  private computeDelayMs(attempt: number, retryAfterMs?: number): number {
    if (retryAfterMs != null && retryAfterMs > 0) {
      return Math.min(60_000, retryAfterMs);
    }
    const base = Math.min(30_000, 1_000 * 2 ** attempt);
    const jitter = 0.75 + this.randomFn() * 0.5;
    return Math.round(base * jitter);
  }

  private async requestWithRetry(
    contents: string[],
    taskType: EmbeddingTaskType,
    modelOverride?: string,
    stats?: EmbedCallStats,
  ): Promise<number[][]> {
    if (contents.length === 0) return [];
    const targetModel = modelOverride ?? this.model;
    const prepared = contents.map((text) => prepareEmbeddingInput(text));
    const sdk = this.getSdk();

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      await this.limiter.acquire();

      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        if (stats) stats.apiRequests += 1;

        const timeoutPromise = new Promise<never>((_, reject) => {
          controller.signal.addEventListener(
            'abort',
            () => reject(new Error(`Embedding request timed out after ${this.timeoutMs}ms`)),
            { once: true },
          );
        });

        const response = await Promise.race([
          sdk.models.embedContent({
            model: targetModel,
            contents: prepared.length === 1 ? prepared[0] : prepared,
            config: {
              outputDimensionality: this.dimensions,
              taskType,
              abortSignal: controller.signal,
            },
          }),
          timeoutPromise,
        ]);

        const embeddings = response.embeddings ?? [];
        if (embeddings.length !== prepared.length) {
          throw new EmbeddingValidationError(
            `Expected ${prepared.length} embeddings, received ${embeddings.length}`,
          );
        }

        return embeddings.map((item) =>
          validateAndNormalizeEmbedding(item?.values, this.dimensions),
        );
      } catch (error) {
        if (error instanceof EmbeddingValidationError) {
          throw error;
        }
        const classified = classifyEmbeddingError(error);
        lastError = classified;

        if (classified.permanent || attempt >= this.maxRetries) {
          throw classified;
        }

        if (stats) stats.retries += 1;
        const delayMs = this.computeDelayMs(attempt, classified.retryAfterMs);
        logger.warn(
          {
            attempt: attempt + 1,
            maxRetries: this.maxRetries,
            delayMs,
            code: classified.code,
          },
          'Retrying Gemini embedding request',
        );
        await this.sleepFn(delayMs);
      } finally {
        clearTimeout(timeoutHandle);
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new EmbeddingApiError('EMBEDDING_API_ERROR', 'Embedding failed after retries', false);
  }

  async embedDocuments(
    texts: string[],
    stats?: EmbedCallStats,
  ): Promise<number[][]> {
    return this.requestWithRetry(texts, 'RETRIEVAL_DOCUMENT', undefined, stats);
  }

  async embedQuery(
    text: string,
    options?: { model?: string; stats?: EmbedCallStats },
  ): Promise<number[]> {
    const vectors = await this.requestWithRetry(
      [text],
      'RETRIEVAL_QUERY',
      options?.model,
      options?.stats,
    );
    const vector = vectors[0];
    if (!vector) {
      throw new EmbeddingValidationError('Query embedding response was empty');
    }
    return vector;
  }
}

let defaultClient: GeminiEmbeddingClient | null = null;

export function getEmbeddingClient(): GeminiEmbeddingClient {
  if (!defaultClient) {
    defaultClient = new GeminiEmbeddingClient();
  }
  return defaultClient;
}
