/**
 * PDF text extraction.
 *
 * Extracted brochure text is UNTRUSTED data: store as plain text only.
 * Never execute or interpret PDF content. Prompt-injection handling for RAG
 * will be enforced in the RAG module (Module 7+).
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { env } from '../../config/env.js';
import { PdfProcessingError } from './errors.js';

export type ExtractedPage = {
  pageNumber: number;
  text: string;
  charCount: number;
  isEmpty: boolean;
};

const LINE_Y_TOLERANCE = 2.5;
const COLUMN_GAP_THRESHOLD = 12;
const BLOCK_GAP_MULTIPLIER = 1.6;
const MEANINGFUL_CHAR_MIN = 30;

type TextItem = {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
};

function resolveStandardFontDataUrl(): string {
  const require = createRequire(import.meta.url);
  const pkgJson = require.resolve('pdfjs-dist/package.json');
  // pdf.js v6 requires a trailing "/" in getFactoryUrlProp() and passes `${baseUrl}${filename}`
  // directly to fs.readFile() in NodeBinaryDataFactory, so use a forward-slash filesystem path.
  const dir = path.join(path.dirname(pkgJson), 'standard_fonts').replace(/\\/g, '/');
  return dir.endsWith('/') ? dir : `${dir}/`;
}

function meaningfulCharCount(text: string): number {
  return text.replace(/\s+/g, '').length;
}

function rebuildReadingOrder(items: TextItem[]): string {
  const positioned = items
    .map((item) => {
      const str = item.str ?? '';
      const transform = item.transform ?? [1, 0, 0, 1, 0, 0];
      const x = transform[4] ?? 0;
      const y = transform[5] ?? 0;
      const height = Math.abs(item.height ?? transform[3] ?? 10) || 10;
      return { str, x, y, height };
    })
    .filter((item) => item.str.length > 0);

  if (positioned.length === 0) {
    return '';
  }

  // PDF y grows upward; sort top-to-bottom then left-to-right.
  positioned.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: { y: number; height: number; parts: { x: string; text: string; endX: number }[] }[] =
    [];

  for (const item of positioned) {
    const current = lines[lines.length - 1];
    if (current && Math.abs(current.y - item.y) <= LINE_Y_TOLERANCE) {
      current.parts.push({
        x: String(item.x),
        text: item.str,
        endX: item.x + (item.str.length > 0 ? item.str.length : 0),
      });
      current.height = Math.max(current.height, item.height);
      continue;
    }
    lines.push({
      y: item.y,
      height: item.height,
      parts: [{ x: String(item.x), text: item.str, endX: item.x }],
    });
  }

  const lineTexts: string[] = [];
  let previousY: number | null = null;
  let previousHeight = 10;

  for (const line of lines) {
    line.parts.sort((a, b) => Number(a.x) - Number(b.x));

    let lineText = '';
    let previousEndX: number | null = null;
    for (const part of line.parts) {
      const x = Number(part.x);
      if (previousEndX != null) {
        const gap = x - previousEndX;
        if (gap > COLUMN_GAP_THRESHOLD) {
          lineText += '\t';
        } else if (gap > 1.5 && !lineText.endsWith(' ') && !lineText.endsWith('\t')) {
          lineText += ' ';
        }
      }
      lineText += part.text;
      previousEndX = x + Math.max(part.text.length * 0.5, 1);
    }

    if (previousY != null) {
      const verticalGap = previousY - line.y;
      if (verticalGap > previousHeight * BLOCK_GAP_MULTIPLIER) {
        lineTexts.push('');
      }
    }

    lineTexts.push(lineText.trimEnd());
    previousY = line.y;
    previousHeight = line.height || previousHeight;
  }

  return lineTexts.join('\n').trimEnd();
}

export async function extractPdfPages(
  buffer: Buffer,
  options?: { maxPages?: number },
): Promise<ExtractedPage[]> {
  if (!buffer || buffer.length < 5 || buffer.subarray(0, 5).toString('utf8') !== '%PDF-') {
    throw new PdfProcessingError(
      'PDF_CORRUPTED',
      'The uploaded file is not a readable PDF (corrupted or invalid header).',
    );
  }

  const maxPages = options?.maxPages ?? env.MAX_PDF_PAGES;

  // Dynamic import keeps the legacy Node build out of the critical startup path.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

  let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
  let pdf: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']> | null = null;

  try {
    try {
      loadingTask = pdfjs.getDocument({
        data: new Uint8Array(buffer),
        useSystemFonts: true,
        disableFontFace: true,
        enableXfa: false,
        standardFontDataUrl: resolveStandardFontDataUrl(),
        // Password-protected docs throw; we map below.
        password: '',
      });
      pdf = await loadingTask.promise;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/password|encrypted/i.test(message)) {
        throw new PdfProcessingError(
          'PDF_ENCRYPTED',
          'This PDF is password-protected or encrypted and cannot be processed.',
        );
      }
      throw new PdfProcessingError(
        'PDF_CORRUPTED',
        `Unable to open PDF: ${message}`,
      );
    }

    if (pdf.numPages < 1) {
      throw new PdfProcessingError('PDF_ZERO_PAGES', 'This PDF has zero pages.');
    }

    if (pdf.numPages > maxPages) {
      throw new PdfProcessingError(
        'PDF_TOO_MANY_PAGES',
        `This PDF has ${pdf.numPages} pages, exceeding the maximum allowed limit of ${maxPages} pages.`,
      );
    }

    const pages: ExtractedPage[] = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        const text = rebuildReadingOrder(content.items as TextItem[]);
        const meaningful = meaningfulCharCount(text);
        pages.push({
          pageNumber,
          text,
          charCount: text.length,
          isEmpty: meaningful < MEANINGFUL_CHAR_MIN,
        });
      } finally {
        page.cleanup();
      }
    }

    return pages;
  } finally {
    if (pdf) {
      try {
        await pdf.cleanup();
      } catch {
        // Avoid masking original extraction errors with cleanup errors.
      }
    }
    if (loadingTask && !loadingTask.destroyed) {
      try {
        await loadingTask.destroy();
      } catch {
        // Avoid masking original extraction errors with cleanup errors.
      }
    }
  }
}

export function detectEmptyPage(text: string): boolean {
  return meaningfulCharCount(text) < MEANINGFUL_CHAR_MIN;
}
