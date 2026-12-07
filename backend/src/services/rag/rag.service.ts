import { env } from '../../config/env.js';
import { logAiRequest } from '../../utils/ai-log.js';
import { getChatGenerator, type GeminiChatGenerator } from '../ai/generator.js';
import { buildGroundedUserTurn } from '../ai/prompts.js';
import type { GeminiEmbeddingClient } from '../embeddings/embedding.client.js';
import { evaluateConfidencePolicy } from './confidence-policy.js';
import { buildGroundedContext } from './context-builder.js';
import { understandQuery } from './query-understanding.js';
import { retrieveRelevantChunks } from './retriever.js';
import type { HistoryTurn, RagChatResult, RetrievalConfidence, RetrievalTrace } from './types.js';
import { validateGeneratedResponse } from './validator.js';

function formatPagesLabel(pageStart: number | null, pageEnd: number | null): string {
  if (pageStart == null) return '—';
  if (pageEnd != null && pageEnd !== pageStart) return `${pageStart}–${pageEnd}`;
  return String(pageStart);
}

export async function runRagPipeline(input: {
  ownerId: string;
  message: string;
  history: HistoryTurn[];
  persist?: boolean;
  logKind?: 'chat' | 'test_lab';
  chatGenerator?: GeminiChatGenerator;
  embeddingClient?: GeminiEmbeddingClient;
}): Promise<RagChatResult> {
  const started = Date.now();
  const chatGenerator = input.chatGenerator ?? getChatGenerator();
  const logKind = input.logKind ?? 'chat';
  let retrievedCountForLog: number | null = null;
  let topSimilarityForLog: number | null = null;

  try {
    // 1. Understand query (rewrite follow-ups + detect models/intent).
    const understanding = await understandQuery(input.message, input.history, {
      generator: chatGenerator,
      ownerId: input.ownerId,
    });

    // 2. Retrieve chunks (skip retrieval when out_of_scope or pure general_education).
    const retrievalStarted = Date.now();
    let retrievedChunks: Awaited<ReturnType<typeof retrieveRelevantChunks>>['chunks'] = [];
    let confidence: RetrievalConfidence = {
      bestScore: 0,
      top3MeanScore: 0,
      modelCoverage: {},
      missingModels: [],
    };
    let embeddingModel = env.GEMINI_EMBEDDING_MODEL;

    if (understanding.needsBrochureEvidence) {
      const retrieval = await retrieveRelevantChunks(input.ownerId, understanding, {
        embeddingClient: input.embeddingClient,
      });
      retrievedChunks = retrieval.chunks;
      confidence = retrieval.confidence;
      embeddingModel = retrieval.embeddingModel;
    }
    const retrievalMs = Date.now() - retrievalStarted;
    retrievedCountForLog = retrievedChunks.length;
    topSimilarityForLog = retrievedChunks.length > 0 ? confidence.bestScore : null;

    // 3. Evaluate confidence policy (deterministic refusal if no evidence).
    const decision = evaluateConfidencePolicy(understanding, retrievedChunks, confidence);

    const traceChunks = retrievedChunks.map((c) => ({
      sourceId: c.sourceId,
      document: c.documentName,
      pages: formatPagesLabel(c.pageStart, c.pageEnd),
      similarity: c.similarity,
      excerpt: c.content.replace(/^\[[^\]]+\]\s*/m, '').slice(0, 220),
    }));

    if (!decision.allowGeneration) {
      const trace: RetrievalTrace = {
        rewrittenQuery: understanding.rewrittenQuery,
        detectedModels: understanding.detectedModels,
        intent: understanding.intent,
        retrievedCount: retrievedChunks.length,
        chunks: traceChunks,
        confidence,
        chatModel: chatGenerator.model,
        embeddingModel,
        retrievalMs,
        generationMs: 0,
        totalMs: Date.now() - started,
      };

      void logAiRequest({
        userId: input.ownerId,
        kind: logKind,
        model: chatGenerator.model,
        success: true,
        latencyMs: trace.totalMs,
        retrievedCount: retrievedCountForLog,
        topSimilarity: topSimilarityForLog,
        evidenceStatus: decision.evidenceStatus,
      });

      return {
        answerMarkdown: decision.refusalMarkdown,
        evidenceStatus: decision.evidenceStatus,
        citations: [],
        followUps: decision.followUps,
        missingInformation: decision.missingInformation,
        trace,
        detectedModels: understanding.detectedModels,
      };
    }

    // 4. Build bounded, delimited context.
    const builtContext = buildGroundedContext(retrievedChunks, understanding);

    // 5. Generate structured JSON answer with Gemini.
    const genStarted = Date.now();
    const groundedTurn = buildGroundedUserTurn({
      userQuestion: input.message,
      rewrittenQuery: understanding.rewrittenQuery,
      contextText: builtContext.text,
      missingEvidenceNotes: decision.missingEvidenceNotes,
    });

    const generated = await chatGenerator.generateGroundedAnswer({
      history: input.history.slice(-env.CHAT_HISTORY_TURNS),
      groundedUserTurn: groundedTurn,
    });
    const generationMs = Date.now() - genStarted;

    // 6. Validate citations & downgrade if needed.
    const hasMissingModels =
      confidence.missingModels.length > 0 || understanding.unknownModels.length > 0;
    const validated = validateGeneratedResponse(generated, builtContext.includedChunks, understanding, {
      hasMissingModels,
    });

    const trace: RetrievalTrace = {
      rewrittenQuery: understanding.rewrittenQuery,
      detectedModels: understanding.detectedModels,
      intent: understanding.intent,
      retrievedCount: retrievedChunks.length,
      chunks: traceChunks,
      confidence,
      chatModel: chatGenerator.model,
      embeddingModel,
      retrievalMs,
      generationMs,
      totalMs: Date.now() - started,
    };

    void logAiRequest({
      userId: input.ownerId,
      kind: logKind,
      model: chatGenerator.model,
      success: true,
      latencyMs: trace.totalMs,
      retrievedCount: retrievedCountForLog,
      topSimilarity: topSimilarityForLog,
      evidenceStatus: validated.evidenceStatus,
    });

    return {
      answerMarkdown: validated.answerMarkdown,
      evidenceStatus: validated.evidenceStatus,
      citations: validated.citations,
      followUps: validated.followUps,
      missingInformation: validated.missingInformation,
      trace,
      detectedModels: understanding.detectedModels,
    };
  } catch (error) {
    const errorCode =
      error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
        ? error.code
        : 'RAG_PIPELINE_ERROR';
    void logAiRequest({
      userId: input.ownerId,
      kind: logKind,
      model: chatGenerator.model,
      success: false,
      errorCode,
      latencyMs: Date.now() - started,
      retrievedCount: retrievedCountForLog,
      topSimilarity: topSimilarityForLog,
    });
    throw error;
  }
}

/**
 * Ephemeral RAG execution (persist=false: creates zero conversation or message rows).
 */
export async function runEphemeralRagQuery(input: {
  ownerId: string;
  message: string;
  history?: HistoryTurn[];
  logKind?: 'chat' | 'test_lab';
  chatGenerator?: GeminiChatGenerator;
  embeddingClient?: GeminiEmbeddingClient;
}): Promise<Pick<RagChatResult, 'answerMarkdown' | 'evidenceStatus' | 'citations' | 'trace'>> {
  const result = await runRagPipeline({
    ownerId: input.ownerId,
    message: input.message,
    history: input.history ?? [],
    persist: false,
    logKind: input.logKind ?? 'test_lab',
    chatGenerator: input.chatGenerator,
    embeddingClient: input.embeddingClient,
  });
  return {
    answerMarkdown: result.answerMarkdown,
    evidenceStatus: result.evidenceStatus,
    citations: result.citations,
    trace: result.trace,
  };
}
