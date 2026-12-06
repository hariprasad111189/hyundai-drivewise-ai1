export type EmbeddingErrorCode =
  | 'EMBEDDING_VALIDATION_ERROR'
  | 'EMBEDDING_CONFIG_ERROR'
  | 'EMBEDDING_RATE_LIMITED'
  | 'EMBEDDING_API_ERROR';

/** Raised when a returned embedding fails dimensionality, finiteness, or norm checks. */
export class EmbeddingValidationError extends Error {
  readonly code = 'EMBEDDING_VALIDATION_ERROR' as const;
  readonly permanent = true;

  constructor(message: string) {
    super(message);
    this.name = 'EmbeddingValidationError';
  }
}

/** Raised for Gemini embedding API configuration, quota, timeout, or transport errors. */
export class EmbeddingApiError extends Error {
  readonly code: EmbeddingErrorCode;
  readonly permanent: boolean;
  readonly retryAfterMs?: number;

  constructor(
    code: EmbeddingErrorCode,
    message: string,
    permanent: boolean,
    retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'EmbeddingApiError';
    this.code = code;
    this.permanent = permanent;
    this.retryAfterMs = retryAfterMs;
  }
}
