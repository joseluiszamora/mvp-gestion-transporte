import { json } from 'express';
import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, guardWeb, requireActor, requirePermission } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { assignmentInput, createVehicle, documentInput, odometerInput, patchVehicle, vehiclePermissions, vehicleStatus } from './vehicle-input.js';
import { VehicleError } from './vehicle-repository.js';
import type { VehicleService } from './vehicle-service.js';

const id = z.uuid();
const page = {
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).default(25),
  cursor: id.optional(),
};
const pagination = z.strictObject(page);
const filters = z.strictObject({ ...page, status: vehicleStatus.optional(), search: z.string().trim().min(1).max(40).optional() });

function paged<T extends { id: string }>(rows: T[], limit: number) {
  const data = rows.slice(0, limit);
  return { data, nextCursor: rows.length > limit ? data.at(-1)?.id : null };
}

const vehicleErrors: typeof authErrors = (error, request, response, next) => {
  authErrors(error instanceof VehicleError ? new AuthError(error.status, error.code, error.message) : error, request, response, next);
};

export function createVehicleRouter(auth: AuthService, service: VehicleService, origins: ReadonlySet<string>) {
  const router = createManagementRouter(origins);
  const manage = requirePermission(auth, vehiclePermissions.manage);
  const body = json({ limit: '16kb' });
  router.use(requireActor(auth));

  router.get('/', async (request, response) => {
    const query = filters.parse(request.query);
    response.json(paged(await service.list(response.locals.actor, query), query.limit));
  });
  router.get('/assignable-users', manage, async (request, response) => {
    const query = pagination.parse(request.query);
    response.json(paged(await service.assignableUsers(response.locals.actor, query), query.limit));
  });
  router.get('/:id', async (request, response) => {
    response.json(await service.detail(response.locals.actor, id.parse(request.params.id)));
  });
  router.post('/', manage, body, async (request, response) => {
    guardWeb(request, origins);
    response.status(201).json(await service.create(response.locals.actor, createVehicle.parse(request.body), response.locals.requestId));
  });
  router.patch('/:id', manage, body, async (request, response) => {
    guardWeb(request, origins);
    response.json(await service.update(response.locals.actor, id.parse(request.params.id), patchVehicle.parse(request.body), response.locals.requestId));
  });
  router.get('/:id/assignments', manage, async (request, response) => {
    const query = pagination.parse(request.query);
    response.json(paged(await service.assignments(response.locals.actor, id.parse(request.params.id), query), query.limit));
  });
  router.post('/:id/assignments', manage, body, async (request, response) => {
    guardWeb(request, origins);
    const { userId } = assignmentInput.parse(request.body);
    const result = await service.assign(response.locals.actor, id.parse(request.params.id), userId, response.locals.requestId);
    response.status(result.created ? 201 : 200).json(result.row);
  });
  router.delete('/:id/assignments/:userId', manage, async (request, response) => {
    guardWeb(request, origins);
    await service.revoke(response.locals.actor, id.parse(request.params.id), id.parse(request.params.userId), response.locals.requestId);
    response.sendStatus(204);
  });
  router.get('/:id/documents', async (request, response) => {
    const query = pagination.parse(request.query);
    response.json(paged(await service.documents(response.locals.actor, id.parse(request.params.id), query), query.limit));
  });
  router.post('/:id/documents', manage, body, async (request, response) => {
    guardWeb(request, origins);
    const result = await service.addDocument(response.locals.actor, id.parse(request.params.id), documentInput.parse(request.body), response.locals.requestId);
    response.status(result.created ? 201 : 200).json(result.row);
  });
  router.get('/:id/odometer', async (request, response) => {
    const query = pagination.parse(request.query);
    const rows = await service.odometer(response.locals.actor, id.parse(request.params.id), query.limit, query.cursor);
    response.json(paged(rows, query.limit));
  });
  router.post('/:id/odometer', manage, body, async (request, response) => {
    guardWeb(request, origins);
    const result = await service.addOdometer(response.locals.actor, id.parse(request.params.id), odometerInput.parse(request.body), response.locals.requestId);
    response.status(result.created ? 201 : 200).json(result.row);
  });
  router.use(vehicleErrors);
  return router;
}
