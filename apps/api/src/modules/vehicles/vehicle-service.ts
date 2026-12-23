import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { z } from 'zod';
import type { Actor } from '../auth/auth-service.js';
import { auditVehicle, fileSummary, forbiddenVehicle, lockCompany, missingVehicle, scopeVehicles, VehicleError, vehicleJson, vehicleView, writtenVehicle } from './vehicle-repository.js';
import type { CreateVehicle, DocumentInput, OdometerInput, PatchVehicle } from './vehicle-input.js';

const conflict = (message: string) => new VehicleError(409, 'VEHICLE_CONFLICT', message);
const invalid = (message: string) => new VehicleError(422, 'INVALID_VEHICLE_REFERENCE', message);
const duplicate = z.object({ driverAdapterError: z.object({ cause: z.object({ originalCode: z.literal('23505') }) }) });

type Query = { limit: number; cursor?: string };
const driverWhere = { active: true, user: { active: true }, roles: { some: { role: { code: 'CONDUCTOR' } } } } as const;
const odometerView = {
  id: true,
  km: true,
  occurredAt: true,
  source: true,
  isReplacement: true,
  anomalyFlag: true,
  notes: true,
} as const;
const documentView = {
  id: true, number: true, issuedOn: true, expiresOn: true,
  documentType: { select: { id: true, name: true, active: true } },
  attachment: { select: fileSummary },
} as const;

const documentJson = (row: Prisma.VehicleDocumentGetPayload<{ select: typeof documentView }>) => ({
  ...row,
  issuedOn: row.issuedOn?.toISOString().slice(0, 10) ?? null,
  expiresOn: row.expiresOn?.toISOString().slice(0, 10) ?? null,
});

async function writeVehicle<T>(db: PrismaClient, actor: Actor, write: (tx: Prisma.TransactionClient) => Promise<T>) {
  try {
    return await db.$transaction(async (tx) => {
      await lockCompany(tx, actor);
      return write(tx);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || (error.code === 'P2010' && duplicate.safeParse(error.meta).success))) {
      throw conflict('Ya existe un registro con esa placa, código o identificador.');
    }
    throw error;
  }
}

async function checkCatalogs(tx: Prisma.TransactionClient, companyId: string, vehicleTypeId: string | undefined, newFuelIds: string[]) {
  if (vehicleTypeId && !await tx.vehicleType.findFirst({ where: { companyId, id: vehicleTypeId, active: true }, select: { id: true } })) {
    throw invalid('Selecciona un tipo de vehículo activo de tu empresa.');
  }
  if (newFuelIds.length && await tx.fuelType.count({ where: { companyId, id: { in: newFuelIds }, active: true } }) !== newFuelIds.length) {
    throw invalid('Selecciona combustibles activos de tu empresa.');
  }
}

async function ownedVehicle(db: Pick<Prisma.TransactionClient, 'vehicle'>, companyId: string, id: string) {
  const row = await db.vehicle.findUnique({ where: { companyId_id: { companyId, id } }, select: { id: true, status: true, vehicleTypeId: true } });
  if (!row) throw missingVehicle();
  return row;
}

async function visibleVehicle(db: PrismaClient, actor: Actor, id: string, staffOnly = false) {
  const { staff, where } = await scopeVehicles(db, actor);
  const row = await db.vehicle.findFirst({ where: { ...where, id }, select: { id: true } });
  if (!row) throw missingVehicle();
  if (staffOnly && !staff) throw forbiddenVehicle();
  return where;
}

export function createVehicleService(db: PrismaClient) {
  return {
    async list(actor: Actor, query: Query & {
      status?: Prisma.EnumVehicleStatusFilter['equals'];
      ownershipType?: Prisma.EnumVehicleOwnershipFilter['equals'];
      search?: string;
    }) {
      const { staff, where } = await scopeVehicles(db, actor);
      const { cursor, limit, status, ownershipType, search } = query;
      const normalizedPlate = search?.toUpperCase().replace(/[\s-]/g, '');
      const rows = await db.vehicle.findMany({
        where: { ...where, status, ownershipType, id: cursor ? { gt: cursor } : undefined,
          OR: search ? [
            ...(normalizedPlate ? [{ plate: { contains: normalizedPlate } }] : []),
            { code: { contains: search, mode: 'insensitive' } },
          ] : undefined },
        orderBy: { id: 'asc' },
        take: limit + 1,
        include: vehicleView,
      });
      return rows.map((row) => vehicleJson(row, staff));
    },

    async detail(actor: Actor, id: string) {
      const { staff, where } = await scopeVehicles(db, actor);
      const vehicle = await db.vehicle.findFirst({ where: { ...where, id }, include: vehicleView });
      if (!vehicle) throw missingVehicle();
      return vehicleJson(vehicle, staff);
    },

    create(actor: Actor, input: CreateVehicle, requestId: string) {
      return writeVehicle(db, actor, async (tx) => {
        const { companyId } = actor;
        const { fuelTypeIds, ...fields } = input;
        await checkCatalogs(tx, companyId, fields.vehicleTypeId, fuelTypeIds);
        const row = await tx.vehicle.create({ data: { companyId, ...fields } });
        if (fuelTypeIds.length) {
          await tx.vehicleFuelType.createMany({
            data: fuelTypeIds.map((fuelTypeId) => ({ companyId, vehicleId: row.id, fuelTypeId })),
          });
        }
        await auditVehicle(tx, actor, 'VEHICLE_CREATED', 'vehicle', row.id, requestId);
        return writtenVehicle(tx, row);
      });
    },

    update(actor: Actor, id: string, input: PatchVehicle, requestId: string) {
      return writeVehicle(db, actor, async (tx) => {
        const { companyId } = actor;
        const previous = await ownedVehicle(tx, companyId, id);
        const { fuelTypeIds, ...fields } = input;
        const existing = fuelTypeIds ? await tx.vehicleFuelType.findMany({
          where: { companyId, vehicleId: id }, select: { fuelTypeId: true },
        }) : [];
        await checkCatalogs(tx, companyId, fields.vehicleTypeId !== previous.vehicleTypeId ? fields.vehicleTypeId : undefined,
          fuelTypeIds?.filter((fuelId) => !existing.some(({ fuelTypeId }) => fuelTypeId === fuelId)) ?? []);
        if (fuelTypeIds) {
          await tx.vehicleFuelType.deleteMany({ where: { companyId, vehicleId: id, fuelTypeId: { notIn: fuelTypeIds } } });
          await tx.vehicleFuelType.createMany({ data: fuelTypeIds.map((fuelTypeId) => ({ companyId, vehicleId: id, fuelTypeId })), skipDuplicates: true });
        }
        const row = await tx.vehicle.update({ where: { companyId_id: { companyId, id } }, data: fields });
        await auditVehicle(tx, actor, 'VEHICLE_UPDATED', 'vehicle', id, requestId);
        return writtenVehicle(tx, row);
      });
    },

    async assignableUsers(actor: Actor, { limit, cursor }: Query) {
      const rows = await db.companyUser.findMany({
        where: { companyId: actor.companyId, ...driverWhere, userId: cursor ? { gt: cursor } : undefined },
        orderBy: { userId: 'asc' },
        take: limit + 1,
        select: { user: { select: { id: true, name: true, emailNormalized: true } } },
      });
      return rows.map(({ user }) => user);
    },

    async assignments(actor: Actor, id: string, { limit, cursor }: Query) {
      await ownedVehicle(db, actor.companyId, id);
      return db.vehicleUser.findMany({
        where: { companyId: actor.companyId, vehicleId: id, id: cursor ? { gt: cursor } : undefined },
        orderBy: [{ assignedAt: 'desc' }, { id: 'asc' }], take: limit + 1,
        select: { id: true, userId: true, assignedAt: true, revokedAt: true, revokeReason: true, membership: { select: { user: { select: { name: true } } } } },
      });
    },

    assign(actor: Actor, id: string, userId: string, requestId: string, assignedAt?: Date) {
      return writeVehicle(db, actor, async (tx) => {
        const { companyId } = actor;
        await ownedVehicle(tx, companyId, id);
        if (!await tx.companyUser.findFirst({ where: { companyId, userId, ...driverWhere }, select: { id: true } })) {
          throw invalid('Selecciona un conductor activo de tu empresa.');
        }
        const current = await tx.vehicleUser.findFirst({ where: { companyId, vehicleId: id, userId, revokedAt: null } });
        if (current) return { row: current, created: false };
        const row = await tx.vehicleUser.create({
          data: { companyId, vehicleId: id, userId, ...(assignedAt ? { assignedAt } : {}) },
        });
        await auditVehicle(tx, actor, 'VEHICLE_ASSIGNED', 'vehicle-assignment', row.id, requestId);
        return { row, created: true };
      });
    },

    revoke(actor: Actor, id: string, userId: string, requestId: string, input: { revokedAt?: Date; reason: string }) {
      return writeVehicle(db, actor, async (tx) => {
        const { companyId } = actor;
        await ownedVehicle(tx, companyId, id);
        const assignment = await tx.vehicleUser.findFirst({
          where: { companyId, vehicleId: id, userId, revokedAt: null }, select: { id: true, assignedAt: true },
        });
        if (!assignment) return;
        const revokedAt = input.revokedAt ?? new Date();
        const assignedDay = assignment.assignedAt.toISOString().slice(0, 10);
        const revokedDay = revokedAt.toISOString().slice(0, 10);
        if (revokedDay < assignedDay) {
          throw invalid('La fecha de revocación no puede ser anterior a la fecha de asignación.');
        }
        await tx.vehicleUser.update({
          where: { id: assignment.id, companyId },
          data: { revokedAt, revokeReason: input.reason },
        });
        await auditVehicle(tx, actor, 'VEHICLE_ASSIGNMENT_REVOKED', 'vehicle-assignment', assignment.id, requestId);
      });
    },

    async documents(actor: Actor, id: string, { limit, cursor }: Query) {
      await visibleVehicle(db, actor, id, true);
      const rows = await db.vehicleDocument.findMany({
        where: { companyId: actor.companyId, vehicleId: id, id: cursor ? { gt: cursor } : undefined },
        orderBy: { id: 'asc' }, take: limit + 1, select: documentView,
      });
      return rows.map(documentJson);
    },

    addDocument(actor: Actor, id: string, input: DocumentInput, requestId: string) {
      return writeVehicle(db, actor, async (tx) => {
        const { companyId } = actor;
        await ownedVehicle(tx, companyId, id);
        const earlier = await tx.vehicleDocument.findUnique({ where: { id: input.id, companyId, vehicleId: id } });
        if (earlier) {
          if (earlier.number !== input.number || earlier.documentTypeId !== input.documentTypeId ||
              earlier.issuedOn?.getTime() !== input.issuedOn?.getTime() || earlier.expiresOn?.getTime() !== input.expiresOn?.getTime()) {
            throw conflict('Ese identificador de documento ya está en uso.');
          }
          const row = await tx.vehicleDocument.findUniqueOrThrow({ where: { id: input.id, companyId, vehicleId: id }, select: documentView });
          return { row: documentJson(row), created: false };
        }
        if (!await tx.documentType.findFirst({ where: { companyId, id: input.documentTypeId, active: true }, select: { id: true } })) {
          throw invalid('Selecciona un tipo de documento activo de tu empresa.');
        }
        const row = await tx.vehicleDocument.create({ data: { ...input, companyId, vehicleId: id }, select: documentView });
        await auditVehicle(tx, actor, 'VEHICLE_DOCUMENT_CREATED', 'vehicle-document', row.id, requestId);
        return { row: documentJson(row), created: true };
      });
    },

    async odometer(actor: Actor, id: string, limit: number, cursor?: string) {
      const vehicle = await visibleVehicle(db, actor, id);
      let occurredAt;
      if (cursor) {
        const anchor = await db.vehicleOdometerLog.findFirst({
          where: { id: cursor, companyId: actor.companyId, vehicleId: id, voidedAt: null, vehicle }, select: { occurredAt: true },
        });
        if (!anchor) throw new VehicleError(400, 'INVALID_CURSOR', 'Cursor inválido.');
        occurredAt = { lt: anchor.occurredAt };
      }
      return db.vehicleOdometerLog.findMany({
        where: { companyId: actor.companyId, vehicleId: id, voidedAt: null, occurredAt, vehicle },
        orderBy: { occurredAt: 'desc' }, take: limit + 1, select: odometerView,
      });
    },

    addOdometer(actor: Actor, id: string, input: OdometerInput, requestId: string) {
      return writeVehicle(db, actor, async (tx) => {
        const { companyId } = actor;
        await ownedVehicle(tx, companyId, id);
        const earlier = await tx.vehicleOdometerLog.findUnique({ where: { id: input.id, companyId, vehicleId: id } });
        if (earlier) {
          if (earlier.createdBy !== actor.userId ||
              earlier.km !== input.km || earlier.occurredAt.getTime() !== input.occurredAt.getTime() || earlier.voidedAt) {
            throw conflict('Ese identificador de lectura ya está en uso.');
          }
          return { row: { id: earlier.id, km: earlier.km, occurredAt: earlier.occurredAt }, created: false };
        }
        const where = { companyId, vehicleId: id, voidedAt: null };
        const before = await tx.vehicleOdometerLog.findFirst({
          where: { ...where, occurredAt: { lte: input.occurredAt } }, orderBy: { occurredAt: 'desc' }, select: odometerView,
        });
        const after = await tx.vehicleOdometerLog.findFirst({
          where: { ...where, occurredAt: { gt: input.occurredAt } }, orderBy: { occurredAt: 'asc' }, select: odometerView,
        });
        if (before?.occurredAt.getTime() === input.occurredAt.getTime()) throw conflict('Ya existe una lectura en ese instante.');
        if (!input.isReplacement && ((before && input.km < before.km) || (after && input.km > after.km))) {
          throw invalid('La lectura debe estar entre los kilometrajes anterior y posterior (o marca Reemplazo de odómetro).');
        }
        let anomalyFlag = false;
        if (before && !input.isReplacement && input.km > before.km) {
          const days = Math.max((input.occurredAt.getTime() - before.occurredAt.getTime()) / (24 * 60 * 60 * 1000), 1);
          if ((input.km - before.km) / days > 2000) anomalyFlag = true;
        }
        const row = await tx.vehicleOdometerLog.create({
          data: {
            id: input.id,
            km: input.km,
            occurredAt: input.occurredAt,
            source: input.source,
            isReplacement: input.isReplacement,
            anomalyFlag,
            notes: input.notes ?? null,
            companyId,
            vehicleId: id,
            createdBy: actor.userId,
          },
          select: odometerView,
        });
        await auditVehicle(tx, actor, 'VEHICLE_ODOMETER_RECORDED', 'vehicle-odometer', row.id, requestId);
        return { row, created: true };
      });
    },

    voidOdometer(actor: Actor, vehicleId: string, readingId: string, reason: string, requestId: string) {
      return writeVehicle(db, actor, async (tx) => {
        const { companyId } = actor;
        await ownedVehicle(tx, companyId, vehicleId);
        const existing = await tx.vehicleOdometerLog.findFirst({
          where: { id: readingId, companyId, vehicleId, voidedAt: null },
          select: { id: true },
        });
        if (!existing) throw new VehicleError(404, 'ODOMETER_NOT_FOUND', 'Lectura de kilometraje no encontrada.');
        await tx.vehicleOdometerLog.update({
          where: { id: readingId },
          data: { voidedAt: new Date(), voidReason: reason },
        });
        await tx.auditLog.create({
          data: {
            companyId,
            actorId: actor.userId,
            action: 'VEHICLE_ODOMETER_VOIDED',
            entityType: 'vehicle-odometer',
            entityId: readingId,
            requestId,
            reason,
          },
        });
      });
    },
  };
}

export type VehicleService = ReturnType<typeof createVehicleService>;
