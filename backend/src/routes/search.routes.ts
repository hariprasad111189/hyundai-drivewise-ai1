import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { searchTestHandler } from '../controllers/search.controller.js';
import { requireAuth } from '../middleware/auth.js';

const searchTestRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 10_000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? req.ip ?? 'anonymous',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many search test requests, please try again later',
    },
  },
});

const searchRouter = Router();

searchRouter.use(requireAuth);
searchRouter.post('/test', searchTestRateLimit, searchTestHandler);

export { searchRouter };
