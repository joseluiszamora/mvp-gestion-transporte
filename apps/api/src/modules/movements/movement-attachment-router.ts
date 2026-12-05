import { z } from 'zod';
import { AuthError, authErrors, createManagementRouter, requireActor } from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';
import { MovementError } from './movement-service.js';
import type { MovementAttachments } from './movement-attachments.js';

const attachmentId = z.uuid();

const attachmentErrors: typeof authErrors = (error, request, response, next) => {
  authErrors(
    error instanceof MovementError
      ? new AuthError(error.status, error.code, error.message, error.details)
      : error,
    request,
    response,
    next,
  );
};

export function createMovementAttachmentRouter(
  auth: AuthService,
  attachments: MovementAttachments,
  origins: ReadonlySet<string>,
) {
  const router = createManagementRouter(origins);
  router.use(requireActor(auth));
  router.get('/:id/content', async (request, response) => {
    const file = await attachments.download(response.locals.actor, attachmentId.parse(request.params.id));
    response.set('X-Content-Type-Options', 'nosniff').attachment(file.filename).type(file.mime).send(file.bytes);
  });
  router.use(attachmentErrors);
  return router;
}
