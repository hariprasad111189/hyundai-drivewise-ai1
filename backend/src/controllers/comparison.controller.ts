import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error-handler.js';
import {
  compareVariants,
  compareVehicles,
} from '../services/comparison/compare.service.js';
import { sendSuccess } from '../utils/response.js';
import {
  compareVariantsSchema,
  compareVehiclesSchema,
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
      { refresh: parsed.data.refresh },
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
