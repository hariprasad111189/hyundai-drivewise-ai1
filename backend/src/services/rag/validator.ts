import type {
  CitationItem,
  EvidenceStatus,
  GeneratedAnswerPayload,
  QueryUnderstandingResult,
  RetrievedChunk,
} from './types.js';

const MAX_EXCERPT_LEN = 300;

function makeExcerpt(content: string): string {
  const clean = content
    .replace(/^\[[^\]]+\]\s*/m, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= MAX_EXCERPT_LEN) return clean;
  return `${clean.slice(0, MAX_EXCERPT_LEN - 1).trimEnd()}…`;
}

function stripInvalidInlineCitations(
  markdown: string,
  validIds: Set<string>,
): { text: string; citedIds: string[] } {
  const citedOrder: string[] = [];
  const seen = new Set<string>();

  const cleaned = markdown.replace(/\[(S\d+)\]/gi, (_match, rawId: string) => {
    const normalized = rawId.toUpperCase();
    if (!validIds.has(normalized)) {
      return '';
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      citedOrder.push(normalized);
    }
    return `[${normalized}]`;
  });

  return {
    text: cleaned.replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;:!?])/g, '$1').trim(),
    citedIds: citedOrder,
  };
}

export type ValidatedRagOutput = {
  answerMarkdown: string;
  evidenceStatus: EvidenceStatus;
  citations: CitationItem[];
  followUps: string[];
  missingInformation: string[];
};

export function validateGeneratedResponse(
  generated: GeneratedAnswerPayload,
  retrievedChunks: RetrievedChunk[],
  understanding: QueryUnderstandingResult,
  options?: { hasMissingModels?: boolean },
): ValidatedRagOutput {
  const chunkById = new Map<string, RetrievedChunk>();
  for (const chunk of retrievedChunks) {
    chunkById.set(chunk.sourceId.toUpperCase(), chunk);
  }
  const validIds = new Set(chunkById.keys());

  // 1. Validate claims[] source_ids against retrieved set.
  const claimCitedIds = new Set<string>();
  for (const claim of generated.claims ?? []) {
    const filtered = (claim.source_ids ?? [])
      .map((id) => id.trim().toUpperCase())
      .filter((id) => validIds.has(id));
    claim.source_ids = filtered;
    for (const id of filtered) {
      claimCitedIds.add(id);
    }
  }

  // 2. Strip invalid [S#] citations from answer_markdown.
  const stripped = stripInvalidInlineCitations(generated.answer_markdown ?? '', validIds);
  let answerMarkdown = stripped.text;

  const allValidCitedIds = Array.from(new Set([...stripped.citedIds, ...claimCitedIds]));

  let evidenceStatus: EvidenceStatus = generated.evidence_status;
  const missingInformation = [...(generated.missing_information ?? [])];

  const isGeneralEducation =
    generated.question_type === 'general_education' ||
    (understanding.intent === 'general_education' && !understanding.needsBrochureEvidence);

  // 3. Downgrade or refuse if technical answer has zero valid citations.
  if (!isGeneralEducation && allValidCitedIds.length === 0) {
    if (evidenceStatus === 'not_found' || retrievedChunks.length === 0) {
      evidenceStatus = 'not_found';
      if (!answerMarkdown) {
        answerMarkdown =
          'The uploaded brochures do not contain enough verifiable evidence to answer this question. Please upload the relevant Hyundai brochure or price list.';
      }
    } else {
      evidenceStatus = 'partial';
      missingInformation.push('No inline source citations could be verified against retrieved chunks.');
      answerMarkdown = `${answerMarkdown}\n\n*Note: Specific inline citations could not be verified for parts of this answer; review the retrieved brochure sources below.*`.trim();
    }
  }

  if (options?.hasMissingModels && evidenceStatus === 'documented') {
    evidenceStatus = 'partial';
  }

  // 4. Build citations strictly from real retrieved chunks (never fabricated).
  const orderedSourceIds =
    allValidCitedIds.length > 0
      ? allValidCitedIds
      : evidenceStatus === 'not_found'
        ? []
        : retrievedChunks.slice(0, 3).map((c) => c.sourceId);

  const citations: CitationItem[] = [];
  for (const id of orderedSourceIds) {
    const chunk = chunkById.get(id);
    if (!chunk) continue;
    citations.push({
      sourceId: chunk.sourceId,
      chunkId: chunk.chunkId,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      vehicleModel: chunk.vehicleModel,
      modelYear: chunk.modelYear,
      pageStart: chunk.pageStart,
      pageEnd: chunk.pageEnd,
      similarity: chunk.similarity,
      excerpt: makeExcerpt(chunk.content),
    });
  }

  const followUps = (generated.follow_up_suggestions ?? [])
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);

  return {
    answerMarkdown,
    evidenceStatus,
    citations,
    followUps,
    missingInformation: Array.from(new Set(missingInformation.filter(Boolean))),
  };
}
