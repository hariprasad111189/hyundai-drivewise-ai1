import { Router } from 'express';
import { adminRouter } from './admin.routes.js';
import { analyticsRouter } from './analytics.routes.js';
import { authRouter } from './auth.routes.js';
import { chatRouter } from './chat.routes.js';
import { comparisonRouter } from './comparison.routes.js';
import { conversationsRouter } from './conversations.routes.js';
import { documentsRouter } from './documents.routes.js';
import { garageRouter } from './garage.routes.js';
import { healthRouter } from './health.routes.js';
import {
  customerPreferencesRouter,
  recommendationsRouter,
} from './recommendations.routes.js';
import { searchRouter } from './search.routes.js';
import { testLabRouter } from './testlab.routes.js';
import { vehiclesRouter } from './vehicles.routes.js';

const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use(authRouter);
apiRouter.use('/documents', documentsRouter);
apiRouter.use('/search', searchRouter);
apiRouter.use('/chat', chatRouter);
apiRouter.use('/conversations', conversationsRouter);
apiRouter.use('/vehicles', vehiclesRouter);
apiRouter.use('/comparison', comparisonRouter);
apiRouter.use('/recommendations', recommendationsRouter);
apiRouter.use('/customer-preferences', customerPreferencesRouter);
apiRouter.use('/garage', garageRouter);
apiRouter.use('/analytics', analyticsRouter);
apiRouter.use('/test-lab', testLabRouter);
apiRouter.use('/admin', adminRouter);

export { apiRouter };
