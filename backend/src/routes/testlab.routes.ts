import { Router } from 'express';
import { env } from '../config/env.js';
import {
  getTestLabCasesHandler,
  getTestLabRunHandler,
  listTestLabRunsHandler,
  postTestLabRunHandler,
} from '../controllers/testlab.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createChatRateLimiter } from './chat.routes.js';

export function createTestLabRateLimiter(
  maxRuns = env.NODE_ENV === 'test' ? 10_000 : 5,
) {
  return createChatRateLimiter(maxRuns);
}

const testLabRouter = Router();
const testLabRunLimiter = createTestLabRateLimiter();

testLabRouter.use(requireAuth);
testLabRouter.get('/cases', getTestLabCasesHandler);
testLabRouter.post('/run', testLabRunLimiter, postTestLabRunHandler);
testLabRouter.get('/runs', listTestLabRunsHandler);
testLabRouter.get('/runs/:id', getTestLabRunHandler);

export { testLabRouter };
