import type { Prisma, Vehicle } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/auth-service.js';
import { hasTenantPermission } from '../auth/auth-repository.js';
import { vehiclePermissions } from './vehicle-input.js';

export class VehicleError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export const missingVehicle = () => new VehicleError(404, 'VEHICLE_NOT_FOUND', 'Vehículo no encontrado.');
export const forbiddenVehicle = () => new VehicleError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');

export async function scopeVehicles(db: Pick<Prisma.TransactionClient, 'userRole'>, actor: Actor) {
  const all = await hasTenantPermission(db, actor, vehiclePermissions.readAll);
  if (all) return { staff: true, where: { companyId: actor.companyId } };
  if (!await hasTenantPermission(db, actor, vehiclePermissions.readAssigned)) throw forbiddenVehicle();
  const where: Prisma.VehicleWhereInput = {
    companyId: actor.companyId,
    assignments: { some: { userId: actor.userId, revokedAt: null, membership: { active: true } } },
  };
  return { staff: false, where };
}

export const fileSummary = { id: true, mime: true, size: true } as const;

export const vehicleView = {
  vehicleType: { select: { id: true, name: true, active: true } },
  photo: { select: fileSummary },
  fuelTypes: {
    orderBy: { fuelTypeId: 'asc' },
    select: { fuelType: { select: { id: true, name: true, active: true, defaultPrice: true, unit: { select: { code: true } } } } },
  },
  odometer: {
    where: { voidedAt: null },
    orderBy: { occurredAt: 'desc' },
    take: 1,
    select: { km: true, occurredAt: true },
  },
} as const satisfies Prisma.VehicleInclude;

type VehicleView = Prisma.VehicleGetPayload<{ include: typeof vehicleView }>;

export function vehicleJson(vehicle: VehicleView, staff: boolean) {
  const summary = {
    id: vehicle.id,
    code: vehicle.code,
    plate: vehicle.plate,
    brand: vehicle.brand,
    model: vehicle.model,
    year: vehicle.year,
    color: vehicle.color,
    capacityKg: vehicle.capacityKg?.toFixed(2) ?? null,
    status: vehicle.status,
    ownershipType: vehicle.ownershipType,
    ownerName: vehicle.ownerName,
    ownerContact: vehicle.ownerContact,
    vehicleType: vehicle.vehicleType,
    photo: vehicle.photo,
    fuelTypes: vehicle.fuelTypes.map(({ fuelType }) => ({
      ...fuelType,
      defaultPrice: fuelType.defaultPrice?.toString() ?? null,
    })),
    latestOdometer: vehicle.odometer[0] ?? null,
  };
  if (!staff) return summary;
  return {
    ...summary,
    chassis: vehicle.chassis,
    engine: vehicle.engine,
    purchasedOn: vehicle.purchasedOn?.toISOString().slice(0, 10) ?? null,
    purchaseAmount: vehicle.purchaseAmount?.toFixed(2) ?? null,
    purchaseSupplier: vehicle.purchaseSupplier,
    notes: vehicle.notes,
  };
}

export async function writtenVehicle(tx: Prisma.TransactionClient, row: Vehicle) {
  const { companyId, id: vehicleId, vehicleTypeId } = row;
  const vehicleType = await tx.vehicleType.findUniqueOrThrow({
    where: { companyId_id: { companyId, id: vehicleTypeId } },
    select: vehicleView.vehicleType.select,
  });
  const fuelTypes = await tx.vehicleFuelType.findMany({ ...vehicleView.fuelTypes, where: { companyId, vehicleId } });
  const odometer = await tx.vehicleOdometerLog.findMany({
    ...vehicleView.odometer,
    where: { ...vehicleView.odometer.where, companyId, vehicleId },
  });
  const photo = await tx.vehiclePhoto.findUnique({ where: { companyId_vehicleId: { companyId, vehicleId } }, select: fileSummary });
  return vehicleJson({ ...row, vehicleType, fuelTypes, odometer, photo }, true);
}

export async function lockCompany(tx: Prisma.TransactionClient, actor: Actor) {
  await tx.$queryRaw`SELECT id FROM companies WHERE id = ${actor.companyId}::uuid FOR UPDATE`;
  if (!await hasTenantPermission(tx, actor, vehiclePermissions.manage)) throw forbiddenVehicle();
}

export async function auditVehicle(
  tx: Prisma.TransactionClient,
  actor: Actor,
  action: string,
  entityType: string,
  entityId: string,
  requestId: string,
) {
  await tx.auditLog.create({ data: {
    companyId: actor.companyId,
    actorId: actor.userId,
    action,
    entityType,
    entityId,
    requestId,
  } });
}
