import { Router } from 'express';
import {
  getAnalyticsDashboardHandler,
  getAnalyticsDocumentsHandler,
  getAnalyticsRetrievalHandler,
} from '../controllers/analytics.controller.js';
import { requireAuth } from '../middleware/auth.js';

const analyticsRouter = Router();

analyticsRouter.use(requireAuth);
analyticsRouter.get('/dashboard', getAnalyticsDashboardHandler);
analyticsRouter.get('/documents', getAnalyticsDocumentsHandler);
analyticsRouter.get('/retrieval', getAnalyticsRetrievalHandler);

export { analyticsRouter };
