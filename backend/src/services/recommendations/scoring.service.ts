import type { CitationItem, KnownVehicleModel } from '../rag/types.js';
import type { VehicleCategory } from '../vehicles/attribute-schema.js';
import {
  NOT_AVAILABLE_LABEL,
  type ExtractedAttributeItem,
  type ExtractedCategoryResult,
  type ExtractedFeatureItem,
} from '../vehicles/extractor.service.js';
import type { LoadedCandidateEvidence } from './evidence-loader.js';
import {
  deriveCriterionWeights,
  type CustomerPreferences,
  type ScoringCriterion,
} from './preferences.js';

export type CriterionStatus = 'matched' | 'partial' | 'mismatch' | 'unknown';

export const MISSING_PRICE_MESSAGE =
  'Pricing could not be verified from uploaded documents; upload the official price list to include budget in the match.';

export type ScoredCriterion = {
  criterion: ScoringCriterion;
  label: string;
  weight: number;
  status: CriterionStatus;
  score: number | null;
  weightedContribution: number;
  evidenceValue: string;
  explanation: string;
  sourceIds: string[];
  citations: CitationItem[];
};

export type CandidateScoreResult = {
  slug: KnownVehicleModel;
  brand: string;
  model: string;
  bodyStyle: string;
  rank: number;
  matchPercent: number;
  evidenceCoveragePercent: number;
  knownWeight: number;
  totalWeight: number;
  hasSeatingMismatch: boolean;
  mismatchFlags: string[];
  criteria: ScoredCriterion[];
};

export type ScoringResult = {
  weights: Record<ScoringCriterion, number>;
  ranking: CandidateScoreResult[];
  recommendedSlug: KnownVehicleModel | null;
  alternativeSlug: KnownVehicleModel | null;
  closeCall: boolean;
  closeCallReason: string | null;
  lowConfidence: boolean;
  lowConfidenceReason: string | null;
  allCitations: CitationItem[];
};

const CRITERION_LABELS: Record<ScoringCriterion, string> = {
  seating_fit: 'Seating Capacity Fit',
  fuel_fit: 'Fuel Type Fit',
  transmission_fit: 'Transmission Fit',
  body_style_fit: 'Body Style Fit',
  safety: 'Safety Equipment',
  comfort: 'Comfort & Convenience',
  technology: 'Technology & Infotainment',
  performance: 'Engine Performance',
  mileage: 'Fuel Efficiency',
  budget: 'Budget Fit',
};

function collectCategoryTexts(cat: ExtractedCategoryResult | undefined): string[] {
  if (!cat) return [];
  const texts: string[] = [];
  for (const attr of cat.attributes) {
    if (attr.value) {
      texts.push(`${attr.name}: ${attr.value}${attr.unit ? ` ${attr.unit}` : ''}${attr.variantScope ? ` (${attr.variantScope})` : ''}`);
    }
  }
  for (const feat of cat.features) {
    texts.push(`${feat.name}${feat.variantScope ? ` (${feat.variantScope})` : ''}`);
  }
  return texts;
}

function collectCitationsForCategory(
  cat: ExtractedCategoryResult | undefined,
  items: { sourceIds: string[] }[],
  registerCitation: (c: CitationItem) => CitationItem,
): { sourceIds: string[]; citations: CitationItem[] } {
  if (!cat) return { sourceIds: [], citations: [] };
  const localMap = new Map(cat.citations.map((c) => [c.sourceId.toUpperCase(), c]));
  const out: CitationItem[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    for (const sid of item.sourceIds) {
      const cit = localMap.get(sid.toUpperCase());
      if (!cit) continue;
      const globalCit = registerCitation(cit);
      if (!seen.has(globalCit.sourceId)) {
        seen.add(globalCit.sourceId);
        out.push(globalCit);
      }
    }
  }
  return { sourceIds: out.map((c) => c.sourceId), citations: out };
}

function documentedAttributes(cat: ExtractedCategoryResult | undefined): ExtractedAttributeItem[] {
  return (cat?.attributes ?? []).filter((a) => a.value != null && a.value.trim().length > 0);
}

function documentedFeatures(cat: ExtractedCategoryResult | undefined): ExtractedFeatureItem[] {
  return cat?.features ?? [];
}

/** Extract integer seating capacities (4..9) from seating texts such as "6 / 7 seater". */
export function extractSeatingCapacities(texts: string[]): number[] {
  const found = new Set<number>();
  for (const text of texts) {
    const slashSeater = /\b([4-9])(?:\s*\/\s*([4-9]))+\s*(?:-?\s*seater|seats?|occupants?)/gi;
    let match: RegExpExecArray | null;
    while ((match = slashSeater.exec(text)) !== null) {
      const nums = match[0].match(/[4-9]/g) ?? [];
      for (const n of nums) found.add(Number(n));
    }

    const singleSeater = /\b([4-9])\s*(?:-?\s*seater|seats?|occupants?)\b/gi;
    while ((match = singleSeater.exec(text)) !== null) {
      found.add(Number(match[1]));
    }
  }
  return Array.from(found).sort((a, b) => a - b);
}

export function normalizeFuelTypes(texts: string[]): Set<'petrol' | 'diesel' | 'cng' | 'electric'> {
  const joined = texts.join(' \n ');
  const fuels = new Set<'petrol' | 'diesel' | 'cng' | 'electric'>();
  if (/\b(petrol|gasoline|kappa|t-?gdi|mpfi|mpi)\b/i.test(joined)) fuels.add('petrol');
  if (/\b(diesel|crdi|u2)\b/i.test(joined)) fuels.add('diesel');
  if (/\b(cng|bi-fuel|hy-?cng)\b/i.test(joined)) fuels.add('cng');
  if (/\b(electric|ev|battery electric)\b/i.test(joined)) fuels.add('electric');
  return fuels;
}

/**
 * Deterministic transmission normalizer:
 * Treats iMT, DCT, CVT, IVT, AT, AMT, and Automatic as automatic-type; MT and Manual as manual.
 */
export function normalizeTransmissionTypes(texts: string[]): {
  types: Set<'manual' | 'automatic'>;
  tokens: string[];
} {
  const joined = texts.join(' \n ');
  const types = new Set<'manual' | 'automatic'>();
  const tokens: string[] = [];

  const autoPatterns: [RegExp, string][] = [
    [/\bi-?mt\b/i, 'iMT'],
    [/\bdct\b/i, 'DCT'],
    [/\bcvt\b/i, 'CVT'],
    [/\bivt\b/i, 'IVT'],
    [/\bamt\b/i, 'AMT'],
    [/\bautomatic\b/i, 'Automatic'],
    [/\b(?:\d+\s*-?\s*speed\s+AT|AT)\b/, 'AT'],
    [/\b6at\b|\b7dct\b|\b8at\b/i, 'AT'],
  ];

  for (const [regex, label] of autoPatterns) {
    if (regex.test(joined)) {
      types.add('automatic');
      if (!tokens.includes(label)) tokens.push(label);
    }
  }

  const manualPatterns: [RegExp, string][] = [
    [/\bmanual\b/i, 'Manual'],
    [/\b(?:\d+\s*-?\s*speed\s+MT|MT|5MT|6MT)\b/, 'MT'],
  ];

  for (const [regex, label] of manualPatterns) {
    if (regex.test(joined)) {
      types.add('manual');
      if (!tokens.includes(label)) tokens.push(label);
    }
  }

  return { types, tokens };
}

export function extractPowerTorque(texts: string[]): {
  maxPowerPs: number | null;
  maxTorqueNm: number | null;
  summary: string | null;
} {
  const joined = texts.join(' ; ');
  const powerValuesPs: number[] = [];

  const psRegex = /(\d{2,3}(?:\.\d+)?)\s*(?:ps|bhp|hp)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = psRegex.exec(joined)) !== null) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val > 20 && val < 800) powerValuesPs.push(val);
  }

  const kwRegex = /(\d{2,3}(?:\.\d+)?)\s*kw\b/gi;
  while ((m = kwRegex.exec(joined)) !== null) {
    const kw = Number(m[1]);
    if (Number.isFinite(kw) && kw > 15 && kw < 600) {
      powerValuesPs.push(Number((kw * 1.35962).toFixed(1)));
    }
  }

  const torqueValuesNm: number[] = [];
  const nmRegex = /(\d{2,3}(?:\.\d+)?)\s*(?:nm|n·m)\b/gi;
  while ((m = nmRegex.exec(joined)) !== null) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val > 40 && val < 1000) torqueValuesNm.push(val);
  }

  const maxPowerPs = powerValuesPs.length > 0 ? Math.max(...powerValuesPs) : null;
  const maxTorqueNm = torqueValuesNm.length > 0 ? Math.max(...torqueValuesNm) : null;

  if (maxPowerPs == null && maxTorqueNm == null) {
    return { maxPowerPs: null, maxTorqueNm: null, summary: null };
  }

  const parts: string[] = [];
  if (maxPowerPs != null) parts.push(`Up to ${maxPowerPs} PS`);
  if (maxTorqueNm != null) parts.push(`Up to ${maxTorqueNm} Nm`);
  return { maxPowerPs, maxTorqueNm, summary: parts.join(' / ') };
}

export function extractMileageKmpl(texts: string[]): {
  bestKmpl: number | null;
  summary: string | null;
} {
  const joined = texts.join(' ; ');
  const values: { val: number; unit: string }[] = [];
  const regex = /(\d{1,2}(?:\.\d{1,2})?)\s*(km\/l|kmpl|km\/kg)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(joined)) !== null) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val >= 5 && val <= 60) {
      values.push({ val, unit: m[2].toLowerCase() });
    }
  }

  if (values.length === 0) {
    return { bestKmpl: null, summary: null };
  }

  const maxVal = Math.max(...values.map((v) => v.val));
  const unit = values.find((v) => v.val === maxVal)?.unit ?? 'km/l';
  return {
    bestKmpl: maxVal,
    summary: `Up to ${maxVal} ${unit}`,
  };
}

const SAFETY_CHECKLIST: { label: string; pattern: RegExp }[] = [
  { label: 'Airbags', pattern: /\bairbags?\b/i },
  { label: 'ABS', pattern: /\babs\b/i },
  { label: 'ESC / VSM', pattern: /\b(esc|electronic stability|vsm)\b/i },
  { label: 'ADAS', pattern: /\b(adas|smartsense|forward collision|lane keep|blind[- ]spot)\b/i },
  { label: 'Parking Camera / Sensors', pattern: /\b(parking|rear camera|360|surround view|sensors?)\b/i },
  { label: 'TPMS', pattern: /\b(tpms|tyre pressure|tire pressure)\b/i },
  { label: 'ISOFIX', pattern: /\bisofix\b/i },
];

const COMFORT_CHECKLIST: { label: string; pattern: RegExp }[] = [
  { label: 'Sunroof', pattern: /\bsunroof\b/i },
  { label: 'Ventilated Seats', pattern: /\bventilated\b/i },
  { label: 'Automatic Climate Control', pattern: /\b(climate control|datc|auto ac|dual zone)\b/i },
  { label: 'Cruise Control', pattern: /\bcruise control\b/i },
  { label: 'Rear AC Vents', pattern: /\brear ac\b/i },
  { label: 'Power / Electric Seats', pattern: /\b(power seats?|electric seats?|powered driver)\b/i },
  { label: 'Keyless / Push Button', pattern: /\b(keyless|push button|smart key)\b/i },
];

const TECH_CHECKLIST: { label: string; pattern: RegExp }[] = [
  { label: 'Touchscreen Display', pattern: /\b(touchscreen|infotainment|inch|cm|\d+\.\d+"?)\b/i },
  { label: 'Wireless Connectivity', pattern: /\b(wireless|carplay|android auto|wireless charg)\b/i },
  { label: 'Connected Car (Bluelink)', pattern: /\b(bluelink|connected|ota|digital key)\b/i },
  { label: 'Digital Cluster', pattern: /\b(digital cluster|tft|instrument cluster)\b/i },
  { label: '360 Camera', pattern: /\b(360|surround view)\b/i },
  { label: 'Drive Modes', pattern: /\bdrive modes?\b/i },
  { label: 'Premium Audio / Speakers', pattern: /\b(bose|speakers?|audio)\b/i },
];

function evaluateChecklist(
  cats: (ExtractedCategoryResult | undefined)[],
  checklist: { label: string; pattern: RegExp }[],
): {
  foundItems: string[];
  totalItemsCount: number;
  rawPoints: number;
  citedEntries: { sourceIds: string[] }[];
  categoriesUsed: ExtractedCategoryResult[];
} {
  const texts: string[] = [];
  const citedEntries: { sourceIds: string[] }[] = [];
  const categoriesUsed: ExtractedCategoryResult[] = [];
  let totalItemsCount = 0;

  for (const cat of cats) {
    if (!cat) continue;
    categoriesUsed.push(cat);
    const attrs = documentedAttributes(cat);
    const feats = documentedFeatures(cat);
    for (const a of attrs) {
      texts.push(`${a.name} ${a.value}`);
      citedEntries.push(a);
      totalItemsCount += 1;
    }
    for (const f of feats) {
      texts.push(f.name);
      citedEntries.push(f);
      totalItemsCount += 1;
    }
  }

  const joined = texts.join(' \n ');
  const foundItems = checklist.filter((c) => c.pattern.test(joined)).map((c) => c.label);
  const rawPoints = totalItemsCount === 0 ? 0 : foundItems.length * 2 + totalItemsCount;

  return { foundItems, totalItemsCount, rawPoints, citedEntries, categoriesUsed };
}

/**
 * Deterministic multi-criteria scoring engine over extracted brochure evidence.
 */
export function scoreCandidates(
  candidates: LoadedCandidateEvidence[],
  preferences: CustomerPreferences,
): ScoringResult {
  const weights = deriveCriterionWeights(preferences);
  const allCitations: CitationItem[] = [];
  const citationKeyToId = new Map<string, string>();

  const registerCitation = (orig: CitationItem): CitationItem => {
    const key = `${orig.documentId}:${orig.pageStart ?? 0}:${orig.excerpt}`;
    let sid = citationKeyToId.get(key);
    if (!sid) {
      sid = `S${allCitations.length + 1}`;
      citationKeyToId.set(key, sid);
      allCitations.push({ ...orig, sourceId: sid });
    }
    return allCitations.find((c) => c.sourceId === sid)!;
  };

  // Precompute relative maxima across candidates for relative criteria.
  const safetyEvalBySlug = new Map<string, ReturnType<typeof evaluateChecklist>>();
  const comfortEvalBySlug = new Map<string, ReturnType<typeof evaluateChecklist>>();
  const techEvalBySlug = new Map<string, ReturnType<typeof evaluateChecklist>>();
  const perfBySlug = new Map<string, ReturnType<typeof extractPowerTorque>>();
  const mileageBySlug = new Map<string, ReturnType<typeof extractMileageKmpl>>();

  for (const cand of candidates) {
    safetyEvalBySlug.set(cand.slug, evaluateChecklist([cand.categories.safety], SAFETY_CHECKLIST));
    comfortEvalBySlug.set(
      cand.slug,
      evaluateChecklist(
        [cand.categories.comfort, cand.categories.seating],
        COMFORT_CHECKLIST,
      ),
    );
    techEvalBySlug.set(
      cand.slug,
      evaluateChecklist(
        [cand.categories.technology, cand.categories.infotainment],
        TECH_CHECKLIST,
      ),
    );
    perfBySlug.set(
      cand.slug,
      extractPowerTorque(collectCategoryTexts(cand.categories.engine)),
    );
    mileageBySlug.set(
      cand.slug,
      extractMileageKmpl(collectCategoryTexts(cand.categories.fuel_efficiency)),
    );
  }

  const maxSafetyPts = Math.max(0, ...Array.from(safetyEvalBySlug.values()).map((x) => x.rawPoints));
  const maxComfortPts = Math.max(0, ...Array.from(comfortEvalBySlug.values()).map((x) => x.rawPoints));
  const maxTechPts = Math.max(0, ...Array.from(techEvalBySlug.values()).map((x) => x.rawPoints));
  const maxPowerPs = Math.max(
    0,
    ...Array.from(perfBySlug.values()).map((x) => x.maxPowerPs ?? 0),
  );
  const maxTorqueNm = Math.max(
    0,
    ...Array.from(perfBySlug.values()).map((x) => x.maxTorqueNm ?? 0),
  );
  const maxMileageKmpl = Math.max(
    0,
    ...Array.from(mileageBySlug.values()).map((x) => x.bestKmpl ?? 0),
  );

  const scoredCandidates: CandidateScoreResult[] = candidates.map((cand) => {
    const criteria: ScoredCriterion[] = [];
    const mismatchFlags: string[] = [];

    const mergeCitationsForCats = (
      cats: (VehicleCategory | undefined)[],
      entriesList: { sourceIds: string[] }[][],
    ) => {
      const sids: string[] = [];
      const cits: CitationItem[] = [];
      const seen = new Set<string>();
      cats.forEach((catKey, idx) => {
        if (!catKey) return;
        const res = collectCitationsForCategory(
          cand.categories[catKey],
          entriesList[idx] ?? [],
          registerCitation,
        );
        for (const c of res.citations) {
          if (!seen.has(c.sourceId)) {
            seen.add(c.sourceId);
            sids.push(c.sourceId);
            cits.push(c);
          }
        }
      });
      return { sourceIds: sids, citations: cits };
    };

    // 1. seating_fit
    {
      const seatingCat = cand.categories.seating;
      const attrs = documentedAttributes(seatingCat);
      const capacities = extractSeatingCapacities(collectCategoryTexts(seatingCat));
      const citInfo = collectCitationsForCategory(seatingCat, attrs, registerCitation);

      let status: CriterionStatus = 'unknown';
      let score: number | null = null;
      let evidenceValue = NOT_AVAILABLE_LABEL;
      let explanation = 'Seating capacity is not verified in the uploaded brochure chunks.';

      if (capacities.length > 0) {
        const maxCap = Math.max(...capacities);
        evidenceValue = attrs.map((a) => a.value).filter(Boolean).join('; ') || `${capacities.join('/')} seater`;
        if (preferences.familySize > maxCap) {
          status = 'mismatch';
          score = 0;
          explanation = `Family size (${preferences.familySize}) exceeds documented capacity (max ${maxCap} seats).`;
          mismatchFlags.push(
            `${cand.brand} ${cand.model}: seating capacity (${maxCap}) is smaller than family size (${preferences.familySize}).`,
          );
        } else {
          status = 'matched';
          score = 1;
          explanation = `Fits family size of ${preferences.familySize} (documented up to ${maxCap} seats).`;
        }
      }

      criteria.push({
        criterion: 'seating_fit',
        label: CRITERION_LABELS.seating_fit,
        weight: weights.seating_fit,
        status,
        score,
        weightedContribution: score != null ? Number((score * weights.seating_fit).toFixed(3)) : 0,
        evidenceValue,
        explanation,
        ...citInfo,
      });
    }

    // 2. fuel_fit
    {
      const engineCat = cand.categories.engine;
      const transCat = cand.categories.transmission;
      const fuels = normalizeFuelTypes([
        ...collectCategoryTexts(engineCat),
        ...collectCategoryTexts(transCat),
      ]);
      const citInfo = mergeCitationsForCats(
        ['engine', 'transmission'],
        [documentedAttributes(engineCat), documentedAttributes(transCat)],
      );

      let status: CriterionStatus = 'unknown';
      let score: number | null = null;
      let evidenceValue = NOT_AVAILABLE_LABEL;
      let explanation = 'Fuel types were not documented in retrieved engine chunks.';

      if (fuels.size > 0) {
        const fuelList = Array.from(fuels).map((f) => f.toUpperCase());
        evidenceValue = fuelList.join(', ');
        if (preferences.fuelPreference === 'any') {
          status = 'matched';
          score = 1;
          explanation = `Any fuel preference accepted; documented options: ${evidenceValue}.`;
        } else if (fuels.has(preferences.fuelPreference)) {
          status = 'matched';
          score = 1;
          explanation = `Requested ${preferences.fuelPreference} fuel is documented (${evidenceValue}).`;
        } else {
          status = 'mismatch';
          score = 0;
          explanation = `Requested ${preferences.fuelPreference}, but only ${evidenceValue} documented.`;
          mismatchFlags.push(
            `${cand.brand} ${cand.model}: requested ${preferences.fuelPreference} fuel not found (documented: ${evidenceValue}).`,
          );
        }
      }

      criteria.push({
        criterion: 'fuel_fit',
        label: CRITERION_LABELS.fuel_fit,
        weight: weights.fuel_fit,
        status,
        score,
        weightedContribution: score != null ? Number((score * weights.fuel_fit).toFixed(3)) : 0,
        evidenceValue,
        explanation,
        ...citInfo,
      });
    }

    // 3. transmission_fit
    {
      const transCat = cand.categories.transmission;
      const engineCat = cand.categories.engine;
      const norm = normalizeTransmissionTypes([
        ...collectCategoryTexts(transCat),
        ...collectCategoryTexts(engineCat),
      ]);
      const citInfo = mergeCitationsForCats(
        ['transmission', 'engine'],
        [documentedAttributes(transCat), documentedAttributes(engineCat)],
      );

      let status: CriterionStatus = 'unknown';
      let score: number | null = null;
      let evidenceValue = NOT_AVAILABLE_LABEL;
      let explanation = 'Transmission options were not documented in retrieved chunks.';

      if (norm.types.size > 0) {
        evidenceValue = norm.tokens.join(', ');
        if (preferences.transmissionPreference === 'any') {
          status = 'matched';
          score = 1;
          explanation = `Any transmission accepted; documented options: ${evidenceValue}.`;
        } else if (norm.types.has(preferences.transmissionPreference)) {
          status = 'matched';
          score = 1;
          explanation = `Supports ${preferences.transmissionPreference} (${evidenceValue}).`;
        } else {
          status = 'mismatch';
          score = 0;
          explanation = `Requested ${preferences.transmissionPreference}, but only ${evidenceValue} documented.`;
          mismatchFlags.push(
            `${cand.brand} ${cand.model}: ${preferences.transmissionPreference} transmission not found (documented: ${evidenceValue}).`,
          );
        }
      }

      criteria.push({
        criterion: 'transmission_fit',
        label: CRITERION_LABELS.transmission_fit,
        weight: weights.transmission_fit,
        status,
        score,
        weightedContribution:
          score != null ? Number((score * weights.transmission_fit).toFixed(3)) : 0,
        evidenceValue,
        explanation,
        ...citInfo,
      });
    }

    // 4. body_style_fit (structured field from vehicles catalog DB table)
    {
      const normalizedStyle = cand.bodyStyle.toLowerCase();
      const matched =
        preferences.bodyStyle === 'any' || normalizedStyle === preferences.bodyStyle;
      const status: CriterionStatus = matched ? 'matched' : 'mismatch';
      const score = matched ? 1 : 0;
      const explanation =
        preferences.bodyStyle === 'any'
          ? `Catalog body style: ${cand.bodyStyle} (matches "any" preference).`
          : matched
            ? `Matches requested ${preferences.bodyStyle} body style (${cand.bodyStyle}).`
            : `Catalog body style is ${cand.bodyStyle}, while preference is ${preferences.bodyStyle}.`;
      if (!matched) {
        mismatchFlags.push(
          `${cand.brand} ${cand.model}: body style (${cand.bodyStyle}) differs from preferred (${preferences.bodyStyle}).`,
        );
      }
      criteria.push({
        criterion: 'body_style_fit',
        label: CRITERION_LABELS.body_style_fit,
        weight: weights.body_style_fit,
        status,
        score,
        weightedContribution: Number((score * weights.body_style_fit).toFixed(3)),
        evidenceValue: cand.bodyStyle,
        explanation,
        sourceIds: [],
        citations: [],
      });
    }

    // 5. safety (relative across candidates)
    {
      const evalRes = safetyEvalBySlug.get(cand.slug)!;
      const citInfo = collectCitationsForCategory(
        cand.categories.safety,
        evalRes.citedEntries,
        registerCitation,
      );
      if (evalRes.totalItemsCount === 0 || maxSafetyPts === 0) {
        criteria.push({
          criterion: 'safety',
          label: CRITERION_LABELS.safety,
          weight: weights.safety,
          status: 'unknown',
          score: null,
          weightedContribution: 0,
          evidenceValue: NOT_AVAILABLE_LABEL,
          explanation: 'Safety features were not documented in retrieved chunks.',
          ...citInfo,
        });
      } else {
        const score = Number((evalRes.rawPoints / maxSafetyPts).toFixed(4));
        const status: CriterionStatus = score >= 0.75 ? 'matched' : 'partial';
        const itemsText =
          evalRes.foundItems.length > 0 ? evalRes.foundItems.join(', ') : 'General safety specs';
        const evidenceValue = `${evalRes.foundItems.length}/${SAFETY_CHECKLIST.length} key items (${itemsText}); ${evalRes.totalItemsCount} documented entries`;
        criteria.push({
          criterion: 'safety',
          label: CRITERION_LABELS.safety,
          weight: weights.safety,
          status,
          score,
          weightedContribution: Number((score * weights.safety).toFixed(3)),
          evidenceValue,
          explanation: `Relative safety score ${(score * 100).toFixed(0)}% based on documented items: ${itemsText}.`,
          ...citInfo,
        });
      }
    }

    // 6. comfort (relative across candidates)
    {
      const evalRes = comfortEvalBySlug.get(cand.slug)!;
      const citInfo = mergeCitationsForCats(
        ['comfort', 'seating'],
        [
          [...documentedAttributes(cand.categories.comfort), ...documentedFeatures(cand.categories.comfort)],
          [...documentedAttributes(cand.categories.seating), ...documentedFeatures(cand.categories.seating)],
        ],
      );
      if (evalRes.totalItemsCount === 0 || maxComfortPts === 0) {
        criteria.push({
          criterion: 'comfort',
          label: CRITERION_LABELS.comfort,
          weight: weights.comfort,
          status: 'unknown',
          score: null,
          weightedContribution: 0,
          evidenceValue: NOT_AVAILABLE_LABEL,
          explanation: 'Comfort features were not documented in retrieved chunks.',
          ...citInfo,
        });
      } else {
        const score = Number((evalRes.rawPoints / maxComfortPts).toFixed(4));
        const status: CriterionStatus = score >= 0.75 ? 'matched' : 'partial';
        const itemsText =
          evalRes.foundItems.length > 0 ? evalRes.foundItems.join(', ') : `${evalRes.totalItemsCount} documented entries`;
        criteria.push({
          criterion: 'comfort',
          label: CRITERION_LABELS.comfort,
          weight: weights.comfort,
          status,
          score,
          weightedContribution: Number((score * weights.comfort).toFixed(3)),
          evidenceValue: `${itemsText} (${evalRes.totalItemsCount} entries)`,
          explanation: `Relative comfort score ${(score * 100).toFixed(0)}% from documented features: ${itemsText}.`,
          ...citInfo,
        });
      }
    }

    // 7. technology (relative across candidates)
    {
      const evalRes = techEvalBySlug.get(cand.slug)!;
      const citInfo = mergeCitationsForCats(
        ['technology', 'infotainment'],
        [
          [...documentedAttributes(cand.categories.technology), ...documentedFeatures(cand.categories.technology)],
          [...documentedAttributes(cand.categories.infotainment), ...documentedFeatures(cand.categories.infotainment)],
        ],
      );
      if (evalRes.totalItemsCount === 0 || maxTechPts === 0) {
        criteria.push({
          criterion: 'technology',
          label: CRITERION_LABELS.technology,
          weight: weights.technology,
          status: 'unknown',
          score: null,
          weightedContribution: 0,
          evidenceValue: NOT_AVAILABLE_LABEL,
          explanation: 'Technology & infotainment features were not documented in retrieved chunks.',
          ...citInfo,
        });
      } else {
        const score = Number((evalRes.rawPoints / maxTechPts).toFixed(4));
        const status: CriterionStatus = score >= 0.75 ? 'matched' : 'partial';
        const itemsText =
          evalRes.foundItems.length > 0 ? evalRes.foundItems.join(', ') : `${evalRes.totalItemsCount} documented entries`;
        criteria.push({
          criterion: 'technology',
          label: CRITERION_LABELS.technology,
          weight: weights.technology,
          status,
          score,
          weightedContribution: Number((score * weights.technology).toFixed(3)),
          evidenceValue: `${itemsText} (${evalRes.totalItemsCount} entries)`,
          explanation: `Relative technology score ${(score * 100).toFixed(0)}% from documented features: ${itemsText}.`,
          ...citInfo,
        });
      }
    }

    // 8. performance (relative max power / torque)
    {
      const perf = perfBySlug.get(cand.slug)!;
      const engineCat = cand.categories.engine;
      const citInfo = collectCitationsForCategory(
        engineCat,
        documentedAttributes(engineCat),
        registerCitation,
      );
      if (!perf.summary || (maxPowerPs === 0 && maxTorqueNm === 0)) {
        criteria.push({
          criterion: 'performance',
          label: CRITERION_LABELS.performance,
          weight: weights.performance,
          status: 'unknown',
          score: null,
          weightedContribution: 0,
          evidenceValue: NOT_AVAILABLE_LABEL,
          explanation: 'Max power and max torque numbers were not documented in retrieved chunks.',
          ...citInfo,
        });
      } else {
        const pRatio = maxPowerPs > 0 && perf.maxPowerPs != null ? perf.maxPowerPs / maxPowerPs : null;
        const tRatio = maxTorqueNm > 0 && perf.maxTorqueNm != null ? perf.maxTorqueNm / maxTorqueNm : null;
        const rawScore =
          pRatio != null && tRatio != null
            ? 0.6 * pRatio + 0.4 * tRatio
            : (pRatio ?? tRatio ?? 0);
        const score = Number(rawScore.toFixed(4));
        const status: CriterionStatus = score >= 0.75 ? 'matched' : 'partial';
        criteria.push({
          criterion: 'performance',
          label: CRITERION_LABELS.performance,
          weight: weights.performance,
          status,
          score,
          weightedContribution: Number((score * weights.performance).toFixed(3)),
          evidenceValue: perf.summary,
          explanation: `Relative performance score ${(score * 100).toFixed(0)}% (${perf.summary}).`,
          ...citInfo,
        });
      }
    }

    // 9. mileage (strictly documented numeric efficiency; never estimated)
    {
      const mil = mileageBySlug.get(cand.slug)!;
      const fuelCat = cand.categories.fuel_efficiency;
      const citInfo = collectCitationsForCategory(
        fuelCat,
        documentedAttributes(fuelCat),
        registerCitation,
      );
      if (!mil.summary || mil.bestKmpl == null || maxMileageKmpl === 0) {
        criteria.push({
          criterion: 'mileage',
          label: CRITERION_LABELS.mileage,
          weight: weights.mileage,
          status: 'unknown',
          score: null,
          weightedContribution: 0,
          evidenceValue: NOT_AVAILABLE_LABEL,
          explanation: 'Fuel efficiency figure is not documented in uploaded brochures (never estimated).',
          ...citInfo,
        });
      } else {
        const score = Number((mil.bestKmpl / maxMileageKmpl).toFixed(4));
        const status: CriterionStatus = score >= 0.8 ? 'matched' : 'partial';
        criteria.push({
          criterion: 'mileage',
          label: CRITERION_LABELS.mileage,
          weight: weights.mileage,
          status,
          score,
          weightedContribution: Number((score * weights.mileage).toFixed(3)),
          evidenceValue: mil.summary,
          explanation: `Documented fuel efficiency: ${mil.summary} (relative ${(score * 100).toFixed(0)}%).`,
          ...citInfo,
        });
      }
    }

    // 10. budget (strictly from uploaded price documents; never invented)
    {
      if (preferences.budgetMaxLakh != null) {
        const pe = cand.priceEvidence;
        if (!pe) {
          criteria.push({
            criterion: 'budget',
            label: CRITERION_LABELS.budget,
            weight: weights.budget,
            status: 'unknown',
            score: null,
            weightedContribution: 0,
            evidenceValue: 'Price not verified in uploaded documents',
            explanation: MISSING_PRICE_MESSAGE,
            sourceIds: [],
            citations: [],
          });
        } else {
          const cit = registerCitation(pe.citation);
          const budget = preferences.budgetMaxLakh;
          let status: CriterionStatus;
          let score: number;
          let explanation: string;
          if (pe.maxLakh <= budget) {
            status = 'matched';
            score = 1;
            explanation = `Documented price (${pe.rawText}) fits within budget of ₹${budget} Lakh.`;
          } else if (pe.minLakh <= budget) {
            status = 'partial';
            score = 0.65;
            explanation = `Starting price (₹${pe.minLakh}L) fits within ₹${budget} Lakh, while higher trims exceed it (${pe.rawText}).`;
          } else {
            status = 'mismatch';
            score = 0;
            explanation = `Documented starting price (₹${pe.minLakh}L) exceeds budget of ₹${budget} Lakh (${pe.rawText}).`;
            mismatchFlags.push(
              `${cand.brand} ${cand.model}: documented price (${pe.rawText}) exceeds ₹${budget} Lakh budget.`,
            );
          }
          criteria.push({
            criterion: 'budget',
            label: CRITERION_LABELS.budget,
            weight: weights.budget,
            status,
            score,
            weightedContribution: Number((score * weights.budget).toFixed(3)),
            evidenceValue: pe.rawText,
            explanation,
            sourceIds: [cit.sourceId],
            citations: [cit],
          });
        }
      }
    }

    // Compute knownWeight, totalWeight, matchPercent, evidenceCoveragePercent.
    let knownWeight = 0;
    let totalWeight = 0;
    let weightedSum = 0;
    for (const c of criteria) {
      if (c.weight <= 0) continue;
      totalWeight += c.weight;
      if (c.status !== 'unknown' && c.score != null) {
        knownWeight += c.weight;
        weightedSum += c.score * c.weight;
      }
    }

    const matchPercent =
      knownWeight > 0 ? Number(((weightedSum / knownWeight) * 100).toFixed(1)) : 0;
    const evidenceCoveragePercent =
      totalWeight > 0 ? Number(((knownWeight / totalWeight) * 100).toFixed(1)) : 0;
    const hasSeatingMismatch = criteria.some(
      (c) => c.criterion === 'seating_fit' && c.status === 'mismatch',
    );

    return {
      slug: cand.slug,
      brand: cand.brand,
      model: cand.model,
      bodyStyle: cand.bodyStyle,
      rank: 0,
      matchPercent,
      evidenceCoveragePercent,
      knownWeight: Number(knownWeight.toFixed(2)),
      totalWeight: Number(totalWeight.toFixed(2)),
      hasSeatingMismatch,
      mismatchFlags,
      criteria,
    };
  });

  // Sort deterministically: valid seating capacity first, then higher matchPercent, then coverage, then slug.
  scoredCandidates.sort((a, b) => {
    if (a.hasSeatingMismatch !== b.hasSeatingMismatch) {
      return a.hasSeatingMismatch ? 1 : -1;
    }
    if (b.matchPercent !== a.matchPercent) {
      return b.matchPercent - a.matchPercent;
    }
    if (b.evidenceCoveragePercent !== a.evidenceCoveragePercent) {
      return b.evidenceCoveragePercent - a.evidenceCoveragePercent;
    }
    return a.slug.localeCompare(b.slug);
  });

  const ranking = scoredCandidates.map((c, idx) => ({ ...c, rank: idx + 1 }));
  const top = ranking[0] ?? null;
  const second = ranking[1] ?? null;

  const closeCall =
    top != null &&
    second != null &&
    top.hasSeatingMismatch === second.hasSeatingMismatch &&
    Math.abs(top.matchPercent - second.matchPercent) < 5;

  const closeCallReason = closeCall
    ? `Close call: ${top.brand} ${top.model} (${top.matchPercent}%) and ${second.brand} ${second.model} (${second.matchPercent}%) are within 5 points.`
    : null;

  const lowConfidence =
    ranking.length === 0 || ranking.every((c) => c.evidenceCoveragePercent < 40);

  const lowConfidenceReason = lowConfidence
    ? 'Low confidence: uploaded brochure evidence covers under 40% of preference criteria across all candidates.'
    : null;

  return {
    weights,
    ranking,
    recommendedSlug: top?.slug ?? null,
    alternativeSlug: second?.slug ?? null,
    closeCall,
    closeCallReason,
    lowConfidence,
    lowConfidenceReason,
    allCitations,
  };
}
