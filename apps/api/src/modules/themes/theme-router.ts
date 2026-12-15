import { json } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  AuthError,
  authErrors,
  createManagementRouter,
  guardWeb,
  requireActor,
  requirePermission,
} from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';

const cssVarsSchema = z.record(z.string().min(1).max(60), z.string().min(1).max(120));

const createThemeSchema = z.strictObject({
  name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres.').max(60),
  isDefault: z.boolean().optional(),
  lightVars: cssVarsSchema,
  darkVars: cssVarsSchema,
  radius: z.string().trim().max(24).optional(),
  sourceCss: z.string().max(32000).optional(),
});

const updateThemeSchema = createThemeSchema.partial();

const preferenceSchema = z.strictObject({
  preferredThemeId: z.string().trim().min(1).max(80).nullable(),
});

const idParam = z.uuid();

export function createThemeRouter(auth: AuthService, prisma: PrismaClient, origins: ReadonlySet<string>) {
  const router = createManagementRouter(origins);
  const manage = requirePermission(auth, 'catalogs.manage');
  router.use(requireActor(auth));

  router.get('/', async (_request, response) => {
    const actor = response.locals.actor;
    const [themes, membership] = await Promise.all([
      prisma.companyTheme.findMany({
        where: { companyId: actor.companyId },
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      }),
      prisma.companyUser.findUnique({
        where: { companyId_userId: { companyId: actor.companyId, userId: actor.userId } },
        select: { preferredThemeId: true },
      }),
    ]);
    const defaultTheme = themes.find((t) => t.isDefault);
    response.json({
      themes,
      defaultThemeId: defaultTheme?.id ?? null,
      userPreferredThemeId: membership?.preferredThemeId ?? null,
    });
  });

  router.patch('/preference', json({ limit: '8kb' }), async (request, response) => {
    guardWeb(request, origins);
    const actor = response.locals.actor;
    const { preferredThemeId } = preferenceSchema.parse(request.body);
    await prisma.companyUser.update({
      where: { companyId_userId: { companyId: actor.companyId, userId: actor.userId } },
      data: { preferredThemeId },
    });
    response.json({ preferredThemeId });
  });

  router.post('/', manage, json({ limit: '64kb' }), async (request, response) => {
    guardWeb(request, origins);
    const actor = response.locals.actor;
    const input = createThemeSchema.parse(request.body);
    const created = await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.companyTheme.updateMany({
          where: { companyId: actor.companyId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.companyTheme.create({
        data: {
          companyId: actor.companyId,
          name: input.name,
          isDefault: Boolean(input.isDefault),
          lightVars: input.lightVars,
          darkVars: input.darkVars,
          radius: input.radius ?? null,
          sourceCss: input.sourceCss ?? null,
        },
      });
    });
    response.status(201).json(created);
  });

  router.patch('/:id', manage, json({ limit: '64kb' }), async (request, response) => {
    guardWeb(request, origins);
    const actor = response.locals.actor;
    const id = idParam.parse(request.params.id);
    const input = updateThemeSchema.parse(request.body);
    const existing = await prisma.companyTheme.findFirst({
      where: { id, companyId: actor.companyId },
    });
    if (!existing) throw new AuthError(404, 'NOT_FOUND', 'Tema no encontrado.');

    const updated = await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.companyTheme.updateMany({
          where: { companyId: actor.companyId, isDefault: true, NOT: { id } },
          data: { isDefault: false },
        });
      }
      return tx.companyTheme.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
          ...(input.lightVars !== undefined ? { lightVars: input.lightVars } : {}),
          ...(input.darkVars !== undefined ? { darkVars: input.darkVars } : {}),
          ...(input.radius !== undefined ? { radius: input.radius } : {}),
          ...(input.sourceCss !== undefined ? { sourceCss: input.sourceCss } : {}),
        },
      });
    });
    response.json(updated);
  });

  router.delete('/:id', manage, async (request, response) => {
    guardWeb(request, origins);
    const actor = response.locals.actor;
    const id = idParam.parse(request.params.id);
    const existing = await prisma.companyTheme.findFirst({
      where: { id, companyId: actor.companyId },
    });
    if (!existing) throw new AuthError(404, 'NOT_FOUND', 'Tema no encontrado.');

    await prisma.$transaction(async (tx) => {
      await tx.companyUser.updateMany({
        where: { companyId: actor.companyId, preferredThemeId: id },
        data: { preferredThemeId: null },
      });
      await tx.companyTheme.delete({ where: { id } });
    });
    response.status(204).end();
  });

  router.use(authErrors);
  return router;
}
