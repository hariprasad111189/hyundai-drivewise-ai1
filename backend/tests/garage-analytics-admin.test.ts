import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  deleteGarageVehicleHandler,
  listGarageVehiclesHandler,
  postGarageVehicleHandler,
} from '../src/controllers/garage.controller.js';
import {
  patchAdminUserRoleHandler,
  getAdminOverviewHandler,
} from '../src/controllers/admin.controller.js';
import { requireAdmin } from '../src/middleware/auth.js';
import {
  computeDashboardAnalytics,
  computeDocumentAnalytics,
  computeRetrievalAnalytics,
} from '../src/services/analytics/analytics.service.js';
import { listAdminDocuments } from '../src/services/admin/admin.service.js';
import { recordVehicleRecentView } from '../src/services/garage/garage.service.js';
import { logAiRequest } from '../src/utils/ai-log.js';

const fromMock = vi.fn();
const writeAuditMock = vi.fn();
const findSeededMock = vi.fn();

vi.mock('../src/config/supabase.js', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({
    from: (table: string) => fromMock(table),
  }),
}));

vi.mock('../src/services/audit.js', () => ({
  writeAuditLog: (...args: unknown[]) => writeAuditMock(...args),
}));

vi.mock('../src/repositories/vehicles.repository.js', async () => {
  const actual = await vi.importActual<typeof import('../src/repositories/vehicles.repository.js')>(
    '../src/repositories/vehicles.repository.js',
  );
  return {
    ...actual,
    findSeededVehicleBySlug: (...args: unknown[]) => findSeededMock(...args),
  };
});

const userA = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', email: 'a@example.com', fullName: 'User A', role: 'user' as const };
const userB = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', email: 'b@example.com', fullName: 'User B', role: 'user' as const };
const adminUser = { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', email: 'admin@example.com', fullName: 'Admin', role: 'admin' as const };
const uuid1 = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

function makeRes() {
  const res: Record<string, unknown> = { statusCode: 200 };
  res.status = vi.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = vi.fn((body: unknown) => {
    res.body = body;
    return res;
  });
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe('Module 10: Garage, Analytics, AI Log, and Admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findSeededMock.mockResolvedValue({ id: 'veh-alcazar', brand: 'Hyundai', model: 'Alcazar', slug: 'alcazar', body_style: 'SUV' });
  });

  it('enforces garage owner isolation (user B gets 404/empty) and returns 409 on duplicate save', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'saved_vehicles') {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({ data: null, error: { code: '23505', message: 'duplicate key value' } }),
            }),
          }),
          select: () => ({
            eq: (_col: string, uid: string) => ({
              order: async () => ({
                data: uid === userA.id ? [{ id: uuid1, user_id: userA.id, vehicle_slug: 'alcazar' }] : [],
                error: null,
              }),
            }),
          }),
          delete: () => ({
            eq: () => ({
              eq: (_col: string, uid: string) => ({
                select: () => ({
                  maybeSingle: async () => ({
                    data: uid === userA.id ? { id: uuid1 } : null,
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    // Duplicate save -> 409
    const nextDup = vi.fn();
    await postGarageVehicleHandler(
      { user: userA, body: { slug: 'alcazar', variantName: 'Signature' } } as unknown as Request,
      makeRes(),
      nextDup as unknown as NextFunction,
    );
    expect(nextDup).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409, code: 'DUPLICATE_SAVED_VEHICLE' }));

    // User B lists -> empty
    const resBList = makeRes();
    await listGarageVehiclesHandler({ user: userB } as unknown as Request, resBList, vi.fn() as unknown as NextFunction);
    expect(resBList.body).toMatchObject({ success: true, data: { items: [] } });

    // User B deletes User A item -> 404
    const nextDel = vi.fn();
    await deleteGarageVehicleHandler(
      { user: userB, params: { id: uuid1 } } as unknown as Request,
      makeRes(),
      nextDel as unknown as NextFunction,
    );
    expect(nextDel).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, code: 'NOT_FOUND' }));
  });

  it('upserts recent views and trims overflow beyond 20 items', async () => {
    const deletedIdsSpy = vi.fn().mockResolvedValue({ error: null });
    fromMock.mockImplementation((table: string) => {
      if (table === 'recent_views') {
        return {
          upsert: () => ({
            select: () => ({
              single: async () => ({
                data: { id: 'rv-1', user_id: userA.id, vehicle_slug: 'alcazar', viewed_at: '2026-12-07T00:00:00Z' },
                error: null,
              }),
            }),
          }),
          select: () => ({
            eq: () => ({
              order: () => ({
                range: async () => ({
                  data: [{ id: 'old-21' }, { id: 'old-22' }],
                  error: null,
                }),
              }),
            }),
          }),
          delete: () => ({
            in: (_col: string, ids: string[]) => ({
              eq: () => deletedIdsSpy(ids),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const res = await recordVehicleRecentView(userA.id, 'alcazar');
    expect(res.vehicle_slug).toBe('alcazar');
    expect(deletedIdsSpy).toHaveBeenCalledWith(['old-21', 'old-22']);
  });

  it('computes analytics aggregates cleanly from fixtures including empty zeros', () => {
    const emptyDash = computeDashboardAnalytics({
      documents: [],
      chunks: [],
      recentConversations: [],
      savedComparisonsCount: 0,
      aiRequestsLast7Days: 0,
    });
    expect(emptyDash.totals).toEqual({ documents: 0, completed: 0, failed: 0, processing: 0 });
    expect(emptyDash.embeddedChunks).toBe(0);

    const docs = computeDocumentAnalytics({
      documents: [
        {
          id: 'd1',
          display_name: 'Alcazar.pdf',
          vehicle_model: 'alcazar',
          status: 'completed',
          page_count: 10,
          chunk_count: 20,
          file_size_bytes: 1000,
          created_at: '2026-12-07T00:00:00Z',
        },
      ],
      pages: [
        { document_id: 'd1', is_empty: true },
        { document_id: 'd1', is_empty: false },
      ],
      chunks: [
        { document_id: 'd1', vehicle_model: 'alcazar', embedding_model: 'gemini-embedding-001' },
        { document_id: 'd1', vehicle_model: 'alcazar', embedding_model: null },
      ],
      jobs: [
        {
          document_id: 'd1',
          status: 'completed',
          started_at: '2026-12-07T00:00:00Z',
          finished_at: '2026-12-07T00:00:05Z',
          metrics: { totalMs: 4200 },
          created_at: '2026-12-07T00:00:00Z',
        },
      ],
    });
    expect(docs.documents[0].embeddedPercent).toBe(50);
    expect(docs.documents[0].emptyPageRatio).toBe(0.1);
    expect(docs.documents[0].processingTimeMs).toBe(4200);
    expect(docs.chunksPerModel[0]).toEqual({ vehicleModel: 'alcazar', chunkCount: 2, embeddedCount: 1 });

    const ret = computeRetrievalAnalytics({
      windowDays: 7,
      logs: [
        { kind: 'chat', model: 'gemini-2.5-flash', success: true, error_code: null, latency_ms: 500, retrieved_count: 4, top_similarity: 0.85, evidence_status: 'documented', created_at: '2026-12-07T01:00:00Z' },
        { kind: 'chat', model: 'gemini-2.5-flash', success: false, error_code: 'AI_TIMEOUT', latency_ms: 2000, retrieved_count: 0, top_similarity: null, evidence_status: 'not_found', created_at: '2026-12-07T02:00:00Z' },
      ],
      assistantMessages: [
        { created_at: '2026-12-07T01:00:00Z', metadata: { evidenceStatus: 'documented' } },
        { created_at: '2026-12-07T02:00:00Z', metadata: { evidenceStatus: 'not_found' } },
      ],
    });
    expect(ret.totalRequests).toBe(2);
    expect(ret.successRate).toBe(50);
    expect(ret.lowConfidenceCount).toBe(1);
    expect(ret.failedErrorCodes).toEqual([{ code: 'AI_TIMEOUT', count: 1 }]);
  });

  it('ai-log never stores prompt or answer text and never breaks caller on DB failure', async () => {
    const insertSpy = vi.fn().mockRejectedValue(new Error('DB down'));
    fromMock.mockReturnValue({ insert: insertSpy });

    await expect(
      logAiRequest({
        userId: userA.id,
        kind: 'chat',
        model: 'gemini-2.5-flash',
        success: true,
        latencyMs: 320,
        retrievedCount: 5,
        topSimilarity: 0.88,
        evidenceStatus: 'documented',
      }),
    ).resolves.toBeUndefined();

    const payload = insertSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('prompt');
    expect(payload).not.toHaveProperty('answer');
    expect(payload).not.toHaveProperty('content');
    expect(payload).not.toHaveProperty('message');
  });

  it('enforces 403 for non-admin, blocks self role change, logs audit, and excludes content from admin docs', async () => {
    const res403 = makeRes();
    const next403 = vi.fn();
    requireAdmin({ user: userA } as unknown as Request, res403, next403 as unknown as NextFunction);
    expect(next403).not.toHaveBeenCalled();
    expect(res403.statusCode).toBe(403);
    expect(res403.body).toMatchObject({ success: false, error: { code: 'FORBIDDEN' } });

    // Admin cannot change own role
    const nextSelf = vi.fn();
    await patchAdminUserRoleHandler(
      { user: adminUser, params: { id: adminUser.id }, body: { role: 'user' } } as unknown as Request,
      makeRes(),
      nextSelf as unknown as NextFunction,
    );
    expect(nextSelf).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400, code: 'CANNOT_CHANGE_OWN_ROLE' }));

    // Role change for another user is audit-logged & metadata-only doc listing omits content fields
    const selectMock = vi.fn().mockReturnValue({
      order: () => ({
        range: async () => ({
          data: [
            {
              id: 'doc-1',
              owner_id: userA.id,
              display_name: 'Alcazar.pdf',
              original_filename: 'alcazar.pdf',
              vehicle_model: 'alcazar',
              category: 'brochure',
              status: 'completed',
              progress: 100,
              page_count: 8,
              chunk_count: 40,
              error_message: null,
              file_size_bytes: 50000,
              created_at: '',
              updated_at: '',
            },
          ],
          error: null,
          count: 1,
        }),
      }),
    });

    fromMock.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          update: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: async () => ({
                  data: { id: userA.id, email: userA.email, full_name: userA.fullName, role: 'admin', created_at: '' },
                  error: null,
                }),
              }),
            }),
          }),
          select: () => ({
            in: async () => ({ data: [{ id: userA.id, email: userA.email }], error: null }),
          }),
        };
      }
      if (table === 'documents') {
        return { select: selectMock };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const resRole = makeRes();
    await patchAdminUserRoleHandler(
      { user: adminUser, params: { id: userA.id }, body: { role: 'admin' } } as unknown as Request,
      resRole,
      vi.fn() as unknown as NextFunction,
    );
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'admin.user_role_updated', entityId: userA.id }),
    );

    const adminDocs = await listAdminDocuments(1, 20);
    expect(selectMock.mock.calls[0]?.[0]).not.toContain('content');
    expect(adminDocs.items[0]).not.toHaveProperty('content');
    expect(adminDocs.items[0]).not.toHaveProperty('chunks');
    expect(getAdminOverviewHandler).toBeDefined();
  });
});
