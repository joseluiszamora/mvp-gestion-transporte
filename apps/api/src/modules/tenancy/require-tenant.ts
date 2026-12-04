import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import type {
  MembershipRepository,
  TenantContext,
} from './membership-repository.js';

type ReadVerifiedSession = (request: Request) => Promise<TenantContext | null>;

export type TenantLocals = { tenant?: TenantContext };

export function requireTenant(
  readVerifiedSession: ReadVerifiedSession,
  memberships: MembershipRepository,
): RequestHandler<Request['params'], unknown, unknown, Request['query'], TenantLocals> {
  return async (request, response, next) => {
    const session = await readVerifiedSession(request);
    if (!session) {
      response.status(401).json({
        code: 'UNAUTHENTICATED',
        message: 'Se requiere una sesión válida.',
        requestId: randomUUID(),
      });
      return;
    }

    const tenant = await memberships.findActive(session);
    if (!tenant) {
      response.status(403).json({
        code: 'TENANT_ACCESS_DENIED',
        message: 'La membresía de la sesión no está activa.',
        requestId: randomUUID(),
      });
      return;
    }

    response.locals.tenant = tenant;
    next();
  };
}
