import { apiFetch } from './api';
import type { CitationItem } from './chat-api';
import type { VehicleSlug } from './vehicles-api';

export type PriorityKey = 'safety' | 'comfort' | 'technology' | 'performance' | 'mileage';
export type BodyStylePreference = 'hatchback' | 'sedan' | 'suv' | 'any';
export type UsagePreference = 'city' | 'highway' | 'mixed';
export type FuelPreference = 'petrol' | 'diesel' | 'cng' | 'any';
export type TransmissionPreference = 'manual' | 'automatic' | 'any';

export type CustomerPreferences = {
  budgetMaxLakh?: number;
  familySize: number;
  bodyStyle: BodyStylePreference;
  dailyKm?: number;
  usage: UsagePreference;
  fuelPreference: FuelPreference;
  transmissionPreference: TransmissionPreference;
  priorities: PriorityKey[];
};

export type CriterionStatus = 'matched' | 'partial' | 'mismatch' | 'unknown';

export type ScoredCriterion = {
  criterion: string;
  label: string;
  weight: number;
  status: CriterionStatus;
  score: number | null;
  weightedContribution: number;
  evidenceValue: string;
  explanation: string;
  sourceIds: string[];
  citations: CitationItem[];
};

export type CandidateScoreResult = {
  slug: VehicleSlug;
  brand: string;
  model: string;
  bodyStyle: string;
  rank: number;
  matchPercent: number;
  evidenceCoveragePercent: number;
  knownWeight: number;
  totalWeight: number;
  hasSeatingMismatch: boolean;
  mismatchFlags: string[];
  criteria: ScoredCriterion[];
};

export type RecommendationExplanation = {
  disclaimer: string;
  factsLabel: string;
  analysisLabel: string;
  generatedBy: 'gemini' | 'deterministic_fallback';
  summary: string;
  whyItMatches: string[];
  advantages: Record<string, string[]>;
  tradeoffs: Record<string, string[]>;
  missingInformation: string[];
  alternativeConsiderations: string[];
};

export type RecommendationPayload = {
  preferences: CustomerPreferences;
  candidates: VehicleSlug[];
  excludedCandidates: { slug: string; status: 'not_indexed'; reason: string }[];
  weights: Record<string, number>;
  breakdown: CandidateScoreResult[];
  ranking: {
    rank: number;
    slug: VehicleSlug;
    brand: string;
    model: string;
    bodyStyle: string;
    matchPercent: number;
    evidenceCoveragePercent: number;
    hasSeatingMismatch: boolean;
    mismatchFlags: string[];
  }[];
  recommendedSlug: VehicleSlug | null;
  alternativeSlug: VehicleSlug | null;
  closeCall: boolean;
  closeCallReason: string | null;
  lowConfidence: boolean;
  lowConfidenceReason: string | null;
  budgetNotice: string | null;
  allCitations: CitationItem[];
  explanation: RecommendationExplanation;
  sourceHash: string;
  createdAt: string;
};

export type CreatedRecommendationResponse = {
  id: string;
  payload: RecommendationPayload;
  createdAt: string;
};

export type RecommendationRow = {
  id: string;
  user_id: string;
  payload: RecommendationPayload;
  created_at: string;
  updated_at: string;
};

const RECOMMENDATION_TIMEOUT_MS = 90_000;

export function fetchCustomerPreferences(): Promise<{
  preferences: CustomerPreferences | null;
  updatedAt: string | null;
}> {
  return apiFetch('/api/customer-preferences');
}

export function createRecommendation(body: {
  candidates: VehicleSlug[];
  preferences: CustomerPreferences;
}): Promise<CreatedRecommendationResponse> {
  return apiFetch(
    '/api/recommendations',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    RECOMMENDATION_TIMEOUT_MS,
  );
}

export function listRecommendations(
  page = 1,
  pageSize = 20,
): Promise<{
  items: RecommendationRow[];
  page: number;
  pageSize: number;
  total: number;
}> {
  return apiFetch(`/api/recommendations?page=${page}&pageSize=${pageSize}`);
}

export function fetchRecommendation(id: string): Promise<{ item: RecommendationRow }> {
  return apiFetch(`/api/recommendations/${id}`);
}

export function deleteRecommendation(id: string): Promise<{ deleted: true }> {
  return apiFetch(`/api/recommendations/${id}`, {
    method: 'DELETE',
  });
}
