import { Prisma } from '../../generated/prisma/client.js';
import { z } from 'zod';

const uuid = z.uuid();
const text = z.string().trim().min(1).max(500);
const money = z.string()
  .regex(/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/)
  .refine((value) => new Prisma.Decimal(value).gt(0), 'El importe debe ser mayor que cero.')
  .transform((value) => new Prisma.Decimal(value));

export const financialType = z.enum(['INCOME', 'EXPENSE']);
export const incomeMode = z.enum(['SERVICE', 'DAILY']);
export const movementStatus = z.enum(['ACTIVE', 'VOIDED']);

export const businessDate = z.iso.date()
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, 'Fecha inválida')
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const occurredAt = z.iso.datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)))
  .transform((value) => new Date(value));

const movementFields = {
  type: financialType,
  incomeMode: incomeMode.nullable().optional(),
  vehicleId: uuid.nullable().optional(),
  categoryId: uuid,
  paymentMethodId: uuid,
  supplierId: uuid.nullable().optional(),
  amount: money,
  description: text.nullable().optional(),
  reference: z.string().trim().min(1).max(120).nullable().optional(),
  operationDate: businessDate,
  occurredAt: occurredAt.nullable().optional(),
};

function validateBusinessRules(
  value: { type: 'INCOME' | 'EXPENSE'; incomeMode?: 'SERVICE' | 'DAILY' | null; vehicleId?: string | null },
  context: z.RefinementCtx,
) {
  if (value.type === 'INCOME' && (!value.incomeMode || !value.vehicleId)) {
    context.addIssue({ code: 'custom', message: 'Un ingreso requiere jornada o servicio y un vehículo.', path: ['incomeMode'] });
  }
  if (value.type === 'EXPENSE' && value.incomeMode != null) {
    context.addIssue({ code: 'custom', message: 'Un egreso no admite modalidad de ingreso.', path: ['incomeMode'] });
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
  supplierId: uuid.nullable().optional(),
  amount: money.optional(),
  description: text.nullable().optional(),
  reference: z.string().trim().min(1).max(120).nullable().optional(),
  operationDate: businessDate.optional(),
  occurredAt: occurredAt.nullable().optional(),
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().min(3).max(500),
}).refine((value) => Object.keys(value).some((key) => key !== 'expectedVersion' && key !== 'reason'), {
  message: 'Indica al menos un campo para corregir.',
});

export const voidMovement = z.strictObject({
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().min(3).max(500),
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
}).refine(({ from, to }) => !from || !to || from <= to, {
  message: 'El rango de fechas es inválido.',
});

export type CreateMovement = z.output<typeof createMovement>;
export type PatchMovement = z.output<typeof patchMovement>;
export type MovementFilters = z.output<typeof movementFilters>;
