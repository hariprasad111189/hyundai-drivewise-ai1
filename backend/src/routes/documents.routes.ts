import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import {
  deleteDocumentHandler,
  getDocumentDownloadHandler,
  getDocumentHandler,
  getDocumentHistoryHandler,
  getDocumentPageHandler,
  getDocumentPreviewHandler,
  getDocumentStatsHandler,
  getDocumentStatusHandler,
  listDocumentChunksHandler,
  listDocumentPagesHandler,
  listDocumentsHandler,
  patchDocumentHandler,
  reprocessDocumentHandler,
  retryEmbeddingsHandler,
  uploadDocumentHandler,
} from '../controllers/documents.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { sendError } from '../utils/response.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_MB * 1024 * 1024,
    files: 1,
  },
});

export function createUploadRateLimiter(
  maxUploads = env.NODE_ENV === 'test' ? 10_000 : 20,
) {
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    max: maxUploads,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.id ?? req.ip ?? 'anonymous',
    message: {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many uploads, please try again later',
      },
    },
  });
}

const uploadRateLimit = createUploadRateLimiter();

function multerErrorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (!err) {
    next();
    return;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      sendError(
        res,
        413,
        'PAYLOAD_TOO_LARGE',
        `File exceeds maximum size of ${env.MAX_UPLOAD_MB}MB`,
      );
      return;
    }
    sendError(res, 400, 'VALIDATION_ERROR', err.message);
    return;
  }
  const message = err instanceof Error ? err.message : 'Invalid multipart upload request';
  sendError(res, 400, 'VALIDATION_ERROR', message);
}

const documentsRouter = Router();

documentsRouter.use(requireAuth);

documentsRouter.get('/stats', getDocumentStatsHandler);
documentsRouter.get('/', listDocumentsHandler);
documentsRouter.post(
  '/upload',
  uploadRateLimit,
  (req, res, next) => {
    upload.single('file')(req, res, (err) => multerErrorHandler(err, req, res, next));
  },
  uploadDocumentHandler,
);

documentsRouter.get('/:id', getDocumentHandler);
documentsRouter.get('/:id/status', getDocumentStatusHandler);
documentsRouter.get('/:id/preview', getDocumentPreviewHandler);
documentsRouter.get('/:id/download', getDocumentDownloadHandler);
documentsRouter.get('/:id/history', getDocumentHistoryHandler);
documentsRouter.get('/:id/pages', listDocumentPagesHandler);
documentsRouter.get('/:id/pages/:pageNumber', getDocumentPageHandler);
documentsRouter.get('/:id/chunks', listDocumentChunksHandler);
documentsRouter.patch('/:id', patchDocumentHandler);
documentsRouter.post('/:id/reprocess', reprocessDocumentHandler);
documentsRouter.post('/:id/retry-embeddings', retryEmbeddingsHandler);
documentsRouter.delete('/:id', deleteDocumentHandler);

export { documentsRouter };
