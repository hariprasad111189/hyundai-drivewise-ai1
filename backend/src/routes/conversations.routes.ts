import { Router } from 'express';
import {
  deleteConversationHandler,
  getConversationHandler,
  listConversationsHandler,
  renameConversationHandler,
} from '../controllers/chat.controller.js';
import { requireAuth } from '../middleware/auth.js';

const conversationsRouter = Router();

conversationsRouter.use(requireAuth);
conversationsRouter.get('/', listConversationsHandler);
conversationsRouter.get('/:id', getConversationHandler);
conversationsRouter.patch('/:id', renameConversationHandler);
conversationsRouter.delete('/:id', deleteConversationHandler);

export { conversationsRouter };
