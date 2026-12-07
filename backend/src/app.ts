import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Request } from 'express';
import { parseFrontendOrigins, type Env } from './config/env.js';
import { AppError, errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createTimeoutMiddleware } from './middleware/timeout.js';
import { apiRouter } from './routes/index.js';
import { logger } from './utils/logger.js';

export function createApp(env: Env) {
  const app = express();
  const allowedOrigins = new Set(parseFrontendOrigins(env.FRONTEND_URL));

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      hsts:
        env.NODE_ENV === 'production'
          ? {
              maxAge: 31_536_000,
              includeSubDomains: true,
            }
          : false,
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin.replace(/\/+$/, ''))) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_ORIGIN_NOT_ALLOWED', 'Origin not allowed by CORS'));
      },
      credentials: false,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type', 'Accept', 'X-Request-Id'],
      maxAge: 86_400,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(requestIdMiddleware);
  app.use(createTimeoutMiddleware(env));

  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: env.NODE_ENV === 'test' ? 10_000 : 200,
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => req.path === '/api/health',
      message: {
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests, please try again later',
        },
      },
    }),
  );

  app.use(
    pinoHttp({
      logger,
      customProps: (req: Request) => ({
        requestId: req.requestId,
      }),
      serializers: {
        req(req: Request) {
          return {
            id: req.requestId,
            method: req.method,
            url: req.url,
            remoteAddress: req.ip,
          };
        },
        res(res) {
          return {
            statusCode: res.statusCode,
          };
        },
      },
      autoLogging: env.NODE_ENV !== 'test',
    }),
  );

  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
