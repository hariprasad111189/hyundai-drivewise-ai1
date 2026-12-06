import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { postChatHandler } from '../controllers/chat.controller.js';
import { requireAuth } from '../middleware/auth.js';

export function createChatRateLimiter(maxPerHour = env.AI_REQUESTS_PER_HOUR) {
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    max: maxPerHour,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.id ?? req.ip ?? 'anonymous',
    message: {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Hourly AI chat limit reached. Please try again later.',
      },
    },
  });
}

const chatRouter = Router();

chatRouter.use(requireAuth);
chatRouter.post('/', createChatRateLimiter(), postChatHandler);

export { chatRouter };
