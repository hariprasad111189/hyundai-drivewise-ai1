import { z } from 'zod';
import { DOCUMENT_CATEGORIES, DOCUMENT_STATUSES, VEHICLE_MODELS } from '../types/documents.js';

const emptyToUndefined = (value: unknown) => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  return value;
};

export const uploadFieldsSchema = z.object({
  model: z.enum(VEHICLE_MODELS),
  model_year: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(2015).max(2035).optional(),
  ),
  category: z.preprocess(
    emptyToUndefined,
    z.enum(DOCUMENT_CATEGORIES).optional().default('brochure'),
  ),
  display_name: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).max(200).optional(),
  ),
  variant_coverage: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(500).optional(),
  ),
  published_date: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'published_date must be YYYY-MM-DD')
      .optional(),
  ),
});

export const listDocumentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  model: z.string().trim().min(1).optional(),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
  q: z.string().trim().min(1).max(200).optional(),
  sort: z.enum(['created_at_desc', 'created_at_asc']).default('created_at_desc'),
});

export const updateDocumentSchema = z
  .object({
    display_name: z.string().trim().min(1).max(200).optional(),
    vehicle_model: z.enum(VEHICLE_MODELS).optional(),
    model_year: z.number().int().min(2015).max(2035).nullable().optional(),
    variant_coverage: z.string().trim().max(500).nullable().optional(),
    category: z.enum(DOCUMENT_CATEGORIES).optional(),
    published_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'published_date must be YYYY-MM-DD')
      .nullable()
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type UploadFields = z.infer<typeof uploadFieldsSchema>;
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;
export type UpdateDocumentBody = z.infer<typeof updateDocumentSchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
