import { apiFetch } from './api';
import type { RecommendationRow } from './recommendations-api';
import type { SavedComparisonRow, VehicleSlug } from './vehicles-api';

export type SavedVehicleItem = {
  id: string;
  user_id: string;
  vehicle_id: string | null;
  vehicle_slug: VehicleSlug;
  variant_name: string | null;
  note: string | null;
  created_at: string;
};

export type RecentViewItem = {
  id: string;
  user_id: string;
  vehicle_slug: VehicleSlug;
  viewed_at: string;
};

export type GarageSummaryResponse = {
  savedVehicles: SavedVehicleItem[];
  savedComparisons: SavedComparisonRow[];
  recommendations: RecommendationRow[];
  recentViews: RecentViewItem[];
};

export function saveVehicleToGarage(body: {
  slug: VehicleSlug;
  variantName?: string;
  note?: string;
}): Promise<{ item: SavedVehicleItem }> {
  return apiFetch('/api/garage/vehicles', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function listGarageVehicles(): Promise<{ items: SavedVehicleItem[] }> {
  return apiFetch('/api/garage/vehicles');
}

export function deleteGarageVehicle(id: string): Promise<{ deleted: true }> {
  return apiFetch(`/api/garage/vehicles/${id}`, {
    method: 'DELETE',
  });
}

export function fetchGarageSummary(): Promise<GarageSummaryResponse> {
  return apiFetch('/api/garage/summary');
}

export function recordVehicleView(slug: VehicleSlug): Promise<{ item: RecentViewItem }> {
  return apiFetch('/api/garage/recent', {
    method: 'POST',
    body: JSON.stringify({ slug }),
  });
}

export function listRecentViews(): Promise<{ items: RecentViewItem[] }> {
  return apiFetch('/api/garage/recent');
}
