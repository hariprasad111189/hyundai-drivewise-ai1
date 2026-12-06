import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import type { Env } from '../src/config/env.js';

describe('API health endpoints', () => {
  let app: Express;
  let env: Env;

  beforeAll(async () => {
    const { loadEnv } = await import('../src/config/env.js');
    const { createApp } = await import('../src/app.js');
    env = loadEnv();
    app = createApp(env);
  });

  it('GET /api/health returns 200 with expected shape', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      status: 'ok',
      service: 'drivewise-api',
      version: expect.any(String),
      uptimeSeconds: expect.any(Number),
      timestamp: expect.any(String),
      environment: 'test',
    });
  });

  it('GET /api/ready returns database and gemini check statuses', async () => {
    const response = await request(app).get('/api/ready');

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(['ok', 'not_configured', 'error']).toContain(response.body.data.checks.database);
    expect(response.body.data.checks.gemini).toBe('not_configured');
  });

  it('unknown route returns 404 JSON error shape', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: expect.stringContaining('not found'),
      },
    });
  });
});
