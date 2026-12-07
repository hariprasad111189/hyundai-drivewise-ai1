import { z } from 'zod';
import { vehicleSlugSchema } from '../../validators/vehicles.validators.js';
import type { KnownVehicleModel } from '../rag/types.js';

export const PRIORITY_KEYS = [
  'safety',
  'comfort',
  'technology',
  'performance',
  'mileage',
] as const;

export type PriorityKey = (typeof PRIORITY_KEYS)[number];

export const BODY_STYLE_OPTIONS = ['hatchback', 'sedan', 'suv', 'any'] as const;
export type BodyStylePreference = (typeof BODY_STYLE_OPTIONS)[number];

export const USAGE_OPTIONS = ['city', 'highway', 'mixed'] as const;
export type UsagePreference = (typeof USAGE_OPTIONS)[number];

export const FUEL_PREFERENCE_OPTIONS = ['petrol', 'diesel', 'cng', 'any'] as const;
export type FuelPreference = (typeof FUEL_PREFERENCE_OPTIONS)[number];

export const TRANSMISSION_PREFERENCE_OPTIONS = ['manual', 'automatic', 'any'] as const;
export type TransmissionPreference = (typeof TRANSMISSION_PREFERENCE_OPTIONS)[number];

export const SCORING_CRITERIA = [
  'seating_fit',
  'fuel_fit',
  'transmission_fit',
  'body_style_fit',
  'safety',
  'comfort',
  'technology',
  'performance',
  'mileage',
  'budget',
] as const;

export type ScoringCriterion = (typeof SCORING_CRITERIA)[number];

export const preferencesSchema = z
  .object({
    budgetMaxLakh: z
      .number({ invalid_type_error: 'Budget must be a number in Lakhs' })
      .positive('Budget must be greater than 0')
      .max(200, 'Budget seems unrealistically high')
      .optional(),
    familySize: z
      .number({ invalid_type_error: 'Family size must be a whole number' })
      .int('Family size must be a whole number')
      .min(1, 'Family size must be at least 1')
      .max(9, 'Family size must be at most 9'),
    bodyStyle: z.enum(BODY_STYLE_OPTIONS).optional().default('any'),
    dailyKm: z
      .number({ invalid_type_error: 'Daily km must be a number' })
      .positive('Daily distance must be positive')
      .max(1000, 'Daily distance cannot exceed 1000 km')
      .optional(),
    usage: z.enum(USAGE_OPTIONS).optional().default('mixed'),
    fuelPreference: z.enum(FUEL_PREFERENCE_OPTIONS).optional().default('any'),
    transmissionPreference: z.enum(TRANSMISSION_PREFERENCE_OPTIONS).optional().default('any'),
    priorities: z
      .array(z.enum(PRIORITY_KEYS))
      .max(3, 'Select at most 3 priorities')
      .refine((arr) => new Set(arr).size === arr.length, 'Priorities must be distinct')
      .default([]),
  })
  .strict();

export type CustomerPreferences = z.infer<typeof preferencesSchema>;

export const recommendationRequestSchema = z
  .object({
    candidates: z
      .array(vehicleSlugSchema)
      .min(2, 'Select at least 2 candidate vehicles')
      .max(4, 'Select at most 4 candidate vehicles')
      .refine((arr) => new Set(arr).size === arr.length, 'Candidate vehicles must be distinct'),
    preferences: preferencesSchema,
  })
  .strict();

export type RecommendationRequest = {
  candidates: KnownVehicleModel[];
  preferences: CustomerPreferences;
};

const PRIORITY_RANK_WEIGHTS = [3, 2, 1] as const;
const DEFAULT_PRIORITY_WEIGHT = 0.5;

/**
 * Deterministic criterion weight table derived directly from user preferences:
 * - Ranked priorities: 1st = 3, 2nd = 2, 3rd = 1, unranked priority criteria = 0.5.
 * - seating_fit = 3 (hard family capacity requirement).
 * - fuel_fit, transmission_fit, body_style_fit = 2 when specified, 0.5 when 'any'.
 * - budget = 2.5 when budgetMaxLakh is given, 0 when omitted.
 */
export function deriveCriterionWeights(
  preferences: CustomerPreferences,
): Record<ScoringCriterion, number> {
  const priorityWeight = (key: PriorityKey): number => {
    const idx = preferences.priorities.indexOf(key);
    if (idx >= 0 && idx < PRIORITY_RANK_WEIGHTS.length) {
      return PRIORITY_RANK_WEIGHTS[idx];
    }
    return DEFAULT_PRIORITY_WEIGHT;
  };

  return {
    seating_fit: 3,
    fuel_fit: preferences.fuelPreference === 'any' ? 0.5 : 2,
    transmission_fit: preferences.transmissionPreference === 'any' ? 0.5 : 2,
    body_style_fit: preferences.bodyStyle === 'any' ? 0.5 : 2,
    safety: priorityWeight('safety'),
    comfort: priorityWeight('comfort'),
    technology: priorityWeight('technology'),
    performance: priorityWeight('performance'),
    mileage: priorityWeight('mileage'),
    budget: preferences.budgetMaxLakh != null ? 2.5 : 0,
  };
}
