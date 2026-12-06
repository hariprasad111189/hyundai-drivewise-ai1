import { describe, expect, it } from 'vitest';
import { detectMetadata } from '../src/services/pdf/metadata-detector.js';

describe('metadata detector', () => {
  it('detects model, year, fuel, transmission, and variant candidates', () => {
    const result = detectMetadata([
      {
        pageNumber: 1,
        text: 'Hyundai Creta 2024 brochure. Petrol and diesel. IVT automatic. Variant: SX(O)',
      },
      {
        pageNumber: 2,
        text: 'Creta SX trim with turbo petrol. DCT available. Creta again.',
      },
    ]);

    expect(result.model_name?.value).toBe('Creta');
    expect(result.model_year?.value).toBe(2024);
    expect(result.fuel_types.some((f) => f.value === 'petrol')).toBe(true);
    expect(result.transmissions.some((t) => t.value === 'IVT' || t.value === 'DCT')).toBe(true);
    expect(result.variants.length).toBeGreaterThan(0);
  });
});
