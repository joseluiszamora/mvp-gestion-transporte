import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, requireActor } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { businessDate } from '../movements/movement-input.js';
import { ReportError } from './report-service.js';
import type { ReportService } from './report-service.js';

const uuid = z.uuid();

const reportFilters = z.strictObject({
  from: businessDate.optional(),
  to: businessDate.optional(),
  vehicleId: uuid.optional(),
  categoryId: uuid.optional(),
  paymentMethodId: uuid.optional(),
  periodId: uuid.optional(),
  createdBy: uuid.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  message: 'El rango de fechas es inválido.',
});

const exportQuery = z.strictObject({
  format: z.enum(['xlsx', 'pdf']).default('xlsx'),
  from: businessDate.optional(),
  to: businessDate.optional(),
  vehicleId: uuid.optional(),
  categoryId: uuid.optional(),
  paymentMethodId: uuid.optional(),
  periodId: uuid.optional(),
  createdBy: uuid.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  message: 'El rango de fechas es inválido.',
});

const reportErrors: typeof authErrors = (error, request, response, next) => {
  authErrors(
    error instanceof ReportError
      ? new AuthError(error.status, error.code, error.message)
      : error,
    request,
    response,
    next,
  );
};

export function createReportRouter(
  auth: AuthService,
  service: ReportService,
  origins: ReadonlySet<string>,
) {
  const router = createManagementRouter(origins);
  router.use(requireActor(auth));

  router.get('/dashboard', async (request, response) => {
    const filters = reportFilters.parse(request.query);
    response.json(await service.dashboard(response.locals.actor, filters));
  });

  router.get('/export', async (request, response) => {
    const { format, ...filters } = exportQuery.parse(request.query);
    const file = await service.exportReport(response.locals.actor, filters, format);
    response
      .set('X-Content-Type-Options', 'nosniff')
      .attachment(file.filename)
      .type(file.mime)
      .send(file.bytes);
  });

  router.use(reportErrors);
  return router;
}
