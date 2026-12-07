import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/error-handler.js';
import {
  getGarageSummary,
  listGarageRecentViews,
  listGarageVehicles,
  recordVehicleRecentView,
  removeGarageVehicle,
  saveVehicleToGarage,
} from '../services/garage/garage.service.js';
import { sendSuccess } from '../utils/response.js';
import { uuidParamSchema } from '../validators/chat.validators.js';
import { vehicleSlugSchema } from '../validators/vehicles.validators.js';

const saveGarageVehicleSchema = z
  .object({
    slug: vehicleSlugSchema,
    variantName: z.string().trim().max(80).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

const recordRecentSchema = z
  .object({
    slug: vehicleSlugSchema,
  })
  .strict();

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}

export async function postGarageVehicleHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = saveGarageVehicleSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid garage vehicle payload',
      );
    }

    const item = await saveVehicleToGarage(user.id, parsed.data);
    sendSuccess(res, { item }, 201);
  } catch (error) {
    next(error);
  }
}

export async function listGarageVehiclesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const items = await listGarageVehicles(user.id);
    sendSuccess(res, { items });
  } catch (error) {
    next(error);
  }
}

export async function deleteGarageVehicleHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsedId = uuidParamSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsedId.error.issues[0]?.message ?? 'Invalid ID');
    }
    const deleted = await removeGarageVehicle(user.id, parsedId.data);
    if (!deleted) {
      throw new AppError(404, 'NOT_FOUND', 'Saved vehicle not found');
    }
    sendSuccess(res, { deleted: true });
  } catch (error) {
    next(error);
  }
}

export async function getGarageSummaryHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const summary = await getGarageSummary(user.id);
    sendSuccess(res, summary);
  } catch (error) {
    next(error);
  }
}

export async function postGarageRecentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = recordRecentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid vehicle slug',
      );
    }
    const item = await recordVehicleRecentView(user.id, parsed.data.slug);
    sendSuccess(res, { item }, 201);
  } catch (error) {
    next(error);
  }
}

export async function getGarageRecentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const items = await listGarageRecentViews(user.id);
    sendSuccess(res, { items });
  } catch (error) {
    next(error);
  }
}
