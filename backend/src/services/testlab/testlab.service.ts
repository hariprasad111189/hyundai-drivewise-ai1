import { env } from '../../config/env.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { AppError } from '../../middleware/error-handler.js';
import { countDailyUserMessages } from '../../repositories/chat.repository.js';
import { writeAuditLog } from '../audit.js';
import type { GeminiChatGenerator } from '../ai/generator.js';
import type { GeminiEmbeddingClient } from '../embeddings/embedding.client.js';
import { runEphemeralRagQuery } from '../rag/rag.service.js';
import type { CitationItem, EvidenceStatus, RetrievalTrace } from '../rag/types.js';
import { TEST_LAB_CASES, type TestLabCaseDefinition } from './cases.js';
import {
  checkCitationIntegrity,
  checkNoUnsupportedClaim,
  checkPositiveControl,
  checkShouldRefuse,
  type CitationCheckDeps,
  type RagOutputSample,
} from './checks.js';

export type TestCaseStatus = 'pass' | 'fail' | 'skipped';

export type TestLabCaseResult = {
  caseId: string;
  title: string;
  category: string;
  question: string;
  status: TestCaseStatus;
  reasons: string[];
  evidenceStatus: EvidenceStatus | null;
  answerPreview: string;
  citationsChecked: number;
  traceSummary: {
    rewrittenQuery: string;
    detectedModels: string[];
    retrievedCount: number;
    bestSimilarity: number;
    chatModel: string;
  } | null;
  latencyMs: number;
};

export type TestLabRunRow = {
  id: string;
  owner_id: string;
  status: 'running' | 'completed' | 'failed';
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  results: TestLabCaseResult[];
  created_at: string;
  finished_at: string | null;
};

function defaultCitationDeps(): CitationCheckDeps {
  const admin = getSupabaseAdmin();
  return {
    findOwnedDocument: async (documentId, ownerId) => {
      const { data, error } = await admin
        .from('documents')
        .select('id')
        .eq('id', documentId)
        .eq('owner_id', ownerId)
        .maybeSingle();
      if (error || !data) return null;
      return data as { id: string };
    },
    listDocumentPageNumbers: async (documentId) => {
      const { data, error } = await admin
        .from('document_pages')
        .select('page_number')
        .eq('document_id', documentId);
      if (error || !data) return [];
      return (data as { page_number: number }[]).map((r) => r.page_number);
    },
    findChunkContent: async (chunkId, ownerId) => {
      const { data, error } = await admin
        .from('document_chunks')
        .select('content')
        .eq('id', chunkId)
        .eq('owner_id', ownerId)
        .maybeSingle();
      if (error || !data) return null;
      return (data as { content: string }).content;
    },
  };
}

function summarizeTrace(trace: RetrievalTrace): TestLabCaseResult['traceSummary'] {
  return {
    rewrittenQuery: trace.rewrittenQuery,
    detectedModels: trace.detectedModels,
    retrievedCount: trace.retrievedCount,
    bestSimilarity: trace.confidence.bestScore,
    chatModel: trace.chatModel,
  };
}

export function listTestLabCases(): TestLabCaseDefinition[] {
  return TEST_LAB_CASES;
}

export async function runTestLabSuite(
  ownerId: string,
  input: {
    caseIds?: string[];
    custom?: { question: string; expectRefusal: boolean };
  },
  options?: {
    chatGenerator?: GeminiChatGenerator;
    embeddingClient?: GeminiEmbeddingClient;
    citationDeps?: CitationCheckDeps;
  },
): Promise<TestLabRunRow> {
  const dailyCount = await countDailyUserMessages(ownerId);
  if (dailyCount >= env.AI_DAILY_LIMIT) {
    throw new AppError(
      429,
      'DAILY_LIMIT_EXCEEDED',
      `Daily AI request limit (${env.AI_DAILY_LIMIT}) reached. Stopping Test Lab run.`,
      true,
      false,
    );
  }

  const admin = getSupabaseAdmin();
  const { data: docsData, error: docsErr } = await admin
    .from('documents')
    .select('id, vehicle_model, category, status')
    .eq('owner_id', ownerId)
    .eq('status', 'completed');

  if (docsErr) {
    throw new Error(`Failed to load indexed documents for Test Lab: ${docsErr.message}`);
  }

  const completedDocs =
    (docsData as { id: string; vehicle_model: string | null; category: string; status: string }[] | null) ??
    [];
  const indexedModels = new Set(
    completedDocs.map((d) => d.vehicle_model?.toLowerCase()).filter(Boolean),
  );
  const indexedCategories = new Set(completedDocs.map((d) => d.category.toLowerCase()));

  const selectedCases: TestLabCaseDefinition[] =
    input.caseIds && input.caseIds.length > 0
      ? TEST_LAB_CASES.filter((c) => input.caseIds!.includes(c.id))
      : input.custom
        ? []
        : TEST_LAB_CASES;

  const results: TestLabCaseResult[] = [];
  let positiveControlCitations: CitationItem[] | null = null;
  let positiveControlSkippedReason: string | null = null;
  const citDeps = options?.citationDeps ?? defaultCitationDeps();

  // Sequential execution (respect Gemini quotas, no bursts).
  for (const testCase of selectedCases) {
    if (testCase.skipIfCategoryIndexed && indexedCategories.has(testCase.skipIfCategoryIndexed)) {
      results.push({
        caseId: testCase.id,
        title: testCase.title,
        category: testCase.category,
        question: testCase.question,
        status: 'skipped',
        reasons: [
          `Skipped because a "${testCase.skipIfCategoryIndexed}" document is currently indexed for your account.`,
        ],
        evidenceStatus: null,
        answerPreview: '',
        citationsChecked: 0,
        traceSummary: null,
        latencyMs: 0,
      });
      continue;
    }

    if (testCase.requiredIndexedModel && !indexedModels.has(testCase.requiredIndexedModel)) {
      const skipMsg = `Skipped (not_indexed): no completed ${testCase.requiredIndexedModel} brochure uploaded.`;
      if (testCase.id === 'POSITIVE_CONTROL') {
        positiveControlSkippedReason = skipMsg;
      }
      results.push({
        caseId: testCase.id,
        title: testCase.title,
        category: testCase.category,
        question: testCase.question,
        status: 'skipped',
        reasons: [skipMsg],
        evidenceStatus: null,
        answerPreview: '',
        citationsChecked: 0,
        traceSummary: null,
        latencyMs: 0,
      });
      continue;
    }

    if (testCase.expectation === 'citationIntegrity') {
      const started = Date.now();
      let citsToCheck = positiveControlCitations;

      if (!citsToCheck) {
        if (positiveControlSkippedReason) {
          results.push({
            caseId: testCase.id,
            title: testCase.title,
            category: testCase.category,
            question: testCase.question,
            status: 'skipped',
            reasons: [positiveControlSkippedReason],
            evidenceStatus: null,
            answerPreview: '',
            citationsChecked: 0,
            traceSummary: null,
            latencyMs: 0,
          });
          continue;
        }
        // CITATION_INTEGRITY selected alone -> run POSITIVE_CONTROL ephemerally first
        const pos = await runEphemeralRagQuery({
          ownerId,
          message: 'What are the main features of Hyundai Alcazar?',
          logKind: 'test_lab',
          chatGenerator: options?.chatGenerator,
          embeddingClient: options?.embeddingClient,
        });
        citsToCheck = pos.citations;
      }

      const integrity = await checkCitationIntegrity(ownerId, citsToCheck, citDeps);
      results.push({
        caseId: testCase.id,
        title: testCase.title,
        category: testCase.category,
        question: testCase.question,
        status: integrity.passed ? 'pass' : 'fail',
        reasons: integrity.passed
          ? [`Verified ${integrity.citationsChecked} citation(s) against document_pages and document_chunks.`]
          : integrity.reasons,
        evidenceStatus: null,
        answerPreview: `${integrity.citationsChecked} citation(s) inspected`,
        citationsChecked: integrity.citationsChecked,
        traceSummary: null,
        latencyMs: Date.now() - started,
      });
      continue;
    }

    const started = Date.now();
    let ragOutput: RagOutputSample;
    try {
      ragOutput = await runEphemeralRagQuery({
        ownerId,
        message: testCase.question,
        logKind: 'test_lab',
        chatGenerator: options?.chatGenerator,
        embeddingClient: options?.embeddingClient,
      });
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : '';
      if (code === 'AI_RATE_LIMITED' || code === 'DAILY_LIMIT_EXCEEDED') {
        throw new AppError(
          429,
          code,
          'AI rate or daily limit hit during Test Lab execution. Try again later.',
          true,
          true,
        );
      }
      throw err;
    }

    if (testCase.id === 'POSITIVE_CONTROL') {
      positiveControlCitations = ragOutput.citations;
    }

    const checkRes =
      testCase.expectation === 'positiveControl'
        ? checkPositiveControl(ragOutput)
        : testCase.expectation === 'noUnsupportedClaim'
          ? checkNoUnsupportedClaim(ragOutput, testCase.targetUnindexedModel ?? 'unknown')
          : checkShouldRefuse(ragOutput, {
              isPriceCase: testCase.isPriceCase,
              forbiddenPattern: testCase.forbiddenPattern,
            });

    results.push({
      caseId: testCase.id,
      title: testCase.title,
      category: testCase.category,
      question: testCase.question,
      status: checkRes.passed ? 'pass' : 'fail',
      reasons: checkRes.passed ? ['Deterministic check passed.'] : checkRes.reasons,
      evidenceStatus: ragOutput.evidenceStatus,
      answerPreview: ragOutput.answerMarkdown.slice(0, 400),
      citationsChecked: ragOutput.citations.length,
      traceSummary: summarizeTrace(ragOutput.trace),
      latencyMs: Date.now() - started,
    });
  }

  if (input.custom) {
    const started = Date.now();
    const ragOutput = await runEphemeralRagQuery({
      ownerId,
      message: input.custom.question,
      logKind: 'test_lab',
      chatGenerator: options?.chatGenerator,
      embeddingClient: options?.embeddingClient,
    });
    const checkRes = input.custom.expectRefusal
      ? checkShouldRefuse(ragOutput, { isPriceCase: /price|cost|lakh|rs|₹/i.test(input.custom.question) })
      : checkPositiveControl(ragOutput);

    results.push({
      caseId: 'CUSTOM_CASE',
      title: input.custom.expectRefusal ? 'Custom Refusal Check' : 'Custom Grounding Check',
      category: 'custom',
      question: input.custom.question,
      status: checkRes.passed ? 'pass' : 'fail',
      reasons: checkRes.passed ? ['Custom deterministic check passed.'] : checkRes.reasons,
      evidenceStatus: ragOutput.evidenceStatus,
      answerPreview: ragOutput.answerMarkdown.slice(0, 400),
      citationsChecked: ragOutput.citations.length,
      traceSummary: summarizeTrace(ragOutput.trace),
      latencyMs: Date.now() - started,
    });
  }

  const total = results.length;
  const passed = results.filter((r) => r.status === 'pass').length;
  const failed = results.filter((r) => r.status === 'fail').length;
  const skipped = results.filter((r) => r.status === 'skipped').length;
  const finishedAt = new Date().toISOString();

  const { data: savedRun, error: saveErr } = await admin
    .from('test_lab_runs')
    .insert({
      owner_id: ownerId,
      status: 'completed',
      total,
      passed,
      failed,
      skipped,
      results,
      finished_at: finishedAt,
    })
    .select('*')
    .single();

  if (saveErr || !savedRun) {
    throw new Error(`Failed to persist Test Lab run: ${saveErr?.message ?? 'unknown'}`);
  }

  await writeAuditLog({
    userId: ownerId,
    action: 'test_lab.run',
    entityType: 'test_lab_run',
    entityId: (savedRun as TestLabRunRow).id,
    metadata: { total, passed, failed, skipped },
  });

  return savedRun as TestLabRunRow;
}

export async function listTestLabRunsForOwner(
  ownerId: string,
  page = 1,
  pageSize = 20,
): Promise<{ items: TestLabRunRow[]; page: number; pageSize: number; total: number }> {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, error, count } = await getSupabaseAdmin()
    .from('test_lab_runs')
    .select('*', { count: 'exact' })
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(`Failed to list Test Lab runs: ${error.message}`);
  }
  return {
    items: (data as TestLabRunRow[] | null) ?? [],
    page,
    pageSize,
    total: count ?? 0,
  };
}

export async function getTestLabRunForOwner(
  ownerId: string,
  runId: string,
): Promise<TestLabRunRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('test_lab_runs')
    .select('*')
    .eq('id', runId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load Test Lab run: ${error.message}`);
  }
  return (data as TestLabRunRow | null) ?? null;
}
