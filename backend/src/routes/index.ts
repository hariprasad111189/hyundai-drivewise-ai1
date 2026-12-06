import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { chatRouter } from './chat.routes.js';
import { conversationsRouter } from './conversations.routes.js';
import { documentsRouter } from './documents.routes.js';
import { healthRouter } from './health.routes.js';
import { searchRouter } from './search.routes.js';

const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use(authRouter);
apiRouter.use('/documents', documentsRouter);
apiRouter.use('/search', searchRouter);
apiRouter.use('/chat', chatRouter);
apiRouter.use('/conversations', conversationsRouter);

export { apiRouter };
