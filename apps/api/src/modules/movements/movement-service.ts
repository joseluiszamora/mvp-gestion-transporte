import { createHash } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { hasTenantPermission } from '../auth/auth-repository.js';
import type { Actor } from '../auth/auth-service.js';
import type { SyncOperation } from '../sync/sync-service.js';
import { createMovement } from './movement-input.js';
import type { CreateMovement, MovementFilters, PatchMovement } from './movement-input.js';
import { movementPermissions } from './movement-permissions.js';

export class MovementError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const denied = () => new MovementError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
const missing = () => new MovementError(404, 'MOVEMENT_NOT_FOUND', 'Movimiento no encontrado.');
const invalid = (message: string) => new MovementError(422, 'INVALID_MOVEMENT_REFERENCE', message);
const conflict = (message: string, details?: Record<string, unknown>) =>
  new MovementError(409, 'MOVEMENT_CONFLICT', message, details);

const movementView = {
  category: { select: { id: true, name: true, type: true, kind: true } },
  paymentMethod: { select: { id: true, name: true } },
  vehicle: { select: { id: true, code: true, plate: true } },
  supplier: { select: { id: true, name: true } },
  attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, mime: true, size: true, createdAt: true } },
} as const;

type MovementView = Prisma.FinancialMovementGetPayload<{ include: typeof movementView }>;

function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

function movementJson(row: MovementView) {
  return {
    id: row.id,
    type: row.type,
    incomeMode: row.incomeMode,
    vehicle: row.vehicle,
    category: row.category,
    paymentMethod: row.paymentMethod,
    supplier: row.supplier,
    attachments: row.attachments.map(({ id, mime, size, createdAt }) => ({ id, mime, size, createdAt: createdAt.toISOString() })),
    amount: row.amount.toFixed(2),
    description: row.description,
    reference: row.reference,
    operationDate: dateOnly(row.operationDate),
    occurredAt: row.occurredAt?.toISOString() ?? null,
    status: row.status,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    voidedBy: row.voidedBy,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    voidReason: row.voidReason,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function asJson(value: unknown) {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function stableJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value instanceof Prisma.Decimal) return JSON.stringify(value.toFixed(2));
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function creationHash(input: CreateMovement) {
  const canonical = {
    id: input.id,
    type: input.type,
    incomeMode: input.incomeMode ?? null,
    vehicleId: input.vehicleId ?? null,
    categoryId: input.categoryId,
    paymentMethodId: input.paymentMethodId,
    supplierId: input.supplierId ?? null,
    amount: input.amount.toFixed(2),
    description: input.description ?? null,
    reference: input.reference ?? null,
    operationDate: dateOnly(input.operationDate),
    occurredAt: input.occurredAt?.toISOString() ?? null,
  };
  return createHash('sha256').update(stableJson(canonical)).digest('hex');
}

function ownScope(actor: Actor) {
  return {
    companyId: actor.companyId,
    createdBy: actor.userId,
    vehicle: {
      is: {
        assignments: {
          some: {
            userId: actor.userId,
            revokedAt: null,
            membership: { active: true },
          },
        },
      },
    },
  } satisfies Prisma.FinancialMovementWhereInput;
}

async function canReadAll(db: Prisma.TransactionClient | PrismaClient, actor: Actor) {
  return hasTenantPermission(db, actor, movementPermissions.readAll);
}

async function lockCompany(tx: Prisma.TransactionClient, companyId: string) {
  await tx.$queryRaw`SELECT id FROM companies WHERE id = ${companyId}::uuid FOR UPDATE`;
}

async function authorize(
  tx: Prisma.TransactionClient,
  actor: Actor,
  permission: string,
) {
  if (!await hasTenantPermission(tx, actor, permission)) throw denied();
}

async function checkReferences(
  tx: Prisma.TransactionClient,
  actor: Actor,
  input: CreateMovement,
  manager: boolean,
) {
  const category = await tx.financialCategory.findFirst({
    where: { companyId: actor.companyId, id: input.categoryId, type: input.type, active: true },
    select: { kind: true },
  });
  if (!category) throw invalid('Selecciona una categoría activa del tipo correcto y de tu empresa.');
  if (category.kind !== 'GENERAL') {
    throw new MovementError(422, 'FINANCIAL_DETAIL_REQUIRED', 'Esta categoría requiere el detalle de combustible o repuestos de su módulo.');
  }

  if (!await tx.paymentMethod.findFirst({
    where: { companyId: actor.companyId, id: input.paymentMethodId, active: true },
    select: { id: true },
  })) {
    throw invalid('Selecciona un método de pago activo de tu empresa.');
  }

  if (input.supplierId && !await tx.supplier.findFirst({
    where: { companyId: actor.companyId, id: input.supplierId, active: true },
    select: { id: true },
  })) {
    throw invalid('Selecciona un proveedor activo de tu empresa.');
  }

  if (input.vehicleId && !await tx.vehicle.findUnique({
    where: { companyId_id: { companyId: actor.companyId, id: input.vehicleId } },
    select: { id: true },
  })) {
    throw missing();
  }

  if (!manager) {
    if (!input.vehicleId) throw invalid('Tu rol debe asociar el movimiento con un vehículo asignado.');
    const assigned = await tx.vehicleUser.findFirst({
      where: {
        companyId: actor.companyId,
        vehicleId: input.vehicleId,
        userId: actor.userId,
        revokedAt: null,
        membership: { active: true },
      },
      select: { id: true },
    });
    if (!assigned) throw missing();
  }
}

async function checkIncomeRules(
  tx: Prisma.TransactionClient,
  actor: Actor,
  input: CreateMovement,
  exceptId?: string,
) {
  if (input.type !== 'INCOME' || !input.vehicleId || !input.incomeMode) return;
  const conflictingModes: ('DAILY' | 'SERVICE')[] = input.incomeMode === 'DAILY' ? ['DAILY', 'SERVICE'] : ['DAILY'];
  const existing = await tx.financialMovement.findFirst({
    where: {
      companyId: actor.companyId,
      vehicleId: input.vehicleId,
      type: 'INCOME',
      incomeMode: { in: conflictingModes },
      operationDate: input.operationDate,
      status: 'ACTIVE',
      id: exceptId ? { not: exceptId } : undefined,
    },
    select: { id: true, incomeMode: true },
  });
  if (existing) {
    throw conflict(
      existing.incomeMode === 'DAILY'
        ? 'Ya existe un ingreso diario activo para este vehículo y fecha.'
        : 'No se puede mezclar una jornada con ingresos por servicio para este vehículo y fecha.',
      { movementId: existing.id },
    );
  }
}

async function audit(
  tx: Prisma.TransactionClient,
  actor: Actor,
  action: string,
  movementId: string,
  requestId: string,
  before: unknown,
  after: unknown,
  reason?: string,
) {
  await tx.auditLog.create({
    data: {
      companyId: actor.companyId,
      actorId: actor.userId,
      action,
      entityType: 'financial-movement',
      entityId: movementId,
      requestId,
      beforeData: before === null ? Prisma.JsonNull : asJson(before),
      afterData: after === null ? Prisma.JsonNull : asJson(after),
      reason,
    },
  });
}

async function recordSyncChange(
  tx: Prisma.TransactionClient,
  companyId: string,
  movementId: string,
) {
  await tx.syncChange.create({
    data: {
      companyId,
      entityType: 'financial-movements',
      entityId: movementId,
      operation: 'UPSERT',
    },
  });
}

async function createInTransaction(
  tx: Prisma.TransactionClient,
  actor: Actor,
  input: CreateMovement,
  requestId: string,
) {
  await lockCompany(tx, actor.companyId);
  await authorize(tx, actor, movementPermissions.create);
  const manager = await hasTenantPermission(tx, actor, movementPermissions.manage);
  const hash = creationHash(input);

  const previous = await tx.financialMovement.findUnique({
    where: { companyId_id: { companyId: actor.companyId, id: input.id } },
    include: movementView,
  });
  if (previous) {
    if (previous.createdBy === actor.userId && previous.creationHash === hash) {
      if (!manager) {
        const stillAssigned = previous.vehicleId && await tx.vehicleUser.findFirst({
          where: {
            companyId: actor.companyId,
            vehicleId: previous.vehicleId,
            userId: actor.userId,
            revokedAt: null,
            membership: { active: true },
          },
          select: { id: true },
        });
        if (!stillAssigned) throw missing();
      }
      return { row: movementJson(previous), created: false };
    }
    throw conflict('El identificador del movimiento ya se usó con otros datos.');
  }

  await checkReferences(tx, actor, input, manager);
  await checkIncomeRules(tx, actor, input);

  const row = await tx.financialMovement.create({
    data: {
      id: input.id,
      companyId: actor.companyId,
      type: input.type,
      incomeMode: input.incomeMode ?? null,
      vehicleId: input.vehicleId ?? null,
      categoryId: input.categoryId,
      paymentMethodId: input.paymentMethodId,
      supplierId: input.supplierId ?? null,
      amount: input.amount,
      description: input.description ?? null,
      reference: input.reference ?? null,
      operationDate: input.operationDate,
      occurredAt: input.occurredAt ?? null,
      createdBy: actor.userId,
      creationHash: hash,
    },
    include: movementView,
  });
  const result = movementJson(row);
  await audit(tx, actor, 'MOVEMENT_CREATED', row.id, requestId, null, result);
  await recordSyncChange(tx, actor.companyId, row.id);
  return { row: result, created: true };
}

function commandFrom(row: MovementView) {
  return {
    id: row.id,
    type: row.type,
    incomeMode: row.incomeMode,
    vehicleId: row.vehicleId,
    categoryId: row.categoryId,
    paymentMethodId: row.paymentMethodId,
    supplierId: row.supplierId,
    amount: row.amount.toFixed(2),
    description: row.description,
    reference: row.reference,
    operationDate: dateOnly(row.operationDate),
    occurredAt: row.occurredAt?.toISOString() ?? null,
  };
}

function inputChanges(input: PatchMovement) {
  const values: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === 'expectedVersion' || key === 'reason') continue;
    if (key === 'amount' && value instanceof Prisma.Decimal) {
      values[key] = value.toFixed(2);
    } else if (key === 'operationDate' && value instanceof Date) {
      values[key] = dateOnly(value);
    } else if (key === 'occurredAt' && value instanceof Date) {
      values[key] = value.toISOString();
    } else {
      values[key] = value;
    }
  }
  return values;
}

function versionConflict(row: MovementView) {
  return conflict('El movimiento cambió o ya fue anulado. Actualiza la versión antes de continuar.', {
    currentVersion: row.version,
    currentStatus: row.status,
  });
}

async function updateInTransaction(
  tx: Prisma.TransactionClient,
  actor: Actor,
  id: string,
  input: PatchMovement,
  requestId: string,
) {
  await lockCompany(tx, actor.companyId);
  await authorize(tx, actor, movementPermissions.manage);
  const previous = await tx.financialMovement.findUnique({
    where: { companyId_id: { companyId: actor.companyId, id } },
    include: movementView,
  });
  if (!previous) throw missing();
  if (previous.status !== 'ACTIVE' || previous.version !== input.expectedVersion) throw versionConflict(previous);

  const candidate = createMovement.parse({
    ...commandFrom(previous),
    ...inputChanges(input),
    id,
  });
  await checkReferences(tx, actor, candidate, true);
  await checkIncomeRules(tx, actor, candidate, id);

  const row = await tx.financialMovement.update({
    where: { companyId_id: { companyId: actor.companyId, id } },
    data: {
      type: candidate.type,
      incomeMode: candidate.incomeMode ?? null,
      vehicleId: candidate.vehicleId ?? null,
      categoryId: candidate.categoryId,
      paymentMethodId: candidate.paymentMethodId,
      supplierId: candidate.supplierId ?? null,
      amount: candidate.amount,
      description: candidate.description ?? null,
      reference: candidate.reference ?? null,
      operationDate: candidate.operationDate,
      occurredAt: candidate.occurredAt ?? null,
      updatedBy: actor.userId,
      version: { increment: 1 },
    },
    include: movementView,
  });
  const before = movementJson(previous);
  const after = movementJson(row);
  await audit(tx, actor, 'MOVEMENT_UPDATED', id, requestId, before, after, input.reason);
  await recordSyncChange(tx, actor.companyId, id);
  return after;
}

async function voidInTransaction(
  tx: Prisma.TransactionClient,
  actor: Actor,
  id: string,
  input: { expectedVersion: number; reason: string },
  requestId: string,
) {
  await lockCompany(tx, actor.companyId);
  await authorize(tx, actor, movementPermissions.manage);
  const previous = await tx.financialMovement.findUnique({
    where: { companyId_id: { companyId: actor.companyId, id } },
    include: movementView,
  });
  if (!previous) throw missing();
  if (previous.status !== 'ACTIVE' || previous.version !== input.expectedVersion) throw versionConflict(previous);

  const now = new Date();
  const row = await tx.financialMovement.update({
    where: { companyId_id: { companyId: actor.companyId, id } },
    data: {
      status: 'VOIDED',
      voidedBy: actor.userId,
      voidedAt: now,
      voidReason: input.reason,
      updatedBy: actor.userId,
      version: { increment: 1 },
    },
    include: movementView,
  });
  const before = movementJson(previous);
  const after = movementJson(row);
  await audit(tx, actor, 'MOVEMENT_VOIDED', id, requestId, before, after, input.reason);
  await recordSyncChange(tx, actor.companyId, id);
  return after;
}

function handleWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw conflict('Otro movimiento usa este identificador o existe una jornada para el mismo vehículo y fecha.');
  }
  throw error;
}

export function createMovementService(db: PrismaClient) {
  return {
    async syncSnapshot(actor: Actor) {
      const all = await canReadAll(db, actor);
      if (!all && !await hasTenantPermission(db, actor, movementPermissions.readOwn)) return [];
      const rows = await db.financialMovement.findMany({
        where: all ? { companyId: actor.companyId } : ownScope(actor),
        orderBy: { id: 'asc' },
        take: 10_001,
        include: movementView,
      });
      if (rows.length > 10_000) {
        throw new MovementError(413, 'SYNC_SNAPSHOT_TOO_LARGE', 'El historial supera el límite de sincronización inicial.');
      }
      return rows.map(movementJson);
    },

    async syncDetail(actor: Actor, id: string) {
      const all = await canReadAll(db, actor);
      if (!all && !await hasTenantPermission(db, actor, movementPermissions.readOwn)) return null;
      const row = await db.financialMovement.findFirst({
        where: { ...(all ? { companyId: actor.companyId } : ownScope(actor)), id },
        include: movementView,
      });
      return row ? movementJson(row) : null;
    },

    async list(actor: Actor, filters: MovementFilters) {
      const all = await canReadAll(db, actor);
      if (!all && !await hasTenantPermission(db, actor, movementPermissions.readOwn)) throw denied();
      const where: Prisma.FinancialMovementWhereInput = {
        ...(all ? { companyId: actor.companyId } : ownScope(actor)),
        status: filters.status ?? 'ACTIVE',
        type: filters.type,
        vehicleId: filters.vehicleId,
        categoryId: filters.categoryId,
        paymentMethodId: filters.paymentMethodId,
        operationDate: filters.from || filters.to
          ? { gte: filters.from, lte: filters.to }
          : undefined,
        id: filters.cursor ? { gt: filters.cursor } : undefined,
      };
      const rows = await db.financialMovement.findMany({
        where,
        orderBy: { id: 'asc' },
        take: filters.limit + 1,
        include: movementView,
      });
      return rows.map(movementJson);
    },

    async detail(actor: Actor, id: string) {
      const all = await canReadAll(db, actor);
      if (!all && !await hasTenantPermission(db, actor, movementPermissions.readOwn)) throw denied();
      const row = await db.financialMovement.findFirst({
        where: { ...(all ? { companyId: actor.companyId } : ownScope(actor)), id },
        include: movementView,
      });
      if (!row) throw missing();
      return movementJson(row);
    },

    async create(actor: Actor, input: CreateMovement, requestId: string) {
      try {
        return await db.$transaction((tx) => createInTransaction(tx, actor, input, requestId));
      } catch (error) {
        handleWriteError(error);
      }
    },

    async update(actor: Actor, id: string, input: PatchMovement, requestId: string) {
      try {
        return await db.$transaction((tx) => updateInTransaction(tx, actor, id, input, requestId));
      } catch (error) {
        handleWriteError(error);
      }
    },

    async void(actor: Actor, id: string, input: { expectedVersion: number; reason: string }, requestId: string) {
      try {
        return await db.$transaction((tx) => voidInTransaction(tx, actor, id, input, requestId));
      } catch (error) {
        handleWriteError(error);
      }
    },

    async createFromSync(
      tx: Prisma.TransactionClient,
      actor: Actor,
      operation: SyncOperation,
      requestId: string,
    ): Promise<Prisma.JsonObject> {
      if (operation.payload.id !== undefined && operation.payload.id !== operation.entityId) {
        return { status: 'REJECTED', error: { code: 'MOVEMENT_ID_MISMATCH', message: 'El ID del movimiento no coincide con la operación.' } };
      }
      const parsed = createMovement.safeParse({ ...operation.payload, id: operation.entityId });
      if (!parsed.success) {
        return { status: 'REJECTED', error: { code: 'INVALID_MOVEMENT', message: 'Los datos del movimiento no son válidos.' } };
      }
      try {
        const result = await createInTransaction(tx, actor, parsed.data, requestId);
        return asJson({ status: 'APPLIED', movement: result.row }) as Prisma.JsonObject;
      } catch (error) {
        if (error instanceof MovementError && error.status >= 400 && error.status < 500) {
          return { status: 'REJECTED', error: { code: error.code, message: error.message } };
        }
        throw error;
      }
    },
  };
}

export type MovementService = ReturnType<typeof createMovementService>;
