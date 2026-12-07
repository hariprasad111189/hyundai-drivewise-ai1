import { apiFetch } from './api';
import type { CitationItem } from './chat-api';

export type VehicleSlug = 'alcazar' | 'creta' | 'i20' | 'aura';

export type VehicleCategoryKey =
  | 'engine'
  | 'transmission'
  | 'fuel_efficiency'
  | 'dimensions'
  | 'seating'
  | 'safety'
  | 'comfort'
  | 'interior'
  | 'infotainment'
  | 'technology'
  | 'exterior';

export const CATEGORY_TABS: { key: VehicleCategoryKey; label: string }[] = [
  { key: 'engine', label: 'Engine' },
  { key: 'transmission', label: 'Transmission' },
  { key: 'fuel_efficiency', label: 'Fuel' },
  { key: 'dimensions', label: 'Dimensions' },
  { key: 'seating', label: 'Seating' },
  { key: 'safety', label: 'Safety' },
  { key: 'comfort', label: 'Comfort' },
  { key: 'interior', label: 'Interior' },
  { key: 'infotainment', label: 'Infotainment' },
  { key: 'technology', label: 'Technology' },
  { key: 'exterior', label: 'Exterior' },
];

export type VehicleCatalogSummary = {
  id: string;
  brand: string;
  model: string;
  slug: VehicleSlug;
  bodyStyle: string;
  indexedDocumentCount: number;
  modelYears: number[];
  status: 'available' | 'not_indexed';
};

export type VehicleDocumentSummary = {
  id: string;
  display_name: string;
  original_filename: string;
  vehicle_model: string | null;
  model_year: number | null;
  category: string;
  status: string;
  page_count: number | null;
  chunk_count: number | null;
  created_at: string;
};

export type ExtractedAttributeItem = {
  name: string;
  value: string | null;
  unit?: string | null;
  variantScope: string | null;
  sourceIds: string[];
};

export type ExtractedFeatureItem = {
  name: string;
  normalizedKey: string;
  variantScope: string | null;
  sourceIds: string[];
};

export type ExtractedCategoryResponse = {
  slug: string;
  category: VehicleCategoryKey;
  categoryLabel: string;
  status: 'documented' | 'partial' | 'not_indexed';
  attributes: ExtractedAttributeItem[];
  features: ExtractedFeatureItem[];
  missing: string[];
  citations: CitationItem[];
  cached: boolean;
  sourceHash: string;
  modelUsed: string;
};

export type ExtractedVariantItem = {
  name: string;
  fuelType: string | null;
  transmission: string | null;
  seating: number | null;
  sourceDocumentId: string | null;
  sourceIds: string[];
  features: {
    name: string;
    normalizedKey: string;
    status: 'documented' | 'unverified';
    sourceIds: string[];
  }[];
};

export type VehicleVariantsResponse = {
  slug: string;
  status: 'documented' | 'partial' | 'not_indexed';
  variants: ExtractedVariantItem[];
  citations: CitationItem[];
  cached: boolean;
  sourceHash: string;
};

export type ComparisonRow = {
  id: string;
  category: VehicleCategoryKey;
  categoryLabel: string;
  name: string;
  kind: 'attribute' | 'feature';
  status: string;
  cells: Record<
    string,
    {
      value: string;
      isAvailable: boolean;
      variantScope: string | null;
      citations: CitationItem[];
    }
  >;
};

export type VehicleComparisonResponse = {
  slugs: string[];
  categories: VehicleCategoryKey[];
  variantFilters?: Record<string, string>;
  notIndexedSlugs: string[];
  rows: ComparisonRow[];
  commonFeatures: string[];
  differences: ComparisonRow[];
  missingInformation: string[];
  perCellCitations: Record<string, CitationItem[]>;
  allCitations: CitationItem[];
  aiAnalysis: {
    label: string;
    explanationMarkdown: string;
    suitability: {
      dimension: string;
      summary: string;
      advantages: string[];
      tradeOffs: string[];
      sourceIds: string[];
    }[];
  } | null;
  partialErrors: { slug: string; category: VehicleCategoryKey; message: string }[];
  cached: boolean;
  sourceHash: string;
};

export type VariantDiffFeature = {
  name: string;
  normalizedKey: string;
  sourceIds: string[];
};

export type VariantComparisonResponse = {
  slug: string;
  variants: string[];
  status: 'documented' | 'partial' | 'not_indexed';
  common: VariantDiffFeature[];
  uniqueByVariant: Record<string, VariantDiffFeature[]>;
  addedInHigher: {
    fromVariant: string;
    toVariant: string;
    addedFeatures: VariantDiffFeature[];
  }[];
  missingByVariant: Record<string, VariantDiffFeature[]>;
  unverifiedByVariant: Record<string, VariantDiffFeature[]>;
  citations: CitationItem[];
  upgradeExplanation: {
    label: string;
    explanationMarkdown: string;
    sourceIds: string[];
  } | null;
  cached: boolean;
  sourceHash: string;
};

export function fetchVehicles(): Promise<{ items: VehicleCatalogSummary[] }> {
  return apiFetch('/api/vehicles');
}

export function fetchVehicleDetail(slug: string): Promise<{
  vehicle: VehicleCatalogSummary;
  documents: VehicleDocumentSummary[];
}> {
  return apiFetch(`/api/vehicles/${slug}`);
}

export function fetchVehicleFeatures(
  slug: string,
  category: VehicleCategoryKey,
  refresh = false,
): Promise<ExtractedCategoryResponse> {
  return apiFetch(
    `/api/vehicles/${slug}/features?category=${encodeURIComponent(category)}&refresh=${refresh}`,
  );
}

export function fetchVehicleVariants(
  slug: string,
  refresh = false,
): Promise<VehicleVariantsResponse> {
  return apiFetch(`/api/vehicles/${slug}/variants?refresh=${refresh}`);
}

export function runVehicleComparison(body: {
  slugs: string[];
  categories: VehicleCategoryKey[];
  variantFilters?: Record<string, string>;
  refresh?: boolean;
}): Promise<VehicleComparisonResponse> {
  return apiFetch(
    '/api/comparison',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    90_000,
  );
}

export function runVariantComparison(body: {
  slug: string;
  variants: string[];
  refresh?: boolean;
}): Promise<VariantComparisonResponse> {
  return apiFetch(
    '/api/comparison/variants',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    60_000,
  );
}

export type SavedComparisonRow = {
  id: string;
  user_id: string;
  title: string | null;
  payload: VehicleComparisonResponse;
  created_at: string;
  updated_at: string;
};

export function saveVehicleComparison(body: {
  title: string;
  payload: VehicleComparisonResponse;
}): Promise<{ item: SavedComparisonRow }> {
  return apiFetch('/api/comparison/save', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function listSavedComparisons(
  page = 1,
  pageSize = 20,
): Promise<{
  items: SavedComparisonRow[];
  page: number;
  pageSize: number;
  total: number;
}> {
  return apiFetch(`/api/comparison/saved?page=${page}&pageSize=${pageSize}`);
}

export function fetchSavedComparison(id: string): Promise<{
  item: SavedComparisonRow;
  documentsChanged: boolean;
  savedSourceHash: string;
  currentSourceHash: string;
}> {
  return apiFetch(`/api/comparison/saved/${id}`);
}

export function deleteSavedComparison(id: string): Promise<{ deleted: true }> {
  return apiFetch(`/api/comparison/saved/${id}`, {
    method: 'DELETE',
  });
}
