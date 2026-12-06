import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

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

    expect(parsed.EMBEDDING_DIMENSIONS).toBe(768);
    expect(parsed.CHUNK_SIZE).toBe(1200);
    expect(parsed.CHUNK_OVERLAP).toBe(150);
    expect(parsed.RETRIEVAL_TOP_K).toBe(5);
    expect(parsed.SIMILARITY_THRESHOLD).toBe(0.7);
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
});
