import { randomUUID } from 'node:crypto';
import type { AuthClient, Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { createMembershipRepository } from '../tenancy/membership-repository.js';
import type { TenantContext } from '../tenancy/membership-repository.js';
import { auditAuth, hasTenantPermission, lockUser } from './auth-repository.js';
import { checkPassword, digestToken, hashPassword, newToken, tokenPattern } from './credentials.js';

const accessLifetime = 15 * 60 * 1000;
const sessionLifetime = 30 * 24 * 60 * 60 * 1000;

export type Actor = TenantContext & { familyId: string };
export const resetPasswordPermission = 'users.password.reset';

async function issueTokens(
  tx: Prisma.TransactionClient,
  context: TenantContext,
  client: AuthClient,
  familyId: string,
  expiresAt: Date,
  now: Date,
) {
  const accessToken = newToken();
  const refreshToken = newToken();
  const accessExpiresAt = new Date(Math.min(now.getTime() + accessLifetime, expiresAt.getTime()));
  await tx.session.create({
    data: {
      companyId: context.companyId,
      userId: context.userId,
      familyId,
      client,
      accessHash: digestToken(accessToken),
      refreshHash: digestToken(refreshToken),
      accessExpiresAt,
      expiresAt,
    },
  });
  return { accessToken, refreshToken, accessExpiresAt, expiresAt };
}

export function createAuthService(db: PrismaClient, clock = () => new Date()) {
  return {
    async login(email: string, password: string, client: AuthClient, requestId: string) {
      const account = await db.user.findUnique({
        where: { emailNormalized: email },
        select: { id: true, passwordHash: true },
      });
      const verified = await checkPassword(password, account?.passwordHash);
      if (!account || !verified) return null;

      return db.$transaction(async (tx) => {
        await lockUser(tx, account.id);
        const eligible = await tx.user.findUnique({
          where: { id: account.id, active: true, passwordHash: account.passwordHash },
          select: {
            memberships: {
              where: { active: true, company: { active: true } },
              select: { companyId: true, userId: true },
              take: 2,
            },
          },
        });
        if (eligible?.memberships.length !== 1) return null;
        const [context] = eligible.memberships;
        const now = clock();
        const familyId = randomUUID();
        const tokens = await issueTokens(tx, context, client, familyId, new Date(now.getTime() + sessionLifetime), now);
        await auditAuth(tx, context, 'AUTH_LOGIN', 'session', familyId, requestId);
        return tokens;
      });
    },

    async readSession(authorization?: string): Promise<Actor | null> {
      const [scheme, token, extra] = (authorization ?? '').split(' ');
      if (scheme?.toLowerCase() !== 'bearer' || !token || extra !== undefined || !tokenPattern.test(token)) {
        return null;
      }

      const session = await db.session.findUnique({
        where: {
          accessHash: digestToken(token),
          accessExpiresAt: { gt: clock() },
          revokedAt: null,
          consumedAt: null,
          membership: { active: true, company: { active: true }, user: { active: true } },
        },
        select: { userId: true, companyId: true, familyId: true },
      });
      return session;
    },

    async refresh(token: string, client: AuthClient, requestId: string) {
      const refreshHash = digestToken(token);
      const owner = await db.session.findUnique({ where: { refreshHash }, select: { userId: true } });
      if (!owner) return null;

      return db.$transaction(async (tx) => {
        await lockUser(tx, owner.userId);
        const now = clock();
        const session = await tx.session.findUnique({
          where: { refreshHash, client, expiresAt: { gt: now }, revokedAt: null },
          select: { id: true, companyId: true, userId: true, familyId: true, consumedAt: true, expiresAt: true },
        });
        if (!session) return null;

        const { companyId, userId, familyId } = session;
        if (session.consumedAt) {
          await tx.session.updateMany({ where: { companyId, userId, familyId, revokedAt: null }, data: { revokedAt: now } });
          await auditAuth(tx, session, 'AUTH_REFRESH_REUSE', 'session', familyId, requestId);
          return null;
        }

        if (!await createMembershipRepository(tx).findActive(session)) return null;
        await tx.session.update({ where: { id: session.id }, data: { consumedAt: now } });
        const tokens = await issueTokens(tx, session, client, familyId, session.expiresAt, now);
        await auditAuth(tx, session, 'AUTH_REFRESH', 'session', familyId, requestId);
        return tokens;
      });
    },

    async logout(token: string, client: AuthClient, requestId: string) {
      const session = await db.session.findUnique({
        where: { refreshHash: digestToken(token), client },
        select: { companyId: true, userId: true, familyId: true },
      });
      if (!session) return;
      await revokeFamily(db, session, requestId, 'AUTH_LOGOUT', clock);
    },

    async revokeSession(actor: Actor, familyId: string, requestId: string) {
      return revokeFamily(db, { ...actor, familyId }, requestId, 'AUTH_SESSION_REVOKE', clock);
    },

    async listSessions(actor: Actor) {
      return db.session.findMany({
        where: {
          companyId: actor.companyId,
          userId: actor.userId,
          expiresAt: { gt: clock() },
          consumedAt: null,
          revokedAt: null,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100,
        select: { familyId: true, client: true, createdAt: true, expiresAt: true },
      });
    },

    async profile(actor: Actor) {
      const membership = await db.companyUser.findUnique({
        where: {
          companyId_userId: { companyId: actor.companyId, userId: actor.userId },
          active: true,
          company: { active: true },
          user: { active: true },
        },
        select: {
          user: { select: { id: true, emailNormalized: true, name: true } },
          company: { select: { id: true, name: true } },
          roles: {
            select: { role: { select: { code: true, permissions: { select: { permission: { select: { code: true } } } } } } },
          },
        },
      });
      if (!membership) return null;
      return {
        user: membership.user,
        company: membership.company,
        roles: membership.roles.map(({ role }) => role.code).sort(),
        permissions: [...new Set(membership.roles.flatMap(({ role }) => role.permissions.map(
          ({ permission }) => permission.code,
        )))].sort(),
      };
    },

    async listRoles(actor: Actor, limit: number, cursor?: string) {
      const roles = await db.role.findMany({
        where: { companyId: actor.companyId, id: cursor ? { gt: cursor } : undefined },
        orderBy: { name: 'asc' },
        take: limit + 1,
        select: {
          id: true,
          code: true,
          name: true,
          permissions: { select: { permission: { select: { code: true } } } },
          _count: { select: { users: true } },
        },
      });
      return roles.map((role) => ({
        id: role.id,
        code: role.code,
        name: role.name,
        userCount: role._count.users,
        permissions: role.permissions.map(({ permission }) => permission.code).sort(),
      }));
    },

    async listPermissions() {
      return db.permission.findMany({
        orderBy: { code: 'asc' },
        select: { id: true, code: true, description: true },
      });
    },

    async createRole(
      actor: Actor,
      input: { code: string; name: string; permissionCodes: string[] },
      requestId: string,
    ) {
      return db.$transaction(async (tx) => {
        if (!await hasTenantPermission(tx, actor, resetPasswordPermission)) {
          return { status: 'forbidden' as const };
        }
        const existing = await tx.role.findUnique({
          where: { companyId_code: { companyId: actor.companyId, code: input.code } },
          select: { id: true },
        });
        if (existing) return { status: 'duplicate' as const };

        const uniqueCodes = [...new Set(input.permissionCodes)];
        const perms = uniqueCodes.length
          ? await tx.permission.findMany({ where: { code: { in: uniqueCodes } }, select: { id: true, code: true } })
          : [];
        if (perms.length !== uniqueCodes.length) return { status: 'invalid_permissions' as const };

        const role = await tx.role.create({
          data: { companyId: actor.companyId, code: input.code, name: input.name },
          select: { id: true, code: true, name: true },
        });
        if (perms.length) {
          await tx.rolePermission.createMany({
            data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })),
          });
        }
        await auditAuth(tx, actor, 'ROLE_CREATED', 'role', role.id, requestId);
        return {
          status: 'created' as const,
          role: { ...role, userCount: 0, permissions: perms.map((p) => p.code).sort() },
        };
      });
    },

    async updateRole(
      actor: Actor,
      roleId: string,
      input: { name?: string; permissionCodes?: string[] },
      requestId: string,
    ) {
      return db.$transaction(async (tx) => {
        if (!await hasTenantPermission(tx, actor, resetPasswordPermission)) {
          return { status: 'forbidden' as const };
        }
        const existing = await tx.role.findFirst({
          where: { id: roleId, companyId: actor.companyId },
          select: { id: true, code: true, name: true },
        });
        if (!existing) return { status: 'not_found' as const };

        if (input.permissionCodes !== undefined) {
          const uniqueCodes = [...new Set(input.permissionCodes)];
          if (existing.code === 'ADMIN' && (!uniqueCodes.includes('roles.read') || !uniqueCodes.includes(resetPasswordPermission))) {
            return { status: 'protected_admin' as const };
          }
          const perms = uniqueCodes.length
            ? await tx.permission.findMany({ where: { code: { in: uniqueCodes } }, select: { id: true, code: true } })
            : [];
          if (perms.length !== uniqueCodes.length) return { status: 'invalid_permissions' as const };

          await tx.rolePermission.deleteMany({ where: { roleId } });
          if (perms.length) {
            await tx.rolePermission.createMany({
              data: perms.map((p) => ({ roleId, permissionId: p.id })),
            });
          }
        }

        if (input.name !== undefined) {
          await tx.role.update({ where: { id: roleId }, data: { name: input.name } });
        }

        const updated = await tx.role.findUniqueOrThrow({
          where: { id: roleId },
          select: {
            id: true,
            code: true,
            name: true,
            permissions: { select: { permission: { select: { code: true } } } },
            _count: { select: { users: true } },
          },
        });
        await auditAuth(tx, actor, 'ROLE_UPDATED', 'role', roleId, requestId);
        return {
          status: 'updated' as const,
          role: {
            id: updated.id,
            code: updated.code,
            name: updated.name,
            userCount: updated._count.users,
            permissions: updated.permissions.map(({ permission }) => permission.code).sort(),
          },
        };
      });
    },

    hasPermission(actor: Actor, permission: string) {
      return hasTenantPermission(db, actor, permission);
    },

    async listUsers(actor: Actor, limit: number, cursor?: string, includeInactive = false) {
      const memberships = await db.companyUser.findMany({
        where: {
          companyId: actor.companyId,
          ...(includeInactive ? {} : { active: true, user: { active: true } }),
          userId: cursor ? { gt: cursor } : undefined,
        },
        orderBy: { userId: 'asc' },
        take: limit + 1,
        select: {
          active: true,
          user: { select: { id: true, emailNormalized: true, name: true, active: true } },
          roles: {
            orderBy: { role: { name: 'asc' } },
            select: { role: { select: { id: true, code: true, name: true } } },
          },
        },
      });
      return memberships.map(({ active, user, roles }) => ({
        id: user.id,
        emailNormalized: user.emailNormalized,
        name: user.name,
        active: active && user.active,
        roles: roles.map(({ role }) => role),
      }));
    },

    async createUser(
      actor: Actor,
      input: { name: string; email: string; password: string; roleIds: string[] },
      requestId: string,
    ) {
      const passwordHash = await hashPassword(input.password);
      return db.$transaction(async (tx) => {
        if (!await hasTenantPermission(tx, actor, resetPasswordPermission)) {
          return { status: 'forbidden' as const };
        }
        const uniqueRoleIds = [...new Set(input.roleIds)];
        const validRoles = await tx.role.findMany({
          where: { companyId: actor.companyId, id: { in: uniqueRoleIds } },
          select: { id: true, code: true, name: true },
        });
        if (validRoles.length !== uniqueRoleIds.length) {
          return { status: 'invalid_roles' as const };
        }
        const existing = await tx.user.findUnique({
          where: { emailNormalized: input.email },
          select: { id: true, memberships: { where: { companyId: actor.companyId }, select: { id: true } } },
        });
        if (existing) {
          return {
            status: existing.memberships.length > 0 ? ('already_member' as const) : ('email_taken' as const),
          };
        }
        const user = await tx.user.create({
          data: { emailNormalized: input.email, name: input.name, passwordHash, active: true },
          select: { id: true, emailNormalized: true, name: true, active: true },
        });
        await tx.companyUser.create({
          data: { companyId: actor.companyId, userId: user.id, active: true },
        });
        await tx.userRole.createMany({
          data: uniqueRoleIds.map((roleId) => ({ companyId: actor.companyId, userId: user.id, roleId })),
        });
        await auditAuth(tx, actor, 'USER_CREATED', 'user', user.id, requestId);
        return {
          status: 'created' as const,
          user: {
            id: user.id,
            emailNormalized: user.emailNormalized,
            name: user.name,
            active: true,
            roles: validRoles.sort((a, b) => a.name.localeCompare(b.name)),
          },
        };
      });
    },

    async updateUser(
      actor: Actor,
      userId: string,
      input: { name?: string; active?: boolean; roleIds?: string[] },
      requestId: string,
    ) {
      return db.$transaction(async (tx) => {
        for (const id of [...new Set([actor.userId, userId])].sort()) {
          await lockUser(tx, id);
        }
        if (!await hasTenantPermission(tx, actor, resetPasswordPermission)) {
          return { status: 'forbidden' as const };
        }
        const membership = await tx.companyUser.findUnique({
          where: { companyId_userId: { companyId: actor.companyId, userId } },
          select: { active: true, user: { select: { id: true, emailNormalized: true, name: true, active: true } } },
        });
        if (!membership) return { status: 'not_found' as const };
        if (userId === actor.userId && input.active === false) {
          return { status: 'cannot_deactivate_self' as const };
        }

        if (input.roleIds) {
          const uniqueRoleIds = [...new Set(input.roleIds)];
          const validRoles = await tx.role.findMany({
            where: { companyId: actor.companyId, id: { in: uniqueRoleIds } },
            select: { id: true },
          });
          if (validRoles.length !== uniqueRoleIds.length) {
            return { status: 'invalid_roles' as const };
          }
          await tx.userRole.deleteMany({ where: { companyId: actor.companyId, userId } });
          await tx.userRole.createMany({
            data: uniqueRoleIds.map((roleId) => ({ companyId: actor.companyId, userId, roleId })),
          });
        }

        if (input.name !== undefined) {
          const otherMembership = await tx.companyUser.findFirst({
            where: { userId, companyId: { not: actor.companyId } },
            select: { id: true },
          });
          if (otherMembership) return { status: 'shared_account' as const };
          await tx.user.update({ where: { id: userId }, data: { name: input.name } });
        }

        if (input.active !== undefined) {
          await tx.companyUser.update({
            where: { companyId_userId: { companyId: actor.companyId, userId } },
            data: { active: input.active },
          });
          if (!input.active) {
            await tx.session.updateMany({
              where: { companyId: actor.companyId, userId, revokedAt: null },
              data: { revokedAt: clock() },
            });
          }
        }

        const updated = await tx.companyUser.findUniqueOrThrow({
          where: { companyId_userId: { companyId: actor.companyId, userId } },
          select: {
            active: true,
            user: { select: { id: true, emailNormalized: true, name: true, active: true } },
            roles: {
              orderBy: { role: { name: 'asc' } },
              select: { role: { select: { id: true, code: true, name: true } } },
            },
          },
        });
        await auditAuth(tx, actor, input.active === false ? 'USER_DEACTIVATED' : 'USER_UPDATED', 'user', userId, requestId);
        return {
          status: 'updated' as const,
          user: {
            id: updated.user.id,
            emailNormalized: updated.user.emailNormalized,
            name: updated.user.name,
            active: updated.active && updated.user.active,
            roles: updated.roles.map(({ role }) => role),
          },
        };
      });
    },

    async changeUserPassword(actor: Actor, userId: string, password: string, requestId: string) {
      const target = { companyId: actor.companyId, userId };
      const memberships = createMembershipRepository(db);
      if (!await memberships.findActive(target)) return 'not_found';
      const passwordHash = await hashPassword(password);

      return db.$transaction(async (tx) => {
        for (const id of [...new Set([actor.userId, userId])].sort()) {
          await lockUser(tx, id);
        }
        const now = clock();
        const currentSession = await tx.session.findFirst({
          where: {
            companyId: actor.companyId,
            userId: actor.userId,
            familyId: actor.familyId,
            accessExpiresAt: { gt: now },
            revokedAt: null,
            consumedAt: null,
          },
          select: { id: true },
        });
        if (!currentSession) return 'unauthenticated';
        if (!await hasTenantPermission(tx, actor, resetPasswordPermission)) return 'forbidden';
        if (!await createMembershipRepository(tx).findActive(target)) return 'not_found';

        const otherMembership = await tx.companyUser.findFirst({
          where: { userId, companyId: { not: actor.companyId } },
          select: { id: true },
        });
        if (otherMembership) return 'shared_account';

        await tx.user.update({ where: { id: userId }, data: { passwordHash } });
        await tx.session.updateMany({
          where: { companyId: actor.companyId, userId, revokedAt: null },
          data: { revokedAt: now },
        });
        await auditAuth(tx, actor, 'AUTH_ADMIN_PASSWORD_CHANGED', 'user', userId, requestId);
        return 'changed';
      });
    },

  };
}

async function revokeFamily(
  db: PrismaClient,
  { companyId, userId, familyId }: Actor,
  requestId: string,
  action: string,
  clock: () => Date,
) {
  return db.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const { count } = await tx.session.updateMany({
      where: { companyId, userId, familyId, revokedAt: null, expiresAt: { gt: clock() } },
      data: { revokedAt: clock() },
    });
    if (!count) return false;
    await auditAuth(tx, { companyId, userId }, action, 'session', familyId, requestId);
    return true;
  });
}

export type AuthService = ReturnType<typeof createAuthService>;
