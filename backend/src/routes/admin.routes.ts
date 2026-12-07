import { Router } from 'express';
import {
  getAdminOverviewHandler,
  listAdminAuditLogsHandler,
  listAdminDocumentsHandler,
  listAdminJobsHandler,
  listAdminUsersHandler,
  patchAdminUserRoleHandler,
  retryAdminJobHandler,
} from '../controllers/admin.controller.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);
adminRouter.get('/overview', getAdminOverviewHandler);
adminRouter.get('/users', listAdminUsersHandler);
adminRouter.patch('/users/:id/role', patchAdminUserRoleHandler);
adminRouter.get('/documents', listAdminDocumentsHandler);
adminRouter.get('/jobs', listAdminJobsHandler);
adminRouter.post('/jobs/:id/retry', retryAdminJobHandler);
adminRouter.get('/audit-logs', listAdminAuditLogsHandler);

export { adminRouter };
