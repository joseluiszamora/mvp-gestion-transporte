import { z } from 'zod';

export const vehiclePermissions = {
  manage: 'vehicles.manage',
  readAll: 'vehicles.read_all',
  readAssigned: 'vehicles.read_assigned',
} as const;

const uuid = z.uuid();
const shortText = z.string().trim().min(1).max(120);
export const date = z.iso.date()
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, 'Fecha inválida')
  .transform((value) => new Date(`${value}T00:00:00.000Z`));
const decimal = z.string().regex(/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/);
export const vehicleStatus = z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE', 'OUT_OF_SERVICE']);
export const vehicleOwnership = z.enum(['OWN', 'ASSOCIATED']);

const vehicle = {
  vehicleTypeId: uuid,
  ownershipType: vehicleOwnership,
  ownerName: shortText.nullable(),
  ownerContact: shortText.nullable(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{0,23}$/),
  plate: z.string().trim().max(40).transform((value) => value.toUpperCase().replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^[A-Z0-9]{3,16}$/)),
  brand: shortText,
  model: shortText,
  year: z.number().int().min(1886).max(2100).nullable(),
  color: shortText.nullable(),
  chassis: shortText.nullable(),
  engine: shortText.nullable(),
  capacityKg: decimal.nullable(),
  purchasedOn: date.nullable(),
  purchaseAmount: decimal.nullable(),
  purchaseSupplier: shortText.nullable(),
  status: vehicleStatus,
  notes: z.string().trim().min(1).max(2000).nullable(),
  fuelTypeIds: z.array(uuid).max(20).refine((values) => new Set(values).size === values.length),
};

export const createVehicle = z.strictObject({
  ...vehicle,
  ownershipType: vehicleOwnership.default('OWN'),
  ownerName: vehicle.ownerName.optional(),
  ownerContact: vehicle.ownerContact.optional(),
  year: vehicle.year.optional(),
  color: vehicle.color.optional(),
  chassis: vehicle.chassis.optional(),
  engine: vehicle.engine.optional(),
  capacityKg: vehicle.capacityKg.optional(),
  purchasedOn: vehicle.purchasedOn.optional(),
  purchaseAmount: vehicle.purchaseAmount.optional(),
  purchaseSupplier: vehicle.purchaseSupplier.optional(),
  notes: vehicle.notes.optional(),
  status: vehicleStatus.default('ACTIVE'),
  fuelTypeIds: vehicle.fuelTypeIds.default([]),
});
export const patchVehicle = z.strictObject(vehicle).partial().refine((value) => Object.keys(value).length > 0);
export const assignmentInput = z.strictObject({
  userId: uuid,
  assignedAt: date.optional(),
});
export const revokeAssignmentInput = z.strictObject({
  revokedAt: date.optional(),
  reason: z.string().trim().min(3, 'Indica el motivo de revocación (mín. 3 caracteres).').max(500),
});

export const documentInput = z.strictObject({
  id: uuid,
  documentTypeId: uuid,
  number: shortText,
  issuedOn: date.nullish(),
  expiresOn: date.nullish(),
}).refine(({ issuedOn, expiresOn }) => !issuedOn || !expiresOn || issuedOn <= expiresOn, 'Fechas incoherentes');

export const odometerSource = z.enum([
  'FUEL',
  'TRIP_START',
  'TRIP_END',
  'INSPECTION',
  'WORKSHOP_ENTRY',
  'WORKSHOP_EXIT',
  'MANUAL',
  'GPS',
]);

export const odometerInput = z.strictObject({
  id: uuid,
  km: z.number().int().min(0).max(2_147_483_647),
  occurredAt: z.iso.datetime({ offset: true }).refine((value) => Number.isFinite(Date.parse(value))).transform((value) => new Date(value)),
  source: odometerSource.default('MANUAL'),
  isReplacement: z.boolean().default(false),
  notes: z.string().trim().min(1).max(300).nullable().optional(),
});

export const voidOdometerInput = z.strictObject({
  reason: z.string().trim().min(3).max(500),
});

export type CreateVehicle = z.output<typeof createVehicle>;
export type PatchVehicle = z.output<typeof patchVehicle>;
export type DocumentInput = z.output<typeof documentInput>;
export type OdometerInput = z.output<typeof odometerInput>;
