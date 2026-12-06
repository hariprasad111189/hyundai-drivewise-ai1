import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';

const getUser = vi.fn();
const storageUpload = vi.fn();
const storageRemove = vi.fn();
const storageCreateSignedUrl = vi.fn();

type QueryResult = { data: unknown; error: unknown; count?: number };

const profileMaybeSingle = vi.fn();
const documentsMaybeSingle = vi.fn();
const documentsSingle = vi.fn();
const documentsList = vi.fn();
const documentsDelete = vi.fn();
const jobsMaybeSingle = vi.fn();
const jobsSingle = vi.fn();
const jobsList = vi.fn();
const vehiclesMaybeSingle = vi.fn();
const auditInsert = vi.fn();

const ownerA = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  email: 'a@example.com',
  full_name: 'User A',
  role: 'user' as const,
};

const ownerB = {
  id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  email: 'b@example.com',
  full_name: 'User B',
  role: 'user' as const,
};

function pdfBuffer(extra = '1.4\n%EOF\n'): Buffer {
  return Buffer.from(`%PDF-${extra}`);
}

function chainable(final: () => Promise<QueryResult> | QueryResult) {
  const api: Record<string, unknown> = {};
  const self = () => api;
  for (const method of [
    'select',
    'insert',
    'update',
    'delete',
    'eq',
    'or',
    'order',
    'range',
    'limit',
  ]) {
    api[method] = vi.fn(() => self());
  }
  api.maybeSingle = vi.fn(final);
  api.single = vi.fn(final);
  api.then = undefined;
  return api;
}

const fromMock = vi.fn((table: string) => {
  if (table === 'profiles') {
    return {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: profileMaybeSingle,
        }),
      }),
    };
  }

  if (table === 'vehicles') {
    return {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vehiclesMaybeSingle,
        }),
      }),
    };
  }

  if (table === 'documents') {
    return {
      select: vi.fn((_columns?: string, opts?: { count?: string }) => {
        if (opts?.count === 'exact') {
          return {
            eq: vi.fn().mockReturnThis(),
            or: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            range: documentsList,
          };
        }
        return {
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: documentsMaybeSingle,
            }),
            maybeSingle: documentsMaybeSingle,
          }),
        };
      }),
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: documentsSingle,
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              maybeSingle: documentsMaybeSingle,
            }),
          }),
        }),
      }),
      delete: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              maybeSingle: documentsDelete,
            }),
          }),
        }),
      }),
    };
  }

  if (table === 'document_processing_jobs') {
    return {
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: jobsSingle,
        }),
      }),
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              maybeSingle: jobsMaybeSingle,
            }),
            then: undefined,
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
    storage: {
      from: () => ({
        upload: storageUpload,
        remove: storageRemove,
        createSignedUrl: storageCreateSignedUrl,
      }),
    },
  }),
}));

function authAs(profile: typeof ownerA) {
  getUser.mockResolvedValue({
    data: { user: { id: profile.id, email: profile.email } },
    error: null,
  });
  profileMaybeSingle.mockResolvedValue({ data: profile, error: null });
}

describe('Documents API', () => {
  let app: Express;

  beforeAll(async () => {
    const { loadEnv } = await import('../src/config/env.js');
    const { createApp } = await import('../src/app.js');
    app = createApp(loadEnv());
  });

  beforeEach(() => {
    vi.clearAllMocks();
    auditInsert.mockResolvedValue({ error: null });
    storageUpload.mockResolvedValue({ data: { path: 'x' }, error: null });
    storageRemove.mockResolvedValue({ data: [], error: null });
    storageCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: 'https://example.com/signed.pdf' },
      error: null,
    });
    vehiclesMaybeSingle.mockResolvedValue({
      data: { id: 'vvvvvvvv-vvvv-vvvv-vvvv-vvvvvvvvvvvv' },
      error: null,
    });
    jobsSingle.mockResolvedValue({
      data: {
        id: 'jjjjjjjj-jjjj-jjjj-jjjj-jjjjjjjjjjjj',
        document_id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
        status: 'queued',
        attempt: 0,
        started_at: null,
        finished_at: null,
        error_message: null,
        metrics: {},
        created_at: new Date().toISOString(),
      },
      error: null,
    });
  });

  it('POST /api/documents/upload without token returns 401', async () => {
    const response = await request(app)
      .post('/api/documents/upload')
      .attach('file', pdfBuffer(), 'brochure.pdf');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects non-PDF extension', async () => {
    authAs(ownerA);

    const response = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', 'Bearer token')
      .field('model', 'creta')
      .attach('file', pdfBuffer(), { filename: 'notes.txt', contentType: 'application/pdf' });

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('rejects fake PDF without magic bytes', async () => {
    authAs(ownerA);
    documentsMaybeSingle.mockResolvedValue({ data: null, error: null });

    const response = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', 'Bearer token')
      .field('model', 'creta')
      .attach('file', Buffer.from('not a pdf'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(storageUpload).not.toHaveBeenCalled();
  });

  it('rejects oversized files', async () => {
    authAs(ownerA);
    const big = Buffer.concat([pdfBuffer(), Buffer.alloc(60 * 1024 * 1024)]);

    const response = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', 'Bearer token')
      .field('model', 'creta')
      .attach('file', big, { filename: 'big.pdf', contentType: 'application/pdf' });

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns 409 for duplicate hash', async () => {
    authAs(ownerA);
    documentsMaybeSingle.mockResolvedValue({
      data: {
        id: 'existing-doc-id',
        owner_id: ownerA.id,
        file_hash: 'x',
      },
      error: null,
    });

    const response = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', 'Bearer token')
      .field('model', 'alcazar')
      .attach('file', pdfBuffer(), { filename: 'dup.pdf', contentType: 'application/pdf' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DUPLICATE_DOCUMENT');
    expect(response.body.error.message).toContain('existing-doc-id');
    expect(storageUpload).not.toHaveBeenCalled();
  });

  it('uploads a valid PDF and returns 201', async () => {
    authAs(ownerA);
    documentsMaybeSingle.mockResolvedValue({ data: null, error: null });
    documentsSingle.mockResolvedValue({
      data: {
        id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
        owner_id: ownerA.id,
        vehicle_id: 'vvvvvvvv-vvvv-vvvv-vvvv-vvvvvvvvvvvv',
        original_filename: 'creta.pdf',
        display_name: 'creta',
        vehicle_model: 'creta',
        model_year: null,
        variant_coverage: null,
        category: 'brochure',
        storage_path: `${ownerA.id}/dddddddd-dddd-dddd-dddd-dddddddddddd.pdf`,
        file_size_bytes: 12,
        mime_type: 'application/pdf',
        file_hash: 'abc',
        status: 'pending',
        progress: 0,
        page_count: null,
        chunk_count: null,
        error_message: null,
        published_date: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    });

    const response = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', 'Bearer token')
      .field('model', 'creta')
      .attach('file', pdfBuffer(), { filename: 'creta.pdf', contentType: 'application/pdf' });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('pending');
    expect(storageUpload).toHaveBeenCalled();
    expect(auditInsert).toHaveBeenCalled();
  });

  it('cleans up storage when DB insert fails', async () => {
    authAs(ownerA);
    documentsMaybeSingle.mockResolvedValue({ data: null, error: null });
    documentsSingle.mockResolvedValue({
      data: null,
      error: { message: 'insert failed' },
    });

    const response = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', 'Bearer token')
      .field('model', 'i20')
      .attach('file', pdfBuffer(), { filename: 'i20.pdf', contentType: 'application/pdf' });

    expect(response.status).toBe(500);
    expect(storageUpload).toHaveBeenCalled();
    expect(storageRemove).toHaveBeenCalled();
  });

  it('returns 404 for another user document on GET/PATCH/DELETE/preview/reprocess', async () => {
    authAs(ownerB);
    documentsMaybeSingle.mockResolvedValue({ data: null, error: null });

    const id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
    const paths = [
      ['get', `/api/documents/${id}`],
      ['patch', `/api/documents/${id}`],
      ['delete', `/api/documents/${id}`],
      ['get', `/api/documents/${id}/preview`],
      ['get', `/api/documents/${id}/pages`],
      ['get', `/api/documents/${id}/chunks`],
      ['post', `/api/documents/${id}/reprocess`],
      ['post', `/api/documents/${id}/retry-embeddings`],
    ] as const;

    for (const [method, path] of paths) {
      const req = request(app)[method](path).set('Authorization', 'Bearer token');
      const response =
        method === 'patch' ? await req.send({ display_name: 'Nope' }) : await req;
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    }
  });

  it('PATCH cannot alter owner or status', async () => {
    authAs(ownerA);
    documentsMaybeSingle.mockResolvedValue({
      data: {
        id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
        owner_id: ownerA.id,
        status: 'pending',
        display_name: 'Old',
        vehicle_model: 'creta',
        model_year: 2024,
        variant_coverage: null,
        category: 'brochure',
        published_date: null,
        vehicle_id: null,
        original_filename: 'a.pdf',
        storage_path: 'x',
        file_size_bytes: 1,
        mime_type: 'application/pdf',
        file_hash: 'h',
        progress: 0,
        page_count: null,
        chunk_count: null,
        error_message: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    });

    const response = await request(app)
      .patch('/api/documents/dddddddd-dddd-dddd-dddd-dddddddddddd')
      .set('Authorization', 'Bearer token')
      .send({ display_name: 'New', status: 'completed', owner_id: ownerB.id });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('reprocess is blocked when processing', async () => {
    authAs(ownerA);
    documentsMaybeSingle.mockResolvedValue({
      data: {
        id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
        owner_id: ownerA.id,
        status: 'processing',
        display_name: 'Busy',
        vehicle_model: 'creta',
        model_year: null,
        variant_coverage: null,
        category: 'brochure',
        published_date: null,
        vehicle_id: null,
        original_filename: 'a.pdf',
        storage_path: 'x',
        file_size_bytes: 1,
        mime_type: 'application/pdf',
        file_hash: 'h',
        progress: 10,
        page_count: null,
        chunk_count: null,
        error_message: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    });

    const response = await request(app)
      .post('/api/documents/dddddddd-dddd-dddd-dddd-dddddddddddd/reprocess')
      .set('Authorization', 'Bearer token');

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });
});

// silence unused helper in case of future expansion
void chainable;
void documentsList;
void jobsList;
