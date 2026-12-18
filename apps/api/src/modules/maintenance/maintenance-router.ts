import { json } from 'express';
import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, guardWeb, requireActor } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import {
  assignTemplateInput,
  completeOrderInput,
  createFaultReportInput,
  createOrderInput,
  createPlanInput,
  createTemplateInput,
  createWorkshopInput,
  faultReportStatus,
  faultSeverity,
  groupFaultsToOrderInput,
  maintenanceStatus,
  maintenanceType,
  orderServiceInput,
  transitionOrderInput,
  updateFaultReportInput,
  updateOrderInput,
  updatePlanInput,
  updateTemplateInput,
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

  router.get('/alerts', async (request, response) => {
    const includeSuspended = request.query.includeSuspended === 'true';
    response.json({ data: await service.listAlerts(response.locals.actor, includeSuspended) });
  });

  router.get('/templates', async (request, response) => {
    const includeInactive = request.query.includeInactive === 'true';
    response.json({ data: await service.listTemplates(response.locals.actor, includeInactive) });
  });

  router.post('/templates', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = createTemplateInput.parse(request.body);
    response.status(201).json(await service.createTemplate(response.locals.actor, input, response.locals.requestId));
  });

  router.patch('/templates/:id', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = updateTemplateInput.parse(request.body);
    response.json(await service.updateTemplate(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.post('/templates/:id/assign', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = assignTemplateInput.parse(request.body);
    response.status(201).json(await service.assignTemplate(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.get('/workshops', async (request, response) => {
    const includeInactive = request.query.includeInactive === 'true';
    response.json({ data: await service.listWorkshops(response.locals.actor, includeInactive) });
  });

  router.post('/workshops', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = createWorkshopInput.parse(request.body);
    response.status(201).json(await service.createWorkshop(response.locals.actor, input, response.locals.requestId));
  });

  router.patch('/workshops/:id', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = updateWorkshopInput.parse(request.body);
    response.json(await service.updateWorkshop(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.get('/plans', async (request, response) => {
    const vehicleId = typeof request.query.vehicleId === 'string' && request.query.vehicleId ? id.parse(request.query.vehicleId) : undefined;
    const includeInactive = request.query.includeInactive === 'true';
    response.json({ data: await service.listPlans(response.locals.actor, vehicleId, includeInactive) });
  });

  router.post('/plans', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = createPlanInput.parse(request.body);
    response.status(201).json(await service.createPlan(response.locals.actor, input, response.locals.requestId));
  });

  router.patch('/plans/:id', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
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
    if (request.get('origin')) guardWeb(request, origins);
    const input = createOrderInput.parse(request.body);
    response.status(201).json(await service.createOrder(response.locals.actor, input, response.locals.requestId));
  });

  router.patch('/orders/:id', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = updateOrderInput.parse(request.body);
    response.json(await service.updateOrder(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.post('/orders/:id/complete', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = completeOrderInput.parse(request.body);
    response.json(await service.completeOrder(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.post('/orders/:id/transition', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = transitionOrderInput.parse(request.body);
    response.json(await service.transitionOrder(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.get('/orders/:id/pdf', async (request, response) => {
    const { filename, buffer } = await service.renderOrderPdf(response.locals.actor, id.parse(request.params.id));
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
    response.send(buffer);
  });

  router.post('/orders/:id/interventions', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = orderServiceInput.parse(request.body);
    response.status(201).json(await service.addIntervention(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.delete('/orders/:id/interventions/:interventionId', async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    response.json(await service.deleteIntervention(
      response.locals.actor,
      id.parse(request.params.id),
      id.parse(request.params.interventionId),
      response.locals.requestId,
    ));
  });

  router.get('/fault-reports', async (request, response) => {
    const query = z.strictObject({
      vehicleId: id.optional(),
      status: faultReportStatus.optional(),
      severity: faultSeverity.optional(),
    }).parse(request.query);
    response.json({ data: await service.listFaultReports(response.locals.actor, query) });
  });

  router.post('/fault-reports', body, async (request, response) => {
    const input = createFaultReportInput.parse(request.body);
    response.status(201).json(await service.createFaultReport(response.locals.actor, input, response.locals.requestId));
  });

  router.patch('/fault-reports/:id', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = updateFaultReportInput.parse(request.body);
    response.json(await service.updateFaultReport(response.locals.actor, id.parse(request.params.id), input, response.locals.requestId));
  });

  router.post('/fault-reports/create-order', body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const input = groupFaultsToOrderInput.parse(request.body);
    response.status(201).json(await service.createOrderFromFaults(response.locals.actor, input, response.locals.requestId));
  });

  router.use(maintenanceErrors);
  return router;
}
