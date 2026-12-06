import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  compareVehicles,
  computeComparisonRowStatus,
  computeVariantSetDiff,
} from '../src/services/comparison/compare.service.js';
import {
  compareVehiclesSchema,
  vehicleSlugSchema,
} from '../src/validators/vehicles.validators.js';
import {
  getVehicleDetailHandler,
  listVehiclesHandler,
} from '../src/controllers/vehicles.controller.js';
import type { GeminiChatGenerator } from '../src/services/ai/generator.js';
import type { GeminiEmbeddingClient } from '../src/services/embeddings/embedding.client.js';

const listSeededVehiclesMock = vi.fn();
const findSeededVehicleMock = vi.fn();
const listOwnerDocsMock = vi.fn();
const getCacheMock = vi.fn();
const upsertCacheMock = vi.fn();
const extractCategoryMock = vi.fn();
const writeAuditMock = vi.fn();

vi.mock('../src/repositories/vehicles.repository.js', () => ({
  listSeededVehicles: (...args: unknown[]) => listSeededVehiclesMock(...args),
  findSeededVehicleBySlug: (...args: unknown[]) => findSeededVehicleMock(...args),
  listOwnerDocumentsForModels: (...args: unknown[]) => listOwnerDocsMock(...args),
  upsertVehicleVariants: vi.fn(),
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

vi.mock('../src/services/vehicles/extractor.service.js', async () => {
  const actual = await vi.importActual<typeof import('../src/services/vehicles/extractor.service.js')>(
    '../src/services/vehicles/extractor.service.js',
  );
  return {
    ...actual,
    extractVehicleCategory: (...args: unknown[]) => extractCategoryMock(...args),
  };
});

vi.mock('../src/services/audit.js', () => ({
  writeAuditLog: (...args: unknown[]) => writeAuditMock(...args),
}));

describe('deterministic comparison & variant set logic', () => {
  it('computes same, different, only_in_<model>, and missing_in_<model> deterministically', () => {
    expect(
      computeComparisonRowStatus(['alcazar', 'creta'], {
        alcazar: '6 Airbags',
        creta: '6 airbags',
      }),
    ).toBe('same');

    expect(
      computeComparisonRowStatus(['alcazar', 'creta'], {
        alcazar: '6/7 seater',
        creta: '5 seater',
      }),
    ).toBe('different');

    expect(
      computeComparisonRowStatus(['alcazar', 'creta'], {
        alcazar: 'Boss mode',
        creta: null,
      }),
    ).toBe('only_in_alcazar');

    expect(
      computeComparisonRowStatus(['alcazar', 'creta', 'i20'], {
        alcazar: 'Panoramic sunroof',
        creta: 'Panoramic sunroof',
        i20: null,
      }),
    ).toBe('missing_in_i20');
  });

  it('computes variant sets (common, unique, added, unverified) and never infers for higher variants', () => {
    const diff = computeVariantSetDiff(
      ['Executive', 'Prestige', 'Signature'],
      [
        {
          name: 'Executive',
          fuelType: 'Petrol',
          transmission: 'MT',
          seating: 7,
          sourceDocumentId: 'd1',
          sourceIds: ['S1'],
          features: [
            { name: '6 Airbags', normalizedKey: '6 airbags', status: 'documented', sourceIds: ['S1'] },
            { name: 'Keyless Entry', normalizedKey: 'keyless entry', status: 'documented', sourceIds: ['S1'] },
          ],
        },
        {
          name: 'Prestige',
          fuelType: 'Petrol',
          transmission: 'MT',
          seating: 7,
          sourceDocumentId: 'd1',
          sourceIds: ['S2'],
          features: [
            // Note: Keyless Entry is NOT documented on Prestige — must NOT be inferred from Executive!
            { name: '6 Airbags', normalizedKey: '6 airbags', status: 'documented', sourceIds: ['S2'] },
            { name: 'Panoramic Sunroof', normalizedKey: 'panoramic sunroof', status: 'documented', sourceIds: ['S2'] },
            { name: 'Ambient Lighting', normalizedKey: 'ambient lighting', status: 'unverified', sourceIds: ['S2'] },
          ],
        },
        {
          name: 'Signature',
          fuelType: 'Petrol',
          transmission: 'DCT',
          seating: 6,
          sourceDocumentId: 'd1',
          sourceIds: ['S3'],
          features: [
            { name: '6 Airbags', normalizedKey: '6 airbags', status: 'documented', sourceIds: ['S3'] },
            { name: 'Panoramic Sunroof', normalizedKey: 'panoramic sunroof', status: 'documented', sourceIds: ['S3'] },
            { name: 'ADAS Level 2', normalizedKey: 'adas level 2', status: 'documented', sourceIds: ['S3'] },
          ],
        },
      ],
    );

    expect(diff.common.map((f) => f.normalizedKey)).toEqual(['6 airbags']);
    expect(diff.uniqueByVariant['Executive']?.map((f) => f.normalizedKey)).toEqual(['keyless entry']);
    expect(diff.uniqueByVariant['Signature']?.map((f) => f.normalizedKey)).toEqual(['adas level 2']);
    expect(diff.missingByVariant['Prestige']?.map((f) => f.normalizedKey)).toContain('keyless entry');
    expect(diff.unverifiedByVariant['Prestige']?.map((f) => f.normalizedKey)).toEqual(['ambient lighting']);
    expect(diff.addedInHigher[0]?.addedFeatures.map((f) => f.normalizedKey)).toEqual([
      'panoramic sunroof',
    ]);
    expect(diff.addedInHigher[1]?.addedFeatures.map((f) => f.normalizedKey)).toEqual([
      'adas level 2',
    ]);
  });
});

describe('compareVehicles partial results, validation, and owner isolation', () => {
  beforeEach(() => {
    listSeededVehiclesMock.mockReset();
    findSeededVehicleMock.mockReset();
    listOwnerDocsMock.mockReset();
    getCacheMock.mockReset();
    upsertCacheMock.mockReset();
    extractCategoryMock.mockReset();
    writeAuditMock.mockReset();
  });

  it('returns partial results when one category fails rather than failing everything', async () => {
    listOwnerDocsMock.mockResolvedValue([
      { id: 'd1', chunk_count: 5, vehicle_model: 'alcazar', status: 'completed' },
      { id: 'd2', chunk_count: 5, vehicle_model: 'creta', status: 'completed' },
    ]);
    getCacheMock.mockResolvedValue(null);

    extractCategoryMock.mockImplementation(async (_owner: string, slug: string, cat: string) => {
      if (cat === 'safety' && slug === 'creta') {
        throw new Error('Temporary extraction failure');
      }
      return {
        slug,
        category: cat,
        categoryLabel: cat,
        status: 'documented',
        attributes: [
          {
            name: 'Seating capacity',
            value: slug === 'alcazar' ? '6/7 seater' : '5 seater',
            unit: null,
            variantScope: null,
            sourceIds: ['S1'],
          },
        ],
        features: [],
        missing: [],
        citations: [
          {
            sourceId: 'S1',
            documentId: slug === 'alcazar' ? 'd1' : 'd2',
            documentName: `${slug} brochure`,
            vehicleModel: slug,
            modelYear: 2024,
            pageStart: 2,
            pageEnd: 2,
            similarity: 0.88,
            excerpt: 'Seating info',
          },
        ],
        cached: false,
        sourceHash: 'h',
        modelUsed: 'gemini-3.8-flash',
      };
    });

    const generateStructuredJson = vi.fn().mockResolvedValue({
      explanation_markdown: 'Alcazar offers 6/7 seats [S1], Creta offers 5 seats [S2].',
      suitability: [],
    });

    const result = await compareVehicles('owner-1', ['alcazar', 'creta'], ['seating', 'safety'], {
      chatGenerator: { model: 'gemini-3.8-flash', generateStructuredJson } as unknown as GeminiChatGenerator,
      embeddingClient: {} as GeminiEmbeddingClient,
    });

    expect(result.partialErrors).toHaveLength(1);
    expect(result.partialErrors[0]).toMatchObject({ slug: 'creta', category: 'safety' });
    expect(result.rows.some((r) => r.name === 'Seating capacity')).toBe(true);
  });

  it('rejects unknown slugs and more than 3 vehicles via Zod', () => {
    expect(vehicleSlugSchema.safeParse('verna').success).toBe(false);
    expect(
      compareVehiclesSchema.safeParse({
        slugs: ['alcazar', 'creta', 'i20', 'aura'],
        categories: ['engine'],
      }).success,
    ).toBe(false);
    expect(
      compareVehiclesSchema.safeParse({
        slugs: ['alcazar', 'unknown_car'],
        categories: ['engine'],
      }).success,
    ).toBe(false);
  });

  it('enforces owner isolation on vehicle endpoints (user B does not see user A documents)', async () => {
    const userA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const userB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

    listSeededVehiclesMock.mockResolvedValue([
      { id: 'v1', brand: 'Hyundai', model: 'Alcazar', slug: 'alcazar', body_style: 'SUV', created_at: '' },
    ]);
    findSeededVehicleMock.mockResolvedValue({
      id: 'v1',
      brand: 'Hyundai',
      model: 'Alcazar',
      slug: 'alcazar',
      body_style: 'SUV',
      created_at: '',
    });

    listOwnerDocsMock.mockImplementation(async (ownerId: string) => {
      if (ownerId === userA) {
        return [{ id: 'doc-a', vehicle_model: 'alcazar', model_year: 2024, status: 'completed', chunk_count: 10 }];
      }
      return [];
    });

    const makeRes = () => {
      const res: Record<string, unknown> = {};
      res.status = vi.fn(() => res);
      res.json = vi.fn((body: unknown) => {
        res.body = body;
        return res;
      });
      return res as unknown as Response & { body: { data: { items?: { status: string }[]; documents?: unknown[] } } };
    };

    const resB = makeRes();
    await listVehiclesHandler(
      { user: { id: userB } } as unknown as Request,
      resB,
      vi.fn() as unknown as NextFunction,
    );
    expect(resB.body.data.items?.[0]?.status).toBe('not_indexed');

    const detailResB = makeRes();
    await getVehicleDetailHandler(
      { user: { id: userB }, params: { slug: 'alcazar' } } as unknown as Request,
      detailResB,
      vi.fn() as unknown as NextFunction,
    );
    expect(detailResB.body.data.documents).toEqual([]);
  });
});
