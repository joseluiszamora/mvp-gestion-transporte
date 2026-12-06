import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/auth-service.js';
import type { CatalogName } from '../catalogs/catalog-definition.js';
import type { CatalogService } from '../catalogs/catalog-service.js';
import { CatalogError } from '../catalogs/catalog-service.js';
import type { MovementService } from '../movements/movement-service.js';
import type { VehicleService } from '../vehicles/vehicle-service.js';

const vehicleReadAll = 'vehicles.read_all';
const vehicleReadAssigned = 'vehicles.read_assigned';
const movementReadAll = 'movements.read_all';
const movementReadOwn = 'movements.read_own';
const pullLimit = 100;
const maxSnapshotVehicles = 10_000;

export class SyncError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export type SyncOperation = {
  operationId: string;
  entityId: string;
  action: 'CREATE_MOVEMENT';
  payload: Record<string, unknown>;
};

export type SyncOperationResult = {
  operationId: string;
  entityId: string;
  status: 'APPLIED' | 'REPLAYED' | 'REJECTED' | 'RETRY' | 'CONFLICT';
  result?: Prisma.JsonValue;
  error?: { code: string; message: string };
};

export type SyncOperationHandler = (
  tx: Prisma.TransactionClient,
  actor: Actor,
  operation: SyncOperation,
  requestId: string,
) => Promise<Prisma.JsonObject | null>;

type CursorData = { v: 1; companyId: string; userId: string; scopeHash: string; sequence: string };
type SyncChange = { entityType: string; entityId: string; operation: 'UPSERT' | 'DELETE'; payload?: unknown };

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function notFound(error: unknown) {
  return (error instanceof CatalogError || error instanceof Error) &&
    'status' in error && error.status === 404;
}

export function createSyncService(
  db: PrismaClient,
  catalogs: CatalogService,
  vehicles: VehicleService,
  handlers: Partial<Record<SyncOperation['action'], SyncOperationHandler>> = {},
  cursorSecret: string | Buffer = randomBytes(32),
  movements?: MovementService,
) {
  const secret = Buffer.isBuffer(cursorSecret) ? cursorSecret : Buffer.from(cursorSecret, 'utf8');

  async function permissions(actor: Actor) {
    const rows = await db.userRole.findMany({
      where: { companyId: actor.companyId, userId: actor.userId },
      select: { role: { select: { permissions: { select: { permission: { select: { code: true } } } } } } },
    });
    return [...new Set(rows.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.code)))].sort();
  }

  async function visibleVehicleIds(actor: Actor, permissionCodes: string[]) {
    const canReadAll = permissionCodes.includes(vehicleReadAll) || permissionCodes.includes(movementReadAll);
    const canReadAssigned = permissionCodes.includes(vehicleReadAssigned) || permissionCodes.includes(movementReadOwn);
    if (!canReadAll && !canReadAssigned) return [];
    const rows = await db.vehicle.findMany({
      where: canReadAll
        ? { companyId: actor.companyId }
        : { companyId: actor.companyId, assignments: { some: { userId: actor.userId, revokedAt: null, membership: { active: true } } } },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  async function scopeHash(actor: Actor) {
    const permissionCodes = await permissions(actor);
    const vehicleIds = await visibleVehicleIds(actor, permissionCodes);
    return { permissionCodes, vehicleIds, hash: hash(stableJson({ permissionCodes, vehicleIds })) };
  }

  function encodeCursor(value: CursorData) {
    const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
    const signature = createHmac('sha256', secret).update(payload).digest('base64url');
    return `${payload}.${signature}`;
  }

  function decodeCursor(token: string): CursorData | null {
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra !== undefined) return null;
    const expected = createHmac('sha256', secret).update(payload).digest();
    let actual: Buffer;
    try { actual = Buffer.from(signature, 'base64url'); } catch { return null; }
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    try {
      const value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<CursorData>;
      if (value.v !== 1 || typeof value.companyId !== 'string' || typeof value.userId !== 'string' ||
          typeof value.scopeHash !== 'string' || typeof value.sequence !== 'string' || !/^\d+$/.test(value.sequence)) return null;
      return value as CursorData;
    } catch { return null; }
  }

  async function sequence(actor: Actor) {
    const result = await db.syncChange.aggregate({ where: { companyId: actor.companyId }, _max: { sequence: true } });
    return result._max.sequence?.toString() ?? '0';
  }

  async function snapshot(actor: Actor, permissionCodes: string[]) {
    const catalogSnapshot = await catalogs.snapshot(actor);
    const vehicleRows: Record<string, unknown>[] = [];
    if (permissionCodes.includes(vehicleReadAll) || permissionCodes.includes(vehicleReadAssigned)) {
      let cursor: string | undefined;
      do {
        const page = await vehicles.list(actor, { limit: 100, cursor });
        const rows = page.slice(0, 100);
        vehicleRows.push(...rows);
        if (vehicleRows.length > maxSnapshotVehicles) {
          throw new SyncError(413, 'SYNC_SNAPSHOT_TOO_LARGE', 'La flota supera el límite de sincronización inicial.');
        }
        cursor = page.length > 100 ? String(rows.at(-1)?.id) : undefined;
      } while (cursor);
    }
    const financialMovements = movements &&
      (permissionCodes.includes(movementReadAll) || permissionCodes.includes(movementReadOwn))
      ? await movements.syncSnapshot(actor)
      : [];
    return { catalogs: catalogSnapshot.catalogs, vehicles: vehicleRows, financialMovements };
  }

  async function changePayload(actor: Actor, entityType: string, entityId: string) {
    if (entityType === 'vehicles') {
      try { return await vehicles.detail(actor, entityId); } catch (error) { if (notFound(error)) return null; throw error; }
    }
    if (entityType === 'financial-movements') {
      return movements ? movements.syncDetail(actor, entityId) : null;
    }
    try {
      const row = await catalogs.get(actor, entityType as CatalogName, entityId, false);
      return row.active ? row : null;
    } catch (error) { if (notFound(error)) return null; throw error; }
  }

  return {
    async registerDevice(actor: Actor, installationId: string) {
      return db.$transaction(async (tx) => {
        const membership = await tx.companyUser.findUnique({
          where: { companyId_userId: { companyId: actor.companyId, userId: actor.userId }, active: true },
          select: { id: true },
        });
        if (!membership) throw new SyncError(401, 'UNAUTHENTICATED', 'La sesión ya no es válida.');
        return tx.device.upsert({
          where: { companyId_userId_installationId: {
            companyId: actor.companyId, userId: actor.userId, installationId,
          } },
          create: { companyId: actor.companyId, userId: actor.userId, installationId },
          update: { lastSeenAt: new Date() },
          select: { id: true, installationId: true, createdAt: true, lastSeenAt: true },
        });
      });
    },

    async pull(actor: Actor, cursor?: string) {
      const scope = await scopeHash(actor);
      const currentSequence = await sequence(actor);
      const decoded = cursor ? decodeCursor(cursor) : null;
      const resetRequired = !decoded || decoded.companyId !== actor.companyId || decoded.userId !== actor.userId ||
        decoded.scopeHash !== scope.hash || BigInt(decoded.sequence) > BigInt(currentSequence);

      if (resetRequired) {
        return {
          resetRequired: true,
          snapshot: await snapshot(actor, scope.permissionCodes),
          changes: [] as SyncChange[],
          cursor: encodeCursor({ v: 1, companyId: actor.companyId, userId: actor.userId, scopeHash: scope.hash, sequence: currentSequence }),
          hasMore: false,
        };
      }

      const rows = await db.syncChange.findMany({
        where: {
          companyId: actor.companyId,
          sequence: { gt: BigInt(decoded.sequence) },
          OR: [{ audienceUserId: null }, { audienceUserId: actor.userId }],
        },
        orderBy: { sequence: 'asc' },
        take: pullLimit,
        select: { sequence: true, entityType: true, entityId: true, operation: true, audienceUserId: true },
      });

      const collapsed = new Map<string, SyncChange>();
      for (const row of rows) {
        if (
          row.entityType === 'financial-movements' &&
          !scope.permissionCodes.includes(movementReadAll) &&
          !scope.permissionCodes.includes(movementReadOwn)
        ) continue;
        if (row.audienceUserId && scope.permissionCodes.includes(vehicleReadAll)) continue;
        const key = `${row.entityType}:${row.entityId}`;
        if (row.operation === 'DELETE') {
          collapsed.set(key, { entityType: row.entityType, entityId: row.entityId, operation: 'DELETE' });
          continue;
        }
        const payload = await changePayload(actor, row.entityType, row.entityId);
        collapsed.set(key, payload
          ? { entityType: row.entityType, entityId: row.entityId, operation: 'UPSERT', payload }
          : { entityType: row.entityType, entityId: row.entityId, operation: 'DELETE' });
      }

      const nextSequence = rows.at(-1)?.sequence.toString() ?? decoded.sequence;
      return {
        resetRequired: false,
        changes: [...collapsed.values()],
        cursor: encodeCursor({ v: 1, companyId: actor.companyId, userId: actor.userId, scopeHash: scope.hash, sequence: nextSequence }),
        hasMore: rows.length === pullLimit,
      };
    },

    async push(actor: Actor, operations: SyncOperation[], requestId: string): Promise<SyncOperationResult[]> {
      const results: SyncOperationResult[] = [];
      for (const operation of operations) {
        const handler = handlers[operation.action];
        if (!handler) {
          results.push({ operationId: operation.operationId, entityId: operation.entityId, status: 'RETRY',
            error: { code: 'SYNC_HANDLER_UNAVAILABLE', message: 'Esta operación todavía no está disponible en el servidor.' } });
          continue;
        }

        const payloadHash = hash(stableJson(operation));
        const result = await db.$transaction(async (tx) => {
          const membership = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM company_users
            WHERE company_id = ${actor.companyId}::uuid AND user_id = ${actor.userId}::uuid AND active
            FOR UPDATE`;
          if (!membership.length) {
            return { operationId: operation.operationId, entityId: operation.entityId, status: 'REJECTED' as const,
              error: { code: 'MEMBERSHIP_REVOKED', message: 'La membresía ya no está activa.' } };
          }
          const key = { companyId_userId_operationId: {
            companyId: actor.companyId, userId: actor.userId, operationId: operation.operationId,
          } };
          const saved = await tx.syncOperation.findUnique({ where: key });
          if (saved) {
            if (saved.payloadHash !== payloadHash) {
              return { operationId: operation.operationId, entityId: operation.entityId, status: 'CONFLICT' as const,
                error: { code: 'IDEMPOTENCY_KEY_REUSED', message: 'El identificador de operación ya se usó con otros datos.' } };
            }
            return { operationId: operation.operationId, entityId: operation.entityId, status: 'REPLAYED' as const,
              result: saved.result };
          }

          const handled = await handler(tx, actor, operation, requestId);
          if (!handled || handled.status === 'RETRY') {
            return { operationId: operation.operationId, entityId: operation.entityId, status: 'RETRY' as const,
              result: handled ?? undefined };
          }
          const stored = JSON.parse(JSON.stringify(handled)) as Prisma.InputJsonValue;
          await tx.syncOperation.create({ data: {
            companyId: actor.companyId, userId: actor.userId, operationId: operation.operationId, payloadHash,
            result: stored,
          } });
          return { operationId: operation.operationId, entityId: operation.entityId,
            status: handled.status === 'REJECTED' ? 'REJECTED' as const : 'APPLIED' as const, result: handled };
        });
        results.push(result);
      }
      return results;
    },
  };
}

export type SyncService = ReturnType<typeof createSyncService>;
