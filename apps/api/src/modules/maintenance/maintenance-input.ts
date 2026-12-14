import { Prisma } from '../../generated/prisma/client.js';
import { z } from 'zod';
import { businessDate, fundingSource } from '../movements/movement-input.js';

const uuid = z.uuid();
const nonNegativeMoney = z.string()
  .regex(/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/)
  .transform((value) => new Prisma.Decimal(value));
const positiveDecimal4 = z.string()
  .regex(/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$/)
  .refine((value) => new Prisma.Decimal(value).gt(0), 'La cantidad debe ser mayor que cero.')
  .transform((value) => new Prisma.Decimal(value));
const nonNegativeDecimal4 = z.string()
  .regex(/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$/)
  .transform((value) => new Prisma.Decimal(value));

export const workshopKind = z.enum(['WORKSHOP', 'MECHANIC', 'DEALERSHIP']);
export const maintenanceType = z.enum(['PREVENTIVE', 'CORRECTIVE']);
export const maintenanceStatus = z.enum([
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'SCHEDULED',
  'IN_PROGRESS',
  'WAITING_PARTS',
  'COMPLETED',
  'VERIFICATION',
  'CLOSED',
  'CANCELLED',
]);

export const createWorkshopInput = z.strictObject({
  name: z.string().trim().min(1).max(150),
  kind: workshopKind.default('WORKSHOP'),
  specialty: z.string().trim().min(1).max(150).nullable().optional(),
  phone: z.string().trim().min(1).max(60).nullable().optional(),
  address: z.string().trim().min(1).max(250).nullable().optional(),
  notes: z.string().trim().min(1).max(1000).nullable().optional(),
  active: z.boolean().default(true),
});

export const updateWorkshopInput = createWorkshopInput.partial().refine(
  (value) => Object.keys(value).length > 0,
  'Indica al menos un campo para actualizar.',
);

export const createPlanInput = z.strictObject({
  vehicleId: uuid,
  name: z.string().trim().min(1).max(150),
  intervalKm: z.number().int().min(100).max(1_000_000).nullable().optional(),
  intervalDays: z.number().int().min(1).max(3650).nullable().optional(),
  intervalHours: z.number().int().min(1).max(100_000).nullable().optional(),
  lastDoneKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  lastDoneDate: businessDate.nullable().optional(),
  lastDoneHours: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  currentHours: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  nextDueKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  nextDueDate: businessDate.nullable().optional(),
  nextDueHours: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  specificDueDate: businessDate.nullable().optional(),
  alertBeforeKm: z.number().int().min(0).max(100_000).default(500),
  alertBeforeDays: z.number().int().min(0).max(365).default(15),
  alertBeforeHours: z.number().int().min(0).max(10_000).default(50),
  notes: z.string().trim().min(1).max(1000).nullable().optional(),
  active: z.boolean().default(true),
}).refine(
  (value) => value.intervalKm != null || value.intervalDays != null || value.intervalHours != null || value.specificDueDate != null,
  'Define al menos un criterio: kilometraje, días, horas de funcionamiento o fecha específica.',
);

export const updatePlanInput = z.strictObject({
  name: z.string().trim().min(1).max(150).optional(),
  intervalKm: z.number().int().min(100).max(1_000_000).nullable().optional(),
  intervalDays: z.number().int().min(1).max(3650).nullable().optional(),
  intervalHours: z.number().int().min(1).max(100_000).nullable().optional(),
  lastDoneKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  lastDoneDate: businessDate.nullable().optional(),
  lastDoneHours: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  currentHours: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  nextDueKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  nextDueDate: businessDate.nullable().optional(),
  nextDueHours: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  specificDueDate: businessDate.nullable().optional(),
  alertBeforeKm: z.number().int().min(0).max(100_000).optional(),
  alertBeforeDays: z.number().int().min(0).max(365).optional(),
  alertBeforeHours: z.number().int().min(0).max(10_000).optional(),
  notes: z.string().trim().min(1).max(1000).nullable().optional(),
  active: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, 'Indica al menos un campo para actualizar.');

const templateBase = z.strictObject({
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().min(1).max(500).nullable().optional(),
  intervalKm: z.number().int().min(100).max(1_000_000).nullable().optional(),
  intervalDays: z.number().int().min(1).max(3650).nullable().optional(),
  intervalHours: z.number().int().min(1).max(100_000).nullable().optional(),
  alertBeforeKm: z.number().int().min(0).max(100_000).default(500),
  alertBeforeDays: z.number().int().min(0).max(365).default(15),
  alertBeforeHours: z.number().int().min(0).max(10_000).default(50),
  active: z.boolean().default(true),
});

export const createTemplateInput = templateBase.refine(
  (value) => value.intervalKm != null || value.intervalDays != null || value.intervalHours != null,
  'La plantilla debe definir al menos un intervalo (km, días u horas).',
);

export const updateTemplateInput = templateBase.partial().refine(
  (value) => Object.keys(value).length > 0,
  'Indica al menos un campo para actualizar.',
);

export const assignTemplateInput = z.strictObject({
  vehicleIds: z.array(uuid).min(1).max(100),
});

export const faultSeverity = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export const operationalAvailability = z.enum(['OPERATIONAL', 'LIMITED', 'OUT_OF_SERVICE']);
export const faultReportStatus = z.enum([
  'REPORTED',
  'EVALUATING',
  'APPROVED',
  'REJECTED',
  'LINKED_TO_ORDER',
  'RESOLVED',
  'CLOSED',
]);

export const createFaultReportInput = z.strictObject({
  vehicleId: uuid,
  categoryId: uuid.nullable().optional(),
  odometerKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  gpsLat: z.number().min(-90).max(90).nullable().optional(),
  gpsLng: z.number().min(-180).max(180).nullable().optional(),
  gpsLabel: z.string().trim().min(1).max(200).nullable().optional(),
  description: z.string().trim().min(3).max(2000),
  severity: faultSeverity.default('MEDIUM'),
  availability: operationalAvailability.default('OPERATIONAL'),
  tripReference: z.string().trim().min(1).max(150).nullable().optional(),
  observations: z.string().trim().min(1).max(1000).nullable().optional(),
});

export const updateFaultReportInput = z.strictObject({
  status: faultReportStatus.optional(),
  severity: faultSeverity.optional(),
  availability: operationalAvailability.optional(),
  categoryId: uuid.nullable().optional(),
  observations: z.string().trim().min(1).max(1000).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, 'Indica al menos un campo para actualizar.');

export const groupFaultsToOrderInput = z.strictObject({
  faultIds: z.array(uuid).min(1).max(50),
  title: z.string().trim().min(1).max(180).optional(),
  workshopId: uuid.nullable().optional(),
  maintenanceTypeId: uuid.nullable().optional(),
  serviceDate: businessDate,
  notes: z.string().trim().min(1).max(1000).nullable().optional(),
});

export const maintenancePartInput = z.strictObject({
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().min(1).max(100).nullable().optional(),
  quantity: positiveDecimal4,
  unitPrice: nonNegativeDecimal4,
  warrantyUntil: businessDate.nullable().optional(),
}).transform((part) => ({
  ...part,
  subtotal: part.quantity.mul(part.unitPrice).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
}));

export const orderServiceInput = z.strictObject({
  description: z.string().trim().min(1).max(200),
  maintenanceTypeId: uuid.nullable().optional(),
  diagnosis: z.string().trim().min(1).max(500).nullable().optional(),
  failureCause: z.string().trim().min(1).max(500).nullable().optional(),
  workDone: z.string().trim().min(1).max(1000).nullable().optional(),
  technician: z.string().trim().min(1).max(120).nullable().optional(),
  startedOn: businessDate.nullable().optional(),
  finishedOn: businessDate.nullable().optional(),
  odometerKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  cost: nonNegativeMoney.default(new Prisma.Decimal(0)),
  result: z.string().trim().min(1).max(500).nullable().optional(),
  recommendations: z.string().trim().min(1).max(500).nullable().optional(),
  warrantyUntil: businessDate.nullable().optional(),
});

export const createOrderInput = z.strictObject({
  vehicleId: uuid,
  workshopId: uuid.nullable().optional(),
  categoryId: uuid.nullable().optional(),
  maintenanceTypeId: uuid.nullable().optional(),
  planId: uuid.nullable().optional(),
  type: maintenanceType,
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SCHEDULED', 'IN_PROGRESS']).default('SCHEDULED'),
  title: z.string().trim().min(1).max(180),
  diagnosis: z.string().trim().min(1).max(1000).nullable().optional(),
  workDone: z.string().trim().min(1).max(1000).nullable().optional(),
  requestedOn: businessDate.nullable().optional(),
  responsibleId: uuid.nullable().optional(),
  serviceDate: businessDate,
  odometerKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  estimatedCost: nonNegativeMoney.nullable().optional(),
  laborCost: nonNegativeMoney.default(new Prisma.Decimal(0)),
  notes: z.string().trim().min(1).max(1000).nullable().optional(),
  services: z.array(orderServiceInput).max(50).default([]),
  parts: z.array(maintenancePartInput).max(100).default([]),
});

export const transitionOrderInput = z.strictObject({
  status: maintenanceStatus,
  cancelReason: z.string().trim().min(3).max(500).nullable().optional(),
  conformityNotes: z.string().trim().min(1).max(1000).nullable().optional(),
  budgetApproved: z.boolean().optional(),
}).superRefine((value, context) => {
  if (value.status === 'CANCELLED' && !value.cancelReason) {
    context.addIssue({ code: 'custom', message: 'Indica el motivo de cancelación de la orden.', path: ['cancelReason'] });
  }
});

export const updateOrderInput = z.strictObject({
  workshopId: uuid.nullable().optional(),
  categoryId: uuid.nullable().optional(),
  maintenanceTypeId: uuid.nullable().optional(),
  planId: uuid.nullable().optional(),
  type: maintenanceType.optional(),
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'CANCELLED']).optional(),
  title: z.string().trim().min(1).max(180).optional(),
  diagnosis: z.string().trim().min(1).max(1000).nullable().optional(),
  workDone: z.string().trim().min(1).max(1000).nullable().optional(),
  serviceDate: businessDate.optional(),
  odometerKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  laborCost: nonNegativeMoney.optional(),
  notes: z.string().trim().min(1).max(1000).nullable().optional(),
  parts: z.array(maintenancePartInput).max(100).optional(),
}).refine((value) => Object.keys(value).length > 0, 'Indica al menos un campo para actualizar.');

export const completeOrderInput = z.strictObject({
  completedOn: businessDate,
  odometerKm: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  workDone: z.string().trim().min(1).max(1000).nullable().optional(),
  laborCost: nonNegativeMoney.optional(),
  paid: z.boolean().default(false),
  paymentMethodId: uuid.nullable().optional(),
  fundingSource: fundingSource.default('COMPANY'),
  relatedUserId: uuid.nullable().optional(),
  reference: z.string().trim().min(1).max(120).nullable().optional(),
}).superRefine((value, context) => {
  if (value.paid && !value.paymentMethodId) {
    context.addIssue({ code: 'custom', message: 'Selecciona un método de pago para registrar el egreso.', path: ['paymentMethodId'] });
  }
  if (value.paid && value.fundingSource === 'USER_LOAN' && !value.relatedUserId) {
    context.addIssue({ code: 'custom', message: 'Un préstamo de usuario requiere seleccionar el usuario relacionado.', path: ['relatedUserId'] });
  }
});

export type CreateWorkshopInput = z.output<typeof createWorkshopInput>;
export type UpdateWorkshopInput = z.output<typeof updateWorkshopInput>;
export type CreatePlanInput = z.output<typeof createPlanInput>;
export type UpdatePlanInput = z.output<typeof updatePlanInput>;
export type CreateTemplateInput = z.output<typeof createTemplateInput>;
export type UpdateTemplateInput = z.output<typeof updateTemplateInput>;
export type AssignTemplateInput = z.output<typeof assignTemplateInput>;
export type CreateFaultReportInput = z.output<typeof createFaultReportInput>;
export type UpdateFaultReportInput = z.output<typeof updateFaultReportInput>;
export type GroupFaultsToOrderInput = z.output<typeof groupFaultsToOrderInput>;
export type CreateOrderInput = z.output<typeof createOrderInput>;
export type OrderServiceInput = z.output<typeof orderServiceInput>;
export type TransitionOrderInput = z.output<typeof transitionOrderInput>;
export type UpdateOrderInput = z.output<typeof updateOrderInput>;
export type CompleteOrderInput = z.output<typeof completeOrderInput>;
