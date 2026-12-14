import { randomUUID } from 'node:crypto';
import { Router, json } from 'express';
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { resetPasswordPermission } from './auth-service.js';
import type { Actor, AuthService } from './auth-service.js';
import { tokenPattern } from './credentials.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(1).max(128);
const newPassword = password.min(12);
const token = z.string().regex(tokenPattern);
const loginBody = z.strictObject({ email, password, client: z.enum(['web', 'mobile']) });
const sessionBody = z.discriminatedUnion('client', [
  z.strictObject({ client: z.literal('web') }),
  z.strictObject({ client: z.literal('mobile'), refreshToken: token }),
]);
const cookie = '__Secure-transporte_refresh';
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/v1/auth' } as const;

type Locals = { requestId: string; actor: Actor };
type Handler = RequestHandler<Request['params'], unknown, unknown, Request['query'], Locals>;

export class AuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const unauthenticated = () => new AuthError(401, 'UNAUTHENTICATED', 'Credenciales o sesión inválidas.');

export function guardWeb(request: Request, origins: ReadonlySet<string>) {
  const origin = request.get('origin');
  if (!origin || !origins.has(origin) || request.get('x-csrf-protection') !== '1') {
    throw new AuthError(403, 'CSRF_REJECTED', 'Origen o encabezado de protección inválido.');
  }
}

function findCookie(request: Request) {
  const prefix = `${cookie}=`;
  const values = (request.get('cookie') ?? '').split(';').map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  return values.length === 1 ? values[0].slice(prefix.length) : undefined;
}

function deliverTokens(
  response: Response,
  client: 'web' | 'mobile',
  tokens: NonNullable<Awaited<ReturnType<AuthService['login']>>>,
) {
  const { refreshToken, accessToken, accessExpiresAt, expiresAt } = tokens;
  const body = { accessToken, accessExpiresAt, refreshExpiresAt: expiresAt };
  if (client === 'web') {
    response.cookie(cookie, refreshToken, { ...cookieOptions, expires: expiresAt }).json(body);
    return;
  }
  response.json({ ...body, refreshToken });
}

function browserHeaders(origins: ReadonlySet<string>): Handler {
  return (request, response, next) => {
    const origin = request.get('origin');
    response.vary('Origin');
    if (origin && origins.has(origin)) {
      response.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-CSRF-Protection, X-Attachment-Id, X-Import-Filename',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      });
    }
    if (request.method === 'OPTIONS') {
      response.sendStatus(origin && origins.has(origin) ? 204 : 403);
      return;
    }
    next();
  };
}

export function requireActor(service: AuthService): Handler {
  return async (request, response, next) => {
    const actor = await service.readSession(request.get('authorization'));
    if (!actor) throw unauthenticated();
    response.locals.actor = actor;
    next();
  };
}

export function requirePermission(service: AuthService, permission: string): Handler {
  return async (_request, response, next) => {
    const actor = response.locals.actor;
    if (!actor) throw unauthenticated();
    if (!await service.hasPermission(actor, permission)) {
      throw new AuthError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
    }
    next();
  };
}

function throttle(limit: number, windowMs: number) {
  return rateLimit({
    limit,
    windowMs,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Demasiadas solicitudes. Intenta más tarde.',
        requestId: response.locals.requestId,
      });
    },
  });
}

export const authErrors: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  const payloadStatus = error?.type === 'entity.too.large' ? 413 : 400;
  const failure = error instanceof AuthError ? error
    : error instanceof z.ZodError || error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large'
      ? new AuthError(payloadStatus, 'INVALID_REQUEST', 'El cuerpo de la solicitud es inválido.')
      : new AuthError(500, 'INTERNAL_ERROR', 'No se pudo completar la solicitud.');
  const requestId = response.locals.requestId ?? randomUUID();
  if (failure.status === 500) console.error('Error interno de autenticación', { requestId });
  response.status(failure.status).json({
    code: failure.code,
    message: failure.message,
    ...(failure.details ? { details: failure.details } : {}),
    requestId,
  });
};

export function createAuthRouter(service: AuthService, origins: ReadonlySet<string>) {
  const router = Router();
  const authenticate = requireActor(service);
  router.use((_request, response, next) => {
    response.locals.requestId = randomUUID();
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.use(browserHeaders(origins), json({ limit: '16kb' }));

  router.post('/login', throttle(12, 15 * 60_000), async (request, response) => {
    const input = loginBody.parse(request.body);
    if (input.client === 'web') guardWeb(request, origins);
    const tokens = await service.login(input.email, input.password, input.client === 'web' ? 'WEB' : 'MOBILE', response.locals.requestId);
    if (!tokens) throw unauthenticated();
    deliverTokens(response, input.client, tokens);
  });

  router.post('/refresh', throttle(40, 60_000), async (request, response) => {
    const input = sessionBody.parse(request.body);
    const web = input.client === 'web';
    if (web) guardWeb(request, origins);
    const refresh = web ? findCookie(request) : input.refreshToken;
    if (!refresh || !tokenPattern.test(refresh)) throw unauthenticated();
    const tokens = await service.refresh(refresh, web ? 'WEB' : 'MOBILE', response.locals.requestId);
    if (!tokens) {
      if (web) response.clearCookie(cookie, cookieOptions);
      throw unauthenticated();
    }
    deliverTokens(response, input.client, tokens);
  });

  router.post('/logout', throttle(30, 60_000), async (request, response) => {
    const input = sessionBody.parse(request.body);
    const web = input.client === 'web';
    if (web) guardWeb(request, origins);
    const refresh = web ? findCookie(request) : input.refreshToken;
    if (refresh && tokenPattern.test(refresh)) {
      await service.logout(refresh, web ? 'WEB' : 'MOBILE', response.locals.requestId);
    }
    if (web) response.clearCookie(cookie, cookieOptions);
    response.sendStatus(204);
  });

  router.get('/me', authenticate, async (_request, response) => {
    const profile = await service.profile(response.locals.actor);
    if (!profile) throw unauthenticated();
    response.json(profile);
  });

  router.get('/sessions', authenticate, async (_request, response) => {
    const actor: Actor = response.locals.actor;
    const sessions = await service.listSessions(actor);
    response.json({ data: sessions.map(({ familyId, ...session }) => ({
      ...session,
      id: familyId,
      current: familyId === actor.familyId,
    })) });
  });

  router.delete('/sessions/:id', authenticate, async (request, response) => {
    const id = z.uuid().parse(request.params.id);
    const revoked = await service.revokeSession(response.locals.actor, id, response.locals.requestId);
    if (!revoked) throw new AuthError(404, 'SESSION_NOT_FOUND', 'Sesión no encontrada.');
    response.sendStatus(204);
  });

  router.use(authErrors);
  return router;
}

const pagination = z.strictObject({
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional(),
  cursor: z.uuid().optional(),
});

function sendPage<T extends { id: string }>(response: Response, rows: T[], limit: number) {
  const data = rows.slice(0, limit);
  response.json({ data, nextCursor: rows.length > limit ? data.at(-1)!.id : null });
}

export function createManagementRouter(origins: ReadonlySet<string>) {
  const router = Router();
  router.use((_request, response, next) => {
    response.locals.requestId = randomUUID();
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.use(browserHeaders(origins));
  return router;
}

const createRoleBody = z.strictObject({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{2,32}$/),
  name: z.string().trim().min(1).max(120),
  permissionCodes: z.array(z.string().trim().min(1).max(80)).max(100),
});

const updateRoleBody = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  permissionCodes: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
}).refine((value) => Object.keys(value).length > 0);

export function createRolesRouter(service: AuthService, origins: ReadonlySet<string>) {
  const router = createManagementRouter(origins);
  const authenticate = requireActor(service);
  router.get('/', authenticate, requirePermission(service, 'roles.read'), async (request, response) => {
    const { limit = 50, cursor } = pagination.parse(request.query);
    sendPage(response, await service.listRoles(response.locals.actor, limit, cursor), limit);
  });
  router.get('/permissions', authenticate, requirePermission(service, 'roles.read'), async (_request, response) => {
    response.json({ data: await service.listPermissions() });
  });
  router.post('/', authenticate, requirePermission(service, resetPasswordPermission), json({ limit: '16kb' }), async (request, response) => {
    guardWeb(request, origins);
    const input = createRoleBody.parse(request.body);
    const result = await service.createRole(response.locals.actor, input, response.locals.requestId);
    switch (result.status) {
      case 'forbidden': throw new AuthError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
      case 'duplicate': throw new AuthError(409, 'ROLE_DUPLICATE', 'Ya existe un rol con ese código.');
      case 'invalid_permissions': throw new AuthError(400, 'INVALID_PERMISSIONS', 'Uno o más permisos no existen.');
      case 'created': response.status(201).json(result.role);
    }
  });
  router.patch('/:id', authenticate, requirePermission(service, resetPasswordPermission), json({ limit: '16kb' }), async (request, response) => {
    guardWeb(request, origins);
    const roleId = z.uuid().parse(request.params.id);
    const input = updateRoleBody.parse(request.body);
    const result = await service.updateRole(response.locals.actor, roleId, input, response.locals.requestId);
    switch (result.status) {
      case 'forbidden': throw new AuthError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
      case 'not_found': throw new AuthError(404, 'ROLE_NOT_FOUND', 'Rol no encontrado.');
      case 'invalid_permissions': throw new AuthError(400, 'INVALID_PERMISSIONS', 'Uno o más permisos no existen.');
      case 'protected_admin': throw new AuthError(409, 'PROTECTED_ADMIN_ROLE', 'El rol Administrador debe conservar permisos de administración y roles.');
      case 'updated': response.json(result.role);
    }
  });
  router.use(authErrors);
  return router;
}

const userListQuery = z.strictObject({
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional(),
  cursor: z.uuid().optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
});

const createUserBody = z.strictObject({
  name: z.string().trim().min(1).max(150),
  email,
  password: newPassword,
  roleIds: z.array(z.uuid()).min(1).max(20),
});

const updateUserBody = z.strictObject({
  name: z.string().trim().min(1).max(150).optional(),
  active: z.boolean().optional(),
  roleIds: z.array(z.uuid()).min(1).max(20).optional(),
}).refine((value) => Object.keys(value).length > 0);

export function createUsersRouter(service: AuthService, origins: ReadonlySet<string>) {
  const router = createManagementRouter(origins);
  router.use(requireActor(service), requirePermission(service, resetPasswordPermission));
  router.get('/', async (request, response) => {
    const { limit = 50, cursor, includeInactive } = userListQuery.parse(request.query);
    sendPage(response, await service.listUsers(response.locals.actor, limit, cursor, includeInactive === 'true'), limit);
  });
  router.post('/', throttle(20, 60_000), json({ limit: '16kb' }), async (request, response) => {
    guardWeb(request, origins);
    const input = createUserBody.parse(request.body);
    const result = await service.createUser(response.locals.actor, input, response.locals.requestId);
    switch (result.status) {
      case 'forbidden': throw new AuthError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
      case 'invalid_roles': throw new AuthError(400, 'INVALID_ROLES', 'Uno o más roles no son válidos para la empresa.');
      case 'already_member': throw new AuthError(409, 'EMAIL_ALREADY_IN_COMPANY', 'Este correo ya pertenece a un usuario de la empresa.');
      case 'email_taken': throw new AuthError(409, 'EMAIL_TAKEN', 'Este correo ya está registrado en otra cuenta.');
      case 'created': response.status(201).json(result.user);
    }
  });
  router.patch('/:id', throttle(30, 60_000), json({ limit: '16kb' }), async (request, response) => {
    guardWeb(request, origins);
    const id = z.uuid().parse(request.params.id);
    const input = updateUserBody.parse(request.body);
    const result = await service.updateUser(response.locals.actor, id, input, response.locals.requestId);
    switch (result.status) {
      case 'forbidden': throw new AuthError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
      case 'not_found': throw new AuthError(404, 'USER_NOT_FOUND', 'Usuario no encontrado.');
      case 'invalid_roles': throw new AuthError(400, 'INVALID_ROLES', 'Uno o más roles no son válidos para la empresa.');
      case 'cannot_deactivate_self': throw new AuthError(409, 'CANNOT_DEACTIVATE_SELF', 'No puedes desactivar tu propia cuenta.');
      case 'shared_account': throw new AuthError(409, 'SHARED_ACCOUNT', 'La cuenta pertenece a más de una empresa.');
      case 'updated': response.json(result.user);
    }
  });
  router.patch('/:id/password', throttle(10, 60_000), json({ limit: '16kb' }), async (request, response) => {
    guardWeb(request, origins);
    const id = z.uuid().parse(request.params.id);
    const { password } = z.strictObject({ password: newPassword }).parse(request.body);
    const result = await service.changeUserPassword(response.locals.actor, id, password, response.locals.requestId);
    switch (result) {
      case 'unauthenticated': throw unauthenticated();
      case 'forbidden': throw new AuthError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
      case 'not_found': throw new AuthError(404, 'USER_NOT_FOUND', 'Usuario no encontrado.');
      case 'shared_account': throw new AuthError(409, 'SHARED_ACCOUNT', 'La cuenta pertenece a más de una empresa.');
      case 'changed':
        if (id === response.locals.actor.userId) response.clearCookie(cookie, cookieOptions);
        response.sendStatus(204);
    }
  });
  router.use(authErrors);
  return router;
}
