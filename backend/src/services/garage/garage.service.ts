import { AppError } from '../../middleware/error-handler.js';
import {
  DuplicateSavedVehicleError,
  deleteSavedVehicleForOwner,
  insertSavedVehicle,
  listRecentViewsForOwner,
  listSavedVehiclesForOwner,
  upsertRecentView,
  type RecentViewRow,
  type SavedVehicleRow,
} from '../../repositories/garage.repository.js';
import {
  listRecommendationsForOwner,
  listSavedComparisonsForOwner,
  type RecommendationRow,
  type SavedComparisonRow,
} from '../../repositories/recommendations.repository.js';
import { findSeededVehicleBySlug } from '../../repositories/vehicles.repository.js';
import { writeAuditLog } from '../audit.js';
import type { RecommendationPayload } from '../recommendations/recommendation.service.js';

export async function saveVehicleToGarage(
  userId: string,
  input: { slug: string; variantName?: string; note?: string },
): Promise<SavedVehicleRow> {
  const seeded = await findSeededVehicleBySlug(input.slug);
  if (!seeded) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Vehicle slug is not in the seeded Hyundai catalog');
  }

  const normalizedVariant = input.variantName?.trim() || null;
  const normalizedNote = input.note?.trim() || null;

  try {
    const saved = await insertSavedVehicle({
      userId,
      vehicleId: seeded.id,
      vehicleSlug: seeded.slug,
      variantName: normalizedVariant,
      note: normalizedNote,
    });

    await writeAuditLog({
      userId,
      action: 'garage.vehicle_saved',
      entityType: 'saved_vehicle',
      entityId: saved.id,
      metadata: { slug: seeded.slug, variantName: normalizedVariant },
    });

    return saved;
  } catch (err) {
    if (err instanceof DuplicateSavedVehicleError) {
      throw new AppError(409, 'DUPLICATE_SAVED_VEHICLE', err.message);
    }
    throw err;
  }
}

export function listGarageVehicles(userId: string): Promise<SavedVehicleRow[]> {
  return listSavedVehiclesForOwner(userId);
}

export async function removeGarageVehicle(userId: string, id: string): Promise<boolean> {
  const deleted = await deleteSavedVehicleForOwner(id, userId);
  if (deleted) {
    await writeAuditLog({
      userId,
      action: 'garage.vehicle_deleted',
      entityType: 'saved_vehicle',
      entityId: id,
    });
  }
  return deleted;
}

export async function recordVehicleRecentView(
  userId: string,
  slug: string,
): Promise<RecentViewRow> {
  const seeded = await findSeededVehicleBySlug(slug);
  if (!seeded) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Vehicle slug is not in the seeded Hyundai catalog');
  }
  return upsertRecentView(userId, seeded.slug, 20);
}

export function listGarageRecentViews(userId: string): Promise<RecentViewRow[]> {
  return listRecentViewsForOwner(userId, 20);
}

export async function getGarageSummary(userId: string): Promise<{
  savedVehicles: SavedVehicleRow[];
  savedComparisons: SavedComparisonRow<Record<string, unknown>>[];
  recommendations: RecommendationRow<RecommendationPayload>[];
  recentViews: RecentViewRow[];
}> {
  const [savedVehicles, comparisonsRes, recommendationsRes, recentViews] = await Promise.all([
    listSavedVehiclesForOwner(userId),
    listSavedComparisonsForOwner<Record<string, unknown>>(userId, 1, 50),
    listRecommendationsForOwner<RecommendationPayload>(userId, 1, 50),
    listRecentViewsForOwner(userId, 20),
  ]);

  return {
    savedVehicles,
    savedComparisons: comparisonsRes.items,
    recommendations: recommendationsRes.items,
    recentViews,
  };
}
