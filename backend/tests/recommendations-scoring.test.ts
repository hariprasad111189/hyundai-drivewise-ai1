import { describe, expect, it } from 'vitest';
import type { LoadedCandidateEvidence } from '../src/services/recommendations/evidence-loader.js';
import {
  deriveCriterionWeights,
  type CustomerPreferences,
} from '../src/services/recommendations/preferences.js';
import {
  MISSING_PRICE_MESSAGE,
  extractSeatingCapacities,
  normalizeFuelTypes,
  normalizeTransmissionTypes,
  scoreCandidates,
} from '../src/services/recommendations/scoring.service.js';
import type { CitationItem, KnownVehicleModel } from '../src/services/rag/types.js';
import type { VehicleCategory } from '../src/services/vehicles/attribute-schema.js';
import type { ExtractedCategoryResult } from '../src/services/vehicles/extractor.service.js';

function makeCit(docId: string, page = 2): CitationItem {
  return {
    sourceId: 'S1',
    documentId: docId,
    documentName: `${docId}.pdf`,
    vehicleModel: docId,
    modelYear: 2025,
    pageStart: page,
    pageEnd: page,
    similarity: 0.9,
    excerpt: 'Brochure excerpt',
  };
}

function makeCat(
  slug: string,
  category: VehicleCategory,
  attributes: { name: string; value: string | null; unit?: string | null; variantScope?: string | null }[],
  features: { name: string; variantScope?: string | null }[] = [],
): ExtractedCategoryResult {
  const cit = makeCit(`doc-${slug}`);
  return {
    slug,
    category,
    categoryLabel: category,
    status: 'documented',
    attributes: attributes.map((a) => ({
      name: a.name,
      value: a.value,
      unit: a.unit ?? null,
      variantScope: a.variantScope ?? null,
      sourceIds: a.value ? ['S1'] : [],
    })),
    features: features.map((f) => ({
      name: f.name,
      normalizedKey: f.name.toLowerCase(),
      variantScope: f.variantScope ?? null,
      sourceIds: ['S1'],
    })),
    missing: [],
    citations: [cit],
    cached: true,
    sourceHash: 'hash-1',
    modelUsed: 'gemini-2.5-flash',
  };
}

function makeCandidate(
  slug: KnownVehicleModel,
  model: string,
  bodyStyle: string,
  categories: Partial<Record<VehicleCategory, ExtractedCategoryResult>>,
  priceEvidence: LoadedCandidateEvidence['priceEvidence'] = null,
): LoadedCandidateEvidence {
  return {
    slug,
    brand: 'Hyundai',
    model,
    bodyStyle,
    status: 'indexed',
    documents: [],
    categories,
    priceEvidence,
    partialErrors: [],
  };
}

const basePrefs: CustomerPreferences = {
  familySize: 4,
  bodyStyle: 'any',
  usage: 'mixed',
  fuelPreference: 'any',
  transmissionPreference: 'any',
  priorities: ['safety', 'comfort', 'technology'],
};

describe('recommendations preferences weights & normalizers', () => {
  it('derives criterion weights strictly from priority rank (1st=3, 2nd=2, 3rd=1, others=0.5)', () => {
    const weights = deriveCriterionWeights({
      ...basePrefs,
      budgetMaxLakh: 12,
      fuelPreference: 'petrol',
      transmissionPreference: 'automatic',
      bodyStyle: 'suv',
      priorities: ['mileage', 'safety', 'performance'],
    });

    expect(weights.mileage).toBe(3);
    expect(weights.safety).toBe(2);
    expect(weights.performance).toBe(1);
    expect(weights.comfort).toBe(0.5);
    expect(weights.technology).toBe(0.5);
    expect(weights.seating_fit).toBe(3);
    expect(weights.fuel_fit).toBe(2);
    expect(weights.transmission_fit).toBe(2);
    expect(weights.body_style_fit).toBe(2);
    expect(weights.budget).toBe(2.5);
  });

  it('normalizes iMT/DCT/CVT/IVT/AT as automatic and MT as manual without false positive on "at"', () => {
    expect(Array.from(normalizeTransmissionTypes(['6-speed iMT and 7DCT']).types)).toEqual(['automatic']);
    expect(Array.from(normalizeTransmissionTypes(['IVT automatic and CVT']).types)).toEqual(['automatic']);
    expect(Array.from(normalizeTransmissionTypes(['6-speed AT']).types)).toEqual(['automatic']);
    expect(Array.from(normalizeTransmissionTypes(['5-speed MT manual']).types)).toEqual(['manual']);
    // Must not mistake the English preposition "at" for "AT"
    expect(Array.from(normalizeTransmissionTypes(['Available at dealerships across India']).types)).toEqual([]);
  });

  it('normalizes fuel types and seating capacities accurately', () => {
    expect(Array.from(normalizeFuelTypes(['1.2 Kappa Petrol & Hy-CNG Duo'])).sort()).toEqual([
      'cng',
      'petrol',
    ]);
    expect(Array.from(normalizeFuelTypes(['1.5 CRDi Diesel'])).sort()).toEqual(['diesel']);
    expect(extractSeatingCapacities(['Available in 6/7 seater configurations'])).toEqual([6, 7]);
    expect(extractSeatingCapacities(['5 seater hatchback'])).toEqual([5]);
  });
});

describe('deterministic scoring engine', () => {
  it('flags seating mismatch and ranks insufficient-seat models lower than fitting model', () => {
    const alcazar = makeCandidate('alcazar', 'Alcazar', 'SUV', {
      seating: makeCat('alcazar', 'seating', [{ name: 'Seating capacity', value: '6/7 seater' }]),
      safety: makeCat('alcazar', 'safety', [{ name: 'Airbags', value: '6 airbags' }]),
    });
    const creta = makeCandidate('creta', 'Creta', 'SUV', {
      seating: makeCat('creta', 'seating', [{ name: 'Seating capacity', value: '5 seater' }]),
      safety: makeCat('creta', 'safety', [
        { name: 'Airbags', value: '6 airbags' },
        { name: 'ABS', value: 'Standard' },
        { name: 'ESC', value: 'Standard' },
        { name: 'ADAS', value: 'SmartSense Level 2' },
      ]),
      comfort: makeCat('creta', 'comfort', [{ name: 'Sunroof', value: 'Panoramic' }], [{ name: 'Ventilated seats' }]),
    });

    const result = scoreCandidates([creta, alcazar], {
      ...basePrefs,
      familySize: 7,
    });

    expect(result.ranking[0].slug).toBe('alcazar');
    expect(result.ranking[0].hasSeatingMismatch).toBe(false);
    expect(result.ranking[1].slug).toBe('creta');
    expect(result.ranking[1].hasSeatingMismatch).toBe(true);
    expect(result.ranking[1].mismatchFlags.length).toBeGreaterThan(0);
    expect(
      result.ranking[1].criteria.find((c) => c.criterion === 'seating_fit')?.status,
    ).toBe('mismatch');
  });

  it('excludes unknown criteria from denominator, reduces evidenceCoveragePercent, and never invents budget price', () => {
    const i20 = makeCandidate('i20', 'i20', 'Hatchback', {
      seating: makeCat('i20', 'seating', [{ name: 'Seating capacity', value: '5 seater' }]),
      engine: makeCat('i20', 'engine', [{ name: 'Fuel type', value: 'Petrol' }]),
      // transmission, safety, comfort, technology, fuel_efficiency all missing
    });
    const aura = makeCandidate('aura', 'Aura', 'Sedan', {
      seating: makeCat('aura', 'seating', [{ name: 'Seating capacity', value: '5 seater' }]),
      engine: makeCat('aura', 'engine', [{ name: 'Fuel type', value: 'Petrol, CNG' }]),
    });

    const result = scoreCandidates([i20, aura], {
      ...basePrefs,
      budgetMaxLakh: 10,
      fuelPreference: 'petrol',
      priorities: ['safety', 'mileage', 'comfort'],
    });

    const first = result.ranking[0];
    const budgetCrit = first.criteria.find((c) => c.criterion === 'budget');
    const mileageCrit = first.criteria.find((c) => c.criterion === 'mileage');

    expect(budgetCrit?.status).toBe('unknown');
    expect(budgetCrit?.score).toBeNull();
    expect(budgetCrit?.explanation).toBe(MISSING_PRICE_MESSAGE);
    expect(budgetCrit?.evidenceValue).not.toMatch(/\d/); // no invented price

    expect(mileageCrit?.status).toBe('unknown');
    expect(mileageCrit?.score).toBeNull();

    // Unknown criteria excluded from numerator & denominator: seating_fit(1), fuel_fit(1), body_style_fit(1) => 100% of known!
    expect(first.matchPercent).toBe(100);
    expect(first.evidenceCoveragePercent).toBeLessThan(60);
    expect(first.knownWeight).toBeLessThan(first.totalWeight);
  });

  it('computes relative safety scoring showing exact items found per vehicle', () => {
    const strong = makeCandidate('creta', 'Creta', 'SUV', {
      seating: makeCat('creta', 'seating', [{ name: 'Seating capacity', value: '5 seater' }]),
      safety: makeCat(
        'creta',
        'safety',
        [
          { name: 'Airbags', value: '6 airbags' },
          { name: 'ABS', value: 'Standard' },
          { name: 'ESC', value: 'Standard' },
          { name: 'ADAS', value: 'Level 2' },
          { name: 'TPMS', value: 'Highline' },
        ],
        [{ name: 'ISOFIX child seat anchors' }, { name: '360 parking camera' }],
      ),
    });

    const basic = makeCandidate('aura', 'Aura', 'Sedan', {
      seating: makeCat('aura', 'seating', [{ name: 'Seating capacity', value: '5 seater' }]),
      safety: makeCat('aura', 'safety', [
        { name: 'Airbags', value: '6 airbags' },
        { name: 'ABS', value: 'Standard' },
      ]),
    });

    const res = scoreCandidates([basic, strong], basePrefs);
    const cretaSafety = res.ranking.find((r) => r.slug === 'creta')?.criteria.find((c) => c.criterion === 'safety');
    const auraSafety = res.ranking.find((r) => r.slug === 'aura')?.criteria.find((c) => c.criterion === 'safety');

    expect(cretaSafety?.score).toBe(1);
    expect(cretaSafety?.evidenceValue).toContain('Airbags');
    expect(cretaSafety?.evidenceValue).toContain('ADAS');
    expect(auraSafety?.score).toBeGreaterThan(0);
    expect(auraSafety?.score).toBeLessThan(1);
    expect(auraSafety?.evidenceValue).toContain('Airbags, ABS');
  });

  it('labels close calls (< 5 points) and low confidence (< 40% coverage across all candidates)', () => {
    const candA = makeCandidate('i20', 'i20', 'Hatchback', {
      seating: makeCat('i20', 'seating', [{ name: 'Seating capacity', value: '5 seater' }]),
    });
    const candB = makeCandidate('aura', 'Aura', 'Sedan', {
      seating: makeCat('aura', 'seating', [{ name: 'Seating capacity', value: '5 seater' }]),
    });

    const res = scoreCandidates([candA, candB], {
      ...basePrefs,
      budgetMaxLakh: 9,
      fuelPreference: 'petrol',
      transmissionPreference: 'automatic',
      priorities: ['safety', 'comfort', 'mileage'],
    });

    expect(res.closeCall).toBe(true);
    expect(res.closeCallReason).toMatch(/close call/i);
    expect(res.lowConfidence).toBe(true);
    expect(res.lowConfidenceReason).toMatch(/low confidence/i);
  });

  it('is 100% deterministic for identical inputs', () => {
    const a = makeCandidate('i20', 'i20', 'Hatchback', {
      seating: makeCat('i20', 'seating', [{ name: 'Seating capacity', value: '5 seater' }]),
      engine: makeCat('i20', 'engine', [{ name: 'Fuel type', value: 'Petrol' }, { name: 'Max power', value: '88 PS' }]),
    });
    const b = makeCandidate('aura', 'Aura', 'Sedan', {
      seating: makeCat('aura', 'seating', [{ name: 'Seating capacity', value: '5 seater' }]),
      engine: makeCat('aura', 'engine', [{ name: 'Fuel type', value: 'Petrol, CNG' }, { name: 'Max power', value: '83 PS' }]),
    });

    const run1 = scoreCandidates([a, b], basePrefs);
    const run2 = scoreCandidates([a, b], basePrefs);
    expect(run1).toEqual(run2);
  });
});
