import { createHash } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { hasTenantPermission } from '../auth/auth-repository.js';
import type { Actor } from '../auth/auth-service.js';
import type { PrivateStorage } from '../files/private-storage.js';
import type { SyncOperation } from '../sync/sync-service.js';
import { createMovement, fuelTotalAmount, partItemsTotal } from './movement-input.js';
import type { CreateMovement, FuelRecordFilters, MovementFilters, PatchMovement } from './movement-input.js';
import { movementPermissions } from './movement-permissions.js';
import { ensureFinancialPeriod } from '../catalogs/financial-period-helper.js';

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
  period: { select: { id: true, code: true, name: true } },
  vehicle: { select: { id: true, code: true, plate: true } },
  supplier: { select: { id: true, name: true } },
  relatedUser: { select: { user: { select: { id: true, name: true, emailNormalized: true } } } },
  attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, mime: true, size: true, createdAt: true } },
  items: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      name: true,
      quantity: true,
      unitPrice: true,
      subtotal: true,
      brand: true,
      warrantyUntil: true,
      installedOn: true,
      installationKm: true,
    },
  },
  fuelRecord: {
    select: {
      id: true,
      quantity: true,
      unitPrice: true,
      odometerKm: true,
      fullTank: true,
      station: true,
      fuelType: {
        select: {
          id: true,
          name: true,
          unit: { select: { id: true, code: true, name: true } },
        },
      },
    },
  },
} as const;

type MovementView = Prisma.FinancialMovementGetPayload<{ include: typeof movementView }>;

function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

function boliviaDayBounds(operationDate: Date) {
  // America/La_Paz is fixed UTC-04:00 (no DST).
  const day = dateOnly(operationDate);
  const start = new Date(`${day}T04:00:00.000Z`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const midday = new Date(`${day}T16:00:00.000Z`);
  return { start, end, midday };
}

function movementJson(row: MovementView) {
  return {
    id: row.id,
    type: row.type,
    incomeMode: row.incomeMode,
    vehicle: row.vehicle,
    category: row.category,
    paymentMethod: row.paymentMethod,
    period: row.period,
    supplier: row.supplier,
    relatedUser: row.relatedUser?.user ?? null,
    fundingSource: row.fundingSource,
    reimbursementStatus: row.reimbursementStatus,
    reimbursementId: row.reimbursementId,
    attachments: row.attachments.map(({ id, mime, size, createdAt }) => ({ id, mime, size, createdAt: createdAt.toISOString() })),
    items: row.items.map((item) => ({
      id: item.id,
      name: item.name,
      quantity: item.quantity.toFixed(4),
      unitPrice: item.unitPrice.toFixed(4),
      subtotal: item.subtotal.toFixed(2),
      brand: item.brand,
      warrantyUntil: item.warrantyUntil ? dateOnly(item.warrantyUntil) : null,
      installedOn: item.installedOn ? dateOnly(item.installedOn) : null,
      installationKm: item.installationKm,
    })),
    fuel: row.fuelRecord
      ? {
        id: row.fuelRecord.id,
        fuelType: row.fuelRecord.fuelType,
        quantity: row.fuelRecord.quantity.toFixed(4),
        unitPrice: row.fuelRecord.unitPrice.toFixed(4),
        odometerKm: row.fuelRecord.odometerKm,
        fullTank: row.fuelRecord.fullTank,
        station: row.fuelRecord.station,
      }
      : null,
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
    externalId: row.externalId,
    importedWithoutDetail: row.importedWithoutDetail,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function asJson(value: unknown) {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function stableJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value instanceof Prisma.Decimal) return JSON.stringify(value.toFixed(4));
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function creationHash(input: CreateMovement) {
  const canonical: Record<string, unknown> = {
    id: input.id,
    type: input.type,
    incomeMode: input.incomeMode ?? null,
    vehicleId: input.vehicleId ?? null,
    categoryId: input.categoryId,
    paymentMethodId: input.paymentMethodId,
    periodId: input.periodId ?? null,
    supplierId: input.supplierId ?? null,
    relatedUserId: input.relatedUserId ?? null,
    fundingSource: input.fundingSource ?? 'COMPANY',
    amount: input.amount.toFixed(2),
    description: input.description ?? null,
    reference: input.reference ?? null,
    operationDate: dateOnly(input.operationDate),
    occurredAt: input.occurredAt?.toISOString() ?? null,
  };
  if (input.fuel) {
    canonical.fuel = {
      fuelTypeId: input.fuel.fuelTypeId,
      quantity: input.fuel.quantity.toFixed(4),
      unitPrice: input.fuel.unitPrice.toFixed(4),
      odometerKm: input.fuel.odometerKm ?? null,
      fullTank: input.fuel.fullTank,
      station: input.fuel.station ?? null,
    };
  }
  if (input.items?.length) {
    canonical.items = input.items.map((item) => ({
      name: item.name,
      quantity: item.quantity.toFixed(4),
      unitPrice: item.unitPrice.toFixed(4),
      subtotal: item.subtotal.toFixed(2),
      brand: item.brand ?? null,
      warrantyUntil: item.warrantyUntil ? dateOnly(item.warrantyUntil) : null,
      installedOn: item.installedOn ? dateOnly(item.installedOn) : null,
      installationKm: item.installationKm ?? null,
    }));
  }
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
  existingFuelTypeId?: string,
) {
  const category = await tx.financialCategory.findFirst({
    where: { companyId: actor.companyId, id: input.categoryId, type: input.type, active: true },
    select: { kind: true },
  });
  if (!category) throw invalid('Selecciona una categoría activa del tipo correcto y de tu empresa.');
  if (category.kind === 'PART' && (!input.items || input.items.length === 0)) {
    throw new MovementError(422, 'FINANCIAL_DETAIL_REQUIRED', 'Esta categoría requiere registrar al menos un ítem de repuesto.');
  }
  if (category.kind !== 'PART' && input.items && input.items.length > 0) {
    throw invalid('El detalle de repuestos solo aplica a categorías de tipo repuestos.');
  }
  if (category.kind === 'FUEL' && !input.fuel) {
    throw new MovementError(422, 'FINANCIAL_DETAIL_REQUIRED', 'Esta categoría requiere registrar el detalle de combustible.');
  }
  if (category.kind !== 'FUEL' && input.fuel) {
    throw invalid('El detalle de combustible solo aplica a categorías de tipo combustible.');
  }

  if (!await tx.paymentMethod.findFirst({
    where: { companyId: actor.companyId, id: input.paymentMethodId, active: true },
    select: { id: true },
  })) {
    throw invalid('Selecciona un método de pago activo de tu empresa.');
  }

  if (input.periodId && !await tx.financialPeriod.findFirst({
    where: { companyId: actor.companyId, id: input.periodId, active: true },
    select: { id: true },
  })) {
    throw invalid('Selecciona un periodo financiero activo de tu empresa.');
  }

  if (input.supplierId && !await tx.supplier.findFirst({
    where: { companyId: actor.companyId, id: input.supplierId, active: true },
    select: { id: true },
  })) {
    throw invalid('Selecciona un proveedor activo de tu empresa.');
  }

  if (input.relatedUserId && !await tx.companyUser.findFirst({
    where: { companyId: actor.companyId, userId: input.relatedUserId, active: true, user: { active: true } },
    select: { id: true },
  })) {
    throw invalid('Selecciona un usuario activo de tu empresa.');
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

  if (input.fuel) {
    if (!input.vehicleId) throw invalid('Una carga de combustible requiere seleccionar un vehículo.');
    const expected = fuelTotalAmount(input.fuel.quantity, input.fuel.unitPrice);
    if (!expected.equals(input.amount)) {
      throw invalid(`El importe debe coincidir con cantidad × precio unitario (${expected.toFixed(2)}).`);
    }
    const fuelTypeChanged = input.fuel.fuelTypeId !== existingFuelTypeId;
    const fuelType = await tx.fuelType.findFirst({
      where: {
        companyId: actor.companyId,
        id: input.fuel.fuelTypeId,
        ...(fuelTypeChanged ? { active: true } : {}),
      },
      select: { id: true },
    });
    if (!fuelType) throw invalid('Selecciona un tipo de combustible activo de tu empresa.');
    const admitted = await tx.vehicleFuelType.findUnique({
      where: {
        companyId_vehicleId_fuelTypeId: {
          companyId: actor.companyId,
          vehicleId: input.vehicleId,
          fuelTypeId: input.fuel.fuelTypeId,
        },
      },
      select: { fuelTypeId: true },
    });
    if (!admitted) throw invalid('El combustible seleccionado no está habilitado para este vehículo.');
  }

  if (input.items?.length) {
    const expected = partItemsTotal(input.items);
    if (!expected.equals(input.amount)) {
      throw invalid(`El importe debe coincidir con la suma de subtotales (${expected.toFixed(2)}).`);
    }
  }
}

async function resolveFuelOdometerTime(
  tx: Prisma.TransactionClient,
  companyId: string,
  vehicleId: string,
  operationDate: Date,
  occurredAt: Date | null | undefined,
  movementId: string,
  existingLog?: { vehicleId: string; occurredAt: Date } | null,
) {
  if (occurredAt) return occurredAt;
  const { start, end, midday } = boliviaDayBounds(operationDate);
  if (
    existingLog &&
    existingLog.vehicleId === vehicleId &&
    existingLog.occurredAt >= start &&
    existingLog.occurredAt < end
  ) {
    return existingLog.occurredAt;
  }
  const latestOnDay = await tx.vehicleOdometerLog.findFirst({
    where: {
      companyId,
      vehicleId,
      voidedAt: null,
      occurredAt: { gte: start, lt: end },
      NOT: { sourceMovementId: movementId },
    },
    orderBy: { occurredAt: 'desc' },
    select: { occurredAt: true },
  });
  if (!latestOnDay || latestOnDay.occurredAt < midday) return midday;
  const candidate = new Date(latestOnDay.occurredAt.getTime() + 1000);
  if (candidate < end) return candidate;
  throw conflict('No hay un instante disponible para registrar otra lectura de kilometraje en esa fecha.');
}

async function validateFuelOdometerBounds(
  tx: Prisma.TransactionClient,
  companyId: string,
  vehicleId: string,
  km: number,
  targetTime: Date,
  movementId: string,
) {
  const baseWhere: Prisma.VehicleOdometerLogWhereInput = {
    companyId,
    vehicleId,
    voidedAt: null,
    NOT: { sourceMovementId: movementId },
  };
  const before = await tx.vehicleOdometerLog.findFirst({
    where: { ...baseWhere, occurredAt: { lte: targetTime } },
    orderBy: { occurredAt: 'desc' },
    select: { km: true, occurredAt: true },
  });
  const after = await tx.vehicleOdometerLog.findFirst({
    where: { ...baseWhere, occurredAt: { gt: targetTime } },
    orderBy: { occurredAt: 'asc' },
    select: { km: true, occurredAt: true },
  });
  if (before?.occurredAt.getTime() === targetTime.getTime()) {
    throw conflict('Ya existe una lectura de kilometraje en ese instante.');
  }
  if ((before && km < before.km) || (after && km > after.km)) {
    throw invalid('El kilometraje debe estar entre las lecturas anterior y posterior del vehículo.');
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
  entityType: 'financial-movements' | 'vehicles',
  entityId: string,
) {
  await tx.syncChange.create({
    data: {
      companyId,
      entityType,
      entityId,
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

  let odometerTime: Date | undefined;
  if (input.fuel && input.vehicleId && input.fuel.odometerKm != null) {
    odometerTime = await resolveFuelOdometerTime(
      tx,
      actor.companyId,
      input.vehicleId,
      input.operationDate,
      input.occurredAt,
      input.id,
    );
    await validateFuelOdometerBounds(tx, actor.companyId, input.vehicleId, input.fuel.odometerKm, odometerTime, input.id);
  }

  const resolvedPeriodId = input.periodId ?? (await ensureFinancialPeriod(tx, actor.companyId)).id;

  await tx.financialMovement.create({
    data: {
      id: input.id,
      companyId: actor.companyId,
      type: input.type,
      incomeMode: input.incomeMode ?? null,
      vehicleId: input.vehicleId ?? null,
      categoryId: input.categoryId,
      paymentMethodId: input.paymentMethodId,
      periodId: resolvedPeriodId,
      supplierId: input.supplierId ?? null,
      relatedUserId: input.relatedUserId ?? null,
      fundingSource: input.fundingSource ?? 'COMPANY',
      reimbursementStatus: input.fundingSource === 'USER_LOAN' ? 'PENDING' : null,
      amount: input.amount,
      description: input.description ?? null,
      reference: input.reference ?? null,
      operationDate: input.operationDate,
      occurredAt: input.occurredAt ?? null,
      createdBy: actor.userId,
      creationHash: hash,
    },
  });

  if (input.fuel) {
    await tx.fuelRecord.create({
      data: {
        companyId: actor.companyId,
        movementId: input.id,
        fuelTypeId: input.fuel.fuelTypeId,
        quantity: input.fuel.quantity,
        unitPrice: input.fuel.unitPrice,
        odometerKm: input.fuel.odometerKm ?? null,
        fullTank: input.fuel.fullTank,
        station: input.fuel.station ?? null,
      },
    });
  }

  if (input.items?.length) {
    await tx.financialMovementItem.createMany({
      data: input.items.map((item, position) => ({
        companyId: actor.companyId,
        movementId: input.id,
        position,
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        brand: item.brand ?? null,
        warrantyUntil: item.warrantyUntil ?? null,
        installedOn: item.installedOn ?? null,
        installationKm: item.installationKm ?? null,
      })),
    });
  }

  if (input.fuel && input.vehicleId && input.fuel.odometerKm != null && odometerTime) {
    await tx.vehicleOdometerLog.create({
      data: {
        companyId: actor.companyId,
        vehicleId: input.vehicleId,
        km: input.fuel.odometerKm,
        occurredAt: odometerTime,
        source: 'FUEL',
        createdBy: actor.userId,
        sourceMovementId: input.id,
      },
    });
    await recordSyncChange(tx, actor.companyId, 'vehicles', input.vehicleId);
  }

  const row = await tx.financialMovement.findUniqueOrThrow({
    where: { companyId_id: { companyId: actor.companyId, id: input.id } },
    include: movementView,
  });
  const result = movementJson(row);
  await audit(tx, actor, 'MOVEMENT_CREATED', row.id, requestId, null, result);
  await recordSyncChange(tx, actor.companyId, 'financial-movements', row.id);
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
    periodId: row.periodId,
    supplierId: row.supplierId,
    relatedUserId: row.relatedUserId,
    fundingSource: row.fundingSource,
    amount: row.amount.toFixed(2),
    description: row.description,
    reference: row.reference,
    operationDate: dateOnly(row.operationDate),
    occurredAt: row.occurredAt?.toISOString() ?? null,
    fuel: row.fuelRecord
      ? {
        fuelTypeId: row.fuelRecord.fuelType.id,
        quantity: row.fuelRecord.quantity.toFixed(4),
        unitPrice: row.fuelRecord.unitPrice.toFixed(4),
        odometerKm: row.fuelRecord.odometerKm,
        fullTank: row.fuelRecord.fullTank,
        station: row.fuelRecord.station,
      }
      : null,
    items: row.items.length
      ? row.items.map((item) => ({
        name: item.name,
        quantity: item.quantity.toFixed(4),
        unitPrice: item.unitPrice.toFixed(4),
        subtotal: item.subtotal.toFixed(2),
        brand: item.brand,
        warrantyUntil: item.warrantyUntil ? dateOnly(item.warrantyUntil) : null,
        installedOn: item.installedOn ? dateOnly(item.installedOn) : null,
        installationKm: item.installationKm,
      }))
      : null,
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
    } else if (key === 'fuel' && input.fuel) {
      values[key] = {
        fuelTypeId: input.fuel.fuelTypeId,
        quantity: input.fuel.quantity.toFixed(4),
        unitPrice: input.fuel.unitPrice.toFixed(4),
        odometerKm: input.fuel.odometerKm,
        fullTank: input.fuel.fullTank,
        station: input.fuel.station ?? null,
      };
    } else if (key === 'items' && input.items) {
      values[key] = input.items.map((item) => ({
        name: item.name,
        quantity: item.quantity.toFixed(4),
        unitPrice: item.unitPrice.toFixed(4),
        subtotal: item.subtotal.toFixed(2),
        brand: item.brand ?? null,
        warrantyUntil: item.warrantyUntil ? dateOnly(item.warrantyUntil) : null,
        installedOn: item.installedOn ? dateOnly(item.installedOn) : null,
        installationKm: item.installationKm ?? null,
      }));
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
  await checkReferences(tx, actor, candidate, true, previous.fuelRecord?.fuelType.id);
  await checkIncomeRules(tx, actor, candidate, id);

  const activeOdometer = await tx.vehicleOdometerLog.findFirst({
    where: { companyId: actor.companyId, sourceMovementId: id, voidedAt: null },
    select: { id: true, vehicleId: true, km: true, occurredAt: true },
  });

  let nextOdometerTime: Date | undefined;
  if (candidate.fuel && candidate.vehicleId && candidate.fuel.odometerKm != null) {
    nextOdometerTime = await resolveFuelOdometerTime(
      tx,
      actor.companyId,
      candidate.vehicleId,
      candidate.operationDate,
      candidate.occurredAt,
      id,
      activeOdometer,
    );
    await validateFuelOdometerBounds(tx, actor.companyId, candidate.vehicleId, candidate.fuel.odometerKm, nextOdometerTime, id);
  }

  const now = new Date();
  const affectedVehicles = new Set<string>();
  await tx.financialMovement.update({
    where: { companyId_id: { companyId: actor.companyId, id } },
    data: {
      type: candidate.type,
      incomeMode: candidate.incomeMode ?? null,
      vehicleId: candidate.vehicleId ?? null,
      categoryId: candidate.categoryId,
      paymentMethodId: candidate.paymentMethodId,
      periodId: candidate.periodId ?? previous.periodId,
      supplierId: candidate.supplierId ?? null,
      relatedUserId: candidate.relatedUserId ?? null,
      fundingSource: candidate.fundingSource ?? 'COMPANY',
      reimbursementStatus: candidate.fundingSource === 'USER_LOAN'
        ? (previous.reimbursementStatus ?? 'PENDING')
        : null,
      amount: candidate.amount,
      description: candidate.description ?? null,
      reference: candidate.reference ?? null,
      operationDate: candidate.operationDate,
      occurredAt: candidate.occurredAt ?? null,
      updatedBy: actor.userId,
      version: { increment: 1 },
    },
  });

  if (candidate.fuel && candidate.vehicleId) {
    await tx.fuelRecord.upsert({
      where: { companyId_movementId: { companyId: actor.companyId, movementId: id } },
      create: {
        companyId: actor.companyId,
        movementId: id,
        fuelTypeId: candidate.fuel.fuelTypeId,
        quantity: candidate.fuel.quantity,
        unitPrice: candidate.fuel.unitPrice,
        odometerKm: candidate.fuel.odometerKm ?? null,
        fullTank: candidate.fuel.fullTank,
        station: candidate.fuel.station ?? null,
      },
      update: {
        fuelTypeId: candidate.fuel.fuelTypeId,
        quantity: candidate.fuel.quantity,
        unitPrice: candidate.fuel.unitPrice,
        odometerKm: candidate.fuel.odometerKm ?? null,
        fullTank: candidate.fuel.fullTank,
        station: candidate.fuel.station ?? null,
      },
    });
    if (candidate.fuel.odometerKm != null && nextOdometerTime) {
      const odometerChanged = !activeOdometer ||
        activeOdometer.vehicleId !== candidate.vehicleId ||
        activeOdometer.km !== candidate.fuel.odometerKm ||
        activeOdometer.occurredAt.getTime() !== nextOdometerTime.getTime();
      if (odometerChanged) {
        if (activeOdometer) {
          await tx.vehicleOdometerLog.update({
            where: { id: activeOdometer.id },
            data: { voidedAt: now },
          });
          affectedVehicles.add(activeOdometer.vehicleId);
        }
        await tx.vehicleOdometerLog.create({
          data: {
            companyId: actor.companyId,
            vehicleId: candidate.vehicleId,
            km: candidate.fuel.odometerKm,
            occurredAt: nextOdometerTime,
            createdBy: actor.userId,
            sourceMovementId: id,
          },
        });
        affectedVehicles.add(candidate.vehicleId);
      }
    } else if (activeOdometer) {
      await tx.vehicleOdometerLog.update({
        where: { id: activeOdometer.id },
        data: { voidedAt: now },
      });
      affectedVehicles.add(activeOdometer.vehicleId);
    }
  } else {
    if (previous.fuelRecord) {
      await tx.fuelRecord.delete({
        where: { companyId_movementId: { companyId: actor.companyId, movementId: id } },
      });
    }
    if (activeOdometer) {
      await tx.vehicleOdometerLog.update({
        where: { id: activeOdometer.id },
        data: { voidedAt: now },
      });
      affectedVehicles.add(activeOdometer.vehicleId);
    }
  }

  if (candidate.items?.length) {
    await tx.financialMovementItem.deleteMany({
      where: { companyId: actor.companyId, movementId: id },
    });
    await tx.financialMovementItem.createMany({
      data: candidate.items.map((item, position) => ({
        companyId: actor.companyId,
        movementId: id,
        position,
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        brand: item.brand ?? null,
        warrantyUntil: item.warrantyUntil ?? null,
        installedOn: item.installedOn ?? null,
        installationKm: item.installationKm ?? null,
      })),
    });
  } else if (previous.items.length > 0) {
    await tx.financialMovementItem.deleteMany({
      where: { companyId: actor.companyId, movementId: id },
    });
  }

  for (const vehicleId of affectedVehicles) {
    await recordSyncChange(tx, actor.companyId, 'vehicles', vehicleId);
  }

  const row = await tx.financialMovement.findUniqueOrThrow({
    where: { companyId_id: { companyId: actor.companyId, id } },
    include: movementView,
  });
  const before = movementJson(previous);
  const after = movementJson(row);
  await audit(tx, actor, 'MOVEMENT_UPDATED', id, requestId, before, after, input.reason);
  await recordSyncChange(tx, actor.companyId, 'financial-movements', id);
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
  const voidedOdometer = await tx.vehicleOdometerLog.updateMany({
    where: { companyId: actor.companyId, sourceMovementId: id, voidedAt: null },
    data: { voidedAt: now },
  });
  if (voidedOdometer.count > 0 && previous.vehicleId) {
    await recordSyncChange(tx, actor.companyId, 'vehicles', previous.vehicleId);
  }

  const before = movementJson(previous);
  const after = movementJson(row);
  await audit(tx, actor, 'MOVEMENT_VOIDED', id, requestId, before, after, input.reason);
  await recordSyncChange(tx, actor.companyId, 'financial-movements', id);
  return after;
}

function handleWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw conflict('Otro movimiento usa este identificador o existe una jornada para el mismo vehículo y fecha.');
  }
  throw error;
}

export function createMovementService(db: PrismaClient, storage?: PrivateStorage) {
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
        periodId: filters.periodId,
        operationDate: filters.from || filters.to
          ? { gte: filters.from, lte: filters.to }
          : undefined,
      };
      const rows = await db.financialMovement.findMany({
        where,
        orderBy: [{ operationDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
        take: filters.limit + 1,
        include: movementView,
      });
      return rows.map(movementJson);
    },

    async listFuelRecords(actor: Actor, filters: FuelRecordFilters) {
      const all = await canReadAll(db, actor);
      if (!all && !await hasTenantPermission(db, actor, movementPermissions.readOwn)) throw denied();
      const where: Prisma.FinancialMovementWhereInput = {
        ...(all ? { companyId: actor.companyId } : ownScope(actor)),
        status: filters.status ?? 'ACTIVE',
        vehicleId: filters.vehicleId,
        operationDate: filters.from || filters.to
          ? { gte: filters.from, lte: filters.to }
          : undefined,
        id: filters.cursor ? { gt: filters.cursor } : undefined,
        fuelRecord: filters.fuelTypeId
          ? { is: { fuelTypeId: filters.fuelTypeId } }
          : { isNot: null },
      };
      const rows = await db.financialMovement.findMany({
        where,
        orderBy: { id: 'asc' },
        take: filters.limit + 1,
        include: {
          ...movementView,
          vehicle: { select: { id: true, code: true, plate: true, _count: { select: { fuelTypes: true } } } },
          odometerLogs: {
            where: { voidedAt: null },
            orderBy: { occurredAt: 'desc' },
            take: 1,
            select: { occurredAt: true, km: true },
          },
        },
      });

      return Promise.all(rows.map(async (row) => {
        const base = movementJson(row);
        const activeLog = row.odometerLogs[0];
        const dualFuel = (row.vehicle?._count.fuelTypes ?? 0) > 1;
        let distanceKm: number | null = null;
        let costPerKm: string | null = null;

        if (row.status === 'ACTIVE' && row.vehicleId && row.fuelRecord && activeLog) {
          const prior = await db.vehicleOdometerLog.findFirst({
            where: {
              companyId: actor.companyId,
              vehicleId: row.vehicleId,
              voidedAt: null,
              occurredAt: { lt: activeLog.occurredAt },
            },
            orderBy: { occurredAt: 'desc' },
            select: { km: true },
          });
          if (prior && row.fuelRecord.odometerKm != null && row.fuelRecord.odometerKm > prior.km) {
            distanceKm = row.fuelRecord.odometerKm - prior.km;
            if (!dualFuel) {
              costPerKm = row.amount.div(distanceKm).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP).toFixed(4);
            }
          }
        }

        return {
          ...base,
          vehicle: row.vehicle ? { id: row.vehicle.id, code: row.vehicle.code, plate: row.vehicle.plate } : null,
          dualFuel,
          distanceKm,
          costPerKm,
        };
      }));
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

    async listUsers(actor: Actor) {
      const memberships = await db.companyUser.findMany({
        where: { companyId: actor.companyId, active: true, user: { active: true } },
        orderBy: { user: { name: 'asc' } },
        take: 100,
        select: { user: { select: { id: true, name: true, emailNormalized: true } } },
      });
      return memberships.map(({ user }) => user);
    },

    async listReimbursements(actor: Actor) {
      const all = await canReadAll(db, actor);
      if (!all && !await hasTenantPermission(db, actor, movementPermissions.readOwn)) throw denied();

      const pendingRows = await db.financialMovement.findMany({
        where: {
          companyId: actor.companyId,
          status: 'ACTIVE',
          fundingSource: 'USER_LOAN',
          reimbursementStatus: 'PENDING',
          ...(all ? {} : { relatedUserId: actor.userId }),
        },
        orderBy: [{ operationDate: 'desc' }, { createdAt: 'desc' }],
        take: 200,
        include: movementView,
      });

      const byUser = new Map<string, { user: { id: string; name: string; emailNormalized: string }; count: number; total: Prisma.Decimal }>();
      for (const row of pendingRows) {
        const u = row.relatedUser?.user;
        if (!u) continue;
        const current = byUser.get(u.id) ?? { user: u, count: 0, total: new Prisma.Decimal(0) };
        current.count += 1;
        current.total = current.total.plus(row.amount);
        byUser.set(u.id, current);
      }

      const historyRows = await db.userReimbursement.findMany({
        where: {
          companyId: actor.companyId,
          ...(all ? {} : { userId: actor.userId }),
        },
        orderBy: [{ reimbursedOn: 'desc' }, { createdAt: 'desc' }],
        take: 50,
        include: {
          paymentMethod: { select: { id: true, name: true } },
          _count: { select: { movements: true } },
        },
      });
      const userIds = [...new Set(historyRows.map((h) => h.userId))];
      const users = userIds.length
        ? await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, emailNormalized: true } })
        : [];
      const userMap = new Map(users.map((u) => [u.id, u]));

      return {
        summaryByUser: [...byUser.values()]
          .sort((a, b) => b.total.comparedTo(a.total))
          .map((item) => ({
            user: item.user,
            count: item.count,
            total: item.total.toFixed(2),
          })),
        pendingMovements: pendingRows.map(movementJson),
        history: historyRows.map((h) => ({
          id: h.id,
          user: userMap.get(h.userId) ?? { id: h.userId, name: 'Usuario', emailNormalized: '' },
          paymentMethod: h.paymentMethod,
          amount: h.amount.toFixed(2),
          reimbursedOn: dateOnly(h.reimbursedOn),
          reference: h.reference,
          notes: h.notes,
          hasReceipt: Boolean(h.receiptMime),
          receiptMime: h.receiptMime,
          receiptSize: h.receiptSize,
          movementCount: h._count.movements,
          createdAt: h.createdAt.toISOString(),
        })),
      };
    },

    async createReimbursement(
      actor: Actor,
      input: { userId: string; movementIds: string[]; paymentMethodId: string; reimbursedOn: Date; reference?: string | null; notes?: string | null },
      requestId: string,
    ) {
      return db.$transaction(async (tx) => {
        await lockCompany(tx, actor.companyId);
        await authorize(tx, actor, movementPermissions.manage);
        const paymentMethod = await tx.paymentMethod.findFirst({
          where: { companyId: actor.companyId, id: input.paymentMethodId, active: true },
          select: { id: true },
        });
        if (!paymentMethod) throw invalid('Selecciona un método de pago activo.');

        const uniqueIds = [...new Set(input.movementIds)];
        const movements = await tx.financialMovement.findMany({
          where: {
            companyId: actor.companyId,
            id: { in: uniqueIds },
            status: 'ACTIVE',
            fundingSource: 'USER_LOAN',
            relatedUserId: input.userId,
            reimbursementStatus: 'PENDING',
          },
          select: { id: true, amount: true },
        });
        if (movements.length !== uniqueIds.length) {
          throw invalid('Uno o más movimientos no son elegibles para reembolso o ya fueron devueltos.');
        }

        const total = movements.reduce((acc, m) => acc.plus(m.amount), new Prisma.Decimal(0)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        const created = await tx.userReimbursement.create({
          data: {
            companyId: actor.companyId,
            userId: input.userId,
            paymentMethodId: paymentMethod.id,
            amount: total,
            reimbursedOn: input.reimbursedOn,
            reference: input.reference ?? null,
            notes: input.notes ?? null,
            createdBy: actor.userId,
          },
        });

        await tx.financialMovement.updateMany({
          where: { companyId: actor.companyId, id: { in: uniqueIds } },
          data: { reimbursementStatus: 'REIMBURSED', reimbursementId: created.id },
        });

        await tx.auditLog.create({
          data: {
            companyId: actor.companyId,
            actorId: actor.userId,
            action: 'USER_REIMBURSEMENT_CREATED',
            entityType: 'user-reimbursement',
            entityId: created.id,
            requestId,
            reason: `Reembolso de Bs ${total.toFixed(2)} (${uniqueIds.length} movimiento(s))`,
          },
        });

        return { id: created.id, amount: total.toFixed(2), movementCount: uniqueIds.length };
      });
    },

    async uploadReimbursementReceipt(actor: Actor, reimbursementId: string, bytes: Buffer, mime: string, requestId: string) {
      if (!storage) throw new MovementError(503, 'MOVEMENT_ATTACHMENT_UNAVAILABLE', 'El almacenamiento de comprobantes no está disponible.');
      const allowed = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
      if (!allowed.has(mime)) throw invalid('Formato no permitido. Usa PDF, JPEG, PNG o WebP.');
      if (!bytes.length || bytes.length > 4 * 1024 * 1024) throw invalid('El comprobante debe pesar entre 1 byte y 4 MiB.');

      return db.$transaction(async (tx) => {
        await authorize(tx, actor, movementPermissions.manage);
        const existing = await tx.userReimbursement.findUnique({
          where: { companyId_id: { companyId: actor.companyId, id: reimbursementId } },
          select: { id: true },
        });
        if (!existing) throw missing();

        const checksum = createHash('sha256').update(bytes).digest('hex');
        await storage.write(actor.companyId, reimbursementId, bytes);
        await tx.userReimbursement.update({
          where: { companyId_id: { companyId: actor.companyId, id: reimbursementId } },
          data: { receiptMime: mime, receiptSize: bytes.length, receiptChecksum: checksum },
        });
        await tx.auditLog.create({
          data: {
            companyId: actor.companyId,
            actorId: actor.userId,
            action: 'USER_REIMBURSEMENT_RECEIPT_UPLOADED',
            entityType: 'user-reimbursement',
            entityId: reimbursementId,
            requestId,
          },
        });
        return { id: reimbursementId, mime, size: bytes.length };
      });
    },

    async downloadReimbursementReceipt(actor: Actor, reimbursementId: string) {
      if (!storage) throw new MovementError(503, 'MOVEMENT_ATTACHMENT_UNAVAILABLE', 'El almacenamiento de comprobantes no está disponible.');
      const all = await canReadAll(db, actor);
      if (!all && !await hasTenantPermission(db, actor, movementPermissions.readOwn)) throw denied();

      const existing = await db.userReimbursement.findUnique({
        where: { companyId_id: { companyId: actor.companyId, id: reimbursementId } },
        select: { id: true, userId: true, receiptMime: true },
      });
      if (!existing || !existing.receiptMime) throw missing();
      if (!all && existing.userId !== actor.userId) throw denied();

      const bytes = await storage.read(actor.companyId, reimbursementId);
      return { bytes, mime: existing.receiptMime };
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
