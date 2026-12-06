export type PageText = {
  pageNumber: number;
  text: string;
};

export type DetectedMetadata = {
  model_name: { value: string; pages: number[]; confidence: number } | null;
  model_year: { value: number; pages: number[]; confidence: number } | null;
  fuel_types: { value: string; pages: number[]; count: number }[];
  transmissions: { value: string; pages: number[]; count: number }[];
  variants: { value: string; pages: number[]; count: number }[];
};

const MODEL_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: 'Alcazar', pattern: /\balcazar\b/gi },
  { name: 'Creta', pattern: /\bcreta\b/gi },
  { name: 'i20', pattern: /\bi20\b/gi },
  { name: 'Aura', pattern: /\baura\b/gi },
];

const FUEL_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: 'petrol', pattern: /\bpetrol\b/gi },
  { label: 'diesel', pattern: /\bdiesel\b/gi },
  { label: 'CNG', pattern: /\bcng\b/gi },
  { label: 'turbo petrol', pattern: /\bturbo\s*petrol\b/gi },
  { label: 'electric', pattern: /\b(?:electric|ev)\b/gi },
  { label: 'hybrid', pattern: /\bhybrid\b/gi },
];

const TRANSMISSION_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: 'manual', pattern: /\b(?:manual|mt)\b/gi },
  { label: 'automatic', pattern: /\b(?:automatic|at)\b/gi },
  { label: 'DCT', pattern: /\bdct\b/gi },
  { label: 'iMT', pattern: /\bimt\b/gi },
  { label: 'CVT', pattern: /\bcvt\b/gi },
  { label: 'IVT', pattern: /\bivt\b/gi },
];

const VARIANT_PATTERN =
  /\b(?:variant|trim|grade)\s*[:-]?\s*([A-Za-z0-9][A-Za-z0-9 +/-]{1,30})/gi;
const STANDALONE_VARIANT =
  /\b(SX(?:\(O\))?|EX|S|E|Base|Plus|Max|Knight|N Line|Sportz|Asta|Magna|Era|Corporate)\b/gi;

const YEAR_PATTERN = /\b(20(?:1[5-9]|2[0-9]|3[0-5]))\b/g;

function collectMatches(
  pages: PageText[],
  pattern: RegExp,
  normalize: (m: string) => string = (m) => m,
): Map<string, { pages: Set<number>; count: number }> {
  const map = new Map<string, { pages: Set<number>; count: number }>();

  for (const page of pages) {
    const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
    let match: RegExpExecArray | null;
    while ((match = re.exec(page.text)) !== null) {
      const raw = match[1] ?? match[0];
      const value = normalize(raw.trim());
      if (!value) continue;
      const entry = map.get(value) ?? { pages: new Set<number>(), count: 0 };
      entry.count += 1;
      entry.pages.add(page.pageNumber);
      map.set(value, entry);
    }
  }

  return map;
}

function topEntry(
  map: Map<string, { pages: Set<number>; count: number }>,
): { value: string; pages: number[]; confidence: number } | null {
  let best: { value: string; pages: Set<number>; count: number } | null = null;
  let total = 0;
  for (const [value, entry] of map) {
    total += entry.count;
    if (!best || entry.count > best.count) {
      best = { value, pages: entry.pages, count: entry.count };
    }
  }
  if (!best) return null;
  return {
    value: best.value,
    pages: [...best.pages].sort((a, b) => a - b),
    confidence: total > 0 ? best.count / total : 0,
  };
}

/**
 * Heuristic metadata suggestions from brochure text.
 * Suggestions only — never overwrite user-provided document fields.
 */
export function detectMetadata(pages: PageText[]): DetectedMetadata {
  const modelCounts = new Map<string, { pages: Set<number>; count: number }>();
  for (const { name, pattern } of MODEL_PATTERNS) {
    const found = collectMatches(pages, pattern, () => name);
    for (const [, entry] of found) {
      const existing = modelCounts.get(name) ?? { pages: new Set(), count: 0 };
      existing.count += entry.count;
      for (const p of entry.pages) existing.pages.add(p);
      modelCounts.set(name, existing);
    }
  }

  const yearMap = collectMatches(pages, YEAR_PATTERN);
  const fuelEntries: DetectedMetadata['fuel_types'] = [];
  for (const { label, pattern } of FUEL_PATTERNS) {
    const found = collectMatches(pages, pattern, () => label);
    const entry = found.get(label);
    if (entry) {
      fuelEntries.push({
        value: label,
        pages: [...entry.pages].sort((a, b) => a - b),
        count: entry.count,
      });
    }
  }

  const transmissionEntries: DetectedMetadata['transmissions'] = [];
  for (const { label, pattern } of TRANSMISSION_PATTERNS) {
    const found = collectMatches(pages, pattern, () => label);
    const entry = found.get(label);
    if (entry) {
      transmissionEntries.push({
        value: label,
        pages: [...entry.pages].sort((a, b) => a - b),
        count: entry.count,
      });
    }
  }

  const variantMap = new Map<string, { pages: Set<number>; count: number }>();
  for (const page of pages) {
    for (const pattern of [VARIANT_PATTERN, STANDALONE_VARIANT]) {
      const re = new RegExp(pattern.source, 'gi');
      let match: RegExpExecArray | null;
      while ((match = re.exec(page.text)) !== null) {
        const value = (match[1] ?? match[0]).trim();
        if (value.length < 1 || value.length > 40) continue;
        const key = value.replace(/\s+/g, ' ');
        const entry = variantMap.get(key) ?? { pages: new Set(), count: 0 };
        entry.count += 1;
        entry.pages.add(page.pageNumber);
        variantMap.set(key, entry);
      }
    }
  }

  const modelTop = topEntry(modelCounts);
  const yearTop = topEntry(yearMap);

  return {
    model_name: modelTop,
    model_year: yearTop
      ? {
          value: Number(yearTop.value),
          pages: yearTop.pages,
          confidence: yearTop.confidence,
        }
      : null,
    fuel_types: fuelEntries.sort((a, b) => b.count - a.count),
    transmissions: transmissionEntries.sort((a, b) => b.count - a.count),
    variants: [...variantMap.entries()]
      .map(([value, entry]) => ({
        value,
        pages: [...entry.pages].sort((a, b) => a - b),
        count: entry.count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
  };
}
