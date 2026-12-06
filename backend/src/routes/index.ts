import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { documentsRouter } from './documents.routes.js';
import { healthRouter } from './health.routes.js';

const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use(authRouter);
apiRouter.use('/documents', documentsRouter);

export { apiRouter };
