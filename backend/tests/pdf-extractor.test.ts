import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { detectEmptyPage, extractPdfPages } from '../src/services/pdf/extractor.js';
import { PdfProcessingError } from '../src/services/pdf/errors.js';

async function buildFixturePdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  const page1 = pdf.addPage([400, 500]);
  page1.drawText('Creta Brochure Page One', { x: 40, y: 450, size: 12, font });
  page1.drawText('Engine\tPetrol\tDiesel', { x: 40, y: 420, size: 10, font });
  page1.drawText('Power\t115\t130', { x: 40, y: 400, size: 10, font });

  // Intentionally blank-ish page for empty detection.
  pdf.addPage([400, 500]);

  const page3 = pdf.addPage([400, 500]);
  page3.drawText('Safety features and six airbags continue here.', { x: 40, y: 440, size: 12, font });

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}

describe('pdf extractor', () => {
  it('returns correct page numbers and empty-page detection', async () => {
    const buffer = await buildFixturePdf();
    const pages = await extractPdfPages(buffer);

    expect(pages).toHaveLength(3);
    expect(pages.map((p) => p.pageNumber)).toEqual([1, 2, 3]);
    expect(pages[0]?.text.toLowerCase()).toContain('creta');
    expect(pages[1]?.isEmpty).toBe(true);
    expect(pages[2]?.isEmpty).toBe(false);
  });

  it('throws typed error for corrupted buffer', async () => {
    await expect(extractPdfPages(Buffer.from('not-a-pdf'))).rejects.toBeInstanceOf(
      PdfProcessingError,
    );
    await expect(extractPdfPages(Buffer.from('not-a-pdf'))).rejects.toMatchObject({
      code: 'PDF_CORRUPTED',
    });
  });

  it('detectEmptyPage uses meaningful character threshold', () => {
    expect(detectEmptyPage('12')).toBe(true);
    expect(detectEmptyPage('This page has enough meaningful characters.')).toBe(false);
  });
});
