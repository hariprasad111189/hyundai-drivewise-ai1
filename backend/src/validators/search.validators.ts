import { z } from 'zod';

export const searchTestSchema = z
  .object({
    query: z
      .string()
      .trim()
      .min(3, 'Query must be at least 3 characters')
      .max(300, 'Query must be at most 300 characters'),
    topK: z.coerce.number().int().min(1).max(10).default(5),
    mode: z.enum(['vector', 'hybrid']).default('vector'),
    model: z.string().trim().min(1).max(60).optional(),
  })
  .strict();

export type SearchTestBody = z.infer<typeof searchTestSchema>;
