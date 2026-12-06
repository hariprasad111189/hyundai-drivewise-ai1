import { describe, expect, it } from 'vitest';
import { chunkPages } from '../src/services/pdf/chunker.js';

const context = {
  displayName: 'Creta Brochure',
  vehicleModel: 'creta',
  modelYear: 2024,
  category: 'brochure',
};

describe('pdf chunker', () => {
  it('never crosses page boundaries', () => {
    const chunks = chunkPages(
      [
        { pageNumber: 1, text: 'Alpha block one.\n\nAlpha block two.', isEmpty: false },
        { pageNumber: 2, text: 'Beta only page.', isEmpty: false },
      ],
      context,
      { chunkSize: 1200, chunkOverlap: 150 },
    );

    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks) {
      expect(chunk.pageStart).toBe(chunk.pageEnd);
      expect(chunk.content).toContain(`page ${chunk.pageStart}`);
    }
  });

  it('keeps table-like blocks intact', () => {
    const table = [
      'Variant\tPetrol\tDiesel',
      'EX\t12.5\t13.1',
      'SX\t14.2\t15.0',
      'SX(O)\t16.1\t17.0',
    ].join('\n');

    const chunks = chunkPages(
      [{ pageNumber: 1, text: table, isEmpty: false }],
      context,
      { chunkSize: 80, chunkOverlap: 10 },
    );

    expect(chunks.length).toBeGreaterThanOrEqual(1);
    expect(chunks.some((chunk) => chunk.content.includes('Variant\tPetrol\tDiesel'))).toBe(true);
    expect(chunks.every((chunk) => chunk.pageStart === 1)).toBe(true);
  });

  it('applies header prefix and respects size with overlap packing', () => {
    const long =
      'Sentence one is here. Sentence two follows closely. Sentence three continues the story. '.repeat(
        8,
      );
    const chunks = chunkPages(
      [{ pageNumber: 3, text: long, isEmpty: false }],
      context,
      { chunkSize: 200, chunkOverlap: 40 },
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]?.content.startsWith('[Creta Brochure | creta 2024 | brochure | page 3]')).toBe(
      true,
    );
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(280);
    }
  });

  it('skips empty pages', () => {
    const chunks = chunkPages(
      [
        { pageNumber: 1, text: '   ', isEmpty: true },
        { pageNumber: 2, text: 'Real content.', isEmpty: false },
      ],
      context,
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.pageStart).toBe(2);
  });
});
