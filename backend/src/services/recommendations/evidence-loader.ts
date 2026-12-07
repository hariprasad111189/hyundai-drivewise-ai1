import { env } from '../../config/env.js';
import { computeSourceHash } from '../../repositories/insight-cache.repository.js';
import {
  listOwnerDocumentsForModels,
  listSeededVehicles,
  type OwnerVehicleDocumentRow,
  type VehicleCatalogRow,
} from '../../repositories/vehicles.repository.js';
import type { GeminiChatGenerator } from '../ai/generator.js';
import type { GeminiEmbeddingClient } from '../embeddings/embedding.client.js';
import { retrieveRelevantChunks } from '../rag/retriever.js';
import type { CitationItem, KnownVehicleModel } from '../rag/types.js';
import type { VehicleCategory } from '../vehicles/attribute-schema.js';
import {
  extractVehicleCategory,
  toCitationFromChunk,
  type ExtractedCategoryResult,
} from '../vehicles/extractor.service.js';

export const RECOMMENDATION_CATEGORIES: VehicleCategory[] = [
  'engine',
  'transmission',
  'fuel_efficiency',
  'seating',
  'safety',
  'comfort',
  'infotainment',
  'technology',
  'dimensions',
];

export type CandidatePriceEvidence = {
  minLakh: number;
  maxLakh: number;
  rawText: string;
  citation: CitationItem;
};

export type LoadedCandidateEvidence = {
  slug: KnownVehicleModel;
  brand: string;
  model: string;
  bodyStyle: string;
  status: 'indexed' | 'not_indexed';
  documents: OwnerVehicleDocumentRow[];
  categories: Partial<Record<VehicleCategory, ExtractedCategoryResult>>;
  priceEvidence: CandidatePriceEvidence | null;
  partialErrors: { category: VehicleCategory; message: string }[];
};

export type LoadedRecommendationEvidence = {
  indexedCandidates: LoadedCandidateEvidence[];
  excludedCandidates: { slug: string; status: 'not_indexed'; reason: string }[];
  sourceHash: string;
};

/**
 * Extract explicit Lakh pricing only when chunks explicitly state rupee/lakh numbers.
 * Never estimates or guesses prices.
 */
export function parsePriceLakhFromChunk(content: string): {
  minLakh: number;
  maxLakh: number;
  matchedText: string;
} | null {
  const clean = content.replace(/^\[[^\]]+\]\s*/m, '');
  const rangeMatch =
    /(?:rs\.?|inr|₹)?\s*(\d{1,2}(?:\.\d{1,2})?)\s*(?:-|to|–)\s*(?:rs\.?|inr|₹)?\s*(\d{1,2}(?:\.\d{1,2})?)\s*lakhs?\b/i.exec(
      clean,
    );
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min > 1 && max >= min && max <= 150) {
      return { minLakh: min, maxLakh: max, matchedText: rangeMatch[0].trim() };
    }
  }

  const lakhMatches: { val: number; raw: string }[] = [];
  const singleRegex = /(?:rs\.?|inr|₹)?\s*(\d{1,2}(?:\.\d{1,2})?)\s*lakhs?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = singleRegex.exec(clean)) !== null) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val > 1 && val <= 150) {
      lakhMatches.push({ val, raw: m[0].trim() });
    }
  }

  if (lakhMatches.length > 0) {
    const values = lakhMatches.map((x) => x.val);
    return {
      minLakh: Math.min(...values),
      maxLakh: Math.max(...values),
      matchedText: lakhMatches.map((x) => x.raw).slice(0, 3).join(' – '),
    };
  }

  // Also check explicit 6-7 digit INR ex-showroom prices like "Rs. 11,99,000" or "₹14,99,000"
  const inrPrices: { val: number; raw: string }[] = [];
  const inrRegex = /(?:rs\.?|inr|₹)\s*(\d{1,2}),(\d{2}),(\d{3})\b/gi;
  while ((m = inrRegex.exec(clean)) !== null) {
    const num = Number(`${m[1]}${m[2]}${m[3]}`);
    if (Number.isFinite(num) && num >= 300_000 && num <= 15_000_000) {
      inrPrices.push({ val: Number((num / 100_000).toFixed(2)), raw: m[0].trim() });
    }
  }
  if (inrPrices.length > 0) {
    const values = inrPrices.map((x) => x.val);
    return {
      minLakh: Math.min(...values),
      maxLakh: Math.max(...values),
      matchedText: inrPrices.map((x) => x.raw).slice(0, 3).join(' – '),
    };
  }

  return null;
}

async function loadPriceEvidenceForCandidate(
  ownerId: string,
  slug: KnownVehicleModel,
  embeddingClient?: GeminiEmbeddingClient,
): Promise<CandidatePriceEvidence | null> {
  const retrieval = await retrieveRelevantChunks(
    ownerId,
    {
      rewrittenQuery: `${slug} ex-showroom price list lakh rupees`,
      detectedModels: [slug],
      unknownModels: [],
      intent: 'spec_lookup',
      asksPriceOrWarranty: true,
      needsBrochureEvidence: true,
    },
    {
      embeddingClient,
      topK: 5,
      minSimilarity: env.RAG_MIN_SIMILARITY,
    },
  );

  for (const chunk of retrieval.chunks) {
    if (chunk.vehicleModel && chunk.vehicleModel.toLowerCase() !== slug) {
      continue;
    }
    const parsed = parsePriceLakhFromChunk(chunk.content);
    if (!parsed) continue;
    return {
      minLakh: parsed.minLakh,
      maxLakh: parsed.maxLakh,
      rawText: parsed.matchedText,
      citation: toCitationFromChunk(chunk),
    };
  }

  return null;
}

/**
 * Loads cached category extractor payloads sequentially for each candidate
 * (refreshing via Gemini only when cache is missing/stale).
 */
export async function loadRecommendationEvidence(
  ownerId: string,
  candidates: KnownVehicleModel[],
  options?: {
    includePriceCheck?: boolean;
    chatGenerator?: GeminiChatGenerator;
    embeddingClient?: GeminiEmbeddingClient;
  },
): Promise<LoadedRecommendationEvidence> {
  const [catalogRows, completedDocs] = await Promise.all([
    listSeededVehicles(),
    listOwnerDocumentsForModels(ownerId, candidates, { completedOnly: true }),
  ]);

  const catalogBySlug = new Map<string, VehicleCatalogRow>(
    catalogRows.map((v) => [v.slug.toLowerCase(), v]),
  );

  const docsBySlug = new Map<string, OwnerVehicleDocumentRow[]>();
  for (const doc of completedDocs) {
    const m = doc.vehicle_model?.toLowerCase();
    if (!m) continue;
    const arr = docsBySlug.get(m) ?? [];
    arr.push(doc);
    docsBySlug.set(m, arr);
  }

  const indexedCandidates: LoadedCandidateEvidence[] = [];
  const excludedCandidates: { slug: string; status: 'not_indexed'; reason: string }[] = [];

  for (const slug of candidates) {
    const docs = docsBySlug.get(slug) ?? [];
    if (docs.length === 0) {
      excludedCandidates.push({
        slug,
        status: 'not_indexed',
        reason: `No completed brochure or specification documents indexed for Hyundai ${slug}.`,
      });
      continue;
    }

    const catalog = catalogBySlug.get(slug);
    const categories: Partial<Record<VehicleCategory, ExtractedCategoryResult>> = {};
    const partialErrors: { category: VehicleCategory; message: string }[] = [];

    // Sequential extraction per category to avoid Gemini API bursts.
    for (const category of RECOMMENDATION_CATEGORIES) {
      try {
        categories[category] = await extractVehicleCategory(ownerId, slug, category, {
          refresh: false,
          chatGenerator: options?.chatGenerator,
          embeddingClient: options?.embeddingClient,
        });
      } catch (err) {
        partialErrors.push({
          category,
          message: err instanceof Error ? err.message : 'Category evidence extraction failed',
        });
      }
    }

    let priceEvidence: CandidatePriceEvidence | null = null;
    if (options?.includePriceCheck !== false) {
      try {
        priceEvidence = await loadPriceEvidenceForCandidate(
          ownerId,
          slug,
          options?.embeddingClient,
        );
      } catch {
        priceEvidence = null;
      }
    }

    indexedCandidates.push({
      slug,
      brand: catalog?.brand ?? 'Hyundai',
      model: catalog?.model ?? slug,
      bodyStyle: catalog?.body_style ?? 'Unknown',
      status: 'indexed',
      documents: docs,
      categories,
      priceEvidence,
      partialErrors,
    });
  }

  const sourceHash = computeSourceHash(completedDocs, candidates);

  return {
    indexedCandidates,
    excludedCandidates,
    sourceHash,
  };
}
