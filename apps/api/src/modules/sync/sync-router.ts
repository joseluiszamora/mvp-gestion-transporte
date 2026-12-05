import { json } from 'express';
import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, requireActor } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { SyncError } from './sync-service.js';
import type { SyncService } from './sync-service.js';

const registerDevice = z.strictObject({ installationId: z.uuid() });
const pushInput = z.strictObject({
  operations: z.array(z.strictObject({
    operationId: z.uuid(),
    entityId: z.uuid(),
    action: z.literal('CREATE_MOVEMENT'),
    payload: z.record(z.string(), z.unknown()),
  })).min(1).max(50),
});
const pullQuery = z.strictObject({ cursor: z.string().min(1).max(512).optional() });

const syncErrors: typeof authErrors = (error, request, response, next) => {
  authErrors(error instanceof SyncError ? new AuthError(error.status, error.code, error.message) : error,
    request, response, next);
};

export function createSyncRouter(auth: AuthService, service: SyncService, origins: ReadonlySet<string>) {
  const router = createManagementRouter(origins);
  router.use(requireActor(auth));

  router.post('/devices', json({ limit: '16kb' }), async (request, response) => {
    const { installationId } = registerDevice.parse(request.body);
    response.status(200).json(await service.registerDevice(response.locals.actor, installationId));
  });

  router.get('/pull', async (request, response) => {
    const { cursor } = pullQuery.parse(request.query);
    response.json(await service.pull(response.locals.actor, cursor));
  });

  router.post('/push', json({ limit: '1mb' }), async (request, response) => {
    const { operations } = pushInput.parse(request.body);
    response.json({ results: await service.push(response.locals.actor, operations, response.locals.requestId) });
  });

  router.use(syncErrors);
  return router;
}
