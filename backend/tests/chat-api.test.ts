import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  deleteConversationHandler,
  getConversationHandler,
  postChatHandler,
  renameConversationHandler,
} from '../src/controllers/chat.controller.js';
import { errorHandler } from '../src/middleware/error-handler.js';
import { createChatRateLimiter } from '../src/routes/chat.routes.js';
import { AiGenerationError } from '../src/services/ai/generator.js';
import { EmbeddingApiError } from '../src/services/embeddings/errors.js';
import { RetrievalError } from '../src/services/rag/retriever.js';
import { redactSensitiveText } from '../src/utils/redact.js';

const findConvForOwner = vi.fn();
const renameConvForOwner = vi.fn();
const deleteConvForOwner = vi.fn();
const countDailyUserMessages = vi.fn();
const createConv = vi.fn();
const listMsgs = vi.fn();
const insertMsg = vi.fn();
const insertSources = vi.fn();
const touchConv = vi.fn();
const listSources = vi.fn();
const writeAuditLog = vi.fn();
const runRagPipeline = vi.fn();

vi.mock('../src/repositories/chat.repository.js', async () => {
  const actual = await vi.importActual<typeof import('../src/repositories/chat.repository.js')>(
    '../src/repositories/chat.repository.js',
  );
  return {
    ChatPersistenceError: actual.ChatPersistenceError,
    findConversationForOwner: (...args: unknown[]) => findConvForOwner(...args),
    renameConversationForOwner: (...args: unknown[]) => renameConvForOwner(...args),
    deleteConversationForOwner: (...args: unknown[]) => deleteConvForOwner(...args),
    countDailyUserMessages: (...args: unknown[]) => countDailyUserMessages(...args),
    createConversation: (...args: unknown[]) => createConv(...args),
    listConversationsForOwner: vi.fn(),
    listMessagesForConversation: (...args: unknown[]) => listMsgs(...args),
    insertMessage: (...args: unknown[]) => insertMsg(...args),
    insertMessageSources: (...args: unknown[]) => insertSources(...args),
    touchConversation: (...args: unknown[]) => touchConv(...args),
    listSourcesForMessages: (...args: unknown[]) => listSources(...args),
  };
});

vi.mock('../src/services/audit.js', () => ({
  writeAuditLog: (...args: unknown[]) => writeAuditLog(...args),
}));

vi.mock('../src/services/rag/rag.service.js', () => ({
  runRagPipeline: (...args: unknown[]) => runRagPipeline(...args),
}));

const userA = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  email: 'a@example.com',
  full_name: 'User A',
  role: 'user' as const,
};

const userB = {
  id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  email: 'b@example.com',
  full_name: 'User B',
  role: 'user' as const,
};

const convId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

function makeRes() {
  const res: Record<string, unknown> = {
    statusCode: 200,
    headers: {} as Record<string, string>,
  };
  res.status = vi.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = vi.fn((body: unknown) => {
    res.body = body;
    return res;
  });
  res.send = vi.fn((body: unknown) => {
    res.body = body;
    return res;
  });
  res.setHeader = vi.fn((k: string, v: string) => {
    (res.headers as Record<string, string>)[k] = v;
  });
  res.getHeader = vi.fn((k: string) => (res.headers as Record<string, string>)[k]);
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe('chat & conversations owner isolation + rate limits', () => {
  beforeEach(() => {
    findConvForOwner.mockReset();
    renameConvForOwner.mockReset();
    deleteConvForOwner.mockReset();
    countDailyUserMessages.mockReset();
    createConv.mockReset();
    listMsgs.mockReset();
    insertMsg.mockReset();
    insertSources.mockReset();
    touchConv.mockReset();
    listSources.mockReset();
    writeAuditLog.mockReset();
    runRagPipeline.mockReset();
  });

  it('returns 404 when user B reads, renames, deletes, or posts to user A conversation', async () => {
    findConvForOwner.mockResolvedValue(null);
    renameConvForOwner.mockResolvedValue(null);
    deleteConvForOwner.mockResolvedValue(false);
    countDailyUserMessages.mockResolvedValue(0);

    const nextGet = vi.fn();
    await getConversationHandler(
      { user: userB, params: { id: convId } } as unknown as Request,
      makeRes(),
      nextGet as unknown as NextFunction,
    );
    expect(nextGet).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, code: 'NOT_FOUND' }));

    const nextPatch = vi.fn();
    await renameConversationHandler(
      { user: userB, params: { id: convId }, body: { title: 'Hijack' } } as unknown as Request,
      makeRes(),
      nextPatch as unknown as NextFunction,
    );
    expect(nextPatch).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, code: 'NOT_FOUND' }));

    const nextDelete = vi.fn();
    await deleteConversationHandler(
      { user: userB, params: { id: convId } } as unknown as Request,
      makeRes(),
      nextDelete as unknown as NextFunction,
    );
    expect(nextDelete).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, code: 'NOT_FOUND' }));

    const nextPost = vi.fn();
    await postChatHandler(
      {
        user: userB,
        body: { conversationId: convId, message: 'Follow up' },
      } as unknown as Request,
      makeRes(),
      nextPost as unknown as NextFunction,
    );
    expect(nextPost).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, code: 'NOT_FOUND' }));
  });

  it('returns 429 when daily message limit is reached', async () => {
    countDailyUserMessages.mockResolvedValue(200);
    const next = vi.fn();

    await postChatHandler(
      { user: userA, body: { message: 'Tell me about Creta' } } as unknown as Request,
      makeRes(),
      next as unknown as NextFunction,
    );

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 429, code: 'DAILY_LIMIT_EXCEEDED' }),
    );
  });

  it('hourly express-rate-limit middleware returns 429 when limit exceeded', async () => {
    const limiter = createChatRateLimiter(1);
    const req1 = { user: userA, ip: '127.0.0.1', headers: {}, app: { get: () => false } } as unknown as Request;
    const res1 = makeRes();
    const next1 = vi.fn();

    await limiter(req1, res1, next1 as unknown as NextFunction);
    expect(next1).toHaveBeenCalledTimes(1);

    const req2 = { user: userA, ip: '127.0.0.1', headers: {}, app: { get: () => false } } as unknown as Request;
    const res2 = makeRes();
    const next2 = vi.fn();

    await limiter(req2, res2, next2 as unknown as NextFunction);
    expect(next2).not.toHaveBeenCalled();
    expect(res2.statusCode).toBe(429);
    expect(res2.body).toMatchObject({
      success: false,
      error: { code: 'RATE_LIMIT_EXCEEDED' },
    });
  });

  it('returns 401 for unauthenticated POST /api/chat', async () => {
    const next = vi.fn();
    await postChatHandler(
      { body: { message: 'What are the main features of Hyundai Alcazar?' } } as unknown as Request,
      makeRes(),
      next as unknown as NextFunction,
    );
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401, code: 'UNAUTHORIZED' }));
  });

  it('succeeds for authenticated user, persists messages/sources, and returns citations', async () => {
    countDailyUserMessages.mockResolvedValue(0);
    createConv.mockResolvedValue({
      id: convId,
      user_id: userA.id,
      title: 'What are the main features of Hyundai Alcazar?',
      created_at: '2026-12-06T00:00:00Z',
      updated_at: '2026-12-06T00:00:00Z',
    });
    insertMsg
      .mockResolvedValueOnce({
        id: 'msg-user-1',
        conversation_id: convId,
        role: 'user',
        content: 'What are the main features of Hyundai Alcazar?',
        metadata: {},
        created_at: '2026-12-06T00:00:00Z',
      })
      .mockResolvedValueOnce({
        id: 'msg-asst-1',
        conversation_id: convId,
        role: 'assistant',
        content: 'Alcazar includes panoramic sunroof [S1].',
        metadata: { evidenceStatus: 'documented' },
        created_at: '2026-12-06T00:00:01Z',
      });
    insertSources.mockResolvedValue([]);
    touchConv.mockResolvedValue(undefined);

    const citation = {
      sourceId: 'S1',
      chunkId: 'chunk-1',
      documentId: 'doc-alcazar',
      documentName: 'Hyundai Alcazar Brochure',
      vehicleModel: 'alcazar',
      modelYear: 2024,
      pageStart: 3,
      pageEnd: 3,
      similarity: 0.88,
      excerpt: 'Panoramic sunroof and ventilated front seats.',
    };
    runRagPipeline.mockResolvedValue({
      answerMarkdown: 'Alcazar includes panoramic sunroof [S1].',
      evidenceStatus: 'documented',
      citations: [citation],
      followUps: ['Compare Hyundai Creta and Alcazar.'],
      missingInformation: [],
      detectedModels: ['alcazar'],
      trace: {
        rewrittenQuery: 'What are the main features of Hyundai Alcazar?',
        detectedModels: ['alcazar'],
        intent: 'feature_list',
        retrievedCount: 1,
        chunks: [],
        confidence: { bestScore: 0.88, top3MeanScore: 0.88, modelCoverage: { alcazar: 1 }, missingModels: [] },
        chatModel: 'gemini-3.8-flash',
        embeddingModel: 'gemini-embedding-001',
        retrievalMs: 12,
        generationMs: 85,
        totalMs: 100,
      },
    });

    const res = makeRes();
    const next = vi.fn();
    await postChatHandler(
      {
        user: userA,
        body: { message: 'What are the main features of Hyundai Alcazar?' },
      } as unknown as Request,
      res,
      next as unknown as NextFunction,
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      data: {
        conversationId: convId,
        evidenceStatus: 'documented',
        citations: [expect.objectContaining({ sourceId: 'S1', pageStart: 3 })],
      },
    });
    expect(insertSources).toHaveBeenCalledWith('msg-asst-1', [citation]);
    expect(touchConv).toHaveBeenCalledWith(convId);
  });

  it('distinguishes embedding auth/config failure as non-retryable 503 AI_CONFIG_ERROR (actual root cause)', async () => {
    countDailyUserMessages.mockResolvedValue(0);
    createConv.mockResolvedValue({ id: convId, user_id: userA.id, title: 'Alcazar', created_at: '', updated_at: '' });
    insertMsg.mockResolvedValue({ id: 'm1', conversation_id: convId, role: 'user', content: 'q', metadata: {}, created_at: '' });
    runRagPipeline.mockRejectedValue(
      new EmbeddingApiError('EMBEDDING_CONFIG_ERROR', 'Gemini API authentication failed. Verify GEMINI_API_KEY.', true),
    );

    const next = vi.fn();
    await postChatHandler(
      { user: userA, body: { message: 'What are the features of Alcazar?' } } as unknown as Request,
      makeRes(),
      next as unknown as NextFunction,
    );

    const errArg = next.mock.calls[0]?.[0];
    expect(errArg).toMatchObject({
      statusCode: 503,
      code: 'AI_CONFIG_ERROR',
      retryable: false,
    });

    const res = makeRes();
    errorHandler(errArg, { requestId: 'req-1' } as unknown as Request, res, vi.fn() as unknown as NextFunction);
    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({
      success: false,
      error: {
        code: 'AI_CONFIG_ERROR',
        retryable: false,
      },
    });
  });

  it('distinguishes Supabase retrieval, Gemini API, invalid JSON, timeout, rate limit, and persistence errors', async () => {
    const { ChatPersistenceError } = await import('../src/repositories/chat.repository.js');

    const cases: Array<{
      name: string;
      arrange: () => void;
      expectedStatus: number;
      expectedCode: string;
      expectedRetryable: boolean;
    }> = [
      {
        name: 'Supabase retrieval failure',
        arrange: () => {
          countDailyUserMessages.mockResolvedValue(0);
          createConv.mockResolvedValue({ id: convId, user_id: userA.id, title: 'Q', created_at: '', updated_at: '' });
          insertMsg.mockResolvedValue({ id: 'm1', conversation_id: convId, role: 'user', content: 'q', metadata: {}, created_at: '' });
          runRagPipeline.mockRejectedValue(new RetrievalError('RETRIEVAL_FAILED', 'Hybrid retrieval failed: rpc timeout'));
        },
        expectedStatus: 503,
        expectedCode: 'RETRIEVAL_FAILED',
        expectedRetryable: true,
      },
      {
        name: 'Gemini invalid structured response',
        arrange: () => {
          countDailyUserMessages.mockResolvedValue(0);
          createConv.mockResolvedValue({ id: convId, user_id: userA.id, title: 'Q', created_at: '', updated_at: '' });
          insertMsg.mockResolvedValue({ id: 'm1', conversation_id: convId, role: 'user', content: 'q', metadata: {}, created_at: '' });
          runRagPipeline.mockRejectedValue(new AiGenerationError('AI_INVALID_RESPONSE', 'Bad schema', false));
        },
        expectedStatus: 502,
        expectedCode: 'AI_INVALID_RESPONSE',
        expectedRetryable: true,
      },
      {
        name: 'Gemini timeout',
        arrange: () => {
          countDailyUserMessages.mockResolvedValue(0);
          createConv.mockResolvedValue({ id: convId, user_id: userA.id, title: 'Q', created_at: '', updated_at: '' });
          insertMsg.mockResolvedValue({ id: 'm1', conversation_id: convId, role: 'user', content: 'q', metadata: {}, created_at: '' });
          runRagPipeline.mockRejectedValue(new AiGenerationError('AI_TIMEOUT', 'Timed out', false));
        },
        expectedStatus: 504,
        expectedCode: 'AI_TIMEOUT',
        expectedRetryable: true,
      },
      {
        name: 'Gemini rate limited',
        arrange: () => {
          countDailyUserMessages.mockResolvedValue(0);
          createConv.mockResolvedValue({ id: convId, user_id: userA.id, title: 'Q', created_at: '', updated_at: '' });
          insertMsg.mockResolvedValue({ id: 'm1', conversation_id: convId, role: 'user', content: 'q', metadata: {}, created_at: '' });
          runRagPipeline.mockRejectedValue(new AiGenerationError('AI_RATE_LIMITED', '429', false));
        },
        expectedStatus: 429,
        expectedCode: 'AI_RATE_LIMITED',
        expectedRetryable: true,
      },
      {
        name: 'Gemini permanent API rejection',
        arrange: () => {
          countDailyUserMessages.mockResolvedValue(0);
          createConv.mockResolvedValue({ id: convId, user_id: userA.id, title: 'Q', created_at: '', updated_at: '' });
          insertMsg.mockResolvedValue({ id: 'm1', conversation_id: convId, role: 'user', content: 'q', metadata: {}, created_at: '' });
          runRagPipeline.mockRejectedValue(new AiGenerationError('AI_GENERATION_FAILED', 'Model not found', true));
        },
        expectedStatus: 502,
        expectedCode: 'AI_GENERATION_FAILED',
        expectedRetryable: false,
      },
      {
        name: 'Message persistence failure',
        arrange: () => {
          countDailyUserMessages.mockResolvedValue(0);
          createConv.mockResolvedValue({ id: convId, user_id: userA.id, title: 'Q', created_at: '', updated_at: '' });
          insertMsg
            .mockResolvedValueOnce({ id: 'm1', conversation_id: convId, role: 'user', content: 'q', metadata: {}, created_at: '' })
            .mockRejectedValueOnce(new ChatPersistenceError('insert_message', 'DB write failed'));
          runRagPipeline.mockResolvedValue({
            answerMarkdown: 'Answer',
            evidenceStatus: 'documented',
            citations: [],
            followUps: [],
            missingInformation: [],
            detectedModels: [],
            trace: {},
          });
        },
        expectedStatus: 503,
        expectedCode: 'CHAT_PERSISTENCE_FAILED',
        expectedRetryable: true,
      },
    ];

    for (const testCase of cases) {
      countDailyUserMessages.mockReset();
      createConv.mockReset();
      insertMsg.mockReset();
      runRagPipeline.mockReset();
      testCase.arrange();

      const next = vi.fn();
      await postChatHandler(
        { user: userA, body: { message: 'Tell me about Alcazar' } } as unknown as Request,
        makeRes(),
        next as unknown as NextFunction,
      );

      expect(next, testCase.name).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: testCase.expectedStatus,
          code: testCase.expectedCode,
          retryable: testCase.expectedRetryable,
        }),
      );
    }
  });

  it('redacts Gemini and Supabase secret tokens from sanitized messages', () => {
    const raw =
      'Failed with key=AIzaSyDummySecretValue123456 and sb_secret_DummySupabaseSecretValue and Bearer eyJhbGciOiJIUzI1NiJ9.payload123456.sig123456';
    const redacted = redactSensitiveText(raw);
    expect(redacted).not.toContain('AIzaSy');
    expect(redacted).not.toContain('sb_secret_');
    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
  });
});
