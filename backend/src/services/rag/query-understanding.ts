import { env } from '../../config/env.js';
import { logAiRequest } from '../../utils/ai-log.js';
import { logger } from '../../utils/logger.js';
import { getChatGenerator, type GeminiChatGenerator } from '../ai/generator.js';
import {
  KNOWN_VEHICLE_MODELS,
  QUERY_INTENTS,
  type HistoryTurn,
  type QueryIntent,
  type QueryUnderstandingResult,
} from './types.js';

const KNOWN_MODEL_REGEXES: { slug: string; pattern: RegExp }[] = [
  { slug: 'alcazar', pattern: /\balcazar\b/i },
  { slug: 'creta', pattern: /\bcreta\b/i },
  { slug: 'i20', pattern: /\bi20\b/i },
  { slug: 'aura', pattern: /\baura\b/i },
];

const OTHER_MODEL_REGEX =
  /\b(verna|venue|exter|tucson|ioniq\s*5?|kona|grand\s*i10|nios|santro|elantra|seltos|sonet|nexon|harrier|safari|kushaq|taigun|city|elevate|baleno|brezza|swift|fronx|scorpio|xuv\s*700|xuv700)\b/gi;

const PRICE_WARRANTY_REGEX =
  /\b(price|prices|pricing|cost|ex[- ]?showroom|on[- ]?road|emi|discount|warranty|guarantee|service\s*cost|maintenance)\b/i;

export function detectKnownModelsDeterministic(text: string): string[] {
  const found: string[] = [];
  for (const { slug, pattern } of KNOWN_MODEL_REGEXES) {
    if (pattern.test(text)) {
      found.push(slug);
    }
  }
  return found;
}

export function detectUnknownModelsDeterministic(text: string): string[] {
  const matches = new Set<string>();
  const re = new RegExp(OTHER_MODEL_REGEX.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    matches.add(m[1].trim());
  }
  return Array.from(matches);
}

export function classifyIntentDeterministic(
  text: string,
  knownModels: string[],
): QueryIntent {
  const lower = text.toLowerCase();

  if (/\b(weather|recipe|cricket|stock\s*market|bitcoin|python\s*code|movie)\b/i.test(lower)) {
    return 'out_of_scope';
  }

  if (/\b(what is|how does|explain)\b.*\b(abs|adas|dct|ivt|cvt|imt|turbo|torque|horsepower|bs6|airbag|esc|tpms|sunroof|isofix)\b/i.test(lower) && knownModels.length === 0) {
    return 'general_education';
  }

  if (/\b(compare|vs\.?|versus|difference between)\b/i.test(lower)) {
    if (knownModels.length >= 2) {
      return 'comparison';
    }
    if (/\b(variant|trim|sx|ex|sportz|asta|magna|knight|n line)\b/i.test(lower) || knownModels.length === 1) {
      return 'variant_comparison';
    }
    return 'comparison';
  }

  if (/\b(which|should i buy|recommend|best|suggest|suitable|good for)\b/i.test(lower)) {
    return 'recommendation';
  }

  if (/\b(spec|specs|specification|dimension|power|torque|engine|mileage|ground clearance|boot space|cc|bhp|ps|nm|wheelbase)\b/i.test(lower)) {
    return 'spec_lookup';
  }

  if (/\b(feature|features|equipment|safety|interior|exterior|infotainment|sunroof|what does)\b/i.test(lower)) {
    return 'feature_list';
  }

  if (knownModels.length === 0 && /\b(what is|how does)\b/i.test(lower)) {
    return 'general_education';
  }

  return 'feature_list';
}

function carryModelsFromHistory(history: HistoryTurn[]): string[] {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const turn = history[i];
    const metaModels = turn.metadata?.detectedModels;
    if (Array.isArray(metaModels)) {
      const valid = metaModels.filter(
        (m): m is string => typeof m === 'string' && KNOWN_VEHICLE_MODELS.includes(m as never),
      );
      if (valid.length > 0) return valid;
    }
    const fromText = detectKnownModelsDeterministic(turn.content);
    if (fromText.length > 0) return fromText;
  }
  return [];
}

function sanitizeModels(models: string[] | undefined): string[] {
  if (!Array.isArray(models)) return [];
  const validSet = new Set<string>();
  for (const m of models) {
    const norm = m.trim().toLowerCase();
    if ((KNOWN_VEHICLE_MODELS as readonly string[]).includes(norm)) {
      validSet.add(norm);
    }
  }
  return Array.from(validSet);
}

function sanitizeIntent(intent: string | undefined, fallback: QueryIntent): QueryIntent {
  if (intent && (QUERY_INTENTS as readonly string[]).includes(intent)) {
    return intent as QueryIntent;
  }
  return fallback;
}

export async function understandQuery(
  message: string,
  history: HistoryTurn[],
  options?: { generator?: GeminiChatGenerator; ownerId?: string },
): Promise<QueryUnderstandingResult> {
  const trimmedHistory = history.slice(-env.CHAT_HISTORY_TURNS);
  const fallbackModels = detectKnownModelsDeterministic(message);
  const fallbackUnknown = detectUnknownModelsDeterministic(message);
  const fallbackIntent = classifyIntentDeterministic(message, fallbackModels);
  const fallbackPriceOrWarranty = PRICE_WARRANTY_REGEX.test(message);

  let rewrittenQuery = message.trim();
  let detectedModels = fallbackModels;
  let unknownModels = fallbackUnknown;
  let intent = fallbackIntent;
  let asksPriceOrWarranty = fallbackPriceOrWarranty;

  const generator = options?.generator ?? getChatGenerator();
  const rewriteStarted = Date.now();
  try {
    const aiResult = await generator.rewriteFollowUpQuery({
      message,
      history: trimmedHistory,
    });
    void logAiRequest({
      userId: options?.ownerId ?? null,
      kind: 'query_rewrite',
      model: generator.model,
      success: true,
      latencyMs: Date.now() - rewriteStarted,
    });

    if (aiResult.rewritten_query?.trim()) {
      rewrittenQuery = aiResult.rewritten_query.trim();
    }
    const aiKnown = sanitizeModels(aiResult.detected_models);
    const reExtractedKnown = detectKnownModelsDeterministic(rewrittenQuery);
    detectedModels = Array.from(new Set([...fallbackModels, ...aiKnown, ...reExtractedKnown]));

    const aiUnknown = (aiResult.unknown_models ?? [])
      .map((u) => u.trim())
      .filter((u) => u.length > 0 && !(KNOWN_VEHICLE_MODELS as readonly string[]).includes(u.toLowerCase()));
    unknownModels = Array.from(new Set([...fallbackUnknown, ...aiUnknown]));

    intent = sanitizeIntent(aiResult.intent, fallbackIntent);
    asksPriceOrWarranty = Boolean(aiResult.asks_price_or_warranty || fallbackPriceOrWarranty);
  } catch (error) {
    const errorCode =
      error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
        ? error.code
        : 'QUERY_REWRITE_FAILED';
    void logAiRequest({
      userId: options?.ownerId ?? null,
      kind: 'query_rewrite',
      model: generator.model,
      success: false,
      errorCode,
      latencyMs: Date.now() - rewriteStarted,
    });
    logger.warn(
      { err: error instanceof Error ? error.message : String(error) },
      'Query rewrite failed; falling back to raw query and deterministic understanding',
    );
  }

  // Carry detected models from previous turn when a follow-up omits the vehicle name.
  if (
    detectedModels.length === 0 &&
    unknownModels.length === 0 &&
    intent !== 'general_education' &&
    intent !== 'out_of_scope'
  ) {
    const carried = carryModelsFromHistory(trimmedHistory);
    if (carried.length > 0) {
      detectedModels = carried;
      if (trimmedHistory.length > 0 && !detectKnownModelsDeterministic(rewrittenQuery).length) {
        rewrittenQuery = `${rewrittenQuery} (${carried.join(', ')})`;
      }
    }
  }

  const needsBrochureEvidence =
    intent !== 'out_of_scope' &&
    !(intent === 'general_education' && detectedModels.length === 0 && unknownModels.length === 0);

  return {
    rewrittenQuery,
    detectedModels,
    unknownModels,
    intent,
    asksPriceOrWarranty,
    needsBrochureEvidence,
  };
}
