import { raw } from 'express';
import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, guardWeb, requireActor, requirePermission } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { ImportError, importPermissions, maxImportFileSize } from './import-service.js';
import type { ImportService } from './import-service.js';

const id = z.uuid();

const importErrors: typeof authErrors = (error, request, response, next) => {
  if (error?.type === 'entity.too.large') {
    error = new ImportError(413, 'IMPORT_FILE_TOO_LARGE', 'El archivo supera los 4 MiB.');
  } else if (error?.type === 'encoding.unsupported') {
    error = new ImportError(415, 'UNSUPPORTED_FILE_ENCODING', 'Envía el archivo sin compresión HTTP.');
  }
  authErrors(
    error instanceof ImportError
      ? new AuthError(error.status, error.code, error.message, error.details)
      : error,
    request,
    response,
    next,
  );
};

export function createImportRouter(
  auth: AuthService,
  service: ImportService,
  origins: ReadonlySet<string>,
) {
  const router = createManagementRouter(origins);
  const manage = requirePermission(auth, importPermissions.manage);
  const fileBody = raw({ limit: maxImportFileSize, type: () => true, inflate: false });

  router.use(requireActor(auth), manage);

  router.get('/', async (_request, response) => {
    response.json(await service.list(response.locals.actor));
  });

  router.get('/template', async (_request, response) => {
    const buffer = await service.template(response.locals.actor);
    response
      .set('X-Content-Type-Options', 'nosniff')
      .attachment('plantilla-importacion-movimientos.xlsx')
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(buffer);
  });

  router.post('/preview', (request, _response, next) => {
    guardWeb(request, origins);
    next();
  }, fileBody, async (request, response) => {
    const rawName = request.get('x-import-filename')?.trim() || 'importacion.xlsx';
    const result = await service.preview(response.locals.actor, request.body as Buffer, rawName);
    response.status(result.alreadyCommitted ? 200 : 201).json(result);
  });

  router.post('/:id/commit', async (request, response) => {
    guardWeb(request, origins);
    const result = await service.commit(response.locals.actor, id.parse(request.params.id), response.locals.requestId);
    response.status(200).json(result);
  });

  router.use(importErrors);
  return router;
}
