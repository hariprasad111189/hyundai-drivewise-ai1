import { Router } from 'express';
import {
  deleteGarageVehicleHandler,
  getGarageRecentHandler,
  getGarageSummaryHandler,
  listGarageVehiclesHandler,
  postGarageRecentHandler,
  postGarageVehicleHandler,
} from '../controllers/garage.controller.js';
import { requireAuth } from '../middleware/auth.js';

const garageRouter = Router();

garageRouter.use(requireAuth);
garageRouter.post('/vehicles', postGarageVehicleHandler);
garageRouter.get('/vehicles', listGarageVehiclesHandler);
garageRouter.delete('/vehicles/:id', deleteGarageVehicleHandler);
garageRouter.get('/summary', getGarageSummaryHandler);
garageRouter.post('/recent', postGarageRecentHandler);
garageRouter.get('/recent', getGarageRecentHandler);

export { garageRouter };
