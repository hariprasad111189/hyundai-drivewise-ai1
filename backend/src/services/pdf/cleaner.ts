export type CleanPageInput = {
  pageNumber: number;
  text: string;
};

export type CleanedPage = {
  pageNumber: number;
  rawText: string;
  cleanedText: string;
  charCount: number;
  isEmpty: boolean;
};

const HYPHEN_LINE_BREAK = /([A-Za-z]+)-\r?\n([A-Za-z]+)/g;
const PAGE_NUMBER_ONLY = /^\s*(?:page\s*)?\d{1,4}\s*$/i;

function stripControlChars(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (
      code <= 0x08 ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    ) {
      continue;
    }
    out += text[i];
  }
  return out;
}

function normalizeWhitespaceKeepTabsAndNewlines(text: string): string {
  return text
    .split('\n')
    .map((line) =>
      line
        .replace(/[^\S\t]+/g, ' ') // collapse spaces but keep tabs
        .replace(/\t{2,}/g, '\t')
        .replace(/[ \t]+$/g, ''),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function fixHyphenatedLineBreaks(text: string): string {
  let previous = '';
  let current = text;
  while (previous !== current) {
    previous = current;
    current = current.replace(HYPHEN_LINE_BREAK, '$1$2');
  }
  return current;
}

function lineFingerprint(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  if (PAGE_NUMBER_ONLY.test(trimmed)) {
    return '__page_number__';
  }
  // Normalize for header/footer matching.
  return trimmed.toLowerCase().replace(/\s+/g, ' ');
}

function findRepeatedLines(pages: CleanPageInput[], thresholdRatio: number): Set<string> {
  const pageCount = pages.length;
  // A single-page document cannot have lines repeating across pages.
  if (pageCount < 2) return new Set();

  const counts = new Map<string, number>();

  for (const page of pages) {
    const seenOnPage = new Set<string>();
    for (const line of page.text.split('\n')) {
      const fp = lineFingerprint(line);
      if (!fp || seenOnPage.has(fp)) continue;
      seenOnPage.add(fp);
      counts.set(fp, (counts.get(fp) ?? 0) + 1);
    }
  }

  const repeated = new Set<string>();
  for (const [fp, count] of counts) {
    if (count / pageCount > thresholdRatio) {
      repeated.add(fp);
    }
  }
  return repeated;
}

/**
 * Clean extracted PDF text.
 * Distinguishes raw vs cleaned: callers receive both.
 */
export function cleanPages(
  pages: CleanPageInput[],
  options?: { headerFooterThreshold?: number; isEmpty?: (text: string) => boolean },
): CleanedPage[] {
  const threshold = options?.headerFooterThreshold ?? 0.6;
  const isEmpty =
    options?.isEmpty ?? ((text: string) => text.replace(/\s+/g, '').length < 30);

  const repeated = findRepeatedLines(pages, threshold);

  return pages.map((page) => {
    const rawText = page.text;
    let cleaned = rawText.normalize('NFKC');
    cleaned = stripControlChars(cleaned);
    cleaned = fixHyphenatedLineBreaks(cleaned);

    cleaned = cleaned
      .split('\n')
      .filter((line) => {
        const fp = lineFingerprint(line);
        if (!fp) return true; // keep blank lines for block structure
        return !repeated.has(fp);
      })
      .join('\n');

    cleaned = normalizeWhitespaceKeepTabsAndNewlines(cleaned);

    return {
      pageNumber: page.pageNumber,
      rawText,
      cleanedText: cleaned,
      charCount: cleaned.length,
      isEmpty: isEmpty(cleaned),
    };
  });
}
