import { Prisma } from '../../generated/prisma/client.js';
import { z } from 'zod';

const uuid = z.uuid();
const text = z.string().trim().min(1).max(500);
const money = z.string()
  .regex(/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/)
  .refine((value) => new Prisma.Decimal(value).gt(0), 'El importe debe ser mayor que cero.')
  .transform((value) => new Prisma.Decimal(value));

const nonNegativeMoney = z.string()
  .regex(/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/)
  .refine((value) => new Prisma.Decimal(value).gte(0), 'El subtotal no puede ser negativo.')
  .transform((value) => new Prisma.Decimal(value));

const positiveDecimal4 = z.string()
  .regex(/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$/)
  .refine((value) => new Prisma.Decimal(value).gt(0), 'El valor debe ser mayor que cero.')
  .transform((value) => new Prisma.Decimal(value));

const nonNegativeDecimal4 = z.string()
  .regex(/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$/)
  .refine((value) => new Prisma.Decimal(value).gte(0), 'El precio unitario no puede ser negativo.')
  .transform((value) => new Prisma.Decimal(value));

export function fuelTotalAmount(quantity: Prisma.Decimal, unitPrice: Prisma.Decimal) {
  return quantity.mul(unitPrice).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function partItemSubtotal(quantity: Prisma.Decimal, unitPrice: Prisma.Decimal) {
  return quantity.mul(unitPrice).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function partItemsTotal(items: readonly { subtotal: Prisma.Decimal }[]) {
  return items
    .reduce((sum, item) => sum.plus(item.subtotal), new Prisma.Decimal(0))
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export const financialType = z.enum(['INCOME', 'EXPENSE']);
export const incomeMode = z.enum(['SERVICE', 'DAILY']);
export const movementStatus = z.enum(['ACTIVE', 'VOIDED']);
export const fundingSource = z.enum(['COMPANY', 'USER_LOAN']);

export const businessDate = z.iso.date()
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, 'Fecha inválida')
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const occurredAt = z.iso.datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)))
  .transform((value) => new Date(value));

export const fuelInput = z.strictObject({
  fuelTypeId: uuid,
  quantity: positiveDecimal4,
  unitPrice: positiveDecimal4,
  odometerKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  fullTank: z.boolean().default(false),
  station: z.string().trim().min(1).max(120).nullable().optional(),
});

export const partItemInput = z.strictObject({
  name: z.string().trim().min(1).max(160),
  quantity: positiveDecimal4,
  unitPrice: nonNegativeDecimal4,
  subtotal: nonNegativeMoney.optional(),
  brand: z.string().trim().min(1).max(100).nullable().optional(),
  warrantyUntil: businessDate.nullable().optional(),
  installedOn: businessDate.nullable().optional(),
  installationKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
}).transform((item, context) => {
  const expected = partItemSubtotal(item.quantity, item.unitPrice);
  if (item.subtotal && !item.subtotal.equals(expected)) {
    context.addIssue({
      code: 'custom',
      message: `El subtotal del ítem "${item.name}" debe coincidir con cantidad × precio unitario (${expected.toFixed(2)}).`,
      path: ['subtotal'],
    });
    return z.NEVER;
  }
  return { ...item, subtotal: expected };
});

export const partItemsInput = z.array(partItemInput).min(1).max(100);

const movementFields = {
  type: financialType,
  incomeMode: incomeMode.nullable().optional(),
  vehicleId: uuid.nullable().optional(),
  categoryId: uuid,
  paymentMethodId: uuid,
  periodId: uuid.optional(),
  supplierId: uuid.nullable().optional(),
  relatedUserId: uuid.nullable().optional(),
  fundingSource: fundingSource.default('COMPANY'),
  amount: money,
  description: text.nullable().optional(),
  reference: z.string().trim().min(1).max(120).nullable().optional(),
  operationDate: businessDate,
  occurredAt: occurredAt.nullable().optional(),
  fuel: fuelInput.nullable().optional(),
  items: partItemsInput.nullable().optional(),
};

function validateBusinessRules(
  value: {
    type: 'INCOME' | 'EXPENSE';
    incomeMode?: 'SERVICE' | 'DAILY' | null;
    vehicleId?: string | null;
    relatedUserId?: string | null;
    fundingSource?: 'COMPANY' | 'USER_LOAN';
    amount: Prisma.Decimal;
    fuel?: z.output<typeof fuelInput> | null;
    items?: z.output<typeof partItemsInput> | null;
  },
  context: z.RefinementCtx,
) {
  if (value.type === 'INCOME' && (!value.incomeMode || !value.vehicleId)) {
    context.addIssue({ code: 'custom', message: 'Un ingreso requiere jornada o servicio y un vehículo.', path: ['incomeMode'] });
  }
  if (value.type === 'EXPENSE' && value.incomeMode != null) {
    context.addIssue({ code: 'custom', message: 'Un egreso no admite modalidad de ingreso.', path: ['incomeMode'] });
  }
  if (value.fundingSource === 'USER_LOAN' && !value.relatedUserId) {
    context.addIssue({ code: 'custom', message: 'Un préstamo de usuario requiere seleccionar el usuario relacionado.', path: ['relatedUserId'] });
  }
  if (value.fuel != null && value.items != null) {
    context.addIssue({ code: 'custom', message: 'No se puede combinar detalle de combustible con ítems de repuestos.', path: ['items'] });
  }
  if (value.fuel != null) {
    if (value.type !== 'EXPENSE') {
      context.addIssue({ code: 'custom', message: 'El detalle de combustible solo aplica a egresos.', path: ['fuel'] });
    }
    if (!value.vehicleId) {
      context.addIssue({ code: 'custom', message: 'Una carga de combustible requiere seleccionar un vehículo.', path: ['vehicleId'] });
    }
    const expected = fuelTotalAmount(value.fuel.quantity, value.fuel.unitPrice);
    if (!expected.equals(value.amount)) {
      context.addIssue({
        code: 'custom',
        message: `El importe debe coincidir con cantidad × precio unitario (${expected.toFixed(2)}).`,
        path: ['amount'],
      });
    }
  }
  if (value.items != null) {
    if (value.type !== 'EXPENSE') {
      context.addIssue({ code: 'custom', message: 'El detalle de repuestos solo aplica a egresos.', path: ['items'] });
    }
    if (!value.vehicleId && value.items.some((item) => item.installedOn != null || item.installationKm != null)) {
      context.addIssue({
        code: 'custom',
        message: 'Para registrar instalación o kilometraje de un repuesto debes seleccionar un vehículo.',
        path: ['vehicleId'],
      });
    }
    const expected = partItemsTotal(value.items);
    if (!expected.equals(value.amount)) {
      context.addIssue({
        code: 'custom',
        message: `El importe debe coincidir con la suma de subtotales (${expected.toFixed(2)}).`,
        path: ['amount'],
      });
    }
  }
}

export const createMovement = z.strictObject({ id: uuid, ...movementFields })
  .superRefine(validateBusinessRules);

export const patchMovement = z.strictObject({
  type: financialType.optional(),
  incomeMode: incomeMode.nullable().optional(),
  vehicleId: uuid.nullable().optional(),
  categoryId: uuid.optional(),
  paymentMethodId: uuid.optional(),
  periodId: uuid.optional(),
  supplierId: uuid.nullable().optional(),
  relatedUserId: uuid.nullable().optional(),
  fundingSource: fundingSource.optional(),
  amount: money.optional(),
  description: text.nullable().optional(),
  reference: z.string().trim().min(1).max(120).nullable().optional(),
  operationDate: businessDate.optional(),
  occurredAt: occurredAt.nullable().optional(),
  fuel: fuelInput.nullable().optional(),
  items: partItemsInput.nullable().optional(),
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().min(3).max(500),
}).refine((value) => Object.keys(value).some((key) => key !== 'expectedVersion' && key !== 'reason'), {
  message: 'Indica al menos un campo para corregir.',
});

export const voidMovement = z.strictObject({
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().min(3).max(500),
});

export const createReimbursementInput = z.strictObject({
  userId: uuid,
  movementIds: z.array(uuid).min(1).max(100),
  paymentMethodId: uuid,
  reimbursedOn: businessDate,
  reference: z.string().trim().min(1).max(120).nullable().optional(),
  notes: z.string().trim().min(1).max(500).nullable().optional(),
});

export const movementFilters = z.strictObject({
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).default(25),
  cursor: uuid.optional(),
  type: financialType.optional(),
  status: movementStatus.optional(),
  from: businessDate.optional(),
  to: businessDate.optional(),
  vehicleId: uuid.optional(),
  categoryId: uuid.optional(),
  paymentMethodId: uuid.optional(),
  periodId: uuid.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  message: 'El rango de fechas es inválido.',
});

export const fuelRecordFilters = z.strictObject({
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).default(25),
  cursor: uuid.optional(),
  status: movementStatus.optional(),
  from: businessDate.optional(),
  to: businessDate.optional(),
  vehicleId: uuid.optional(),
  fuelTypeId: uuid.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  message: 'El rango de fechas es inválido.',
});

export type CreateMovement = z.output<typeof createMovement>;
export type PatchMovement = z.output<typeof patchMovement>;
export type MovementFilters = z.output<typeof movementFilters>;
export type FuelRecordFilters = z.output<typeof fuelRecordFilters>;
export type FuelInput = z.output<typeof fuelInput>;
export type PartItemInput = z.output<typeof partItemInput>;
