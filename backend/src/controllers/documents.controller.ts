import type { NextFunction, Request, Response } from 'express';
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
import {
  listDocumentsQuerySchema,
  paginationQuerySchema,
  updateDocumentSchema,
  uploadFieldsSchema,
} from '../validators/document.validators.js';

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
    const document = await getDocument(user.id, req.params.id as string);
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
    const status = await getDocumentStatus(user.id, req.params.id as string);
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
    const result = await getPreviewUrl(user.id, req.params.id as string);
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
    const result = await getDownloadUrl(user.id, req.params.id as string);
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
    const parsed = updateDocumentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid update payload',
      );
    }

    const document = await updateDocument(user.id, req.params.id as string, parsed.data);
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
    const document = await reprocessDocument(user.id, req.params.id as string);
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
    const document = await retryEmbeddings(user.id, req.params.id as string);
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
    const result = await deleteDocument(user.id, req.params.id as string);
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
    const jobs = await getDocumentHistory(user.id, req.params.id as string);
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
      req.params.id as string,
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
    const pageNumber = Number(req.params.pageNumber);
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      throw new AppError(400, 'VALIDATION_ERROR', 'pageNumber must be a positive integer');
    }
    const page = await getDocumentPage(user.id, req.params.id as string, pageNumber);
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
      req.params.id as string,
      parsed.data.page,
      parsed.data.pageSize,
    );
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}
