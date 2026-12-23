import { json, raw } from 'express';
import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, guardWeb, requireActor, requirePermission } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { maxFileSize } from './vehicle-files.js';
import type { VehicleFiles } from './vehicle-files.js';
import { assignmentInput, createVehicle, documentInput, odometerInput, patchVehicle, revokeAssignmentInput, vehicleOwnership, vehiclePermissions, vehicleStatus, voidOdometerInput } from './vehicle-input.js';
import { VehicleError } from './vehicle-repository.js';
import type { VehicleService } from './vehicle-service.js';

const id = z.uuid();
const page = {
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).default(25),
  cursor: id.optional(),
};
const pagination = z.strictObject(page);
const filters = z.strictObject({ ...page, status: vehicleStatus.optional(), ownershipType: vehicleOwnership.optional(), search: z.string().trim().min(1).max(40).optional() });

function paged<T extends { id: string }>(rows: T[], limit: number) {
  const data = rows.slice(0, limit);
  return { data, nextCursor: rows.length > limit ? data.at(-1)?.id : null };
}

const vehicleErrors: typeof authErrors = (error, request, response, next) => {
  if (error?.type === 'encoding.unsupported') {
    error = new VehicleError(415, 'UNSUPPORTED_FILE_ENCODING', 'Envía el archivo sin compresión HTTP.');
  }
  authErrors(error instanceof VehicleError ? new AuthError(error.status, error.code, error.message) : error, request, response, next);
};

export function createVehicleRouter(auth: AuthService, service: VehicleService, origins: ReadonlySet<string>, files?: VehicleFiles) {
  const router = createManagementRouter(origins);
  const manage = requirePermission(auth, vehiclePermissions.manage);
  const body = json({ limit: '16kb' });
  const fileBody = raw({ limit: maxFileSize, type: () => true, inflate: false });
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
    const { userId, assignedAt } = assignmentInput.parse(request.body);
    const result = await service.assign(response.locals.actor, id.parse(request.params.id), userId, response.locals.requestId, assignedAt);
    response.status(result.created ? 201 : 200).json(result.row);
  });
  router.delete('/:id/assignments/:userId', manage, body, async (request, response) => {
    guardWeb(request, origins);
    const input = revokeAssignmentInput.parse(request.body);
    await service.revoke(response.locals.actor, id.parse(request.params.id), id.parse(request.params.userId), response.locals.requestId, input);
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
  const filePath = '/:id/documents/:documentId/content';
  const storageUnavailable = () => new VehicleError(503, 'VEHICLE_DOCUMENT_FILE_UNAVAILABLE', 'El almacenamiento de documentos no está disponible.');
  router.post(filePath, manage, (request, _response, next) => {
    guardWeb(request, origins);
    if (!files) throw storageUnavailable();
    id.parse(request.params.id);
    id.parse(request.params.documentId);
    next();
  }, fileBody, async (request, response) => {
    const format = request.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    const result = await files!.upload(response.locals.actor, id.parse(request.params.id), id.parse(request.params.documentId),
      request.body, format, response.locals.requestId);
    response.status(result.created ? 201 : 200).json(result.file);
  });
  router.get(filePath, async (request, response) => {
    if (!files) throw storageUnavailable();
    const file = await files.download(response.locals.actor, id.parse(request.params.id), id.parse(request.params.documentId));
    response.set('X-Content-Type-Options', 'nosniff').attachment(file.filename).type(file.mime).send(file.bytes);
  });
  const photoStorageUnavailable = () => new VehicleError(503, 'VEHICLE_PHOTO_UNAVAILABLE', 'El almacenamiento de fotos no está disponible.');
  router.post('/:id/photo', manage, (request, _response, next) => {
    guardWeb(request, origins);
    if (!files) throw photoStorageUnavailable();
    id.parse(request.params.id);
    next();
  }, fileBody, async (request, response) => {
    const format = request.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    const result = await files!.uploadPhoto(response.locals.actor, id.parse(request.params.id), request.body, format, response.locals.requestId);
    response.status(result.created ? 201 : 200).json(result.file);
  });
  router.get('/:id/photo', async (request, response) => {
    if (!files) throw photoStorageUnavailable();
    const file = await files.downloadPhoto(response.locals.actor, id.parse(request.params.id));
    response.set('X-Content-Type-Options', 'nosniff').attachment(file.filename).type(file.mime).send(file.bytes);
  });
  router.get('/:id/odometer', async (request, response) => {
    const query = pagination.parse(request.query);
    const rows = await service.odometer(response.locals.actor, id.parse(request.params.id), query.limit, query.cursor);
    response.json(paged(rows, query.limit));
  });
  router.post('/:id/odometer', manage, body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const result = await service.addOdometer(response.locals.actor, id.parse(request.params.id), odometerInput.parse(request.body), response.locals.requestId);
    response.status(result.created ? 201 : 200).json(result.row);
  });
  router.post('/:id/odometer/:readingId/void', manage, body, async (request, response) => {
    guardWeb(request, origins);
    const { reason } = voidOdometerInput.parse(request.body);
    await service.voidOdometer(response.locals.actor, id.parse(request.params.id), id.parse(request.params.readingId), reason, response.locals.requestId);
    response.sendStatus(204);
  });
  router.use(vehicleErrors);
  return router;
}
