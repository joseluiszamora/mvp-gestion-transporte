import { json } from 'express';
import { z } from 'zod';
import {
  AuthError, authErrors, createManagementRouter, guardWeb, requireActor, requirePermission,
} from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { catalogName, companyUpdate, definitions, manageCatalogsPermission } from './catalog-definition.js';
import { CatalogError } from './catalog-service.js';
import type { CatalogService } from './catalog-service.js';

const pagination = z.strictObject({
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional(),
  cursor: z.uuid().optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
});

function nonEmpty(input: object) {
  if (!Object.keys(input).length) throw new AuthError(400, 'EMPTY_PATCH', 'Indica al menos un campo para actualizar.');
}

const catalogErrors: typeof authErrors = (error, request, response, next) => {
  const failure = error instanceof CatalogError ? new AuthError(error.status, error.code, error.message) : error;
  authErrors(failure, request, response, next);
};

export function createCatalogRouter(auth: AuthService, service: CatalogService, origins: ReadonlySet<string>) {
  const router = createManagementRouter(origins);
  const manage = requirePermission(auth, manageCatalogsPermission);
  router.use(requireActor(auth));
  router.get('/', async (_request, response) => {
    response.json(await service.snapshot(response.locals.actor));
  });
  router.get('/:catalog', async (request, response) => {
    const catalog = catalogName.parse(request.params.catalog);
    const { limit = 50, cursor, includeInactive } = pagination.parse(request.query);
    const actor = response.locals.actor;
    const manager = await auth.hasPermission(actor, manageCatalogsPermission);
    if (includeInactive === 'true' && !manager) throw new AuthError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
    const rows = await service.list(actor, catalog, {
      includeInactive: includeInactive === 'true',
      showContact: manager,
      cursor,
      take: limit + 1,
    });
    const data = rows.slice(0, limit);
    response.json({ data, nextCursor: rows.length > limit ? data.at(-1)?.id : null });
  });
  router.get('/:catalog/:id', async (request, response) => {
    const catalog = catalogName.parse(request.params.catalog);
    const id = z.uuid().parse(request.params.id);
    const actor = response.locals.actor;
    response.json(await service.get(actor, catalog, id, await auth.hasPermission(actor, manageCatalogsPermission)));
  });
  router.post('/:catalog', manage, json({ limit: '16kb' }), async (request, response) => {
    guardWeb(request, origins);
    const catalog = catalogName.parse(request.params.catalog);
    const input = definitions[catalog].create.parse(request.body);
    response.status(201).json(await service.create(response.locals.actor, catalog, input, response.locals.requestId));
  });
  router.patch('/:catalog/:id', manage, json({ limit: '16kb' }), async (request, response) => {
    guardWeb(request, origins);
    const catalog = catalogName.parse(request.params.catalog);
    const id = z.uuid().parse(request.params.id);
    const patch = definitions[catalog].update.parse(request.body);
    nonEmpty(patch);
    response.json(await service.update(response.locals.actor, catalog, id, patch, response.locals.requestId));
  });
  router.use(catalogErrors);
  return router;
}

export function createCompanySettingsRouter(auth: AuthService, service: CatalogService, origins: ReadonlySet<string>) {
  const router = createManagementRouter(origins);
  router.use(requireActor(auth), requirePermission(auth, manageCatalogsPermission));
  router.get('/company', async (_request, response) => {
    response.json(await service.getSettings(response.locals.actor));
  });
  router.patch('/company', json({ limit: '16kb' }), async (request, response) => {
    guardWeb(request, origins);
    const patch = companyUpdate.parse(request.body);
    nonEmpty(patch);
    response.json(await service.updateSettings(response.locals.actor, patch, response.locals.requestId));
  });
  router.use(catalogErrors);
  return router;
}
