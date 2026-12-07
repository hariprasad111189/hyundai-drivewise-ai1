import { Router, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import {
  adminPing,
  deleteMe,
  getMe,
  logout,
  patchMe,
  protectedPing,
} from '../controllers/auth.controller.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { env } from '../config/env.js';

export function createAuthRateLimiter(
  maxRequests = env.NODE_ENV === 'test' ? 10_000 : 40,
) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: maxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many authentication requests, please try again later',
      },
    },
  });
}

export function createAuthRouter(authRateLimit: RequestHandler = createAuthRateLimiter()) {
  const authRouter = Router();
  authRouter.use('/auth', authRateLimit);

  authRouter.get('/auth/me', requireAuth, getMe);
  authRouter.patch('/auth/me', requireAuth, patchMe);
  authRouter.delete('/auth/me', requireAuth, deleteMe);
  authRouter.post('/auth/logout', requireAuth, logout);

  /** Middleware proof route — not for product UI. */
  authRouter.get('/protected-ping', requireAuth, protectedPing);

  /** Admin middleware proof route — not for product UI. */
  authRouter.get('/admin-ping', requireAuth, requireAdmin, adminPing);

  return authRouter;
}

export const authRouter = createAuthRouter();
