import { AuthError, authErrors, createManagementRouter, requireActor } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { fuelRecordFilters } from '../movements/movement-input.js';
import { MovementError } from '../movements/movement-service.js';
import type { MovementService } from '../movements/movement-service.js';

function paged<T extends { id: string }>(rows: T[], limit: number) {
  const data = rows.slice(0, limit);
  return { data, nextCursor: rows.length > limit ? data.at(-1)?.id : null };
}

const fuelErrors: typeof authErrors = (error, request, response, next) => {
  authErrors(
    error instanceof MovementError
      ? new AuthError(error.status, error.code, error.message, error.details)
      : error,
    request,
    response,
    next,
  );
};

export function createFuelRouter(
  auth: AuthService,
  movements: MovementService,
  origins: ReadonlySet<string>,
) {
  const router = createManagementRouter(origins);
  router.use(requireActor(auth));
  router.get('/', async (request, response) => {
    const filters = fuelRecordFilters.parse(request.query);
    response.json(paged(await movements.listFuelRecords(response.locals.actor, filters), filters.limit));
  });
  router.use(fuelErrors);
  return router;
}
