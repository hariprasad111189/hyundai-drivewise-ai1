import { Router } from 'express';
import {
  compareVariantsHandler,
  compareVehiclesHandler,
  deleteSavedComparisonHandler,
  getSavedComparisonHandler,
  listSavedComparisonsHandler,
  saveComparisonHandler,
} from '../controllers/comparison.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createChatRateLimiter } from './chat.routes.js';

const comparisonRouter = Router();
const aiCompareLimiter = createChatRateLimiter();

comparisonRouter.use(requireAuth);
comparisonRouter.post('/', aiCompareLimiter, compareVehiclesHandler);
comparisonRouter.post('/variants', aiCompareLimiter, compareVariantsHandler);
comparisonRouter.post('/save', saveComparisonHandler);
comparisonRouter.get('/saved', listSavedComparisonsHandler);
comparisonRouter.get('/saved/:id', getSavedComparisonHandler);
comparisonRouter.delete('/saved/:id', deleteSavedComparisonHandler);

export { comparisonRouter };
