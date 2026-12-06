import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeminiChatGenerator } from '../src/services/ai/generator.js';
import type { GeminiEmbeddingClient } from '../src/services/embeddings/embedding.client.js';
import {
  NOT_AVAILABLE_LABEL,
  extractVehicleCategory,
} from '../src/services/vehicles/extractor.service.js';

const listOwnerDocsMock = vi.fn();
const getCacheMock = vi.fn();
const upsertCacheMock = vi.fn();
const retrieveChunksMock = vi.fn();
const writeAuditMock = vi.fn();

vi.mock('../src/repositories/vehicles.repository.js', () => ({
  listOwnerDocumentsForModels: (...args: unknown[]) => listOwnerDocsMock(...args),
  listSeededVehicles: vi.fn(),
  findSeededVehicleBySlug: vi.fn(),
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

vi.mock('../src/services/rag/retriever.js', () => ({
  retrieveRelevantChunks: (...args: unknown[]) => retrieveChunksMock(...args),
}));

vi.mock('../src/services/audit.js', () => ({
  writeAuditLog: (...args: unknown[]) => writeAuditMock(...args),
}));

describe('vehicle category extractor', () => {
  beforeEach(() => {
    listOwnerDocsMock.mockReset();
    getCacheMock.mockReset();
    upsertCacheMock.mockReset();
    retrieveChunksMock.mockReset();
    writeAuditMock.mockReset();
  });

  it('returns not_indexed without calling Gemini when model has 0 completed docs', async () => {
    listOwnerDocsMock.mockResolvedValue([]);
    const generateStructuredJson = vi.fn();

    const result = await extractVehicleCategory('owner-1', 'alcazar', 'engine', {
      chatGenerator: { model: 'gemini-3.8-flash', generateStructuredJson } as unknown as GeminiChatGenerator,
      embeddingClient: {} as GeminiEmbeddingClient,
    });

    expect(result.status).toBe('not_indexed');
    expect(generateStructuredJson).not.toHaveBeenCalled();
    expect(result.attributes.every((a) => a.value === null)).toBe(true);
  });

  it('drops items with missing or invalid source_ids and sets missing attributes to null', async () => {
    listOwnerDocsMock.mockResolvedValue([
      { id: 'doc-1', chunk_count: 10, vehicle_model: 'alcazar', status: 'completed' },
    ]);
    getCacheMock.mockResolvedValue(null);
    retrieveChunksMock.mockResolvedValue({
      chunks: [
        {
          sourceId: 'S1',
          chunkId: 'chunk-1',
          documentId: 'doc-1',
          documentName: 'Alcazar Brochure',
          vehicleModel: 'alcazar',
          modelYear: 2024,
          pageStart: 6,
          pageEnd: 6,
          similarity: 0.9,
          ftsRank: 0.4,
          rrfScore: 0.03,
          content: '1.5 Turbo GDi Petrol produces 160 PS.',
          variant: null,
        },
      ],
      confidence: { bestScore: 0.9, top3MeanScore: 0.9, modelCoverage: { alcazar: 1 }, missingModels: [] },
      embeddingModel: 'gemini-embedding-001',
    });

    const generateStructuredJson = vi.fn().mockResolvedValue({
      attributes: [
        { name: 'Max power', value: '160 PS', unit: 'PS', variant_scope: '1.5 Turbo Petrol', source_ids: ['S1', 'S99'] },
        { name: 'Displacement', value: '1482 cc', unit: 'cc', variant_scope: null, source_ids: ['S99'] }, // invalid only -> dropped
        { name: 'Cylinders', value: '4', unit: null, variant_scope: null, source_ids: [] }, // empty -> dropped
      ],
      features: [
        { name: 'Turbocharger', variant_scope: null, source_ids: ['S1'] },
        { name: 'Fabricated feature', variant_scope: null, source_ids: ['S77'] }, // invalid -> dropped
      ],
      missing: ['Max torque'],
    });

    const result = await extractVehicleCategory('owner-1', 'alcazar', 'engine', {
      chatGenerator: { model: 'gemini-3.8-flash', generateStructuredJson } as unknown as GeminiChatGenerator,
      embeddingClient: {} as GeminiEmbeddingClient,
    });

    const maxPower = result.attributes.find((a) => a.name === 'Max power');
    expect(maxPower?.value).toBe('160 PS');
    expect(maxPower?.sourceIds).toEqual(['S1']); // S99 stripped

    const displacement = result.attributes.find((a) => a.name === 'Displacement');
    expect(displacement?.value).toBeNull(); // invalid item dropped -> null (not available)

    expect(result.features.map((f) => f.name)).toEqual(['Turbocharger']);
    expect(result.citations[0]?.pageStart).toBe(6);
    expect(NOT_AVAILABLE_LABEL).toBe('Not available in uploaded documentation');
  });

  it('uses cache when source_hash matches and invalidates when source_hash changes', async () => {
    listOwnerDocsMock.mockResolvedValue([
      { id: 'doc-1', chunk_count: 10, vehicle_model: 'creta', status: 'completed' },
    ]);

    const cachedPayload = {
      slug: 'creta',
      category: 'engine' as const,
      categoryLabel: 'Engine',
      status: 'documented' as const,
      attributes: [],
      features: [],
      missing: [],
      citations: [],
      cached: false,
      sourceHash: 'abc',
      modelUsed: 'gemini-3.8-flash',
    };
    getCacheMock.mockResolvedValueOnce({ payload: cachedPayload });

    const generateStructuredJson = vi.fn();
    const hit = await extractVehicleCategory('owner-1', 'creta', 'engine', {
      chatGenerator: { model: 'gemini-3.8-flash', generateStructuredJson } as unknown as GeminiChatGenerator,
      embeddingClient: {} as GeminiEmbeddingClient,
    });

    expect(hit.cached).toBe(true);
    expect(generateStructuredJson).not.toHaveBeenCalled();

    // Now simulate changed chunk_count -> new source_hash misses cache -> calls Gemini.
    listOwnerDocsMock.mockResolvedValue([
      { id: 'doc-1', chunk_count: 14, vehicle_model: 'creta', status: 'completed' },
    ]);
    getCacheMock.mockResolvedValueOnce(null);
    retrieveChunksMock.mockResolvedValue({
      chunks: [
        {
          sourceId: 'S1',
          chunkId: 'c1',
          documentId: 'doc-1',
          documentName: 'Creta Brochure',
          vehicleModel: 'creta',
          modelYear: 2024,
          pageStart: 2,
          pageEnd: 2,
          similarity: 0.85,
          ftsRank: 0.2,
          rrfScore: 0.02,
          content: 'Creta 1.5 MPi Petrol',
          variant: null,
        },
      ],
      confidence: { bestScore: 0.85, top3MeanScore: 0.85, modelCoverage: { creta: 1 }, missingModels: [] },
      embeddingModel: 'gemini-embedding-001',
    });
    generateStructuredJson.mockResolvedValue({ attributes: [], features: [], missing: [] });

    const miss = await extractVehicleCategory('owner-1', 'creta', 'engine', {
      chatGenerator: { model: 'gemini-3.8-flash', generateStructuredJson } as unknown as GeminiChatGenerator,
      embeddingClient: {} as GeminiEmbeddingClient,
    });

    expect(miss.cached).toBe(false);
    expect(generateStructuredJson).toHaveBeenCalledTimes(1);
  });
});
