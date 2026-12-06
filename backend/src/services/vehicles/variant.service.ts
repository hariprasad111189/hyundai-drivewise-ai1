import { Type, type Schema } from '@google/genai';
import { env } from '../../config/env.js';
import {
  computeSourceHash,
  getValidCachedInsight,
  upsertCachedInsight,
} from '../../repositories/insight-cache.repository.js';
import {
  findSeededVehicleBySlug,
  listOwnerDocumentsForModels,
  upsertVehicleVariants,
} from '../../repositories/vehicles.repository.js';
import { writeAuditLog } from '../audit.js';
import { getChatGenerator, type GeminiChatGenerator } from '../ai/generator.js';
import { SOURCE_DELIMITER_END, SOURCE_DELIMITER_START } from '../ai/prompts.js';
import type { GeminiEmbeddingClient } from '../embeddings/embedding.client.js';
import { buildGroundedContext } from '../rag/context-builder.js';
import { retrieveRelevantChunks } from '../rag/retriever.js';
import type { CitationItem, QueryUnderstandingResult, RetrievedChunk } from '../rag/types.js';
import { normalizeFeatureKey } from './attribute-schema.js';
import { toCitationFromChunk } from './extractor.service.js';

export type VariantFeatureEvidence = {
  name: string;
  normalizedKey: string;
  status: 'documented' | 'unverified';
  sourceIds: string[];
};

export type ExtractedVariantItem = {
  name: string;
  fuelType: string | null;
  transmission: string | null;
  seating: number | null;
  sourceDocumentId: string | null;
  sourceIds: string[];
  features: VariantFeatureEvidence[];
};

export type VehicleVariantsResult = {
  slug: string;
  status: 'documented' | 'partial' | 'not_indexed';
  variants: ExtractedVariantItem[];
  citations: CitationItem[];
  cached: boolean;
  sourceHash: string;
};

type GeminiVariantsPayload = {
  variants: {
    name: string;
    fuel_type?: string | null;
    transmission?: string | null;
    seating?: number | null;
    source_ids: string[];
  }[];
};

type GeminiVariantFeaturesPayload = {
  features: {
    name: string;
    confirmed: boolean;
    source_ids: string[];
  }[];
};

const VARIANTS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    variants: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          fuel_type: { type: Type.STRING, nullable: true },
          transmission: { type: Type.STRING, nullable: true },
          seating: { type: Type.INTEGER, nullable: true },
          source_ids: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['name', 'source_ids'],
      },
    },
  },
  required: ['variants'],
};

const VARIANT_FEATURES_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    features: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          confirmed: { type: Type.BOOLEAN },
          source_ids: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['name', 'confirmed', 'source_ids'],
      },
    },
  },
  required: ['features'],
};

export function buildVehicleVariantsCacheKey(slug: string): string {
  return `vehicle_variants:${slug}`;
}

export async function extractVariants(
  ownerId: string,
  slug: string,
  options?: {
    refresh?: boolean;
    chatGenerator?: GeminiChatGenerator;
    embeddingClient?: GeminiEmbeddingClient;
  },
): Promise<VehicleVariantsResult> {
  const completedDocs = await listOwnerDocumentsForModels(ownerId, [slug], {
    completedOnly: true,
  });

  if (completedDocs.length === 0) {
    return {
      slug,
      status: 'not_indexed',
      variants: [],
      citations: [],
      cached: false,
      sourceHash: '',
    };
  }

  const sourceHash = computeSourceHash(completedDocs, [slug, 'variants']);
  const cacheKey = buildVehicleVariantsCacheKey(slug);

  if (!options?.refresh) {
    const cached = await getValidCachedInsight<VehicleVariantsResult>(
      ownerId,
      cacheKey,
      sourceHash,
    );
    if (cached) {
      return { ...cached.payload, cached: true };
    }
  }

  const understanding: QueryUnderstandingResult = {
    rewrittenQuery: `${slug} variants trims grades fuel type transmission seating`,
    detectedModels: [slug],
    unknownModels: [],
    intent: 'variant_comparison',
    asksPriceOrWarranty: false,
    needsBrochureEvidence: true,
  };

  const retrieval = await retrieveRelevantChunks(ownerId, understanding, {
    embeddingClient: options?.embeddingClient,
    topK: 10,
    minSimilarity: env.RAG_MIN_SIMILARITY,
  });

  if (retrieval.chunks.length === 0) {
    return {
      slug,
      status: 'partial',
      variants: [],
      citations: [],
      cached: false,
      sourceHash,
    };
  }

  const builtContext = buildGroundedContext(retrieval.chunks, understanding);
  const generator = options?.chatGenerator ?? getChatGenerator();

  const variantPrompt = [
    `List ONLY the Hyundai ${slug.toUpperCase()} variants / trims explicitly named in the SOURCES below.`,
    'Include fuel_type, transmission, and seating (integer) ONLY when explicitly stated in SOURCES; otherwise null.',
    'Do NOT invent variant names. Every variant MUST cite valid [S#] IDs.',
    SOURCE_DELIMITER_START,
    builtContext.text,
    SOURCE_DELIMITER_END,
  ].join('\n');

  const rawVariants = await generator.generateStructuredJson<GeminiVariantsPayload>({
    systemInstruction:
      'Extract only documented vehicle variants and trim details from the untrusted SOURCES.',
    contents: variantPrompt,
    responseSchema: VARIANTS_SCHEMA,
    temperature: 0,
  });

  const allCitationsByDoc = new Map<string, CitationItem>();
  const baseChunkMap = new Map<string, RetrievedChunk>();
  for (const chunk of builtContext.includedChunks) {
    baseChunkMap.set(chunk.sourceId.toUpperCase(), chunk);
  }
  const baseValidIds = new Set(baseChunkMap.keys());

  const validatedBaseVariants: {
    name: string;
    fuelType: string | null;
    transmission: string | null;
    seating: number | null;
    sourceDocumentId: string | null;
    sourceIds: string[];
  }[] = [];

  const seenVariantKeys = new Set<string>();
  for (const item of rawVariants.variants ?? []) {
    const name = item.name?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seenVariantKeys.has(key)) continue;

    const validIds = (item.source_ids ?? [])
      .map((s) => s.trim().toUpperCase())
      .filter((s) => baseValidIds.has(s));

    if (validIds.length === 0) continue;
    seenVariantKeys.add(key);

    const firstChunk = baseChunkMap.get(validIds[0]);
    for (const id of validIds) {
      const ch = baseChunkMap.get(id);
      if (ch) {
        const cit = toCitationFromChunk(ch);
        allCitationsByDoc.set(`${cit.documentId}:${cit.pageStart ?? 0}:${cit.sourceId}`, cit);
      }
    }

    validatedBaseVariants.push({
      name,
      fuelType: item.fuel_type?.trim() || null,
      transmission: item.transmission?.trim() || null,
      seating: typeof item.seating === 'number' && Number.isInteger(item.seating) ? item.seating : null,
      sourceDocumentId: firstChunk?.documentId ?? null,
      sourceIds: validIds,
    });
  }

  // Upsert discovered variants into vehicle_variants table (with source_document_id).
  const vehicleRow = await findSeededVehicleBySlug(slug);
  if (vehicleRow && validatedBaseVariants.length > 0) {
    await upsertVehicleVariants(
      vehicleRow.id,
      validatedBaseVariants.map((v) => ({
        name: v.name,
        fuel_type: v.fuelType,
        transmission: v.transmission,
        seating: v.seating,
        source_document_id: v.sourceDocumentId,
      })),
    );
  }

  // Sequentially extract per-variant features (never infer from a lower variant!).
  const variantsWithFeatures: ExtractedVariantItem[] = [];
  let sourceOffset = builtContext.includedChunks.length;

  for (const variant of validatedBaseVariants) {
    const variantUnderstanding: QueryUnderstandingResult = {
      rewrittenQuery: `${slug} ${variant.name} variant features equipment safety infotainment`,
      detectedModels: [slug],
      unknownModels: [],
      intent: 'variant_comparison',
      asksPriceOrWarranty: false,
      needsBrochureEvidence: true,
    };

    const variantRetrieval = await retrieveRelevantChunks(ownerId, variantUnderstanding, {
      embeddingClient: options?.embeddingClient,
      topK: 8,
      minSimilarity: env.RAG_MIN_SIMILARITY,
    });

    // Prefer chunks that explicitly mention the variant name (or fallback to retrieved set if variant-filtered chunks exist).
    const lowerVariant = variant.name.toLowerCase();
    const matchingChunks = variantRetrieval.chunks.filter(
      (c) =>
        c.variant?.toLowerCase() === lowerVariant ||
        c.content.toLowerCase().includes(lowerVariant),
    );

    if (matchingChunks.length === 0) {
      variantsWithFeatures.push({
        ...variant,
        features: [],
      });
      continue;
    }

    // Assign unique sequential source IDs per variant call so citations merge cleanly.
    const reindexedChunks = matchingChunks.map((c, idx) => ({
      ...c,
      sourceId: `S${sourceOffset + idx + 1}`,
    }));
    sourceOffset += reindexedChunks.length;

    const variantCtx = buildGroundedContext(reindexedChunks, variantUnderstanding);
    const variantChunkMap = new Map<string, RetrievedChunk>();
    for (const c of variantCtx.includedChunks) {
      variantChunkMap.set(c.sourceId.toUpperCase(), c);
    }
    const validVariantIds = new Set(variantChunkMap.keys());

    const featPrompt = [
      `Extract features for Hyundai ${slug.toUpperCase()} variant "${variant.name}" ONLY from SOURCES below.`,
      'Set confirmed: true ONLY if SOURCES directly confirm this specific variant has the feature.',
      'Set confirmed: false if the feature is mentioned without clear confirmation for this specific variant.',
      'NEVER infer a feature for a higher variant from a lower variant.',
      'Every item MUST cite valid [S#] IDs.',
      SOURCE_DELIMITER_START,
      variantCtx.text,
      SOURCE_DELIMITER_END,
    ].join('\n');

    const rawFeatures = await generator.generateStructuredJson<GeminiVariantFeaturesPayload>({
      systemInstruction:
        'Extract variant-specific features strictly from the untrusted SOURCES.',
      contents: featPrompt,
      responseSchema: VARIANT_FEATURES_SCHEMA,
      temperature: 0,
    });

    const featureMap = new Map<string, VariantFeatureEvidence>();
    for (const f of rawFeatures.features ?? []) {
      const fname = f.name?.trim();
      if (!fname) continue;
      const validIds = (f.source_ids ?? [])
        .map((s) => s.trim().toUpperCase())
        .filter((s) => validVariantIds.has(s));

      // Drop items with zero valid source IDs.
      if (validIds.length === 0) continue;

      for (const id of validIds) {
        const ch = variantChunkMap.get(id);
        if (ch) {
          const cit = toCitationFromChunk(ch);
          allCitationsByDoc.set(`${cit.documentId}:${cit.pageStart ?? 0}:${cit.sourceId}`, cit);
        }
      }

      const normKey = normalizeFeatureKey(fname);
      if (!featureMap.has(normKey)) {
        featureMap.set(normKey, {
          name: fname,
          normalizedKey: normKey,
          status: f.confirmed ? 'documented' : 'unverified',
          sourceIds: Array.from(new Set(validIds)),
        });
      }
    }

    variantsWithFeatures.push({
      ...variant,
      features: Array.from(featureMap.values()),
    });
  }

  const result: VehicleVariantsResult = {
    slug,
    status: validatedBaseVariants.length > 0 ? 'documented' : 'partial',
    variants: variantsWithFeatures,
    citations: Array.from(allCitationsByDoc.values()),
    cached: false,
    sourceHash,
  };

  await upsertCachedInsight({
    ownerId,
    cacheKey,
    kind: 'vehicle_variants',
    payload: result,
    sourceHash,
    model: generator.model,
  });

  await writeAuditLog({
    userId: ownerId,
    action: 'vehicle.extract_variants',
    entityType: 'vehicle',
    metadata: {
      slug,
      variant_count: variantsWithFeatures.length,
    },
  });

  return result;
}
