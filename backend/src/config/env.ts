import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv();

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive(),
    FRONTEND_URL: z.string().url(),

    SUPABASE_URL: z.string().url().optional(),
    SUPABASE_ANON_KEY: z.string().min(1).optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
    GEMINI_API_KEY: z.string().min(1).optional(),
    GEMINI_CHAT_MODEL: z.string().default('gemini-2.0-flash'),
    GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
    EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),
    EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(20),
    EMBEDDING_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(5),
    EMBEDDING_REQUESTS_PER_MINUTE: z.coerce.number().int().min(1).default(60),
    CHUNK_SIZE: z.coerce.number().int().positive().default(1200),
    CHUNK_OVERLAP: z.coerce.number().int().nonnegative().default(150),
    RETRIEVAL_TOP_K: z.coerce.number().int().positive().default(5),
    SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.7),
    MAX_UPLOAD_MB: z.coerce.number().positive().default(50),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'test') {
      return;
    }

    const requiredWhenNotTest = [
      'SUPABASE_URL',
      'SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'GEMINI_API_KEY',
    ] as const;

    for (const key of requiredWhenNotTest) {
      if (!data[key]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: 'Required when NODE_ENV is not test',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

function formatZodErrors(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      return `  - ${path}: ${issue.message}`;
    })
    .join('\n');
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const message = [
      'Invalid environment configuration. Missing or invalid variables:',
      formatZodErrors(result.error),
    ].join('\n');
    throw new Error(message);
  }

  return result.data;
}

export const env = loadEnv();
