import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/error-handler.js';
import {
  getAdminOverview,
  listAdminAuditLogs,
  listAdminDocuments,
  listAdminJobs,
  listAdminUsers,
  retryFailedJobByAdmin,
  updateUserRoleByAdmin,
} from '../services/admin/admin.service.js';
import { sendSuccess } from '../utils/response.js';
import { conversationPaginationSchema, uuidParamSchema } from '../validators/chat.validators.js';

const updateRoleSchema = z
  .object({
    role: z.enum(['user', 'admin']),
  })
  .strict();

const adminJobsQuerySchema = conversationPaginationSchema.extend({
  status: z.enum(['queued', 'running', 'completed', 'failed']).optional(),
});

const adminAuditQuerySchema = conversationPaginationSchema.extend({
  action: z.string().trim().max(80).optional(),
  userId: z.string().uuid().optional(),
});

function parseUuid(rawId: unknown): string {
  const parsed = uuidParamSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid ID');
  }
  return parsed.data;
}

export async function getAdminOverviewHandler(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await getAdminOverview();
    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
}

export async function listAdminUsersHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = conversationPaginationSchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid pagination query');
    }
    const data = await listAdminUsers(parsed.data.page, parsed.data.pageSize);
    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
}

export async function patchAdminUserRoleHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    const targetId = parseUuid(req.params.id);
    const parsed = updateRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Role must be "user" or "admin"');
    }
    const item = await updateUserRoleByAdmin(req.user.id, targetId, parsed.data.role);
    sendSuccess(res, { item });
  } catch (error) {
    next(error);
  }
}

export async function listAdminDocumentsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = conversationPaginationSchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid pagination query');
    }
    const data = await listAdminDocuments(parsed.data.page, parsed.data.pageSize);
    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
}

export async function listAdminJobsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = adminJobsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid jobs query parameters');
    }
    const data = await listAdminJobs(parsed.data.page, parsed.data.pageSize, parsed.data.status);
    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
}

export async function retryAdminJobHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    const jobId = parseUuid(req.params.id);
    const item = await retryFailedJobByAdmin(req.user.id, jobId);
    sendSuccess(res, { item });
  } catch (error) {
    next(error);
  }
}

export async function listAdminAuditLogsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = adminAuditQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid audit log filter parameters');
    }
    const data = await listAdminAuditLogs(parsed.data);
    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
}
