import { Router } from 'express';
import {
  getTestLabCasesHandler,
  getTestLabRunHandler,
  listTestLabRunsHandler,
  postTestLabRunHandler,
} from '../controllers/testlab.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createChatRateLimiter } from './chat.routes.js';

const testLabRouter = Router();
const testLabRunLimiter = createChatRateLimiter(5);

testLabRouter.use(requireAuth);
testLabRouter.get('/cases', getTestLabCasesHandler);
testLabRouter.post('/run', testLabRunLimiter, postTestLabRunHandler);
testLabRouter.get('/runs', listTestLabRunsHandler);
testLabRouter.get('/runs/:id', getTestLabRunHandler);

export { testLabRouter };
