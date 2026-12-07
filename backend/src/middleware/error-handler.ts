import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { redactSensitiveText } from '../utils/redact.js';
import { sendError } from '../utils/response.js';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly isOperational: boolean;
  readonly retryable?: boolean;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    isOperational = true,
    retryable?: boolean,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    this.retryable = retryable;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function notFoundHandler(req: Request, res: Response): void {
  sendError(res, 404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`);
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = req.requestId ?? 'unknown';

  if (err instanceof AppError) {
    logger.warn(
      { requestId, code: err.code, statusCode: err.statusCode, retryable: err.retryable },
      'Handled application error',
    );
    sendError(res, err.statusCode, err.code, redactSensitiveText(err.message), err.retryable);
    return;
  }

  const rawMessage = err instanceof Error ? err.message : 'Unexpected error';
  const safeMessage = redactSensitiveText(rawMessage);
  logger.error(
    { requestId, errorType: err instanceof Error ? 'Error' : typeof err },
    'Unhandled internal error',
  );

  const clientMessage =
    env.NODE_ENV === 'production' ? 'An unexpected error occurred' : safeMessage;

  sendError(res, 500, 'INTERNAL_SERVER_ERROR', clientMessage);
}
