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
    expect(parsed.CHUNK_SIZE).toBe(1000);
    expect(parsed.CHUNK_OVERLAP).toBe(200);
    expect(parsed.RETRIEVAL_TOP_K).toBe(5);
    expect(parsed.SIMILARITY_THRESHOLD).toBe(0.7);
    expect(parsed.MAX_UPLOAD_MB).toBe(10);
  });
});
