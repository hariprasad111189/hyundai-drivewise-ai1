import { describe, expect, it } from 'vitest';
import { env, loadEnv } from '../src/config/env.js';

describe('env validation', () => {
  it('fails fast when required PORT is missing', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'test',
        FRONTEND_URL: 'http://localhost:5173',
      }),
    ).toThrow(/Invalid environment configuration/);
  });

  it('lists missing or invalid required variables clearly', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'test',
      }),
    ).toThrow(/PORT/);
  });

  it('applies defaults for optional numeric future vars', () => {
    const parsed = loadEnv({
      NODE_ENV: 'test',
      PORT: '4000',
      FRONTEND_URL: 'http://localhost:5173',
    });

    expect(parsed.GEMINI_CHAT_MODEL).toBe('gemini-3.8-flash');
    expect(parsed.GEMINI_EMBEDDING_MODEL).toBe('gemini-embedding-001');
    expect(parsed.EMBEDDING_DIMENSIONS).toBe(768);
    expect(parsed.CHUNK_SIZE).toBe(1200);
    expect(parsed.CHUNK_OVERLAP).toBe(150);
    expect(parsed.RETRIEVAL_TOP_K).toBe(5);
    expect(parsed.SIMILARITY_THRESHOLD).toBe(0.7);
    expect(parsed.RAG_TOP_K).toBe(8);
    expect(parsed.RAG_PER_MODEL_TOP_K).toBe(6);
    expect(parsed.RAG_MIN_SIMILARITY).toBe(0.55);
    expect(parsed.RAG_MAX_CONTEXT_CHARS).toBe(12000);
    expect(parsed.CHAT_HISTORY_TURNS).toBe(6);
    expect(parsed.AI_REQUESTS_PER_HOUR).toBe(40);
    expect(parsed.AI_DAILY_LIMIT).toBe(200);
    expect(parsed.GENERATION_TIMEOUT_MS).toBe(45000);
    expect(parsed.MAX_UPLOAD_MB).toBe(50);
  });

  it('allows missing Supabase vars when NODE_ENV is test', () => {
    const parsed = loadEnv({
      NODE_ENV: 'test',
      PORT: '4000',
      FRONTEND_URL: 'http://localhost:5173',
    });

    expect(parsed.SUPABASE_URL).toBeUndefined();
    expect(parsed.SUPABASE_ANON_KEY).toBeUndefined();
    expect(parsed.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
    expect(parsed.GEMINI_API_KEY).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.GEMINI_EMBEDDING_MODEL).toBe('gemini-embedding-001');
  });

  it('requires Supabase vars when NODE_ENV is development', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'development',
        PORT: '4000',
        FRONTEND_URL: 'http://localhost:5173',
      }),
    ).toThrow(/SUPABASE_URL/);

    expect(() =>
      loadEnv({
        NODE_ENV: 'development',
        PORT: '4000',
        FRONTEND_URL: 'http://localhost:5173',
      }),
    ).toThrow(/SUPABASE_ANON_KEY/);

    expect(() =>
      loadEnv({
        NODE_ENV: 'development',
        PORT: '4000',
        FRONTEND_URL: 'http://localhost:5173',
      }),
    ).toThrow(/GEMINI_API_KEY/);
  });

  it('accepts valid Supabase and Gemini vars outside test', () => {
    const parsed = loadEnv({
      NODE_ENV: 'development',
      PORT: '4000',
      FRONTEND_URL: 'http://localhost:5173',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      GEMINI_API_KEY: 'gemini-key',
    });

    expect(parsed.SUPABASE_URL).toBe('https://example.supabase.co');
    expect(parsed.SUPABASE_ANON_KEY).toBe('anon-key');
    expect(parsed.SUPABASE_SERVICE_ROLE_KEY).toBe('service-role-key');
    expect(parsed.GEMINI_API_KEY).toBe('gemini-key');
  });

  it('defaults MAX_UPLOAD_MB to 25 in production and allows comma-separated FRONTEND_URL origins', () => {
    const prod = loadEnv({
      NODE_ENV: 'production',
      PORT: '4000',
      FRONTEND_URL: 'https://drivewise.vercel.app, https://drivewise-preview.vercel.app/',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      GEMINI_API_KEY: 'gemini-key',
    });

    expect(prod.MAX_UPLOAD_MB).toBe(25);
    expect(prod.MAX_PDF_PAGES).toBe(300);
    expect(prod.FRONTEND_URL).toBe(
      'https://drivewise.vercel.app,https://drivewise-preview.vercel.app',
    );
  });
});
