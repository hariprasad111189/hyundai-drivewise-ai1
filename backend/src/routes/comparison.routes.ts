import { Router } from 'express';
import {
  compareVariantsHandler,
  compareVehiclesHandler,
} from '../controllers/comparison.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createChatRateLimiter } from './chat.routes.js';

const comparisonRouter = Router();
const aiCompareLimiter = createChatRateLimiter();

comparisonRouter.use(requireAuth);
comparisonRouter.post('/', aiCompareLimiter, compareVehiclesHandler);
comparisonRouter.post('/variants', aiCompareLimiter, compareVariantsHandler);

export { comparisonRouter };
