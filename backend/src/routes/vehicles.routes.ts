import { Router } from 'express';
import {
  getVehicleDetailHandler,
  getVehicleFeaturesHandler,
  getVehicleVariantsHandler,
  listVehiclesHandler,
} from '../controllers/vehicles.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createChatRateLimiter } from './chat.routes.js';

const vehiclesRouter = Router();
const aiExtractLimiter = createChatRateLimiter();

vehiclesRouter.use(requireAuth);
vehiclesRouter.get('/', listVehiclesHandler);
vehiclesRouter.get('/:slug', getVehicleDetailHandler);
vehiclesRouter.get('/:slug/features', aiExtractLimiter, getVehicleFeaturesHandler);
vehiclesRouter.get('/:slug/variants', aiExtractLimiter, getVehicleVariantsHandler);

export { vehiclesRouter };
