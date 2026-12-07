import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error-handler.js';
import {
  deleteConversation,
  getConversationDetail,
  listConversations,
  renameConversation,
  sendChatMessage,
} from '../services/rag/chat.service.js';
import { sendSuccess } from '../utils/response.js';
import {
  chatRequestSchema,
  conversationPaginationSchema,
  renameConversationSchema,
  uuidParamSchema,
} from '../validators/chat.validators.js';

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}

function parseConversationId(rawId: unknown): string {
  const parsed = uuidParamSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid ID');
  }
  return parsed.data;
}

export async function postChatHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid chat payload',
      );
    }

    const result = await sendChatMessage(user.id, parsed.data);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function listConversationsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = conversationPaginationSchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid pagination query',
      );
    }

    const result = await listConversations(
      user.id,
      parsed.data.page,
      parsed.data.pageSize,
      parsed.data.q,
    );
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getConversationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const conversationId = parseConversationId(req.params.id);
    const detail = await getConversationDetail(user.id, conversationId);
    sendSuccess(res, detail);
  } catch (error) {
    next(error);
  }
}

export async function renameConversationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const conversationId = parseConversationId(req.params.id);
    const parsed = renameConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid title',
      );
    }

    const updated = await renameConversation(user.id, conversationId, parsed.data.title);
    sendSuccess(res, updated);
  } catch (error) {
    next(error);
  }
}

export async function deleteConversationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const conversationId = parseConversationId(req.params.id);
    const result = await deleteConversation(user.id, conversationId);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}
