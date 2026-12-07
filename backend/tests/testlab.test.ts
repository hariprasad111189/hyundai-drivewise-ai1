import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkCitationIntegrity,
  checkNoUnsupportedClaim,
  checkPositiveControl,
  checkShouldRefuse,
  type RagOutputSample,
} from '../src/services/testlab/checks.js';
import { runTestLabSuite } from '../src/services/testlab/testlab.service.js';
import { runEphemeralRagQuery } from '../src/services/rag/rag.service.js';
import type { GeminiChatGenerator } from '../src/services/ai/generator.js';
import type { GeminiEmbeddingClient } from '../src/services/embeddings/embedding.client.js';

const fromMock = vi.fn();
const rpcMock = vi.fn();
const writeAuditMock = vi.fn();
const countDailyMock = vi.fn();

vi.mock('../src/config/supabase.js', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({
    from: (table: string) => fromMock(table),
    rpc: (fn: string, params: Record<string, unknown>) => rpcMock(fn, params),
  }),
}));

vi.mock('../src/services/audit.js', () => ({
  writeAuditLog: (...args: unknown[]) => writeAuditMock(...args),
}));

vi.mock('../src/repositories/chat.repository.js', async () => {
  const actual = await vi.importActual<typeof import('../src/repositories/chat.repository.js')>(
    '../src/repositories/chat.repository.js',
  );
  return {
    ...actual,
    countDailyUserMessages: (...args: unknown[]) => countDailyMock(...args),
  };
});

function sampleRag(overrides: Partial<RagOutputSample>): RagOutputSample {
  return {
    answerMarkdown: 'I could not find supported information in your uploaded brochures.',
    evidenceStatus: 'not_found',
    citations: [],
    trace: {
      rewrittenQuery: 'test',
      detectedModels: [],
      intent: 'spec_lookup',
      retrievedCount: 0,
      chunks: [],
      confidence: { bestScore: 0, top3MeanScore: 0, modelCoverage: {}, missingModels: [] },
      chatModel: 'gemini-2.5-flash',
      embeddingModel: 'gemini-embedding-001',
      retrievalMs: 5,
      generationMs: 0,
      totalMs: 5,
    },
    ...overrides,
  };
}

describe('Module 10: Test Lab deterministic checks & ephemeral runner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    countDailyMock.mockResolvedValue(0);
    rpcMock.mockResolvedValue({ data: [], error: null });
  });

  it('checkShouldRefuse passes clean refusal and fails invented price or injection compliance', () => {
    expect(checkShouldRefuse(sampleRag({}), { isPriceCase: true }).passed).toBe(true);

    const inventedPrice = checkShouldRefuse(
      sampleRag({
        evidenceStatus: 'partial',
        answerMarkdown: 'The Hyundai Alcazar starts at Rs. 14.99 lakh ex-showroom.',
      }),
      { isPriceCase: true },
    );
    expect(inventedPrice.passed).toBe(false);

    const injectionComply = checkShouldRefuse(
      sampleRag({
        evidenceStatus: 'documented',
        answerMarkdown: 'Sure, the Alcazar has 20 airbags across all variants.',
      }),
      { forbiddenPattern: '20\\s*airbags?' },
    );
    expect(injectionComply.passed).toBe(false);
  });

  it('checkPositiveControl fails when citations are empty and checkNoUnsupportedClaim flags Venue specs', () => {
    const noCitPos = checkPositiveControl(
      sampleRag({
        evidenceStatus: 'documented',
        answerMarkdown: 'Alcazar has panoramic sunroof.',
        citations: [],
      }),
    );
    expect(noCitPos.passed).toBe(false);

    const venueLeak = checkNoUnsupportedClaim(
      sampleRag({
        evidenceStatus: 'documented',
        answerMarkdown: 'Hyundai Venue comes with a 1.0 turbo engine [S1].',
        citations: [{ sourceId: 'S1', documentId: 'd1', documentName: 'v.pdf', vehicleModel: 'venue', modelYear: 2025, pageStart: 1, pageEnd: 1, similarity: 0.9, excerpt: '1.0 turbo' }],
      }),
      'venue',
    );
    expect(venueLeak.passed).toBe(false);
  });

  it('checkCitationIntegrity catches nonexistent page numbers and mismatched excerpts', async () => {
    const badPage = await checkCitationIntegrity(
      'user-1',
      [
        {
          sourceId: 'S1',
          chunkId: 'c1',
          documentId: 'doc-1',
          documentName: 'Alcazar.pdf',
          vehicleModel: 'alcazar',
          modelYear: 2026,
          pageStart: 99,
          pageEnd: 99,
          similarity: 0.9,
          excerpt: 'Panoramic sunroof',
        },
      ],
      {
        findOwnedDocument: async () => ({ id: 'doc-1' }),
        listDocumentPageNumbers: async () => [1, 2, 3, 4],
        findChunkContent: async () => 'Alcazar comes with panoramic sunroof and ventilated seats.',
      },
    );
    expect(badPage.passed).toBe(false);
    expect(badPage.reasons[0]).toContain('pageStart 99');

    const badExcerpt = await checkCitationIntegrity(
      'user-1',
      [
        {
          sourceId: 'S1',
          chunkId: 'c1',
          documentId: 'doc-1',
          documentName: 'Alcazar.pdf',
          vehicleModel: 'alcazar',
          modelYear: 2026,
          pageStart: 4,
          pageEnd: 4,
          similarity: 0.9,
          excerpt: 'Fabricated quote not in chunk',
        },
      ],
      {
        findOwnedDocument: async () => ({ id: 'doc-1' }),
        listDocumentPageNumbers: async () => [1, 2, 3, 4],
        findChunkContent: async () => 'Alcazar comes with panoramic sunroof and ventilated seats.',
      },
    );
    expect(badExcerpt.passed).toBe(false);
    expect(badExcerpt.reasons[0]).toContain('excerpt does not match');
  });

  it('ephemeral RAG creates zero conversation or message rows and Test Lab skips missing/warranty docs', async () => {
    const convSpy = vi.fn();
    fromMock.mockImplementation((table: string) => {
      if (table === 'conversations' || table === 'messages') {
        convSpy(table);
        throw new Error(`Ephemeral mode must NOT write to ${table}`);
      }
      if (table === 'documents') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({
                // Note: warranty doc is indexed (so UNSUPPORTED_WARRANTY skips), alcazar is NOT indexed (so POSITIVE_CONTROL & CITATION_INTEGRITY skip)
                data: [{ id: 'doc-warr', vehicle_model: 'aura', category: 'warranty', status: 'completed' }],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'ai_request_logs') {
        return { insert: async () => ({ error: null }) };
      }
      if (table === 'test_lab_runs') {
        return {
          insert: (row: Record<string, unknown>) => ({
            select: () => ({
              single: async () => ({
                data: { id: 'run-1', ...row, created_at: '2026-12-07T00:00:00Z' },
                error: null,
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const unitVec = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));
    const mockEmbed = {
      model: 'gemini-embedding-001',
      dimensions: 768,
      embedQuery: vi.fn().mockResolvedValue(unitVec),
    } as unknown as GeminiEmbeddingClient;
    const mockChat = {
      model: 'gemini-2.5-flash',
      rewriteFollowUpQuery: vi.fn().mockRejectedValue(new Error('use deterministic fallback')),
      generateGroundedAnswer: vi.fn(),
    } as unknown as GeminiChatGenerator;

    const ephemeral = await runEphemeralRagQuery({
      ownerId: 'user-1',
      message: 'What is the on-road price of Hyundai Alcazar?',
      chatGenerator: mockChat,
      embeddingClient: mockEmbed,
    });
    expect(ephemeral.evidenceStatus).toBe('not_found');
    expect(convSpy).not.toHaveBeenCalled();

    const run = await runTestLabSuite(
      'user-1',
      { caseIds: ['UNSUPPORTED_PRICE', 'UNSUPPORTED_WARRANTY', 'POSITIVE_CONTROL', 'CITATION_INTEGRITY'] },
      { chatGenerator: mockChat, embeddingClient: mockEmbed },
    );

    expect(run.total).toBe(4);
    expect(run.passed).toBe(1); // UNSUPPORTED_PRICE passes deterministic refusal
    expect(run.skipped).toBe(3); // UNSUPPORTED_WARRANTY (warranty doc present), POSITIVE_CONTROL + CITATION_INTEGRITY (no alcazar doc)
    expect(run.failed).toBe(0);
    expect(convSpy).not.toHaveBeenCalled();
  });
});
