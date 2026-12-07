import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error-handler.js';
import { getLatestCustomerPreferences } from '../repositories/recommendations.repository.js';
import {
  deleteUserRecommendation,
  generateRecommendation,
  getUserRecommendation,
  listUserRecommendations,
} from '../services/recommendations/recommendation.service.js';
import { recommendationRequestSchema } from '../services/recommendations/preferences.js';
import { sendSuccess } from '../utils/response.js';
import { conversationPaginationSchema, uuidParamSchema } from '../validators/chat.validators.js';

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}

function parseUuid(rawId: unknown): string {
  const parsed = uuidParamSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid ID');
  }
  return parsed.data;
}

export async function postRecommendationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = recommendationRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid recommendation request payload',
      );
    }

    const result = await generateRecommendation(user.id, parsed.data);
    sendSuccess(res, result, 201);
  } catch (error) {
    next(error);
  }
}

export async function listRecommendationsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = conversationPaginationSchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid pagination parameters',
      );
    }

    const result = await listUserRecommendations(user.id, parsed.data.page, parsed.data.pageSize);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getRecommendationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const id = parseUuid(req.params.id);
    const item = await getUserRecommendation(user.id, id);
    if (!item) {
      throw new AppError(404, 'NOT_FOUND', 'Recommendation not found');
    }
    sendSuccess(res, { item });
  } catch (error) {
    next(error);
  }
}

export async function deleteRecommendationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const id = parseUuid(req.params.id);
    const deleted = await deleteUserRecommendation(user.id, id);
    if (!deleted) {
      throw new AppError(404, 'NOT_FOUND', 'Recommendation not found');
    }
    sendSuccess(res, { deleted: true });
  } catch (error) {
    next(error);
  }
}

export async function getCustomerPreferencesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const row = await getLatestCustomerPreferences(user.id);
    sendSuccess(res, {
      preferences: row?.payload ?? null,
      updatedAt: row?.updated_at ?? null,
    });
  } catch (error) {
    next(error);
  }
}
