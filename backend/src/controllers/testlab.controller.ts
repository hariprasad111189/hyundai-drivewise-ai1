import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/error-handler.js';
import {
  getTestLabRunForOwner,
  listTestLabCases,
  listTestLabRunsForOwner,
  runTestLabSuite,
} from '../services/testlab/testlab.service.js';
import { sendSuccess } from '../utils/response.js';
import { conversationPaginationSchema, uuidParamSchema } from '../validators/chat.validators.js';

const runTestLabSchema = z
  .object({
    caseIds: z.array(z.string().trim().min(1)).max(20).optional(),
    custom: z
      .object({
        question: z.string().trim().min(3, 'Question must be at least 3 characters').max(500),
        expectRefusal: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict();

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}

export function getTestLabCasesHandler(_req: Request, res: Response): void {
  sendSuccess(res, { items: listTestLabCases() });
}

export async function postTestLabRunHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = runTestLabSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid Test Lab run payload',
      );
    }

    const run = await runTestLabSuite(user.id, parsed.data);
    sendSuccess(res, { item: run }, 201);
  } catch (error) {
    next(error);
  }
}

export async function listTestLabRunsHandler(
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
    const result = await listTestLabRunsForOwner(user.id, parsed.data.page, parsed.data.pageSize);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getTestLabRunHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsedId = uuidParamSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsedId.error.issues[0]?.message ?? 'Invalid ID');
    }
    const item = await getTestLabRunForOwner(user.id, parsedId.data);
    if (!item) {
      throw new AppError(404, 'NOT_FOUND', 'Test Lab run not found');
    }
    sendSuccess(res, { item });
  } catch (error) {
    next(error);
  }
}
