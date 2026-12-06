import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error-handler.js';
import { runSearchTest } from '../services/embeddings/search.service.js';
import { sendSuccess } from '../utils/response.js';
import { searchTestSchema } from '../validators/search.validators.js';

export async function searchTestHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const parsed = searchTestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid search test payload',
      );
    }

    const result = await runSearchTest(req.user.id, parsed.data);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}
