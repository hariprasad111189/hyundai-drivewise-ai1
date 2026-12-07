import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  deleteRecommendationHandler,
  getRecommendationHandler,
  postRecommendationHandler,
} from '../src/controllers/recommendations.controller.js';
import {
  deleteSavedComparisonHandler,
  getSavedComparisonHandler,
} from '../src/controllers/comparison.controller.js';
import { recommendationRequestSchema } from '../src/services/recommendations/preferences.js';
import { generateRecommendation } from '../src/services/recommendations/recommendation.service.js';
import { compareVehicles, getUserSavedComparison } from '../src/services/comparison/compare.service.js';
import type { GeminiChatGenerator } from '../src/services/ai/generator.js';
import type { GeminiEmbeddingClient } from '../src/services/embeddings/embedding.client.js';

const listSeededVehiclesMock = vi.fn();
const listOwnerDocsMock = vi.fn();
const extractCategoryMock = vi.fn();
const retrieveChunksMock = vi.fn();
const upsertCustomerPrefsMock = vi.fn();
const insertRecMock = vi.fn();
const findRecMock = vi.fn();
const deleteRecMock = vi.fn();
const findSavedCompMock = vi.fn();
const deleteSavedCompMock = vi.fn();
const getCacheMock = vi.fn();
const upsertCacheMock = vi.fn();
const writeAuditMock = vi.fn();

vi.mock('../src/repositories/vehicles.repository.js', () => ({
  listSeededVehicles: (...args: unknown[]) => listSeededVehiclesMock(...args),
  findSeededVehicleBySlug: vi.fn(),
  listOwnerDocumentsForModels: (...args: unknown[]) => listOwnerDocsMock(...args),
  upsertVehicleVariants: vi.fn(),
}));

vi.mock('../src/services/vehicles/extractor.service.js', async () => {
  const actual = await vi.importActual<typeof import('../src/services/vehicles/extractor.service.js')>(
    '../src/services/vehicles/extractor.service.js',
  );
  return {
    ...actual,
    extractVehicleCategory: (...args: unknown[]) => extractCategoryMock(...args),
  };
});

vi.mock('../src/services/rag/retriever.js', async () => {
  const actual = await vi.importActual<typeof import('../src/services/rag/retriever.js')>(
    '../src/services/rag/retriever.js',
  );
  return {
    ...actual,
    retrieveRelevantChunks: (...args: unknown[]) => retrieveChunksMock(...args),
  };
});

vi.mock('../src/repositories/recommendations.repository.js', () => ({
  upsertCustomerPreferences: (...args: unknown[]) => upsertCustomerPrefsMock(...args),
  getLatestCustomerPreferences: vi.fn(),
  insertRecommendation: (...args: unknown[]) => insertRecMock(...args),
  listRecommendationsForOwner: vi.fn(),
  findRecommendationForOwner: (...args: unknown[]) => findRecMock(...args),
  deleteRecommendationForOwner: (...args: unknown[]) => deleteRecMock(...args),
  insertSavedComparison: vi.fn(),
  listSavedComparisonsForOwner: vi.fn(),
  findSavedComparisonForOwner: (...args: unknown[]) => findSavedCompMock(...args),
  deleteSavedComparisonForOwner: (...args: unknown[]) => deleteSavedCompMock(...args),
}));

vi.mock('../src/repositories/insight-cache.repository.js', async () => {
  const actual = await vi.importActual<typeof import('../src/repositories/insight-cache.repository.js')>(
    '../src/repositories/insight-cache.repository.js',
  );
  return {
    ...actual,
    getValidCachedInsight: (...args: unknown[]) => getCacheMock(...args),
    upsertCachedInsight: (...args: unknown[]) => upsertCacheMock(...args),
  };
});

vi.mock('../src/services/audit.js', () => ({
  writeAuditLog: (...args: unknown[]) => writeAuditMock(...args),
}));

const userA = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', email: 'a@example.com', full_name: 'A', role: 'user' as const };
const userB = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', email: 'b@example.com', full_name: 'B', role: 'user' as const };
const uuid1 = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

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

describe('recommendations service & endpoints + saved comparisons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listSeededVehiclesMock.mockResolvedValue([
      { id: 'v1', brand: 'Hyundai', model: 'i20', slug: 'i20', body_style: 'Hatchback', created_at: '' },
      { id: 'v2', brand: 'Hyundai', model: 'Aura', slug: 'aura', body_style: 'Sedan', created_at: '' },
      { id: 'v3', brand: 'Hyundai', model: 'Alcazar', slug: 'alcazar', body_style: 'SUV', created_at: '' },
      { id: 'v4', brand: 'Hyundai', model: 'Creta', slug: 'creta', body_style: 'SUV', created_at: '' },
    ]);
    retrieveChunksMock.mockResolvedValue({ chunks: [], confidence: {}, embeddingModel: 'gemini-embedding-001' });
    upsertCustomerPrefsMock.mockResolvedValue({ id: 'pref-1', user_id: userA.id, payload: {} });
    insertRecMock.mockImplementation(async (_uid: string, payload: unknown) => ({
      id: uuid1,
      user_id: userA.id,
      payload,
      created_at: '2026-12-07T00:00:00Z',
      updated_at: '2026-12-07T00:00:00Z',
    }));
    getCacheMock.mockResolvedValue(null);
    upsertCacheMock.mockResolvedValue(undefined);
  });

  it('validates 2-4 candidate bounds cleanly', () => {
    expect(
      recommendationRequestSchema.safeParse({
        candidates: ['i20'],
        preferences: { familySize: 4, priorities: ['safety'] },
      }).success,
    ).toBe(false);

    expect(
      recommendationRequestSchema.safeParse({
        candidates: ['i20', 'aura', 'creta', 'alcazar', 'i20'],
        preferences: { familySize: 4, priorities: ['safety'] },
      }).success,
    ).toBe(false);

    expect(
      recommendationRequestSchema.safeParse({
        candidates: ['i20', 'aura'],
        preferences: { familySize: 4, priorities: ['safety', 'comfort'] },
      }).success,
    ).toBe(true);
  });

  it('rejects < 2 candidates in POST /api/recommendations handler with 400 VALIDATION_ERROR', async () => {
    const next = vi.fn();
    await postRecommendationHandler(
      { user: userA, body: { candidates: ['i20'], preferences: { familySize: 4 } } } as unknown as Request,
      makeRes(),
      next as unknown as NextFunction,
    );
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }));
  });

  it('falls back to deterministic template explanation when Gemini fails and excludes not_indexed candidates', async () => {
    listOwnerDocsMock.mockResolvedValue([
      { id: 'd-i20', vehicle_model: 'i20', chunk_count: 10, status: 'completed' },
      // aura has NO completed documents -> excluded as not_indexed
      { id: 'd-creta', vehicle_model: 'creta', chunk_count: 12, status: 'completed' },
    ]);

    extractCategoryMock.mockImplementation(async (_uid: string, slug: string, cat: string) => ({
      slug,
      category: cat,
      categoryLabel: cat,
      status: 'documented',
      attributes:
        cat === 'seating'
          ? [{ name: 'Seating capacity', value: '5 seater', unit: null, variantScope: null, sourceIds: ['S1'] }]
          : cat === 'engine'
            ? [{ name: 'Fuel type', value: 'Petrol', unit: null, variantScope: null, sourceIds: ['S1'] }]
            : [],
      features: cat === 'safety' ? [{ name: '6 airbags', normalizedKey: '6 airbags', variantScope: null, sourceIds: ['S1'] }] : [],
      missing: [],
      citations: [
        {
          sourceId: 'S1',
          documentId: `d-${slug}`,
          documentName: `${slug}.pdf`,
          vehicleModel: slug,
          modelYear: 2025,
          pageStart: 2,
          pageEnd: 2,
          similarity: 0.9,
          excerpt: 'Spec excerpt',
        },
      ],
      cached: true,
      sourceHash: 'h1',
      modelUsed: 'gemini-2.5-flash',
    }));

    const failingGenerator = {
      generateStructuredJson: vi.fn().mockRejectedValue(new Error('503 unavailable')),
    } as unknown as GeminiChatGenerator;

    const result = await generateRecommendation(
      userA.id,
      {
        candidates: ['i20', 'aura', 'creta'],
        preferences: {
          familySize: 4,
          bodyStyle: 'any',
          usage: 'city',
          fuelPreference: 'petrol',
          transmissionPreference: 'any',
          priorities: ['safety'],
        },
      },
      {
        chatGenerator: failingGenerator,
        embeddingClient: { embedQuery: vi.fn() } as unknown as GeminiEmbeddingClient,
      },
    );

    expect(result.payload.excludedCandidates).toEqual([
      expect.objectContaining({ slug: 'aura', status: 'not_indexed' }),
    ]);
    expect(result.payload.ranking.map((r) => r.slug)).not.toContain('aura');
    expect(result.payload.explanation.generatedBy).toBe('deterministic_fallback');
    expect(result.payload.explanation.disclaimer).toBe('Not an official Hyundai recommendation');
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'recommendation.created', userId: userA.id }),
    );
  });

  it('strips invalid [S#] source IDs from Gemini explanation', async () => {
    listOwnerDocsMock.mockResolvedValue([
      { id: 'd-i20', vehicle_model: 'i20', chunk_count: 10, status: 'completed' },
      { id: 'd-aura', vehicle_model: 'aura', chunk_count: 10, status: 'completed' },
    ]);

    extractCategoryMock.mockImplementation(async (_uid: string, slug: string, cat: string) => ({
      slug,
      category: cat,
      categoryLabel: cat,
      status: 'documented',
      attributes:
        cat === 'seating'
          ? [{ name: 'Seating capacity', value: '5 seater', unit: null, variantScope: null, sourceIds: ['S1'] }]
          : [],
      features: [],
      missing: [],
      citations: [
        {
          sourceId: 'S1',
          documentId: `d-${slug}`,
          documentName: `${slug}.pdf`,
          vehicleModel: slug,
          modelYear: 2025,
          pageStart: 1,
          pageEnd: 1,
          similarity: 0.9,
          excerpt: '5 seater',
        },
      ],
      cached: true,
      sourceHash: 'h1',
      modelUsed: 'gemini-2.5-flash',
    }));

    const hallucinatingGenerator = {
      generateStructuredJson: vi.fn().mockResolvedValue({
        summary: 'i20 fits well [S1] and also bogus [S99].',
        why_it_matches: ['5 seats [S1] plus fake [S42]'],
        advantages: [{ model: 'i20', points: ['Hatchback [S1]', 'Fake claim [S88]'] }],
        tradeoffs: [{ model: 'aura', points: ['Sedan [S99]'] }],
        missing_information: ['Missing price [S77]'],
        alternative_considerations: ['Try Aura [S2] or [S55]'],
      }),
    } as unknown as GeminiChatGenerator;

    const result = await generateRecommendation(
      userA.id,
      {
        candidates: ['i20', 'aura'],
        preferences: {
          familySize: 4,
          bodyStyle: 'any',
          usage: 'city',
          fuelPreference: 'any',
          transmissionPreference: 'any',
          priorities: ['safety'],
        },
      },
      {
        chatGenerator: hallucinatingGenerator,
        embeddingClient: { embedQuery: vi.fn() } as unknown as GeminiEmbeddingClient,
      },
    );

    expect(result.payload.explanation.generatedBy).toBe('gemini');
    expect(result.payload.explanation.summary).toContain('[S1]');
    expect(result.payload.explanation.summary).not.toContain('[S99]');
    expect(result.payload.explanation.whyItMatches[0]).not.toContain('[S42]');
    expect(result.payload.explanation.advantages.i20[1]).not.toContain('[S88]');
    expect(result.payload.explanation.missingInformation[0]).not.toContain('[S77]');
  });

  it('enforces owner isolation (user B gets 404) on recommendations and saved comparisons', async () => {
    findRecMock.mockResolvedValue(null);
    deleteRecMock.mockResolvedValue(false);
    findSavedCompMock.mockResolvedValue(null);
    deleteSavedCompMock.mockResolvedValue(false);

    const nextGetRec = vi.fn();
    await getRecommendationHandler(
      { user: userB, params: { id: uuid1 } } as unknown as Request,
      makeRes(),
      nextGetRec as unknown as NextFunction,
    );
    expect(nextGetRec).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, code: 'NOT_FOUND' }));

    const nextDelRec = vi.fn();
    await deleteRecommendationHandler(
      { user: userB, params: { id: uuid1 } } as unknown as Request,
      makeRes(),
      nextDelRec as unknown as NextFunction,
    );
    expect(nextDelRec).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, code: 'NOT_FOUND' }));

    const nextGetComp = vi.fn();
    await getSavedComparisonHandler(
      { user: userB, params: { id: uuid1 } } as unknown as Request,
      makeRes(),
      nextGetComp as unknown as NextFunction,
    );
    expect(nextGetComp).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, code: 'NOT_FOUND' }));

    const nextDelComp = vi.fn();
    await deleteSavedComparisonHandler(
      { user: userB, params: { id: uuid1 } } as unknown as Request,
      makeRes(),
      nextDelComp as unknown as NextFunction,
    );
    expect(nextDelComp).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, code: 'NOT_FOUND' }));
  });

  it('detects documentsChanged on saved comparison without auto-regenerating and filters by variantFilters', async () => {
    findSavedCompMock.mockResolvedValue({
      id: uuid1,
      user_id: userA.id,
      title: 'Saved Alcazar vs Creta',
      payload: {
        slugs: ['alcazar', 'creta'],
        categories: ['seating'],
        sourceHash: 'old-hash-before-new-upload',
      },
      created_at: '2026-12-07T00:00:00Z',
      updated_at: '2026-12-07T00:00:00Z',
    });
    listOwnerDocsMock.mockResolvedValue([
      { id: 'd1', vehicle_model: 'alcazar', chunk_count: 40, status: 'completed' },
      { id: 'd2', vehicle_model: 'creta', chunk_count: 35, status: 'completed' },
    ]);

    const opened = await getUserSavedComparison(userA.id, uuid1);
    expect(opened?.documentsChanged).toBe(true);
    expect(opened?.savedSourceHash).toBe('old-hash-before-new-upload');
    expect(extractCategoryMock).not.toHaveBeenCalled();

    // Test variantFilters scoping on compareVehicles
    extractCategoryMock.mockImplementation(async (_uid: string, slug: string) => ({
      slug,
      category: 'safety',
      categoryLabel: 'Safety',
      status: 'documented',
      attributes: [
        { name: 'Airbags', value: '6 airbags', unit: null, variantScope: null, sourceIds: ['S1'] },
        { name: 'ADAS', value: 'Level 2 ADAS', unit: null, variantScope: 'Signature', sourceIds: ['S1'] },
        { name: 'Basic sensor', value: 'Rear sensor only', unit: null, variantScope: 'Executive', sourceIds: ['S1'] },
      ],
      features: [],
      missing: [],
      citations: [
        {
          sourceId: 'S1',
          documentId: `d-${slug}`,
          documentName: `${slug}.pdf`,
          vehicleModel: slug,
          modelYear: 2026,
          pageStart: 4,
          pageEnd: 4,
          similarity: 0.9,
          excerpt: 'Safety',
        },
      ],
      cached: true,
      sourceHash: 'h1',
      modelUsed: 'gemini-2.5-flash',
    }));

    const filteredComparison = await compareVehicles(userA.id, ['alcazar', 'creta'], ['safety'], {
      variantFilters: { alcazar: 'Signature' },
      chatGenerator: {
        generateStructuredJson: vi.fn().mockResolvedValue({ explanation_markdown: 'Summary [S1]', suitability: [] }),
      } as unknown as GeminiChatGenerator,
    });

    const adasRow = filteredComparison.rows.find((r) => r.name === 'ADAS');
    const basicRow = filteredComparison.rows.find((r) => r.name === 'Basic sensor');
    expect(adasRow?.cells.alcazar.isAvailable).toBe(true);
    expect(adasRow?.cells.alcazar.value).toContain('Signature');
    // Executive-scoped item excluded when Signature filter is active
    expect(basicRow?.cells.alcazar.isAvailable).toBe(false);
  });
});
