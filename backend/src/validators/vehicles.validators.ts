import { z } from 'zod';
import { KNOWN_VEHICLE_MODELS } from '../services/rag/types.js';
import { VEHICLE_CATEGORIES } from '../services/vehicles/attribute-schema.js';

export const vehicleSlugSchema = z.enum(KNOWN_VEHICLE_MODELS, {
  errorMap: () => ({ message: 'Unknown vehicle slug. Must be alcazar, creta, i20, or aura.' }),
});

export const vehicleCategorySchema = z.enum(VEHICLE_CATEGORIES, {
  errorMap: () => ({ message: 'Invalid vehicle feature category.' }),
});

export const refreshQuerySchema = z.object({
  refresh: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const featuresQuerySchema = z.object({
  category: vehicleCategorySchema,
  refresh: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const compareVehiclesSchema = z.object({
  slugs: z
    .array(vehicleSlugSchema)
    .min(2, 'Select at least 2 vehicles to compare')
    .max(3, 'Select at most 3 vehicles to compare')
    .refine((arr) => new Set(arr).size === arr.length, 'Vehicles must be distinct'),
  categories: z
    .array(vehicleCategorySchema)
    .min(1, 'Select at least 1 category')
    .max(VEHICLE_CATEGORIES.length),
  refresh: z.boolean().optional().default(false),
});

export const compareVariantsSchema = z.object({
  slug: vehicleSlugSchema,
  variants: z
    .array(z.string().trim().min(1, 'Variant name cannot be empty').max(60))
    .min(2, 'Select at least 2 variants to compare')
    .max(4, 'Select at most 4 variants to compare')
    .refine(
      (arr) => new Set(arr.map((v) => v.toLowerCase())).size === arr.length,
      'Variants must be distinct',
    ),
  refresh: z.boolean().optional().default(false),
});
