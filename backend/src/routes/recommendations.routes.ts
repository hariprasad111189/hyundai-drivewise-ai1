import { Router } from 'express';
import {
  deleteRecommendationHandler,
  getCustomerPreferencesHandler,
  getRecommendationHandler,
  listRecommendationsHandler,
  postRecommendationHandler,
} from '../controllers/recommendations.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createChatRateLimiter } from './chat.routes.js';

const recommendationsRouter = Router();
const aiRecommendationLimiter = createChatRateLimiter();

recommendationsRouter.use(requireAuth);
recommendationsRouter.post('/', aiRecommendationLimiter, postRecommendationHandler);
recommendationsRouter.get('/', listRecommendationsHandler);
recommendationsRouter.get('/:id', getRecommendationHandler);
recommendationsRouter.delete('/:id', deleteRecommendationHandler);

const customerPreferencesRouter = Router();
customerPreferencesRouter.use(requireAuth);
customerPreferencesRouter.get('/', getCustomerPreferencesHandler);

export { customerPreferencesRouter, recommendationsRouter };
