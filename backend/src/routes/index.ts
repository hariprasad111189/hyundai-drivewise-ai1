import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { documentsRouter } from './documents.routes.js';
import { healthRouter } from './health.routes.js';
import { searchRouter } from './search.routes.js';

const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use(authRouter);
apiRouter.use('/documents', documentsRouter);
apiRouter.use('/search', searchRouter);

export { apiRouter };
