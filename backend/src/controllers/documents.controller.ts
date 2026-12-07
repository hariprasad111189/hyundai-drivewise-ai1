import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/error-handler.js';
import {
  deleteDocument,
  getDocument,
  getDocumentHistory,
  getDocumentPage,
  getDocumentStats,
  getDocumentStatus,
  getDownloadUrl,
  getPreviewUrl,
  listDocumentChunks,
  listDocumentPages,
  listDocuments,
  reprocessDocument,
  retryEmbeddings,
  updateDocument,
  uploadDocument,
} from '../services/documents/document.service.js';
import { sendSuccess } from '../utils/response.js';
import { uuidParamSchema } from '../validators/chat.validators.js';
import {
  listDocumentsQuerySchema,
  paginationQuerySchema,
  updateDocumentSchema,
  uploadFieldsSchema,
} from '../validators/document.validators.js';

const pageNumberParamSchema = z.coerce.number().int().min(1).max(10_000);

function parseDocumentId(rawId: unknown): string {
  const parsed = uuidParamSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid document ID');
  }
  return parsed.data;
}

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}

export async function uploadDocumentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = uploadFieldsSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid upload fields',
      );
    }

    const document = await uploadDocument({
      ownerId: user.id,
      file: req.file as Express.Multer.File,
      fields: parsed.data,
    });

    sendSuccess(res, document, 201);
  } catch (error) {
    next(error);
  }
}

export async function listDocumentsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const parsed = listDocumentsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid list query',
      );
    }

    const result = await listDocuments(user.id, parsed.data);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getDocumentStatsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const stats = await getDocumentStats(user.id);
    sendSuccess(res, stats);
  } catch (error) {
    next(error);
  }
}

export async function getDocumentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const document = await getDocument(user.id, documentId);
    sendSuccess(res, document);
  } catch (error) {
    next(error);
  }
}

export async function getDocumentStatusHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const status = await getDocumentStatus(user.id, documentId);
    sendSuccess(res, status);
  } catch (error) {
    next(error);
  }
}

export async function getDocumentPreviewHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const result = await getPreviewUrl(user.id, documentId);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getDocumentDownloadHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const result = await getDownloadUrl(user.id, documentId);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function patchDocumentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const parsed = updateDocumentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid update payload',
      );
    }

    const document = await updateDocument(user.id, documentId, parsed.data);
    sendSuccess(res, document);
  } catch (error) {
    next(error);
  }
}

export async function reprocessDocumentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const document = await reprocessDocument(user.id, documentId);
    sendSuccess(res, document);
  } catch (error) {
    next(error);
  }
}

export async function retryEmbeddingsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const document = await retryEmbeddings(user.id, documentId);
    sendSuccess(res, document);
  } catch (error) {
    next(error);
  }
}

export async function deleteDocumentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const result = await deleteDocument(user.id, documentId);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getDocumentHistoryHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const jobs = await getDocumentHistory(user.id, documentId);
    sendSuccess(res, { items: jobs });
  } catch (error) {
    next(error);
  }
}

export async function listDocumentPagesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const parsed = paginationQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid pagination query',
      );
    }
    const result = await listDocumentPages(
      user.id,
      documentId,
      parsed.data.page,
      parsed.data.pageSize,
    );
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getDocumentPageHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const parsedPage = pageNumberParamSchema.safeParse(req.params.pageNumber);
    if (!parsedPage.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'pageNumber must be a positive integer');
    }
    const page = await getDocumentPage(user.id, documentId, parsedPage.data);
    sendSuccess(res, page);
  } catch (error) {
    next(error);
  }
}

export async function listDocumentChunksHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const documentId = parseDocumentId(req.params.id);
    const parsed = paginationQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid pagination query',
      );
    }
    const result = await listDocumentChunks(
      user.id,
      documentId,
      parsed.data.page,
      parsed.data.pageSize,
    );
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}
