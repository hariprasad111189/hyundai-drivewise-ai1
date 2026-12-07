import type { NextFunction, Request, Response } from 'express';
import type { Env } from '../config/env.js';
import { sendError } from '../utils/response.js';

export function createTimeoutMiddleware(env: Env) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const isUpload = req.originalUrl.startsWith('/api/documents/upload');
    const timeoutMs = isUpload ? env.UPLOAD_TIMEOUT_MS : env.REQUEST_TIMEOUT_MS;

    const timer = setTimeout(() => {
      if (!res.headersSent) {
        sendError(
          res,
          504,
          'REQUEST_TIMEOUT',
          'Request timed out. Please try again.',
          true,
        );
      }
    }, timeoutMs);

    const clear = () => {
      clearTimeout(timer);
    };

    res.on('finish', clear);
    res.on('close', clear);
    next();
  };
}
