import { Type, type Schema } from '@google/genai';
import {
  deleteRecommendationForOwner,
  findRecommendationForOwner,
  insertRecommendation,
  listRecommendationsForOwner,
  upsertCustomerPreferences,
  type RecommendationRow,
} from '../../repositories/recommendations.repository.js';
import { env } from '../../config/env.js';
import { logAiRequest } from '../../utils/ai-log.js';
import { logger } from '../../utils/logger.js';
import { getChatGenerator, type GeminiChatGenerator } from '../ai/generator.js';
import { SOURCE_DELIMITER_END, SOURCE_DELIMITER_START } from '../ai/prompts.js';
import { writeAuditLog } from '../audit.js';
import type { GeminiEmbeddingClient } from '../embeddings/embedding.client.js';
import type { CitationItem, KnownVehicleModel } from '../rag/types.js';
import { loadRecommendationEvidence } from './evidence-loader.js';
import type { CustomerPreferences, ScoringCriterion } from './preferences.js';
import {
  MISSING_PRICE_MESSAGE,
  scoreCandidates,
  type CandidateScoreResult,
  type ScoringResult,
} from './scoring.service.js';

export type RecommendationExplanation = {
  disclaimer: string;
  factsLabel: string;
  analysisLabel: string;
  generatedBy: 'gemini' | 'deterministic_fallback';
  summary: string;
  whyItMatches: string[];
  advantages: Record<string, string[]>;
  tradeoffs: Record<string, string[]>;
  missingInformation: string[];
  alternativeConsiderations: string[];
};

export type RecommendationPayload = {
  preferences: CustomerPreferences;
  candidates: KnownVehicleModel[];
  excludedCandidates: { slug: string; status: 'not_indexed'; reason: string }[];
  weights: Record<ScoringCriterion, number>;
  breakdown: CandidateScoreResult[];
  ranking: {
    rank: number;
    slug: KnownVehicleModel;
    brand: string;
    model: string;
    bodyStyle: string;
    matchPercent: number;
    evidenceCoveragePercent: number;
    hasSeatingMismatch: boolean;
    mismatchFlags: string[];
  }[];
  recommendedSlug: KnownVehicleModel | null;
  alternativeSlug: KnownVehicleModel | null;
  closeCall: boolean;
  closeCallReason: string | null;
  lowConfidence: boolean;
  lowConfidenceReason: string | null;
  budgetNotice: string | null;
  allCitations: CitationItem[];
  explanation: RecommendationExplanation;
  sourceHash: string;
  createdAt: string;
};

export type CreatedRecommendationResult = {
  id: string;
  payload: RecommendationPayload;
  createdAt: string;
};

type GeminiExplanationOutput = {
  summary: string;
  why_it_matches: string[];
  advantages: { model: string; points: string[] }[];
  tradeoffs: { model: string; points: string[] }[];
  missing_information: string[];
  alternative_considerations: string[];
};

const EXPLANATION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    why_it_matches: { type: Type.ARRAY, items: { type: Type.STRING } },
    advantages: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          model: { type: Type.STRING },
          points: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['model', 'points'],
      },
    },
    tradeoffs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          model: { type: Type.STRING },
          points: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['model', 'points'],
      },
    },
    missing_information: { type: Type.ARRAY, items: { type: Type.STRING } },
    alternative_considerations: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    'summary',
    'why_it_matches',
    'advantages',
    'tradeoffs',
    'missing_information',
    'alternative_considerations',
  ],
};

const DISCLAIMER = 'Not an official Hyundai recommendation';
const FACTS_LABEL = 'Documented fact';
const ANALYSIS_LABEL = 'AI suitability analysis (calculated from documented evidence only)';

/**
 * Strip inline [S#] tokens that do not exist in the verified citation set.
 */
export function stripInvalidSourceIds(text: string, validSourceIds: Set<string>): string {
  return text
    .replace(/\[(S\d+)\]/gi, (_match, rawId: string) => {
      const norm = rawId.toUpperCase();
      return validSourceIds.has(norm) ? `[${norm}]` : '';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([.,;:!?])/g, '$1')
    .trim();
}

export function buildDeterministicFallbackExplanation(
  scoring: ScoringResult,
  excludedCandidates: { slug: string; status: 'not_indexed'; reason: string }[],
  preferences: CustomerPreferences,
): RecommendationExplanation {
  const top = scoring.ranking[0];
  const alt = scoring.ranking[1];
  const advantages: Record<string, string[]> = {};
  const tradeoffs: Record<string, string[]> = {};
  const missingSet = new Set<string>();

  for (const ex of excludedCandidates) {
    missingSet.add(ex.reason);
  }

  for (const cand of scoring.ranking) {
    const matched = cand.criteria.filter(
      (c) => (c.status === 'matched' || c.status === 'partial') && c.score != null && c.score >= 0.75,
    );
    advantages[cand.slug] =
      matched.length > 0
        ? matched.slice(0, 4).map((c) => {
            const cite = c.sourceIds[0] ? ` [${c.sourceIds[0]}]` : '';
            return `${c.label}: ${c.evidenceValue}${cite}`;
          })
        : ['No high-scoring criteria documented in uploaded brochures.'];

    const issues = [
      ...cand.mismatchFlags,
      ...cand.criteria
        .filter((c) => c.status === 'partial' && (c.score ?? 1) < 0.75)
        .map((c) => `${c.label}: ${c.explanation}`),
    ];
    tradeoffs[cand.slug] =
      issues.length > 0
        ? issues.slice(0, 4)
        : ['No documented mismatches against your stated preferences.'];

    for (const c of cand.criteria) {
      if (c.status === 'unknown' && c.weight > 0) {
        missingSet.add(`${cand.brand} ${cand.model} — ${c.label}: ${c.explanation}`);
      }
    }
  }

  if (!top) {
    return {
      disclaimer: DISCLAIMER,
      factsLabel: FACTS_LABEL,
      analysisLabel: ANALYSIS_LABEL,
      generatedBy: 'deterministic_fallback',
      summary:
        'None of the selected candidate models have completed brochure documents indexed yet. Upload brochures in the Brochure Library to compute a preference match.',
      whyItMatches: [],
      advantages,
      tradeoffs,
      missingInformation: Array.from(missingSet),
      alternativeConsiderations: [],
    };
  }

  const whyItMatches = top.criteria
    .filter((c) => c.status === 'matched' || c.status === 'partial')
    .sort((a, b) => b.weightedContribution - a.weightedContribution)
    .slice(0, 4)
    .map((c) => {
      const cite = c.sourceIds[0] ? ` [${c.sourceIds[0]}]` : '';
      return `${c.label}: ${c.explanation}${cite}`;
    });

  const summaryParts = [
    `${top.brand} ${top.model} ranks #1 with a ${top.matchPercent}% calculated preference match (${top.evidenceCoveragePercent}% evidence coverage) for a family of ${preferences.familySize} with ${preferences.usage} usage.`,
  ];
  if (scoring.closeCallReason) summaryParts.push(scoring.closeCallReason);
  if (scoring.lowConfidenceReason) summaryParts.push(scoring.lowConfidenceReason);

  const alternativeConsiderations: string[] = [];
  if (alt) {
    alternativeConsiderations.push(
      `Consider ${alt.brand} ${alt.model} (#2 at ${alt.matchPercent}% match, ${alt.evidenceCoveragePercent}% evidence coverage)${alt.hasSeatingMismatch ? ' — note seating capacity mismatch for your family size' : ''}.`,
    );
  }
  if (preferences.budgetMaxLakh != null && top.criteria.some((c) => c.criterion === 'budget' && c.status === 'unknown')) {
    alternativeConsiderations.push(MISSING_PRICE_MESSAGE);
  }

  return {
    disclaimer: DISCLAIMER,
    factsLabel: FACTS_LABEL,
    analysisLabel: ANALYSIS_LABEL,
    generatedBy: 'deterministic_fallback',
    summary: summaryParts.join(' '),
    whyItMatches,
    advantages,
    tradeoffs,
    missingInformation: Array.from(missingSet),
    alternativeConsiderations,
  };
}

async function generateExplanationWithGemini(
  scoring: ScoringResult,
  excludedCandidates: { slug: string; status: 'not_indexed'; reason: string }[],
  preferences: CustomerPreferences,
  chatGenerator?: GeminiChatGenerator,
): Promise<RecommendationExplanation> {
  if (scoring.ranking.length === 0) {
    return buildDeterministicFallbackExplanation(scoring, excludedCandidates, preferences);
  }

  const validSourceIds = new Set(scoring.allCitations.map((c) => c.sourceId.toUpperCase()));
  const generator = chatGenerator ?? getChatGenerator();

  const compactBreakdown = scoring.ranking.map((cand) => ({
    rank: cand.rank,
    model: cand.slug,
    displayName: `${cand.brand} ${cand.model}`,
    bodyStyle: cand.bodyStyle,
    matchPercent: cand.matchPercent,
    evidenceCoveragePercent: cand.evidenceCoveragePercent,
    hasSeatingMismatch: cand.hasSeatingMismatch,
    mismatchFlags: cand.mismatchFlags,
    criteria: cand.criteria.map((c) => ({
      criterion: c.criterion,
      weight: c.weight,
      status: c.status,
      score: c.score,
      evidenceValue: c.evidenceValue,
      explanation: c.explanation,
      sourceIds: c.sourceIds,
    })),
  }));

  const prompt = [
    'Write a customer-friendly recommendation explanation strictly from the computed scoring breakdown JSON below.',
    'STRICT RULES:',
    '1. NEVER invent specifications, numbers, mileage, power, or prices not present in the breakdown.',
    '2. Cite ONLY the exact [S#] source IDs shown in criteria[].sourceIds.',
    '3. Clearly distinguish documented brochure facts from AI suitability guidance.',
    '4. If budget or another criterion is marked unknown, state that it is unverified and never estimate.',
    '5. Mention close-call or low-confidence notes if indicated in the breakdown.',
    SOURCE_DELIMITER_START,
    JSON.stringify({
      preferences,
      closeCall: scoring.closeCall,
      closeCallReason: scoring.closeCallReason,
      lowConfidence: scoring.lowConfidence,
      lowConfidenceReason: scoring.lowConfidenceReason,
      excludedCandidates,
      ranking: compactBreakdown,
    }),
    SOURCE_DELIMITER_END,
  ].join('\n');

  try {
    const raw = await generator.generateStructuredJson<GeminiExplanationOutput>({
      systemInstruction:
        'You are an automotive advisor summarizing deterministic scoring results. Never invent specs or scores; cite only provided [S#] IDs.',
      contents: prompt,
      responseSchema: EXPLANATION_SCHEMA,
      temperature: 0.2,
    });

    if (!raw || typeof raw !== 'object' || typeof raw.summary !== 'string') {
      throw new Error('Malformed explanation payload');
    }

    const advantages: Record<string, string[]> = {};
    for (const entry of raw.advantages ?? []) {
      if (!entry?.model) continue;
      advantages[entry.model.toLowerCase()] = (entry.points ?? [])
        .map((p) => stripInvalidSourceIds(p, validSourceIds))
        .filter(Boolean);
    }

    const tradeoffs: Record<string, string[]> = {};
    for (const entry of raw.tradeoffs ?? []) {
      if (!entry?.model) continue;
      tradeoffs[entry.model.toLowerCase()] = (entry.points ?? [])
        .map((p) => stripInvalidSourceIds(p, validSourceIds))
        .filter(Boolean);
    }

    return {
      disclaimer: DISCLAIMER,
      factsLabel: FACTS_LABEL,
      analysisLabel: ANALYSIS_LABEL,
      generatedBy: 'gemini',
      summary: stripInvalidSourceIds(raw.summary, validSourceIds),
      whyItMatches: (raw.why_it_matches ?? [])
        .map((s) => stripInvalidSourceIds(s, validSourceIds))
        .filter(Boolean),
      advantages,
      tradeoffs,
      missingInformation: (raw.missing_information ?? [])
        .map((s) => stripInvalidSourceIds(s, validSourceIds))
        .filter(Boolean),
      alternativeConsiderations: (raw.alternative_considerations ?? [])
        .map((s) => stripInvalidSourceIds(s, validSourceIds))
        .filter(Boolean),
    };
  } catch (err) {
    logger.warn(
      { err },
      'Gemini explanation failed; falling back to deterministic recommendation template',
    );
    return buildDeterministicFallbackExplanation(scoring, excludedCandidates, preferences);
  }
}

export async function generateRecommendation(
  userId: string,
  input: {
    candidates: KnownVehicleModel[];
    preferences: CustomerPreferences;
  },
  options?: {
    chatGenerator?: GeminiChatGenerator;
    embeddingClient?: GeminiEmbeddingClient;
  },
): Promise<CreatedRecommendationResult> {
  const evidence = await loadRecommendationEvidence(userId, input.candidates, {
    includePriceCheck: input.preferences.budgetMaxLakh != null,
    chatGenerator: options?.chatGenerator,
    embeddingClient: options?.embeddingClient,
  });

  const recStarted = Date.now();
  const scoring = scoreCandidates(evidence.indexedCandidates, input.preferences);

  const explanation = await generateExplanationWithGemini(
    scoring,
    evidence.excludedCandidates,
    input.preferences,
    options?.chatGenerator,
  );

  void logAiRequest({
    userId,
    kind: 'recommendation',
    model: options?.chatGenerator?.model ?? env.GEMINI_CHAT_MODEL,
    success: explanation.generatedBy === 'gemini',
    errorCode: explanation.generatedBy === 'gemini' ? null : 'AI_EXPLANATION_FALLBACK',
    latencyMs: Date.now() - recStarted,
    evidenceStatus: scoring.lowConfidence ? 'partial' : 'documented',
  });

  const hasUnverifiedBudget =
    input.preferences.budgetMaxLakh != null &&
    scoring.ranking.some((c) =>
      c.criteria.some((cr) => cr.criterion === 'budget' && cr.status === 'unknown'),
    );

  const createdAt = new Date().toISOString();
  const payload: RecommendationPayload = {
    preferences: input.preferences,
    candidates: input.candidates,
    excludedCandidates: evidence.excludedCandidates,
    weights: scoring.weights,
    breakdown: scoring.ranking,
    ranking: scoring.ranking.map((c) => ({
      rank: c.rank,
      slug: c.slug,
      brand: c.brand,
      model: c.model,
      bodyStyle: c.bodyStyle,
      matchPercent: c.matchPercent,
      evidenceCoveragePercent: c.evidenceCoveragePercent,
      hasSeatingMismatch: c.hasSeatingMismatch,
      mismatchFlags: c.mismatchFlags,
    })),
    recommendedSlug: scoring.recommendedSlug,
    alternativeSlug: scoring.alternativeSlug,
    closeCall: scoring.closeCall,
    closeCallReason: scoring.closeCallReason,
    lowConfidence: scoring.lowConfidence,
    lowConfidenceReason: scoring.lowConfidenceReason,
    budgetNotice: hasUnverifiedBudget ? MISSING_PRICE_MESSAGE : null,
    allCitations: scoring.allCitations,
    explanation,
    sourceHash: evidence.sourceHash,
    createdAt,
  };

  await upsertCustomerPreferences(userId, input.preferences);
  const saved = await insertRecommendation(userId, payload);

  await writeAuditLog({
    userId,
    action: 'recommendation.created',
    entityType: 'recommendation',
    entityId: saved.id,
    metadata: {
      candidates: input.candidates,
      recommendedSlug: scoring.recommendedSlug,
      excludedCount: evidence.excludedCandidates.length,
      generatedBy: explanation.generatedBy,
    },
  });

  return {
    id: saved.id,
    payload,
    createdAt: saved.created_at,
  };
}

export async function listUserRecommendations(
  userId: string,
  page = 1,
  pageSize = 20,
): Promise<{
  items: RecommendationRow<RecommendationPayload>[];
  page: number;
  pageSize: number;
  total: number;
}> {
  const result = await listRecommendationsForOwner<RecommendationPayload>(userId, page, pageSize);
  return {
    items: result.items,
    page,
    pageSize,
    total: result.total,
  };
}

export async function getUserRecommendation(
  userId: string,
  id: string,
): Promise<RecommendationRow<RecommendationPayload> | null> {
  return findRecommendationForOwner<RecommendationPayload>(id, userId);
}

export async function deleteUserRecommendation(userId: string, id: string): Promise<boolean> {
  const deleted = await deleteRecommendationForOwner(id, userId);
  if (deleted) {
    await writeAuditLog({
      userId,
      action: 'recommendation.deleted',
      entityType: 'recommendation',
      entityId: id,
    });
  }
  return deleted;
}
