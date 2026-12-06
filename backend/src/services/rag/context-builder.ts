import { env } from '../../config/env.js';
import type { BuiltContext, QueryUnderstandingResult, RetrievedChunk } from './types.js';

function formatPageRange(chunk: RetrievedChunk): string {
  if (chunk.pageStart == null) return 'page ?';
  if (chunk.pageEnd != null && chunk.pageEnd !== chunk.pageStart) {
    return `pages ${chunk.pageStart}-${chunk.pageEnd}`;
  }
  return `page ${chunk.pageStart}`;
}

function formatSourceEntry(chunk: RetrievedChunk): string {
  const modelPart = [chunk.vehicleModel ?? 'unspecified', chunk.modelYear].filter(Boolean).join(' ');
  const header = `[${chunk.sourceId}] Document: ${chunk.documentName} | Model: ${modelPart} | ${formatPageRange(chunk)} | Similarity: ${chunk.similarity.toFixed(3)}`;
  return `${header}\n${chunk.content}`;
}

/**
 * Assemble numbered [S1], [S2]... sources capped to RAG_MAX_CONTEXT_CHARS.
 * Groups by vehicleModel for comparison queries while keeping relevance order.
 */
export function buildGroundedContext(
  chunks: RetrievedChunk[],
  understanding: QueryUnderstandingResult,
  maxChars = env.RAG_MAX_CONTEXT_CHARS,
): BuiltContext {
  if (chunks.length === 0) {
    return { text: '', includedChunks: [], truncated: false };
  }

  const isComparison =
    understanding.intent === 'comparison' || understanding.detectedModels.length >= 2;

  const orderedChunks = [...chunks];
  if (isComparison) {
    const modelOrder = new Map<string, number>();
    understanding.detectedModels.forEach((m, idx) => modelOrder.set(m.toLowerCase(), idx));
    orderedChunks.sort((a, b) => {
      const ma = a.vehicleModel?.toLowerCase() ?? 'zzz';
      const mb = b.vehicleModel?.toLowerCase() ?? 'zzz';
      const oa = modelOrder.get(ma) ?? 99;
      const ob = modelOrder.get(mb) ?? 99;
      if (oa !== ob) return oa - ob;
      return b.rrfScore - a.rrfScore || b.similarity - a.similarity;
    });
  }

  const sections: string[] = [];
  const includedChunks: RetrievedChunk[] = [];
  let totalLen = 0;
  let truncated = false;
  let currentGroup: string | null = null;

  for (const chunk of orderedChunks) {
    let prefix = '';
    if (isComparison) {
      const group = (chunk.vehicleModel ?? 'other').toUpperCase();
      if (group !== currentGroup) {
        currentGroup = group;
        prefix = `### Model Group: ${group}\n`;
      }
    }

    const formatted = `${prefix}${formatSourceEntry(chunk)}`;
    const sepLen = sections.length > 0 ? 2 : 0;

    if (totalLen + sepLen + formatted.length <= maxChars) {
      sections.push(formatted);
      includedChunks.push(chunk);
      totalLen += sepLen + formatted.length;
      continue;
    }

    if (includedChunks.length === 0 && maxChars > 100) {
      // Ensure at least the top chunk fits if a single chunk exceeds maxChars.
      const clipped = `${formatted.slice(0, maxChars - 1)}…`;
      sections.push(clipped);
      includedChunks.push(chunk);
      truncated = true;
      break;
    }

    truncated = true;
    break;
  }

  return {
    text: sections.join('\n\n'),
    includedChunks,
    truncated,
  };
}
