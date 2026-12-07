import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

if (process.env.NODE_ENV !== 'test') {
  loadDotenv();
}

export function parseFrontendOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => entry.replace(/\/+$/, ''));
}

function isValidHttpOrigin(origin: string): boolean {
  if (!origin || origin.includes('*')) {
    return false;
  }
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return parsed.origin === origin;
  } catch {
    return false;
  }
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

const rawEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive(),
    FRONTEND_URL: z.string().trim().min(1, 'FRONTEND_URL is required'),

    SUPABASE_URL: z.string().url().optional(),
    SUPABASE_ANON_KEY: z.string().min(1).optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
    GEMINI_API_KEY: z.string().min(1).optional(),
    GEMINI_CHAT_MODEL: z.string().trim().min(1).default('gemini-3.8-flash'),
    GEMINI_EMBEDDING_MODEL: z.string().trim().min(1).default('gemini-embedding-001'),
    EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),
    EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(20),
    EMBEDDING_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(5),
    EMBEDDING_REQUESTS_PER_MINUTE: z.coerce.number().int().min(1).default(60),
    CHUNK_SIZE: z.coerce.number().int().positive().default(1200),
    CHUNK_OVERLAP: z.coerce.number().int().nonnegative().default(150),
    RETRIEVAL_TOP_K: z.coerce.number().int().positive().default(5),
    SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.7),
    RAG_TOP_K: z.coerce.number().int().min(1).max(30).default(8),
    RAG_PER_MODEL_TOP_K: z.coerce.number().int().min(1).max(20).default(6),
    RAG_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.55),
    RAG_MAX_CONTEXT_CHARS: z.coerce.number().int().min(1000).max(100000).default(12000),
    CHAT_HISTORY_TURNS: z.coerce.number().int().min(0).max(20).default(6),
    AI_REQUESTS_PER_HOUR: z.coerce.number().int().min(1).default(40),
    AI_DAILY_LIMIT: z.coerce.number().int().min(1).default(200),
    GENERATION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180000).default(45000),
    REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(60000),
    UPLOAD_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(120000),
    DOCUMENT_PROCESSING_TIMEOUT_MS: z.coerce.number().int().min(5000).max(900000).default(180000),
    MAX_PDF_PAGES: z.coerce.number().int().min(1).max(2000).default(300),
    MAX_UPLOAD_MB: z.coerce.number().positive().max(100).optional(),
  })
  .superRefine((data, ctx) => {
    const origins = parseFrontendOrigins(data.FRONTEND_URL);
    if (origins.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['FRONTEND_URL'],
        message: 'FRONTEND_URL must include at least one valid origin URL',
      });
    } else {
      for (const origin of origins) {
        if (!isValidHttpOrigin(origin)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['FRONTEND_URL'],
            message: `Invalid FRONTEND_URL origin "${origin}": must be an exact http(s) origin without wildcards or paths`,
          });
        } else if (data.NODE_ENV === 'production' && isLocalhostOrigin(origin)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['FRONTEND_URL'],
            message: 'FRONTEND_URL cannot contain localhost or loopback origins in production',
          });
        }
      }
    }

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

export type Env = Omit<z.infer<typeof rawEnvSchema>, 'MAX_UPLOAD_MB'> & {
  MAX_UPLOAD_MB: number;
};

function formatZodErrors(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      return `  - ${path}: ${issue.message}`;
    })
    .join('\n');
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = rawEnvSchema.safeParse(source);

  if (!result.success) {
    const message = [
      'Invalid environment configuration. Missing or invalid variables:',
      formatZodErrors(result.error),
    ].join('\n');
    throw new Error(message);
  }

  return {
    ...result.data,
    FRONTEND_URL: parseFrontendOrigins(result.data.FRONTEND_URL).join(','),
    MAX_UPLOAD_MB:
      result.data.MAX_UPLOAD_MB ?? (result.data.NODE_ENV === 'production' ? 25 : 50),
  };
}

export const env = loadEnv();
