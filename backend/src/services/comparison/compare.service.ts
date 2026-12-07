import { Type, type Schema } from '@google/genai';
import { env } from '../../config/env.js';
import {
  computeSourceHash,
  getValidCachedInsight,
  upsertCachedInsight,
} from '../../repositories/insight-cache.repository.js';
import {
  deleteSavedComparisonForOwner,
  findSavedComparisonForOwner,
  insertSavedComparison,
  listSavedComparisonsForOwner,
  type SavedComparisonRow,
} from '../../repositories/recommendations.repository.js';
import { listOwnerDocumentsForModels } from '../../repositories/vehicles.repository.js';
import { writeAuditLog } from '../audit.js';
import { getChatGenerator, type GeminiChatGenerator } from '../ai/generator.js';
import { SOURCE_DELIMITER_END, SOURCE_DELIMITER_START } from '../ai/prompts.js';
import type { GeminiEmbeddingClient } from '../embeddings/embedding.client.js';
import type { CitationItem } from '../rag/types.js';
import {
  CATEGORY_SCHEMA,
  normalizeFeatureKey,
  type VehicleCategory,
} from '../vehicles/attribute-schema.js';
import {
  NOT_AVAILABLE_LABEL,
  extractVehicleCategory,
  type ExtractedCategoryResult,
} from '../vehicles/extractor.service.js';
import {
  extractVariants,
  type ExtractedVariantItem,
  type VehicleVariantsResult,
} from '../vehicles/variant.service.js';

export type ComparisonRowStatus =
  | 'same'
  | 'different'
  | `only_in_${string}`
  | `missing_in_${string}`;

export type ComparisonCell = {
  value: string;
  isAvailable: boolean;
  variantScope: string | null;
  citations: CitationItem[];
};

export type ComparisonRow = {
  id: string;
  category: VehicleCategory;
  categoryLabel: string;
  name: string;
  kind: 'attribute' | 'feature';
  status: ComparisonRowStatus;
  cells: Record<string, ComparisonCell>;
};

export type SuitabilityItem = {
  dimension: string;
  summary: string;
  advantages: string[];
  tradeOffs: string[];
  sourceIds: string[];
};

export type VehicleComparisonResult = {
  slugs: string[];
  categories: VehicleCategory[];
  variantFilters?: Record<string, string>;
  notIndexedSlugs: string[];
  rows: ComparisonRow[];
  commonFeatures: string[];
  differences: ComparisonRow[];
  missingInformation: string[];
  perCellCitations: Record<string, CitationItem[]>;
  allCitations: CitationItem[];
  aiAnalysis: {
    label: string;
    explanationMarkdown: string;
    suitability: SuitabilityItem[];
  } | null;
  partialErrors: { slug: string; category: VehicleCategory; message: string }[];
  cached: boolean;
  sourceHash: string;
};

export type VariantDiffFeature = {
  name: string;
  normalizedKey: string;
  sourceIds: string[];
};

export type VariantUpgradeGain = {
  fromVariant: string;
  toVariant: string;
  addedFeatures: VariantDiffFeature[];
};

export type VariantComparisonResult = {
  slug: string;
  variants: string[];
  status: 'documented' | 'partial' | 'not_indexed';
  common: VariantDiffFeature[];
  uniqueByVariant: Record<string, VariantDiffFeature[]>;
  addedInHigher: VariantUpgradeGain[];
  missingByVariant: Record<string, VariantDiffFeature[]>;
  unverifiedByVariant: Record<string, VariantDiffFeature[]>;
  citations: CitationItem[];
  upgradeExplanation: {
    label: string;
    explanationMarkdown: string;
    sourceIds: string[];
  } | null;
  cached: boolean;
  sourceHash: string;
};

type GeminiComparisonAnalysis = {
  explanation_markdown: string;
  suitability: {
    dimension: string;
    summary: string;
    advantages: string[];
    trade_offs: string[];
    source_ids: string[];
  }[];
};

type GeminiVariantUpgradePayload = {
  explanation_markdown: string;
  source_ids: string[];
};

const COMPARISON_ANALYSIS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    explanation_markdown: { type: Type.STRING },
    suitability: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dimension: { type: Type.STRING },
          summary: { type: Type.STRING },
          advantages: { type: Type.ARRAY, items: { type: Type.STRING } },
          trade_offs: { type: Type.ARRAY, items: { type: Type.STRING } },
          source_ids: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['dimension', 'summary', 'advantages', 'trade_offs', 'source_ids'],
      },
    },
  },
  required: ['explanation_markdown', 'suitability'],
};

const VARIANT_UPGRADE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    explanation_markdown: { type: Type.STRING },
    source_ids: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['explanation_markdown', 'source_ids'],
};

function normalizeCellValue(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Deterministic row status calculation across 2-3 vehicles.
 */
export function computeComparisonRowStatus(
  slugs: string[],
  valuesBySlug: Record<string, string | null>,
): ComparisonRowStatus {
  const present = slugs.filter((s) => {
    const v = valuesBySlug[s];
    return v != null && v.trim().length > 0 && v !== NOT_AVAILABLE_LABEL;
  });

  if (present.length === 0) {
    return `missing_in_${slugs[0] ?? 'all'}`;
  }

  if (present.length === 1) {
    return `only_in_${present[0]}`;
  }

  if (present.length < slugs.length) {
    const missing = slugs.find((s) => !present.includes(s)) ?? slugs[0];
    return `missing_in_${missing}`;
  }

  const normalized = present.map((s) => normalizeCellValue(valuesBySlug[s] ?? ''));
  const allEqual = normalized.every((val) => val === normalized[0]);
  return allEqual ? 'same' : 'different';
}

export function matchesVariantFilter(
  variantScope: string | null,
  selectedVariant: string | undefined,
): boolean {
  if (!selectedVariant) return true;
  if (variantScope == null || !variantScope.trim()) return true;
  const target = selectedVariant.trim().toLowerCase();
  const tokens = variantScope
    .toLowerCase()
    .split(/[/,&+|]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return tokens.some((token) => token === target || token.includes(target) || target.includes(token));
}

function formatVariantFilterTokens(variantFilters?: Record<string, string>): string[] {
  if (!variantFilters) return [];
  return Object.entries(variantFilters)
    .filter(([, v]) => Boolean(v?.trim()))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v.trim().toLowerCase()}`);
}

export function buildVehicleComparisonCacheKey(
  slugs: string[],
  categories: VehicleCategory[],
  variantFilters?: Record<string, string>,
): string {
  const vf = formatVariantFilterTokens(variantFilters);
  const base = `comparison:${[...slugs].sort().join('+')}:${[...categories].sort().join(',')}`;
  return vf.length > 0 ? `${base}:vf:${vf.join('|')}` : base;
}

export function buildVariantComparisonCacheKey(slug: string, variants: string[]): string {
  return `variant_comparison:${slug}:${variants.map((v) => v.trim().toLowerCase()).join('|')}`;
}

export async function compareVehicles(
  ownerId: string,
  slugs: string[],
  categories: VehicleCategory[],
  options?: {
    refresh?: boolean;
    variantFilters?: Record<string, string>;
    chatGenerator?: GeminiChatGenerator;
    embeddingClient?: GeminiEmbeddingClient;
  },
): Promise<VehicleComparisonResult> {
  const completedDocs = await listOwnerDocumentsForModels(ownerId, slugs, {
    completedOnly: true,
  });

  const indexedBySlug = new Map<string, number>();
  for (const doc of completedDocs) {
    const m = doc.vehicle_model?.toLowerCase();
    if (m) indexedBySlug.set(m, (indexedBySlug.get(m) ?? 0) + 1);
  }
  const notIndexedSlugs = slugs.filter((s) => (indexedBySlug.get(s) ?? 0) === 0);

  const variantFilters = options?.variantFilters;
  const filterTokens = formatVariantFilterTokens(variantFilters);
  const sourceHash = computeSourceHash(completedDocs, [...slugs, ...categories, ...filterTokens]);
  const cacheKey = buildVehicleComparisonCacheKey(slugs, categories, variantFilters);

  if (!options?.refresh && completedDocs.length > 0) {
    const cached = await getValidCachedInsight<VehicleComparisonResult>(
      ownerId,
      cacheKey,
      sourceHash,
    );
    if (cached) {
      return { ...cached.payload, cached: true };
    }
  }

  // Sequentially extract category data per indexed model (no parallel Gemini bursts).
  const extractedMap = new Map<string, ExtractedCategoryResult>();
  const partialErrors: { slug: string; category: VehicleCategory; message: string }[] = [];

  for (const slug of slugs) {
    if (notIndexedSlugs.includes(slug)) continue;
    for (const category of categories) {
      try {
        const res = await extractVehicleCategory(ownerId, slug, category, {
          refresh: options?.refresh,
          chatGenerator: options?.chatGenerator,
          embeddingClient: options?.embeddingClient,
        });
        extractedMap.set(`${slug}:${category}`, res);
      } catch (err) {
        partialErrors.push({
          slug,
          category,
          message: err instanceof Error ? err.message : 'Extraction failed for category',
        });
      }
    }
  }

  // Merge citations with globally unique [S#] IDs across the comparison payload.
  const globalCitations: CitationItem[] = [];
  const globalIdByChunkKey = new Map<string, string>();
  const perCellCitations: Record<string, CitationItem[]> = {};
  for (const slug of slugs) perCellCitations[slug] = [];

  const registerCitation = (slug: string, original: CitationItem): CitationItem => {
    const key = `${original.documentId}:${original.pageStart ?? 0}:${original.excerpt}`;
    let sid = globalIdByChunkKey.get(key);
    if (!sid) {
      sid = `S${globalCitations.length + 1}`;
      globalIdByChunkKey.set(key, sid);
      const remapped: CitationItem = { ...original, sourceId: sid };
      globalCitations.push(remapped);
    }
    const found = globalCitations.find((c) => c.sourceId === sid)!;
    if (!perCellCitations[slug].some((c) => c.sourceId === sid)) {
      perCellCitations[slug].push(found);
    }
    return found;
  };

  const rows: ComparisonRow[] = [];

  for (const category of categories) {
    const def = CATEGORY_SCHEMA[category];
    const attrNamesOrder: string[] = [...def.attributes];
    const featureKeysOrder: string[] = [];
    const featureDisplayByKey = new Map<string, string>();

    for (const slug of slugs) {
      const data = extractedMap.get(`${slug}:${category}`);
      if (!data) continue;
      for (const attr of data.attributes) {
        if (!attrNamesOrder.some((a) => normalizeFeatureKey(a) === normalizeFeatureKey(attr.name))) {
          attrNamesOrder.push(attr.name);
        }
      }
      for (const feat of data.features) {
        if (!featureDisplayByKey.has(feat.normalizedKey)) {
          featureDisplayByKey.set(feat.normalizedKey, feat.name);
          featureKeysOrder.push(feat.normalizedKey);
        }
      }
    }

    // 1. Attribute rows
    for (const attrName of attrNamesOrder) {
      const normAttr = normalizeFeatureKey(attrName);
      const valuesBySlug: Record<string, string | null> = {};
      const cells: Record<string, ComparisonCell> = {};

      for (const slug of slugs) {
        const data = extractedMap.get(`${slug}:${category}`);
        const targetVariant = variantFilters?.[slug];
        const matches = (data?.attributes ?? []).filter(
          (a) =>
            normalizeFeatureKey(a.name) === normAttr &&
            a.value != null &&
            matchesVariantFilter(a.variantScope, targetVariant),
        );

        if (matches.length === 0) {
          valuesBySlug[slug] = null;
          cells[slug] = {
            value: NOT_AVAILABLE_LABEL,
            isAvailable: false,
            variantScope: null,
            citations: [],
          };
        } else {
          const combinedValue = matches
            .map((m) => {
              const base = m.unit && !m.value!.includes(m.unit) ? `${m.value} ${m.unit}` : m.value!;
              return m.variantScope ? `${base} (${m.variantScope})` : base;
            })
            .join('; ');
          const cellCits: CitationItem[] = [];
          const localMap = new Map((data?.citations ?? []).map((c) => [c.sourceId, c]));
          for (const m of matches) {
            for (const sid of m.sourceIds) {
              const c = localMap.get(sid);
              if (c) cellCits.push(registerCitation(slug, c));
            }
          }
          valuesBySlug[slug] = combinedValue;
          cells[slug] = {
            value: combinedValue,
            isAvailable: true,
            variantScope: matches[0]?.variantScope ?? null,
            citations: cellCits,
          };
        }
      }

      const status = computeComparisonRowStatus(slugs, valuesBySlug);
      rows.push({
        id: `attr:${category}:${normAttr}`,
        category,
        categoryLabel: def.label,
        name: attrName,
        kind: 'attribute',
        status,
        cells,
      });
    }

    // 2. Normalized feature rows
    for (const featKey of featureKeysOrder) {
      const displayName = featureDisplayByKey.get(featKey) ?? featKey;
      const valuesBySlug: Record<string, string | null> = {};
      const cells: Record<string, ComparisonCell> = {};

      for (const slug of slugs) {
        const data = extractedMap.get(`${slug}:${category}`);
        const targetVariant = variantFilters?.[slug];
        const matches = (data?.features ?? []).filter(
          (f) =>
            f.normalizedKey === featKey &&
            matchesVariantFilter(f.variantScope, targetVariant),
        );
        if (matches.length === 0) {
          valuesBySlug[slug] = null;
          cells[slug] = {
            value: NOT_AVAILABLE_LABEL,
            isAvailable: false,
            variantScope: null,
            citations: [],
          };
        } else {
          const scopeLabel = matches
            .map((m) => m.variantScope)
            .filter(Boolean)
            .join(', ');
          const cellVal = scopeLabel ? `Included (${scopeLabel})` : 'Included';
          const cellCits: CitationItem[] = [];
          const localMap = new Map((data?.citations ?? []).map((c) => [c.sourceId, c]));
          for (const m of matches) {
            for (const sid of m.sourceIds) {
              const c = localMap.get(sid);
              if (c) cellCits.push(registerCitation(slug, c));
            }
          }
          valuesBySlug[slug] = cellVal;
          cells[slug] = {
            value: cellVal,
            isAvailable: true,
            variantScope: scopeLabel || null,
            citations: cellCits,
          };
        }
      }

      const status = computeComparisonRowStatus(slugs, valuesBySlug);
      rows.push({
        id: `feat:${category}:${featKey}`,
        category,
        categoryLabel: def.label,
        name: displayName,
        kind: 'feature',
        status,
        cells,
      });
    }
  }

  const commonFeatures = rows
    .filter((r) => r.status === 'same')
    .map((r) => `${r.name} (${r.categoryLabel})`);
  const differences = rows.filter((r) => r.status !== 'same');

  const missingInformation: string[] = [];
  for (const slug of notIndexedSlugs) {
    missingInformation.push(`No completed brochures uploaded for ${slug}.`);
  }
  for (const row of rows) {
    const missingForRow = slugs.filter((s) => !row.cells[s]?.isAvailable);
    if (missingForRow.length > 0 && missingForRow.length < slugs.length) {
      missingInformation.push(`${row.name}: missing in ${missingForRow.join(', ')}.`);
    }
  }

  let aiAnalysis: VehicleComparisonResult['aiAnalysis'] = null;
  if (globalCitations.length > 0 && rows.length > 0) {
    const generator = options?.chatGenerator ?? getChatGenerator();
    const validIds = new Set(globalCitations.map((c) => c.sourceId));

    const compactRows = rows.slice(0, 40).map((r) => {
      const cellSummary = slugs
        .map((s) => `${s}: ${r.cells[s]?.value ?? NOT_AVAILABLE_LABEL}`)
        .join(' | ');
      const rowSids = Array.from(
        new Set(slugs.flatMap((s) => r.cells[s]?.citations.map((c) => c.sourceId) ?? [])),
      );
      return `- [${r.categoryLabel}] ${r.name} (${r.status}): ${cellSummary} [sources: ${rowSids.join(', ') || 'none'}]`;
    });

    const prompt = [
      `Write a concise comparison summary and suitability analysis for ${slugs.map((s) => s.toUpperCase()).join(' vs ')} using ONLY the computed comparison rows below.`,
      'Cover family size, city/highway use, comfort, and safety ONLY where supported by the rows.',
      'Explain both advantages AND trade-offs. Clearly separate documented facts from AI suitability recommendations.',
      'Cite ONLY valid source IDs from the rows below. Never invent missing specs.',
      SOURCE_DELIMITER_START,
      compactRows.join('\n'),
      SOURCE_DELIMITER_END,
    ].join('\n');

    const rawAi = await generator.generateStructuredJson<GeminiComparisonAnalysis>({
      systemInstruction:
        'You summarize computed automotive comparison tables. Never invent specs; cite only provided [S#] IDs.',
      contents: prompt,
      responseSchema: COMPARISON_ANALYSIS_SCHEMA,
      temperature: 0.2,
    });

    const stripInvalid = (md: string) =>
      md.replace(/\[(S\d+)\]/gi, (m, id: string) => (validIds.has(id.toUpperCase()) ? m : ''));

    aiAnalysis = {
      label: 'AI analysis, not official Hyundai advice',
      explanationMarkdown: stripInvalid(rawAi.explanation_markdown ?? ''),
      suitability: (rawAi.suitability ?? []).map((item) => ({
        dimension: item.dimension,
        summary: stripInvalid(item.summary),
        advantages: item.advantages ?? [],
        tradeOffs: item.trade_offs ?? [],
        sourceIds: (item.source_ids ?? [])
          .map((id) => id.trim().toUpperCase())
          .filter((id) => validIds.has(id)),
      })),
    };
  }

  const result: VehicleComparisonResult = {
    slugs,
    categories,
    ...(variantFilters && Object.keys(variantFilters).length > 0 ? { variantFilters } : {}),
    notIndexedSlugs,
    rows,
    commonFeatures,
    differences,
    missingInformation: Array.from(new Set(missingInformation)).slice(0, 30),
    perCellCitations,
    allCitations: globalCitations,
    aiAnalysis,
    partialErrors,
    cached: false,
    sourceHash,
  };

  if (completedDocs.length > 0 && partialErrors.length === 0) {
    await upsertCachedInsight({
      ownerId,
      cacheKey,
      kind: 'comparison',
      payload: result,
      sourceHash,
      model: env.GEMINI_CHAT_MODEL,
    });
  }

  await writeAuditLog({
    userId: ownerId,
    action: 'comparison.vehicles',
    entityType: 'comparison',
    metadata: { slugs, categories, variantFilters, row_count: rows.length },
  });

  return result;
}

export async function saveVehicleComparison(
  userId: string,
  title: string,
  payload: Record<string, unknown>,
): Promise<SavedComparisonRow<Record<string, unknown>>> {
  const row = await insertSavedComparison(userId, title, payload);
  await writeAuditLog({
    userId,
    action: 'comparison.saved',
    entityType: 'saved_comparison',
    entityId: row.id,
    metadata: { title, slugs: payload.slugs },
  });
  return row;
}

export async function listUserSavedComparisons(
  userId: string,
  page = 1,
  pageSize = 20,
): Promise<{
  items: SavedComparisonRow<Record<string, unknown>>[];
  page: number;
  pageSize: number;
  total: number;
}> {
  const result = await listSavedComparisonsForOwner<Record<string, unknown>>(userId, page, pageSize);
  return {
    items: result.items,
    page,
    pageSize,
    total: result.total,
  };
}

export async function getUserSavedComparison(
  userId: string,
  id: string,
): Promise<{
  item: SavedComparisonRow<Record<string, unknown>>;
  documentsChanged: boolean;
  savedSourceHash: string;
  currentSourceHash: string;
} | null> {
  const item = await findSavedComparisonForOwner<Record<string, unknown>>(id, userId);
  if (!item) return null;

  const payload = (item.payload ?? {}) as {
    slugs?: string[];
    categories?: VehicleCategory[];
    variantFilters?: Record<string, string>;
    sourceHash?: string;
  };
  const slugs = Array.isArray(payload.slugs) ? payload.slugs : [];
  const categories = Array.isArray(payload.categories) ? payload.categories : [];
  const filterTokens = formatVariantFilterTokens(payload.variantFilters);

  const completedDocs = await listOwnerDocumentsForModels(userId, slugs, {
    completedOnly: true,
  });
  const currentSourceHash = computeSourceHash(completedDocs, [
    ...slugs,
    ...categories,
    ...filterTokens,
  ]);
  const savedSourceHash = typeof payload.sourceHash === 'string' ? payload.sourceHash : '';
  const documentsChanged = currentSourceHash !== savedSourceHash;

  return {
    item,
    documentsChanged,
    savedSourceHash,
    currentSourceHash,
  };
}

export async function deleteUserSavedComparison(userId: string, id: string): Promise<boolean> {
  const deleted = await deleteSavedComparisonForOwner(id, userId);
  if (deleted) {
    await writeAuditLog({
      userId,
      action: 'comparison.saved_deleted',
      entityType: 'saved_comparison',
      entityId: id,
    });
  }
  return deleted;
}

/**
 * Pure deterministic set logic across ordered variant names.
 * Never infers a feature for a higher variant from a lower one.
 */
export function computeVariantSetDiff(
  orderedVariantNames: string[],
  extractedVariants: ExtractedVariantItem[],
): {
  common: VariantDiffFeature[];
  uniqueByVariant: Record<string, VariantDiffFeature[]>;
  addedInHigher: VariantUpgradeGain[];
  missingByVariant: Record<string, VariantDiffFeature[]>;
  unverifiedByVariant: Record<string, VariantDiffFeature[]>;
} {
  const byLowerName = new Map<string, ExtractedVariantItem>();
  for (const v of extractedVariants) {
    byLowerName.set(v.name.trim().toLowerCase(), v);
  }

  const documentedMaps = new Map<string, Map<string, VariantDiffFeature>>();
  const unverifiedByVariant: Record<string, VariantDiffFeature[]> = {};
  const allDocumentedNames = new Map<string, string>();

  for (const vName of orderedVariantNames) {
    const item = byLowerName.get(vName.trim().toLowerCase());
    const docMap = new Map<string, VariantDiffFeature>();
    const unverified: VariantDiffFeature[] = [];

    for (const feat of item?.features ?? []) {
      const entry: VariantDiffFeature = {
        name: feat.name,
        normalizedKey: feat.normalizedKey,
        sourceIds: feat.sourceIds,
      };
      if (feat.status === 'documented') {
        docMap.set(feat.normalizedKey, entry);
        if (!allDocumentedNames.has(feat.normalizedKey)) {
          allDocumentedNames.set(feat.normalizedKey, feat.name);
        }
      } else {
        unverified.push(entry);
      }
    }

    documentedMaps.set(vName, docMap);
    unverifiedByVariant[vName] = unverified;
  }

  const common: VariantDiffFeature[] = [];
  for (const [key, displayName] of allDocumentedNames) {
    if (orderedVariantNames.every((v) => documentedMaps.get(v)?.has(key))) {
      const combinedIds = Array.from(
        new Set(
          orderedVariantNames.flatMap((v) => documentedMaps.get(v)?.get(key)?.sourceIds ?? []),
        ),
      );
      common.push({ name: displayName, normalizedKey: key, sourceIds: combinedIds });
    }
  }

  const uniqueByVariant: Record<string, VariantDiffFeature[]> = {};
  const missingByVariant: Record<string, VariantDiffFeature[]> = {};

  for (const vName of orderedVariantNames) {
    const currentMap = documentedMaps.get(vName)!;
    const unique: VariantDiffFeature[] = [];
    const missing: VariantDiffFeature[] = [];

    for (const [key, feat] of currentMap) {
      const presentElsewhere = orderedVariantNames.some(
        (other) => other !== vName && documentedMaps.get(other)?.has(key),
      );
      if (!presentElsewhere) {
        unique.push(feat);
      }
    }

    for (const [key, displayName] of allDocumentedNames) {
      if (!currentMap.has(key)) {
        const otherIds = Array.from(
          new Set(
            orderedVariantNames.flatMap((other) => documentedMaps.get(other)?.get(key)?.sourceIds ?? []),
          ),
        );
        missing.push({ name: displayName, normalizedKey: key, sourceIds: otherIds });
      }
    }

    uniqueByVariant[vName] = unique;
    missingByVariant[vName] = missing;
  }

  const addedInHigher: VariantUpgradeGain[] = [];
  for (let i = 1; i < orderedVariantNames.length; i += 1) {
    const fromVariant = orderedVariantNames[i - 1];
    const toVariant = orderedVariantNames[i];
    const fromMap = documentedMaps.get(fromVariant)!;
    const toMap = documentedMaps.get(toVariant)!;

    const addedFeatures: VariantDiffFeature[] = [];
    for (const [key, feat] of toMap) {
      if (!fromMap.has(key)) {
        addedFeatures.push(feat);
      }
    }
    addedInHigher.push({ fromVariant, toVariant, addedFeatures });
  }

  return {
    common,
    uniqueByVariant,
    addedInHigher,
    missingByVariant,
    unverifiedByVariant,
  };
}

export async function compareVariants(
  ownerId: string,
  slug: string,
  variantNames: string[],
  options?: {
    refresh?: boolean;
    chatGenerator?: GeminiChatGenerator;
    embeddingClient?: GeminiEmbeddingClient;
  },
): Promise<VariantComparisonResult> {
  const completedDocs = await listOwnerDocumentsForModels(ownerId, [slug], {
    completedOnly: true,
  });

  if (completedDocs.length === 0) {
    return {
      slug,
      variants: variantNames,
      status: 'not_indexed',
      common: [],
      uniqueByVariant: {},
      addedInHigher: [],
      missingByVariant: {},
      unverifiedByVariant: {},
      citations: [],
      upgradeExplanation: null,
      cached: false,
      sourceHash: '',
    };
  }

  const sourceHash = computeSourceHash(completedDocs, [slug, ...variantNames]);
  const cacheKey = buildVariantComparisonCacheKey(slug, variantNames);

  if (!options?.refresh) {
    const cached = await getValidCachedInsight<VariantComparisonResult>(
      ownerId,
      cacheKey,
      sourceHash,
    );
    if (cached) {
      return { ...cached.payload, cached: true };
    }
  }

  const extracted: VehicleVariantsResult = await extractVariants(ownerId, slug, {
    refresh: options?.refresh,
    chatGenerator: options?.chatGenerator,
    embeddingClient: options?.embeddingClient,
  });

  const diff = computeVariantSetDiff(variantNames, extracted.variants);
  const validIds = new Set(extracted.citations.map((c) => c.sourceId.toUpperCase()));

  let upgradeExplanation: VariantComparisonResult['upgradeExplanation'] = null;
  if (extracted.citations.length > 0 && variantNames.length >= 2) {
    const generator = options?.chatGenerator ?? getChatGenerator();
    const diffSummary = diff.addedInHigher
      .map(
        (step) =>
          `Upgrade ${step.fromVariant} -> ${step.toVariant}: ${
            step.addedFeatures.length > 0
              ? step.addedFeatures
                  .map((f) => `${f.name} [${f.sourceIds.join(', ')}]`)
                  .join('; ')
              : 'No additional documented features found in uploaded brochures.'
          }`,
      )
      .join('\n');

    const prompt = [
      `Write a concise "what you gain by upgrading" explanation for Hyundai ${slug.toUpperCase()} across ordered variants (${variantNames.join(' -> ')}) using ONLY the computed diff below.`,
      'Do not infer unconfirmed features. Cite ONLY valid [S#] IDs from the diff.',
      SOURCE_DELIMITER_START,
      diffSummary,
      SOURCE_DELIMITER_END,
    ].join('\n');

    const rawUpgrade = await generator.generateStructuredJson<GeminiVariantUpgradePayload>({
      systemInstruction:
        'Summarize variant upgrade differences strictly from the provided deterministic diff.',
      contents: prompt,
      responseSchema: VARIANT_UPGRADE_SCHEMA,
      temperature: 0.2,
    });

    const filteredIds = (rawUpgrade.source_ids ?? [])
      .map((id) => id.trim().toUpperCase())
      .filter((id) => validIds.has(id));
    const safeMarkdown = (rawUpgrade.explanation_markdown ?? '').replace(
      /\[(S\d+)\]/gi,
      (m, id: string) => (validIds.has(id.toUpperCase()) ? m : ''),
    );

    upgradeExplanation = {
      label: 'AI analysis, not official Hyundai advice',
      explanationMarkdown: safeMarkdown,
      sourceIds: Array.from(new Set(filteredIds)),
    };
  }

  const result: VariantComparisonResult = {
    slug,
    variants: variantNames,
    status: extracted.variants.length >= 2 ? 'documented' : 'partial',
    ...diff,
    citations: extracted.citations,
    upgradeExplanation,
    cached: false,
    sourceHash,
  };

  await upsertCachedInsight({
    ownerId,
    cacheKey,
    kind: 'variant_comparison',
    payload: result,
    sourceHash,
    model: env.GEMINI_CHAT_MODEL,
  });

  await writeAuditLog({
    userId: ownerId,
    action: 'comparison.variants',
    entityType: 'comparison',
    metadata: { slug, variants: variantNames },
  });

  return result;
}
