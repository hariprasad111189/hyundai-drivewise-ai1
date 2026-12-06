import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';

const getUser = vi.fn();
const profileMaybeSingle = vi.fn();
const profileUpdateSingle = vi.fn();
const auditInsert = vi.fn();

const fromMock = vi.fn((table: string) => {
  if (table === 'profiles') {
    return {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: profileMaybeSingle,
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: profileUpdateSingle,
          }),
        }),
      }),
    };
  }

  if (table === 'audit_logs') {
    return {
      insert: auditInsert,
    };
  }

  throw new Error(`Unexpected table: ${table}`);
});

vi.mock('../src/config/supabase.js', () => ({
  isSupabaseConfigured: () => true,
  createUserSupabaseClient: vi.fn(),
  getSupabaseAdmin: () => ({
    auth: { getUser },
    from: fromMock,
  }),
}));

const userProfile = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'driver@example.com',
  full_name: 'Test Driver',
  role: 'user' as const,
};

const adminProfile = {
  id: '22222222-2222-2222-2222-222222222222',
  email: 'admin@example.com',
  full_name: 'Admin User',
  role: 'admin' as const,
};

describe('Auth middleware and routes', () => {
  let app: Express;

  beforeAll(async () => {
    const { loadEnv } = await import('../src/config/env.js');
    const { createApp } = await import('../src/app.js');
    app = createApp(loadEnv());
  });

  beforeEach(() => {
    getUser.mockReset();
    profileMaybeSingle.mockReset();
    profileUpdateSingle.mockReset();
    auditInsert.mockReset();
    fromMock.mockClear();
    auditInsert.mockResolvedValue({ error: null });
  });

  it('GET /api/auth/me without token returns 401', async () => {
    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      success: false,
      error: { code: 'UNAUTHORIZED' },
    });
  });

  it('GET /api/auth/me with malformed token returns 401', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: 'invalid' } });

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-valid-token');

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /api/auth/me with valid token returns profile', async () => {
    getUser.mockResolvedValue({
      data: { user: { id: userProfile.id, email: userProfile.email } },
      error: null,
    });
    profileMaybeSingle.mockResolvedValue({ data: userProfile, error: null });

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer valid-token');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        id: userProfile.id,
        email: userProfile.email,
        full_name: userProfile.full_name,
        role: 'user',
      },
    });
  });

  it('PATCH /api/auth/me rejects attempts to set role', async () => {
    getUser.mockResolvedValue({
      data: { user: { id: userProfile.id, email: userProfile.email } },
      error: null,
    });
    profileMaybeSingle.mockResolvedValue({ data: userProfile, error: null });

    const response = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', 'Bearer valid-token')
      .send({ full_name: 'Hacker', role: 'admin' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(profileUpdateSingle).not.toHaveBeenCalled();
  });

  it('GET /api/admin-ping returns 403 for non-admin users', async () => {
    getUser.mockResolvedValue({
      data: { user: { id: userProfile.id, email: userProfile.email } },
      error: null,
    });
    profileMaybeSingle.mockResolvedValue({ data: userProfile, error: null });

    const response = await request(app)
      .get('/api/admin-ping')
      .set('Authorization', 'Bearer valid-token');

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      success: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  it('GET /api/admin-ping returns 200 for admin users', async () => {
    getUser.mockResolvedValue({
      data: { user: { id: adminProfile.id, email: adminProfile.email } },
      error: null,
    });
    profileMaybeSingle.mockResolvedValue({ data: adminProfile, error: null });

    const response = await request(app)
      .get('/api/admin-ping')
      .set('Authorization', 'Bearer admin-token');

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ ok: true, admin: true });
  });

  it('GET /api/protected-ping returns 200 for authenticated users', async () => {
    getUser.mockResolvedValue({
      data: { user: { id: userProfile.id, email: userProfile.email } },
      error: null,
    });
    profileMaybeSingle.mockResolvedValue({ data: userProfile, error: null });

    const response = await request(app)
      .get('/api/protected-ping')
      .set('Authorization', 'Bearer valid-token');

    expect(response.status).toBe(200);
    expect(response.body.data.ok).toBe(true);
  });
});
