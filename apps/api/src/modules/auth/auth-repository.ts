import type { Prisma } from '../../generated/prisma/client.js';
import type { TenantContext } from '../tenancy/membership-repository.js';

export async function lockUser(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
}

export async function auditAuth(
  tx: Prisma.TransactionClient,
  context: TenantContext,
  action: string,
  entityType: 'session' | 'user' | 'role',
  entityId: string,
  requestId: string,
) {
  await tx.auditLog.create({
    data: {
      companyId: context.companyId,
      actorId: context.userId,
      action,
      entityType,
      entityId,
      requestId,
    },
  });
}

export async function hasTenantPermission(
  db: Pick<Prisma.TransactionClient, 'userRole'>,
  actor: TenantContext,
  permission: string,
) {
  const match = await db.userRole.findFirst({
    where: {
      companyId: actor.companyId,
      userId: actor.userId,
      membership: { active: true, company: { active: true }, user: { active: true } },
      role: { permissions: { some: { permission: { code: permission } } } },
    },
    select: { roleId: true },
  });
  return match !== null;
}
