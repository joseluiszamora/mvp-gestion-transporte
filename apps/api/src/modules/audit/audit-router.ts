import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, requireActor } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { businessDate } from '../movements/movement-input.js';
import { AuditError } from './audit-service.js';
import type { AuditService } from './audit-service.js';

const uuid = z.uuid();

const auditFilters = z.strictObject({
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).default(25),
  cursor: uuid.optional(),
  action: z.string().trim().min(1).max(80).optional(),
  entityType: z.string().trim().min(1).max(80).optional(),
  entityId: uuid.optional(),
  actorId: uuid.optional(),
  from: businessDate.optional(),
  to: businessDate.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  message: 'El rango de fechas es inválido.',
});

const auditErrors: typeof authErrors = (error, request, response, next) => {
  authErrors(
    error instanceof AuditError
      ? new AuthError(error.status, error.code, error.message)
      : error,
    request,
    response,
    next,
  );
};

export function createAuditRouter(
  auth: AuthService,
  service: AuditService,
  origins: ReadonlySet<string>,
) {
  const router = createManagementRouter(origins);
  router.use(requireActor(auth));

  router.get('/', async (request, response) => {
    const filters = auditFilters.parse(request.query);
    response.json(await service.list(response.locals.actor, filters));
  });

  router.use(auditErrors);
  return router;
}
