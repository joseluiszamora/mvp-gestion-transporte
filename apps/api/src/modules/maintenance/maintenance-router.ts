import { json } from 'express';
import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, guardWeb, requireActor } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import {
  completeOrderInput,
  createOrderInput,
  createPlanInput,
  createWorkshopInput,
  maintenanceStatus,
  maintenanceType,
  updateOrderInput,
  updatePlanInput,
  updateWorkshopInput,
} from './maintenance-input.js';
import { MaintenanceError } from './maintenance-service.js';
import type { MaintenanceService } from './maintenance-service.js';

const id = z.uuid();

const maintenanceErrors: typeof authErrors = (error, request, response, next) => {
  authErrors(
    error instanceof MaintenanceError
      ? new AuthError(error.status, error.code, error.message)
      : error,
    request,
    response,
    next,
  );
};

export function createMaintenanceRouter(
  auth: AuthService,
  service: MaintenanceService,
  origins: ReadonlySet<string>,
) {
  const router = createManagementRouter(origins);
  const body = json({ limit: '64kb' });
  router.use(requireActor(auth));

  router.get('/alerts', async (_request, response) => {
    response.json({ data: await service.listAlerts(response.locals.actor) });
  });

  router.get('/workshops', async (request, response) => {
    const includeInactive = request.query.includeInactive === 'true';
    response.json({ data: await service.listWorkshops(response.locals.actor, includeInactive) });
  });

  router.post('/workshops', body, async (request, response) => {
    guardWeb(request, origins);
    const input = createWorkshopInput.parse(request.body);
    response.status(201).json(await service.createWorkshop(response.locals.actor, input, response.locals.requestId));
  });

  router.patch('/workshops/:id', body, async (request, response) => {
    guardWeb(request, origins);
    const input = updateWorkshopInput.parse(request.body);
    response.json(await service.updateWorkshop(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.get('/plans', async (request, response) => {
    const vehicleId = typeof request.query.vehicleId === 'string' && request.query.vehicleId ? id.parse(request.query.vehicleId) : undefined;
    const includeInactive = request.query.includeInactive === 'true';
    response.json({ data: await service.listPlans(response.locals.actor, vehicleId, includeInactive) });
  });

  router.post('/plans', body, async (request, response) => {
    guardWeb(request, origins);
    const input = createPlanInput.parse(request.body);
    response.status(201).json(await service.createPlan(response.locals.actor, input, response.locals.requestId));
  });

  router.patch('/plans/:id', body, async (request, response) => {
    guardWeb(request, origins);
    const input = updatePlanInput.parse(request.body);
    response.json(await service.updatePlan(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.get('/orders', async (request, response) => {
    const query = z.strictObject({
      vehicleId: id.optional(),
      status: maintenanceStatus.optional(),
      type: maintenanceType.optional(),
    }).parse(request.query);
    response.json({ data: await service.listOrders(response.locals.actor, query) });
  });

  router.post('/orders', body, async (request, response) => {
    guardWeb(request, origins);
    const input = createOrderInput.parse(request.body);
    response.status(201).json(await service.createOrder(response.locals.actor, input, response.locals.requestId));
  });

  router.patch('/orders/:id', body, async (request, response) => {
    guardWeb(request, origins);
    const input = updateOrderInput.parse(request.body);
    response.json(await service.updateOrder(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.post('/orders/:id/complete', body, async (request, response) => {
    guardWeb(request, origins);
    const input = completeOrderInput.parse(request.body);
    response.json(await service.completeOrder(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.use(maintenanceErrors);
  return router;
}
