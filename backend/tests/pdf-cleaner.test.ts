import { describe, expect, it } from 'vitest';
import { cleanPages } from '../src/services/pdf/cleaner.js';

describe('pdf cleaner', () => {
  it('fixes hyphenated line breaks and preserves tabs', () => {
    const [page] = cleanPages([
      {
        pageNumber: 1,
        text: 'Turbo-\ncharged engine\t150 PS\nKeep\tcolumns',
      },
    ]);

    expect(page.rawText).toContain('Turbo-\ncharged');
    expect(page.cleanedText).toContain('Turbocharged engine');
    expect(page.cleanedText).toContain('\t');
    expect(page.cleanedText).toMatch(/Keep\tcolumns/);
  });

  it('removes header/footer lines that repeat on more than 60% of pages', () => {
    const pages = [1, 2, 3, 4, 5].map((pageNumber) => ({
      pageNumber,
      text: `Hyundai DriveWise Brochure\nUnique content page ${pageNumber}\n3`,
    }));

    const cleaned = cleanPages(pages);
    for (const page of cleaned) {
      expect(page.cleanedText).not.toContain('Hyundai DriveWise Brochure');
      expect(page.cleanedText).not.toMatch(/^3$/m);
      expect(page.cleanedText).toContain(`Unique content page ${page.pageNumber}`);
    }
  });

  it('keeps raw vs cleaned distinction', () => {
    const [page] = cleanPages([{ pageNumber: 1, text: 'A-\nB\u0000C' }]);
    expect(page.rawText).toBe('A-\nB\u0000C');
    expect(page.cleanedText).toBe('ABC');
  });

  it('preserves normal hyphenated terms and tab-separated specs on single-page docs', () => {
    const [page] = cleanPages([
      {
        pageNumber: 1,
        text: [
          '6-speed manual and all-wheel drive with plug-in option',
          'Ex-showroom price\t11.00 Lakh',
          'Turbo-\ncharged petrol\t160 PS',
        ].join('\n'),
      },
    ]);

    expect(page.cleanedText).toContain('6-speed manual');
    expect(page.cleanedText).toContain('all-wheel drive');
    expect(page.cleanedText).toContain('plug-in option');
    expect(page.cleanedText).toContain('Ex-showroom price\t11.00 Lakh');
    expect(page.cleanedText).toContain('Turbocharged petrol\t160 PS');
  });
});
