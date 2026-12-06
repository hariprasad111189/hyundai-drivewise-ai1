import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error-handler.js';
import {
  findSeededVehicleBySlug,
  listOwnerDocumentsForModels,
  listSeededVehicles,
} from '../repositories/vehicles.repository.js';
import { extractVehicleCategory } from '../services/vehicles/extractor.service.js';
import { extractVariants } from '../services/vehicles/variant.service.js';
import { sendSuccess } from '../utils/response.js';
import {
  featuresQuerySchema,
  refreshQuerySchema,
  vehicleSlugSchema,
} from '../validators/vehicles.validators.js';

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}

function parseSlug(raw: unknown) {
  const parsed = vehicleSlugSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid slug');
  }
  return parsed.data;
}

export async function listVehiclesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const catalog = await listSeededVehicles();
    const docs = await listOwnerDocumentsForModels(
      user.id,
      catalog.map((v) => v.slug),
      { completedOnly: true },
    );

    const bySlug = new Map<string, typeof docs>();
    for (const doc of docs) {
      if (!doc.vehicle_model) continue;
      const list = bySlug.get(doc.vehicle_model) ?? [];
      list.push(doc);
      bySlug.set(doc.vehicle_model, list);
    }

    const items = catalog.map((vehicle) => {
      const modelDocs = bySlug.get(vehicle.slug) ?? [];
      const years = Array.from(
        new Set(modelDocs.map((d) => d.model_year).filter((y): y is number => y != null)),
      ).sort((a, b) => b - a);
      return {
        id: vehicle.id,
        brand: vehicle.brand,
        model: vehicle.model,
        slug: vehicle.slug,
        bodyStyle: vehicle.body_style,
        indexedDocumentCount: modelDocs.length,
        modelYears: years,
        status: modelDocs.length > 0 ? ('available' as const) : ('not_indexed' as const),
      };
    });

    sendSuccess(res, { items });
  } catch (error) {
    next(error);
  }
}

export async function getVehicleDetailHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const slug = parseSlug(req.params.slug);
    const vehicle = await findSeededVehicleBySlug(slug);
    if (!vehicle) {
      throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
    }

    const documents = await listOwnerDocumentsForModels(user.id, [slug]);
    const completedDocs = documents.filter((d) => d.status === 'completed');
    const years = Array.from(
      new Set(completedDocs.map((d) => d.model_year).filter((y): y is number => y != null)),
    ).sort((a, b) => b - a);

    sendSuccess(res, {
      vehicle: {
        id: vehicle.id,
        brand: vehicle.brand,
        model: vehicle.model,
        slug: vehicle.slug,
        bodyStyle: vehicle.body_style,
        indexedDocumentCount: completedDocs.length,
        modelYears: years,
        status: completedDocs.length > 0 ? 'available' : 'not_indexed',
      },
      documents,
    });
  } catch (error) {
    next(error);
  }
}

export async function getVehicleFeaturesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const slug = parseSlug(req.params.slug);
    const parsed = featuresQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid category query',
      );
    }

    const result = await extractVehicleCategory(user.id, slug, parsed.data.category, {
      refresh: parsed.data.refresh,
    });
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getVehicleVariantsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const slug = parseSlug(req.params.slug);
    const parsed = refreshQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters');
    }

    const result = await extractVariants(user.id, slug, {
      refresh: parsed.data.refresh,
    });
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}
