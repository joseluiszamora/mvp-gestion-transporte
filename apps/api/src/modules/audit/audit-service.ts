import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { hasTenantPermission } from '../auth/auth-repository.js';
import type { Actor } from '../auth/auth-service.js';
import { movementPermissions } from '../movements/movement-permissions.js';

export class AuditError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const denied = () => new AuditError(403, 'FORBIDDEN', 'Tu rol no tiene permiso para consultar la auditoría.');
const sensitiveKey = /password|token|secret|hash|cookie|authorization/i;

export function redactAuditPayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactAuditPayload);
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (sensitiveKey.test(key)) continue;
      clean[key] = redactAuditPayload(nested);
    }
    return clean;
  }
  return value;
}

export type AuditFilters = {
  limit: number;
  cursor?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  from?: Date;
  to?: Date;
};

export function createAuditService(db: PrismaClient) {
  return {
    async list(actor: Actor, filters: AuditFilters) {
      const [isAdmin, isFinanceManager] = await Promise.all([
        hasTenantPermission(db, actor, 'roles.read'),
        hasTenantPermission(db, actor, movementPermissions.manage),
      ]);
      if (!isAdmin && !isFinanceManager) throw denied();

      const where: Prisma.AuditLogWhereInput = {
        companyId: actor.companyId,
        ...(filters.action ? { action: filters.action } : {}),
        ...(filters.entityId ? { entityId: filters.entityId } : {}),
        ...(filters.actorId ? { actorId: filters.actorId } : {}),
        ...(filters.from || filters.to
          ? {
            createdAt: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: new Date(filters.to.getTime() + 86_400_000 - 1) } : {}),
            },
          }
          : {}),
      };

      if (isAdmin) {
        if (filters.entityType) where.entityType = filters.entityType;
      } else {
        // Supervisor can only consult financial movement audit entries.
        where.entityType = 'financial-movement';
      }

      const rows = await db.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: filters.limit + 1,
        ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
      });

      const page = rows.slice(0, filters.limit);
      const actorIds = [...new Set(page.map((row) => row.actorId))];
      const users = actorIds.length
        ? await db.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, name: true, emailNormalized: true },
        })
        : [];
      const userMap = new Map(users.map((u) => [u.id, u]));

      return {
        scope: isAdmin ? 'COMPANY' : 'FINANCIAL',
        data: page.map((row) => {
          const user = userMap.get(row.actorId);
          return {
            id: row.id,
            action: row.action,
            entityType: row.entityType,
            entityId: row.entityId,
            actor: user ? { id: user.id, name: user.name, email: user.emailNormalized } : null,
            before: row.beforeData === null ? null : redactAuditPayload(row.beforeData),
            after: row.afterData === null ? null : redactAuditPayload(row.afterData),
            reason: row.reason,
            requestId: row.requestId,
            createdAt: row.createdAt.toISOString(),
          };
        }),
        nextCursor: rows.length > filters.limit ? page.at(-1)?.id ?? null : null,
      };
    },
  };
}

export type AuditService = ReturnType<typeof createAuditService>;
