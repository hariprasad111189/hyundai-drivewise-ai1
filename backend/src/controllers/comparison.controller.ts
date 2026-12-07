import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error-handler.js';
import {
  compareVariants,
  compareVehicles,
  deleteUserSavedComparison,
  getUserSavedComparison,
  listUserSavedComparisons,
  saveVehicleComparison,
} from '../services/comparison/compare.service.js';
import { sendSuccess } from '../utils/response.js';
import { conversationPaginationSchema, uuidParamSchema } from '../validators/chat.validators.js';
import {
  compareVariantsSchema,
  compareVehiclesSchema,
  saveComparisonSchema,
} from '../validators/vehicles.validators.js';

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}

export async function compareVehiclesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = compareVehiclesSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid vehicle comparison payload',
      );
    }

    const result = await compareVehicles(
      user.id,
      parsed.data.slugs,
      parsed.data.categories,
      {
        refresh: parsed.data.refresh,
        variantFilters: parsed.data.variantFilters,
      },
    );
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function compareVariantsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = compareVariantsSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid variant comparison payload',
      );
    }

    const result = await compareVariants(
      user.id,
      parsed.data.slug,
      parsed.data.variants,
      { refresh: parsed.data.refresh },
    );
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

function parseSavedComparisonId(rawId: unknown): string {
  const parsed = uuidParamSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid ID');
  }
  return parsed.data;
}

export async function saveComparisonHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = saveComparisonSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid saved comparison payload',
      );
    }

    const saved = await saveVehicleComparison(
      user.id,
      parsed.data.title,
      parsed.data.payload as Record<string, unknown>,
    );
    sendSuccess(res, { item: saved }, 201);
  } catch (error) {
    next(error);
  }
}

export async function listSavedComparisonsHandler(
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
        parsed.error.issues[0]?.message ?? 'Invalid pagination query',
      );
    }

    const result = await listUserSavedComparisons(user.id, parsed.data.page, parsed.data.pageSize);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getSavedComparisonHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const id = parseSavedComparisonId(req.params.id);
    const result = await getUserSavedComparison(user.id, id);
    if (!result) {
      throw new AppError(404, 'NOT_FOUND', 'Saved comparison not found');
    }
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function deleteSavedComparisonHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const id = parseSavedComparisonId(req.params.id);
    const deleted = await deleteUserSavedComparison(user.id, id);
    if (!deleted) {
      throw new AppError(404, 'NOT_FOUND', 'Saved comparison not found');
    }
    sendSuccess(res, { deleted: true });
  } catch (error) {
    next(error);
  }
}
