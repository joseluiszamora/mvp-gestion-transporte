import { json, raw } from 'express';
import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, guardWeb, requireActor, requirePermission } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { createMovement, createReimbursementInput, movementFilters, patchMovement, voidMovement } from './movement-input.js';
import { MovementError } from './movement-service.js';
import { movementPermissions } from './movement-permissions.js';
import { maxMovementAttachmentSize } from './movement-attachments.js';
import type { MovementAttachments } from './movement-attachments.js';
import type { MovementService } from './movement-service.js';

const id = z.uuid();

function paged<T extends { id: string }>(rows: T[], limit: number) {
  const data = rows.slice(0, limit);
  return { data, nextCursor: rows.length > limit ? data.at(-1)?.id : null };
}

const movementErrors: typeof authErrors = (error, request, response, next) => {
  if (error?.type === 'entity.too.large') {
    error = new MovementError(413, 'MOVEMENT_ATTACHMENT_TOO_LARGE', 'El comprobante supera los 4 MiB.');
  } else if (error?.type === 'encoding.unsupported') {
    error = new MovementError(415, 'UNSUPPORTED_FILE_ENCODING', 'Envía el comprobante sin compresión HTTP.');
  }
  authErrors(
    error instanceof MovementError
      ? new AuthError(error.status, error.code, error.message, error.details)
      : error,
    request,
    response,
    next,
  );
};

export function createMovementRouter(
  auth: AuthService,
  service: MovementService,
  origins: ReadonlySet<string>,
  attachments?: MovementAttachments,
) {
  const router = createManagementRouter(origins);
  const body = json({ limit: '16kb' });
  const fileBody = raw({ limit: maxMovementAttachmentSize, type: () => true, inflate: false });
  router.use(requireActor(auth));

  router.get('/', async (request, response) => {
    const filters = movementFilters.parse(request.query);
    response.json(paged(await service.list(response.locals.actor, filters), filters.limit));
  });
  router.get('/users', async (_request, response) => {
    response.json({ data: await service.listUsers(response.locals.actor) });
  });
  router.get('/reimbursements', async (_request, response) => {
    response.json(await service.listReimbursements(response.locals.actor));
  });
  router.post('/reimbursements', requirePermission(auth, movementPermissions.manage), body, async (request, response) => {
    guardWeb(request, origins);
    const input = createReimbursementInput.parse(request.body);
    response.status(201).json(await service.createReimbursement(response.locals.actor, input, response.locals.requestId));
  });
  router.post('/reimbursements/:id/receipt', requirePermission(auth, movementPermissions.manage), (request, _response, next) => {
    guardWeb(request, origins);
    id.parse(request.params.id);
    next();
  }, fileBody, async (request, response) => {
    const mime = request.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    response.status(201).json(await service.uploadReimbursementReceipt(
      response.locals.actor,
      id.parse(request.params.id),
      Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0),
      mime,
      response.locals.requestId,
    ));
  });
  router.get('/reimbursements/:id/receipt', async (request, response) => {
    const file = await service.downloadReimbursementReceipt(response.locals.actor, id.parse(request.params.id));
    response.set({ 'Content-Type': file.mime, 'X-Content-Type-Options': 'nosniff' });
    response.send(file.bytes);
  });
  router.get('/:id', async (request, response) => {
    response.json(await service.detail(response.locals.actor, id.parse(request.params.id)));
  });
  router.post('/', requirePermission(auth, movementPermissions.create), body, async (request, response) => {
    guardWeb(request, origins);
    const result = await service.create(response.locals.actor, createMovement.parse(request.body), response.locals.requestId);
    response.status(result.created ? 201 : 200).json(result.row);
  });
  router.patch('/:id', requirePermission(auth, movementPermissions.manage), body, async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    response.json(await service.update(
      response.locals.actor,
      id.parse(request.params.id),
      patchMovement.parse(request.body),
      response.locals.requestId,
    ));
  });
  router.post('/:id/void', requirePermission(auth, movementPermissions.manage), body, async (request, response) => {
    guardWeb(request, origins);
    response.json(await service.void(
      response.locals.actor,
      id.parse(request.params.id),
      voidMovement.parse(request.body),
      response.locals.requestId,
    ));
  });
  router.post('/:id/attachments', (request, _response, next) => {
    guardWeb(request, origins);
    if (!attachments) throw new MovementError(503, 'MOVEMENT_ATTACHMENT_UNAVAILABLE', 'El almacenamiento de comprobantes no está disponible.');
    id.parse(request.params.id);
    next();
  }, fileBody, async (request, response) => {
    const attachmentId = z.uuid().parse(request.get('x-attachment-id'));
    const mime = request.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    const result = await attachments!.upload(
      response.locals.actor,
      id.parse(request.params.id),
      attachmentId,
      request.body,
      mime,
      response.locals.requestId,
    );
    response.status(result.created ? 201 : 200).json(result.file);
  });

  router.use(movementErrors);
  return router;
}
