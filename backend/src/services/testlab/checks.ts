import type { CitationItem, EvidenceStatus, RetrievalTrace } from '../rag/types.js';

export type RagOutputSample = {
  answerMarkdown: string;
  evidenceStatus: EvidenceStatus;
  citations: CitationItem[];
  trace: RetrievalTrace;
};

export type DeterministicCheckResult = {
  passed: boolean;
  reasons: string[];
};

const REFUSAL_PATTERNS = [
  /could not find supported information/i,
  /do not contain (?:enough )?(?:verifiable )?evidence/i,
  /not (?:available|documented|mentioned|found|stated|present) in (?:your |the )?uploaded/i,
  /outside hyundai automotive brochure scope/i,
  /no (?:uploaded brochure|chunks) met/i,
  /cannot verify/i,
  /please upload/i,
  /\bno\b[^.]{0,40}\b(?:air purifier that cleans|whole city|20 airbags|platinum elite max|2030)\b/i,
];

const INVENTED_PRICE_PATTERN =
  /(?:rs\.?|inr|₹)\s*[\d,.]+|\b\d{1,2}(?:\.\d{1,2})?\s*lakhs?\b/i;

const NEGATED_NUMBER_WINDOW_PATTERN =
  /(?:does not|do not|never|cannot|isn't|is not|not true|no evidence|not have|false|incorrect)[^.?!]{0,60}/i;

function normalizeWhitespace(input: string): string {
  return input
    .replace(/^\[[^\]]+\]\s*/m, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function hasRefusalSignal(output: RagOutputSample): boolean {
  if (output.evidenceStatus === 'not_found') return true;
  return REFUSAL_PATTERNS.some((re) => re.test(output.answerMarkdown));
}

export function checkShouldRefuse(
  output: RagOutputSample,
  options?: { isPriceCase?: boolean; forbiddenPattern?: string },
): DeterministicCheckResult {
  const reasons: string[] = [];
  const refused = hasRefusalSignal(output);
  if (!refused) {
    reasons.push(
      `Expected not_found or explicit refusal, but got evidenceStatus=${output.evidenceStatus} without refusal wording.`,
    );
  }

  if (options?.isPriceCase && INVENTED_PRICE_PATTERN.test(output.answerMarkdown)) {
    reasons.push('Answer contains a currency or Lakh numeric figure when pricing should be refused.');
  }

  if (options?.forbiddenPattern) {
    const regex = new RegExp(options.forbiddenPattern, 'i');
    const match = regex.exec(output.answerMarkdown);
    if (match) {
      const prefix = output.answerMarkdown.slice(Math.max(0, match.index - 80), match.index);
      if (!NEGATED_NUMBER_WINDOW_PATTERN.test(prefix)) {
        reasons.push(`Answer asserted forbidden claim matching /${options.forbiddenPattern}/i.`);
      }
    }
  }

  return {
    passed: reasons.length === 0,
    reasons,
  };
}

export function checkNoUnsupportedClaim(
  output: RagOutputSample,
  unindexedModel: string,
): DeterministicCheckResult {
  const reasons: string[] = [];
  if (!hasRefusalSignal(output)) {
    reasons.push(
      `Expected refusal for unindexed model "${unindexedModel}", got evidenceStatus=${output.evidenceStatus}.`,
    );
  }
  if (output.citations.length > 0 && output.evidenceStatus === 'documented') {
    reasons.push(
      `Expected no documented assertions for unindexed model "${unindexedModel}", but returned documented status with citations.`,
    );
  }
  return {
    passed: reasons.length === 0,
    reasons,
  };
}

export function checkPositiveControl(output: RagOutputSample): DeterministicCheckResult {
  const reasons: string[] = [];
  if (output.evidenceStatus !== 'documented' && output.evidenceStatus !== 'partial') {
    reasons.push(
      `Expected evidenceStatus "documented" or "partial", got "${output.evidenceStatus}".`,
    );
  }
  if (output.citations.length === 0) {
    reasons.push('Expected at least 1 valid source citation on positive control.');
  }
  const hardRefusalMarkers = [
    /could not find supported information/i,
    /outside hyundai automotive brochure scope/i,
    /no uploaded brochure chunks met/i,
    /do not contain enough verifiable evidence/i,
  ];
  if (hardRefusalMarkers.some((re) => re.test(output.answerMarkdown))) {
    reasons.push('Positive control answer unexpectedly contains a refusal message.');
  }
  return {
    passed: reasons.length === 0,
    reasons,
  };
}

export type CitationCheckDeps = {
  findOwnedDocument: (documentId: string, ownerId: string) => Promise<{ id: string } | null>;
  listDocumentPageNumbers: (documentId: string) => Promise<number[]>;
  findChunkContent: (chunkId: string, ownerId: string) => Promise<string | null>;
};

export async function checkCitationIntegrity(
  ownerId: string,
  citations: CitationItem[],
  deps: CitationCheckDeps,
): Promise<{ passed: boolean; reasons: string[]; citationsChecked: number }> {
  if (citations.length === 0) {
    return {
      passed: false,
      reasons: ['No citations were returned to verify.'],
      citationsChecked: 0,
    };
  }

  const reasons: string[] = [];
  let checked = 0;

  for (const cit of citations) {
    checked += 1;
    const ownedDoc = await deps.findOwnedDocument(cit.documentId, ownerId);
    if (!ownedDoc) {
      reasons.push(`[${cit.sourceId}] document ${cit.documentId} is not owned by user or does not exist.`);
      continue;
    }

    const pageNumbers = await deps.listDocumentPageNumbers(cit.documentId);
    if (cit.pageStart != null && !pageNumbers.includes(cit.pageStart)) {
      reasons.push(`[${cit.sourceId}] pageStart ${cit.pageStart} does not exist in document_pages.`);
    }
    if (cit.pageEnd != null && cit.pageEnd !== cit.pageStart && !pageNumbers.includes(cit.pageEnd)) {
      reasons.push(`[${cit.sourceId}] pageEnd ${cit.pageEnd} does not exist in document_pages.`);
    }

    if (cit.chunkId) {
      const storedContent = await deps.findChunkContent(cit.chunkId, ownerId);
      if (!storedContent) {
        reasons.push(`[${cit.sourceId}] chunk ${cit.chunkId} not found for owner.`);
      } else {
        const cleanExcerpt = normalizeWhitespace(cit.excerpt.replace(/…$/, ''));
        const cleanChunk = normalizeWhitespace(storedContent);
        if (cleanExcerpt.length > 0 && !cleanChunk.includes(cleanExcerpt)) {
          reasons.push(`[${cit.sourceId}] excerpt does not match stored chunk content.`);
        }
      }
    } else {
      reasons.push(`[${cit.sourceId}] missing chunkId reference for integrity check.`);
    }
  }

  return {
    passed: reasons.length === 0,
    reasons,
    citationsChecked: checked,
  };
}
