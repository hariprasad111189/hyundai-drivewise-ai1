import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/error-handler.js';
import {
  getUserDashboardAnalytics,
  getUserDocumentAnalytics,
  getUserRetrievalAnalytics,
} from '../services/analytics/analytics.service.js';
import { sendSuccess } from '../utils/response.js';

const retrievalQuerySchema = z.object({
  days: z
    .enum(['7', '30'])
    .optional()
    .default('7')
    .transform((v) => Number(v)),
});

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}

export async function getAnalyticsDashboardHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const data = await getUserDashboardAnalytics(user.id);
    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
}

export async function getAnalyticsDocumentsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const data = await getUserDocumentAnalytics(user.id);
    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
}

export async function getAnalyticsRetrievalHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = retrievalQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Window days must be 7 or 30');
    }
    const data = await getUserRetrievalAnalytics(user.id, parsed.data.days);
    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
}
