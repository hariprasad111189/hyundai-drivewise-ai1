import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { healthRouter } from './health.routes.js';

const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use(authRouter);

export { apiRouter };
