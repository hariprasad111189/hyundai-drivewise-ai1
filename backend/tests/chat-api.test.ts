import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  deleteConversationHandler,
  getConversationHandler,
  postChatHandler,
  renameConversationHandler,
} from '../src/controllers/chat.controller.js';
import { createChatRateLimiter } from '../src/routes/chat.routes.js';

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

vi.mock('../src/repositories/chat.repository.js', () => ({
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
}));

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
});
