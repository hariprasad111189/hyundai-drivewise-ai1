import type {
  EvidenceStatus,
  QueryUnderstandingResult,
  RetrievalConfidence,
  RetrievedChunk,
} from './types.js';

export type ConfidenceDecision =
  | {
      allowGeneration: false;
      evidenceStatus: EvidenceStatus;
      refusalMarkdown: string;
      missingInformation: string[];
      followUps: string[];
    }
  | {
      allowGeneration: true;
      missingEvidenceNotes: string[];
    };

function buildMissingTopicLabel(understanding: QueryUnderstandingResult): string {
  if (understanding.unknownModels.length > 0) {
    return `brochures for ${understanding.unknownModels.join(', ')}`;
  }
  if (understanding.asksPriceOrWarranty) {
    return understanding.detectedModels.length > 0
      ? `price list or warranty details for ${understanding.detectedModels.join(', ')}`
      : 'price list or warranty documents';
  }
  if (understanding.detectedModels.length > 0) {
    return `relevant brochure sections for ${understanding.detectedModels.join(', ')}`;
  }
  return 'relevant uploaded brochure sections';
}

export function evaluateConfidencePolicy(
  understanding: QueryUnderstandingResult,
  chunks: RetrievedChunk[],
  confidence: RetrievalConfidence,
): ConfidenceDecision {
  if (understanding.intent === 'out_of_scope') {
    return {
      allowGeneration: false,
      evidenceStatus: 'not_found',
      refusalMarkdown:
        'I can only answer questions about Hyundai vehicles and your uploaded brochures in the Brochure Library. Please ask about Hyundai models, variants, specs, features, or upload a relevant PDF.',
      missingInformation: ['Question is outside Hyundai automotive brochure scope.'],
      followUps: [
        'What are the features of Hyundai Creta?',
        'Compare Hyundai Creta and Alcazar.',
      ],
    };
  }

  if (!understanding.needsBrochureEvidence) {
    return {
      allowGeneration: true,
      missingEvidenceNotes: [],
    };
  }

  // Zero evidence overall -> deterministic refusal, do NOT call Gemini.
  if (chunks.length === 0) {
    const missingLabel = buildMissingTopicLabel(understanding);
    const suggestion = understanding.asksPriceOrWarranty
      ? 'Please upload the official Hyundai price list or warranty PDF in the Brochure Library and wait for embedding completion.'
      : 'Please upload the relevant Hyundai brochure or specification PDF in the Brochure Library and wait for processing to finish.';

    return {
      allowGeneration: false,
      evidenceStatus: 'not_found',
      refusalMarkdown: `I could not find supported information in your uploaded brochures for **${missingLabel}**.\n\n**Missing evidence:** No uploaded brochure chunks met the retrieval confidence threshold.\n\n**Next step:** ${suggestion}`,
      missingInformation: [`Missing ${missingLabel}`],
      followUps: [
        'What safety features are mentioned in the uploaded brochures?',
        'What are the features of Hyundai Alcazar?',
      ],
    };
  }

  const missingKnown = confidence.missingModels;
  const missingUnknown = understanding.unknownModels;
  const allMissing = [...missingKnown, ...missingUnknown];

  // Requested models exist, and EVERY requested model has 0 evidence -> refuse.
  if (
    understanding.detectedModels.length > 0 &&
    missingKnown.length === understanding.detectedModels.length
  ) {
    const missingLabel = allMissing.join(', ');
    return {
      allowGeneration: false,
      evidenceStatus: 'not_found',
      refusalMarkdown: `I could not find any uploaded brochure evidence for **${missingLabel}**.\n\n**Missing evidence:** No chunks for ${missingLabel} passed the retrieval threshold.\n\n**Next step:** Upload the ${missingLabel} brochure in the Brochure Library and re-run once embeddings complete.`,
      missingInformation: [`No uploaded brochure chunks for ${missingLabel}`],
      followUps: ['Compare Hyundai Creta and Alcazar.'],
    };
  }

  // Partial model coverage (some models have evidence, others do not) -> allow generation with explicit MISSING_EVIDENCE note.
  const missingEvidenceNotes: string[] = [];
  if (allMissing.length > 0) {
    missingEvidenceNotes.push(
      `MISSING_EVIDENCE: No uploaded brochure evidence passed similarity threshold for: ${allMissing.join(', ')}. Do NOT invent or assume specs or features for these models; explicitly report that their uploaded evidence is missing and set evidence_status to "partial".`,
    );
  }
  if (understanding.asksPriceOrWarranty) {
    missingEvidenceNotes.push(
      'NOTE: Only state prices, variants, or warranty terms if explicitly present in SOURCES. If absent, state clearly that pricing/warranty documentation is missing.',
    );
  }

  return {
    allowGeneration: true,
    missingEvidenceNotes,
  };
}
