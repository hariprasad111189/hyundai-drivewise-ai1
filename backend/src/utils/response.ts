import type { Response } from 'express';
import type { ApiErrorResponse, ApiSuccessResponse } from '../types/api.js';

export function sendSuccess<T>(res: Response, data: T, statusCode = 200): Response {
  const body: ApiSuccessResponse<T> = { success: true, data };
  return res.status(statusCode).json(body);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  retryable?: boolean,
): Response {
  const body: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
      ...(typeof retryable === 'boolean' ? { retryable } : {}),
    },
  };
  return res.status(statusCode).json(body);
}
