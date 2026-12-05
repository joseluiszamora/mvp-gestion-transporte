import { json } from 'express';
import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, guardWeb, requireActor, requirePermission } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { createMovement, movementFilters, patchMovement, voidMovement } from './movement-input.js';
import { MovementError } from './movement-service.js';
import { movementPermissions } from './movement-permissions.js';
import type { MovementService } from './movement-service.js';

const id = z.uuid();

function paged<T extends { id: string }>(rows: T[], limit: number) {
  const data = rows.slice(0, limit);
  return { data, nextCursor: rows.length > limit ? data.at(-1)?.id : null };
}

const movementErrors: typeof authErrors = (error, request, response, next) => {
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
) {
  const router = createManagementRouter(origins);
  const body = json({ limit: '16kb' });
  router.use(requireActor(auth));

  router.get('/', async (request, response) => {
    const filters = movementFilters.parse(request.query);
    response.json(paged(await service.list(response.locals.actor, filters), filters.limit));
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
    guardWeb(request, origins);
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

  router.use(movementErrors);
  return router;
}
