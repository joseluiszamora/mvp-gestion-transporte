import { createHash, randomUUID } from 'node:crypto';
import { ensureFinancialPeriod } from '../catalogs/financial-period-helper.js';
import { Prisma } from '../../generated/prisma/client.js';
import { buildSimplePdf } from '../reports/report-service.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { hasTenantPermission } from '../auth/auth-repository.js';
import type { Actor } from '../auth/auth-service.js';
import { vehiclePermissions } from '../vehicles/vehicle-input.js';
import type {
  AssignTemplateInput,
  CompleteOrderInput,
  CreateFaultReportInput,
  CreateOrderInput,
  CreatePlanInput,
  CreateTemplateInput,
  CreateWorkshopInput,
  GroupFaultsToOrderInput,
  OrderServiceInput,
  TransitionOrderInput,
  UpdateFaultReportInput,
  UpdateOrderInput,
  UpdatePlanInput,
  UpdateTemplateInput,
  UpdateWorkshopInput,
} from './maintenance-input.js';

export class MaintenanceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

const forbidden = () => new MaintenanceError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
const notFound = (message: string) => new MaintenanceError(404, 'NOT_FOUND', message);
const invalid = (message: string) => new MaintenanceError(400, 'INVALID_REQUEST', message);

const dateOnly = (value: Date | null | undefined) => (value ? value.toISOString().slice(0, 10) : null);

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function todayUtcDate(): Date {
  const iso = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return new Date(`${iso}T00:00:00.000Z`);
}

const orderInclude = {
  vehicle: { select: { id: true, code: true, plate: true, brand: true, model: true } },
  workshop: { select: { id: true, name: true, kind: true } },
  category: { select: { id: true, name: true } },
  maintenanceType: { select: { id: true, name: true } },
  plan: { select: { id: true, name: true, intervalKm: true, intervalDays: true } },
  services: {
    orderBy: { createdAt: 'asc' as const },
    include: { maintenanceType: { select: { id: true, name: true } } },
  },
  parts: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.MaintenanceOrderInclude;

type OrderRow = Prisma.MaintenanceOrderGetPayload<{ include: typeof orderInclude }>;

function orderJson(row: OrderRow) {
  const servicesTotal = row.services.reduce((acc, s) => acc.plus(s.cost), new Prisma.Decimal(0));
  const partsTotal = row.parts.reduce((acc, part) => acc.plus(part.subtotal), new Prisma.Decimal(0));
  const totalCost = row.laborCost.plus(servicesTotal).plus(partsTotal).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return {
    id: row.id,
    orderNumber: row.orderNumber ?? `OT-${row.id.slice(0, 8).toUpperCase()}`,
    type: row.type,
    priority: row.priority,
    status: row.status,
    title: row.title,
    diagnosis: row.diagnosis,
    workDone: row.workDone,
    requestedOn: dateOnly(row.requestedOn),
    serviceDate: dateOnly(row.serviceDate)!,
    workshopEntryAt: row.workshopEntryAt?.toISOString() ?? null,
    workshopExitAt: row.workshopExitAt?.toISOString() ?? null,
    completedOn: dateOnly(row.completedOn),
    odometerKm: row.odometerKm,
    estimatedCost: row.estimatedCost?.toFixed(2) ?? null,
    budgetApproved: row.budgetApproved,
    laborCost: row.laborCost.toFixed(2),
    servicesTotal: servicesTotal.toFixed(2),
    partsTotal: partsTotal.toFixed(2),
    totalCost: totalCost.toFixed(2),
    conformityNotes: row.conformityNotes,
    cancelReason: row.cancelReason,
    notes: row.notes,
    movementId: row.movementId,
    vehicle: row.vehicle,
    workshop: row.workshop,
    category: row.category,
    maintenanceType: row.maintenanceType,
    plan: row.plan,
    services: row.services.map((s) => ({
      id: s.id,
      description: s.description,
      maintenanceType: s.maintenanceType,
      diagnosis: s.diagnosis,
      failureCause: s.failureCause,
      workDone: s.workDone,
      technician: s.technician,
      startedOn: dateOnly(s.startedOn),
      finishedOn: dateOnly(s.finishedOn),
      odometerKm: s.odometerKm,
      cost: s.cost.toFixed(2),
      result: s.result,
      recommendations: s.recommendations,
      warrantyUntil: dateOnly(s.warrantyUntil),
    })),
    parts: row.parts.map((part) => ({
      id: part.id,
      name: part.name,
      brand: part.brand,
      quantity: part.quantity.toFixed(4),
      unitPrice: part.unitPrice.toFixed(4),
      subtotal: part.subtotal.toFixed(2),
      warrantyUntil: dateOnly(part.warrantyUntil),
    })),
    createdAt: row.createdAt.toISOString(),
  };
}

async function nextOrderNumber(tx: Prisma.TransactionClient, companyId: string): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `OT-${year}-`;
  const count = await tx.maintenanceOrder.count({
    where: { companyId, orderNumber: { startsWith: prefix } },
  });
  return `${prefix}${String(count + 1).padStart(6, '0')}`;
}

export function createMaintenanceService(db: PrismaClient) {
  async function requireRead(actor: Actor) {
    if (!await hasTenantPermission(db, actor, vehiclePermissions.readAll)) throw forbidden();
  }
  async function requireManage(tx: Prisma.TransactionClient, actor: Actor) {
    if (!await hasTenantPermission(tx, actor, vehiclePermissions.manage)) throw forbidden();
  }

  return {
    async listWorkshops(actor: Actor, includeInactive = false) {
      await requireRead(actor);
      return db.workshop.findMany({
        where: { companyId: actor.companyId, ...(includeInactive ? {} : { active: true }) },
        orderBy: [{ active: 'desc' }, { name: 'asc' }],
        take: 100,
      });
    },

    async createWorkshop(actor: Actor, input: CreateWorkshopInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const row = await tx.workshop.create({
          data: {
            companyId: actor.companyId,
            name: input.name,
            kind: input.kind,
            specialty: input.specialty ?? null,
            phone: input.phone ?? null,
            address: input.address ?? null,
            notes: input.notes ?? null,
            active: input.active,
          },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'WORKSHOP_CREATED', entityType: 'workshop', entityId: row.id, requestId },
        });
        return row;
      });
    },

    async updateWorkshop(actor: Actor, id: string, input: UpdateWorkshopInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const existing = await tx.workshop.findUnique({ where: { companyId_id: { companyId: actor.companyId, id } } });
        if (!existing) throw notFound('Taller o mecánico no encontrado.');
        const row = await tx.workshop.update({
          where: { companyId_id: { companyId: actor.companyId, id } },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.kind !== undefined ? { kind: input.kind } : {}),
            ...(input.specialty !== undefined ? { specialty: input.specialty } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
            ...(input.address !== undefined ? { address: input.address } : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
            ...(input.active !== undefined ? { active: input.active } : {}),
          },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'WORKSHOP_UPDATED', entityType: 'workshop', entityId: row.id, requestId },
        });
        return row;
      });
    },

    async listPlans(actor: Actor, vehicleId?: string, includeInactive = false) {
      await requireRead(actor);
      const rows = await db.maintenancePlan.findMany({
        where: {
          companyId: actor.companyId,
          ...(vehicleId ? { vehicleId } : {}),
          ...(includeInactive ? {} : { active: true }),
        },
        orderBy: [{ active: 'desc' }, { name: 'asc' }],
        take: 200,
        include: {
          vehicle: { select: { id: true, code: true, plate: true, brand: true, model: true } },
        },
      });
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        intervalKm: row.intervalKm,
        intervalDays: row.intervalDays,
        intervalHours: row.intervalHours,
        lastDoneKm: row.lastDoneKm,
        lastDoneDate: dateOnly(row.lastDoneDate),
        lastDoneHours: row.lastDoneHours,
        currentHours: row.currentHours,
        nextDueKm: row.nextDueKm,
        nextDueDate: dateOnly(row.nextDueDate),
        nextDueHours: row.nextDueHours,
        specificDueDate: dateOnly(row.specificDueDate),
        alertBeforeKm: row.alertBeforeKm,
        alertBeforeDays: row.alertBeforeDays,
        alertBeforeHours: row.alertBeforeHours,
        notes: row.notes,
        active: row.active,
        vehicle: row.vehicle,
      }));
    },

    async createPlan(actor: Actor, input: CreatePlanInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const vehicle = await tx.vehicle.findUnique({
          where: { companyId_id: { companyId: actor.companyId, id: input.vehicleId } },
          select: { id: true },
        });
        if (!vehicle) throw invalid('Vehículo no encontrado.');

        const nextDueKm = input.nextDueKm ?? (
          input.lastDoneKm != null && input.intervalKm != null ? input.lastDoneKm + input.intervalKm : null
        );
        const nextDueDate = input.nextDueDate ?? input.specificDueDate ?? (
          input.lastDoneDate != null && input.intervalDays != null ? addDays(input.lastDoneDate, input.intervalDays) : null
        );
        const nextDueHours = input.nextDueHours ?? (
          input.lastDoneHours != null && input.intervalHours != null ? input.lastDoneHours + input.intervalHours : null
        );

        const row = await tx.maintenancePlan.create({
          data: {
            companyId: actor.companyId,
            vehicleId: input.vehicleId,
            name: input.name,
            intervalKm: input.intervalKm ?? null,
            intervalDays: input.intervalDays ?? null,
            intervalHours: input.intervalHours ?? null,
            lastDoneKm: input.lastDoneKm ?? null,
            lastDoneDate: input.lastDoneDate ?? null,
            lastDoneHours: input.lastDoneHours ?? null,
            currentHours: input.currentHours ?? null,
            nextDueKm,
            nextDueDate,
            nextDueHours,
            specificDueDate: input.specificDueDate ?? null,
            alertBeforeKm: input.alertBeforeKm,
            alertBeforeDays: input.alertBeforeDays,
            alertBeforeHours: input.alertBeforeHours,
            notes: input.notes ?? null,
            active: input.active,
          },
          include: { vehicle: { select: { id: true, code: true, plate: true, brand: true, model: true } } },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_PLAN_CREATED', entityType: 'maintenance-plan', entityId: row.id, requestId },
        });
        return {
          ...row,
          lastDoneDate: dateOnly(row.lastDoneDate),
          nextDueDate: dateOnly(row.nextDueDate),
          specificDueDate: dateOnly(row.specificDueDate),
        };
      });
    },

    async updatePlan(actor: Actor, id: string, input: UpdatePlanInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const existing = await tx.maintenancePlan.findUnique({ where: { companyId_id: { companyId: actor.companyId, id } } });
        if (!existing) throw notFound('Plan preventivo no encontrado.');

        const intervalKm = input.intervalKm !== undefined ? input.intervalKm : existing.intervalKm;
        const intervalDays = input.intervalDays !== undefined ? input.intervalDays : existing.intervalDays;
        const intervalHours = input.intervalHours !== undefined ? input.intervalHours : existing.intervalHours;
        const lastDoneKm = input.lastDoneKm !== undefined ? input.lastDoneKm : existing.lastDoneKm;
        const lastDoneDate = input.lastDoneDate !== undefined ? input.lastDoneDate : existing.lastDoneDate;
        const lastDoneHours = input.lastDoneHours !== undefined ? input.lastDoneHours : existing.lastDoneHours;
        const specificDueDate = input.specificDueDate !== undefined ? input.specificDueDate : existing.specificDueDate;
        const nextDueKm = input.nextDueKm !== undefined
          ? input.nextDueKm
          : (lastDoneKm != null && intervalKm != null ? lastDoneKm + intervalKm : existing.nextDueKm);
        const nextDueDate = input.nextDueDate !== undefined
          ? input.nextDueDate
          : (specificDueDate ?? (lastDoneDate != null && intervalDays != null ? addDays(lastDoneDate, intervalDays) : existing.nextDueDate));
        const nextDueHours = input.nextDueHours !== undefined
          ? input.nextDueHours
          : (lastDoneHours != null && intervalHours != null ? lastDoneHours + intervalHours : existing.nextDueHours);

        const row = await tx.maintenancePlan.update({
          where: { companyId_id: { companyId: actor.companyId, id } },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            intervalKm,
            intervalDays,
            intervalHours,
            lastDoneKm,
            lastDoneDate,
            lastDoneHours,
            ...(input.currentHours !== undefined ? { currentHours: input.currentHours } : {}),
            nextDueKm,
            nextDueDate,
            nextDueHours,
            specificDueDate,
            ...(input.alertBeforeKm !== undefined ? { alertBeforeKm: input.alertBeforeKm } : {}),
            ...(input.alertBeforeDays !== undefined ? { alertBeforeDays: input.alertBeforeDays } : {}),
            ...(input.alertBeforeHours !== undefined ? { alertBeforeHours: input.alertBeforeHours } : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
            ...(input.active !== undefined ? { active: input.active } : {}),
          },
          include: { vehicle: { select: { id: true, code: true, plate: true, brand: true, model: true } } },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_PLAN_UPDATED', entityType: 'maintenance-plan', entityId: row.id, requestId },
        });
        return {
          ...row,
          lastDoneDate: dateOnly(row.lastDoneDate),
          nextDueDate: dateOnly(row.nextDueDate),
          specificDueDate: dateOnly(row.specificDueDate),
        };
      });
    },

    async listTemplates(actor: Actor, includeInactive = false) {
      await requireRead(actor);
      return db.maintenanceTemplate.findMany({
        where: { companyId: actor.companyId, ...(includeInactive ? {} : { active: true }) },
        orderBy: [{ active: 'desc' }, { name: 'asc' }],
        take: 100,
      });
    },

    async createTemplate(actor: Actor, input: CreateTemplateInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const row = await tx.maintenanceTemplate.create({
          data: {
            companyId: actor.companyId,
            name: input.name,
            description: input.description ?? null,
            intervalKm: input.intervalKm ?? null,
            intervalDays: input.intervalDays ?? null,
            intervalHours: input.intervalHours ?? null,
            alertBeforeKm: input.alertBeforeKm,
            alertBeforeDays: input.alertBeforeDays,
            alertBeforeHours: input.alertBeforeHours,
            active: input.active,
          },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_TEMPLATE_CREATED', entityType: 'maintenance-template', entityId: row.id, requestId },
        });
        return row;
      });
    },

    async updateTemplate(actor: Actor, id: string, input: UpdateTemplateInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const existing = await tx.maintenanceTemplate.findUnique({ where: { companyId_id: { companyId: actor.companyId, id } } });
        if (!existing) throw notFound('Plantilla no encontrada.');
        const row = await tx.maintenanceTemplate.update({
          where: { companyId_id: { companyId: actor.companyId, id } },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.intervalKm !== undefined ? { intervalKm: input.intervalKm } : {}),
            ...(input.intervalDays !== undefined ? { intervalDays: input.intervalDays } : {}),
            ...(input.intervalHours !== undefined ? { intervalHours: input.intervalHours } : {}),
            ...(input.alertBeforeKm !== undefined ? { alertBeforeKm: input.alertBeforeKm } : {}),
            ...(input.alertBeforeDays !== undefined ? { alertBeforeDays: input.alertBeforeDays } : {}),
            ...(input.alertBeforeHours !== undefined ? { alertBeforeHours: input.alertBeforeHours } : {}),
            ...(input.active !== undefined ? { active: input.active } : {}),
          },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_TEMPLATE_UPDATED', entityType: 'maintenance-template', entityId: row.id, requestId },
        });
        return row;
      });
    },

    async assignTemplate(actor: Actor, templateId: string, input: AssignTemplateInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const template = await tx.maintenanceTemplate.findUnique({
          where: { companyId_id: { companyId: actor.companyId, id: templateId } },
        });
        if (!template || !template.active) throw notFound('Plantilla no encontrada o inactiva.');

        const uniqueVehicleIds = [...new Set(input.vehicleIds)];
        const vehicles = await tx.vehicle.findMany({
          where: { companyId: actor.companyId, id: { in: uniqueVehicleIds } },
          include: {
            odometer: {
              where: { voidedAt: null },
              orderBy: { occurredAt: 'desc' },
              take: 1,
              select: { km: true },
            },
          },
        });
        if (vehicles.length !== uniqueVehicleIds.length) throw invalid('Uno o más vehículos no son válidos.');

        const existingPlans = await tx.maintenancePlan.findMany({
          where: { companyId: actor.companyId, vehicleId: { in: uniqueVehicleIds }, name: template.name, active: true },
          select: { vehicleId: true },
        });
        const skipSet = new Set(existingPlans.map((p) => p.vehicleId));
        const today = todayUtcDate();
        let createdCount = 0;

        for (const v of vehicles) {
          if (skipSet.has(v.id)) continue;
          const currentKm = v.odometer[0]?.km ?? null;
          await tx.maintenancePlan.create({
            data: {
              companyId: actor.companyId,
              vehicleId: v.id,
              name: template.name,
              intervalKm: template.intervalKm,
              intervalDays: template.intervalDays,
              intervalHours: template.intervalHours,
              lastDoneKm: currentKm,
              lastDoneDate: template.intervalDays ? today : null,
              nextDueKm: currentKm != null && template.intervalKm != null ? currentKm + template.intervalKm : null,
              nextDueDate: template.intervalDays != null ? addDays(today, template.intervalDays) : null,
              alertBeforeKm: template.alertBeforeKm,
              alertBeforeDays: template.alertBeforeDays,
              alertBeforeHours: template.alertBeforeHours,
              notes: template.description,
              active: true,
            },
          });
          createdCount += 1;
        }
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_TEMPLATE_ASSIGNED', entityType: 'maintenance-template', entityId: templateId, requestId },
        });
        return { assigned: createdCount, skipped: skipSet.size };
      });
    },

    async listOrders(actor: Actor, filters: { vehicleId?: string; status?: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SCHEDULED' | 'IN_PROGRESS' | 'WAITING_PARTS' | 'COMPLETED' | 'VERIFICATION' | 'CLOSED' | 'CANCELLED'; type?: 'PREVENTIVE' | 'CORRECTIVE' }) {
      await requireRead(actor);
      const rows = await db.maintenanceOrder.findMany({
        where: {
          companyId: actor.companyId,
          ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.type ? { type: filters.type } : {}),
        },
        orderBy: [{ serviceDate: 'desc' }, { createdAt: 'desc' }],
        take: 100,
        include: orderInclude,
      });
      return rows.map(orderJson);
    },

    async createOrder(actor: Actor, input: CreateOrderInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const vehicle = await tx.vehicle.findUnique({ where: { companyId_id: { companyId: actor.companyId, id: input.vehicleId } }, select: { id: true } });
        if (!vehicle) throw invalid('Vehículo no encontrado.');
        if (input.workshopId) {
          const workshop = await tx.workshop.findUnique({ where: { companyId_id: { companyId: actor.companyId, id: input.workshopId } }, select: { id: true } });
          if (!workshop) throw invalid('Taller o mecánico no encontrado.');
        }
        if (input.planId) {
          const plan = await tx.maintenancePlan.findUnique({ where: { companyId_id: { companyId: actor.companyId, id: input.planId } }, select: { id: true, vehicleId: true } });
          if (!plan || plan.vehicleId !== input.vehicleId) throw invalid('El plan preventivo no corresponde al vehículo seleccionado.');
        }

        const orderNumber = await nextOrderNumber(tx, actor.companyId);
        const row = await tx.maintenanceOrder.create({
          data: {
            companyId: actor.companyId,
            orderNumber,
            vehicleId: input.vehicleId,
            workshopId: input.workshopId ?? null,
            categoryId: input.categoryId ?? null,
            maintenanceTypeId: input.maintenanceTypeId ?? null,
            planId: input.planId ?? null,
            type: input.type,
            priority: input.priority,
            status: input.status,
            title: input.title,
            diagnosis: input.diagnosis ?? null,
            workDone: input.workDone ?? null,
            requestedOn: input.requestedOn ?? todayUtcDate(),
            requestedBy: actor.userId,
            responsibleId: input.responsibleId ?? null,
            serviceDate: input.serviceDate,
            odometerKm: input.odometerKm ?? null,
            estimatedCost: input.estimatedCost ?? null,
            laborCost: input.laborCost,
            notes: input.notes ?? null,
            createdBy: actor.userId,
            services: input.services.length ? {
              create: input.services.map((s) => ({
                companyId: actor.companyId,
                description: s.description,
                cost: s.cost,
              })),
            } : undefined,
            parts: input.parts.length ? {
              create: input.parts.map((part) => ({
                companyId: actor.companyId,
                name: part.name,
                brand: part.brand ?? null,
                quantity: part.quantity,
                unitPrice: part.unitPrice,
                subtotal: part.subtotal,
                warrantyUntil: part.warrantyUntil ?? null,
              })),
            } : undefined,
          },
          include: orderInclude,
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_ORDER_CREATED', entityType: 'maintenance-order', entityId: row.id, requestId },
        });
        return orderJson(row);
      });
    },

    async updateOrder(actor: Actor, id: string, input: UpdateOrderInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const existing = await tx.maintenanceOrder.findUnique({ where: { companyId_id: { companyId: actor.companyId, id } } });
        if (!existing) throw notFound('Orden de mantenimiento no encontrada.');
        if (existing.status === 'COMPLETED') throw invalid('Una orden completada no puede modificarse.');

        if (input.parts !== undefined) {
          await tx.maintenancePart.deleteMany({ where: { companyId: actor.companyId, orderId: id } });
          if (input.parts.length) {
            await tx.maintenancePart.createMany({
              data: input.parts.map((part) => ({
                companyId: actor.companyId,
                orderId: id,
                name: part.name,
                brand: part.brand ?? null,
                quantity: part.quantity,
                unitPrice: part.unitPrice,
                subtotal: part.subtotal,
                warrantyUntil: part.warrantyUntil ?? null,
              })),
            });
          }
        }

        const row = await tx.maintenanceOrder.update({
          where: { companyId_id: { companyId: actor.companyId, id } },
          data: {
            ...(input.workshopId !== undefined ? { workshopId: input.workshopId } : {}),
            ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
            ...(input.maintenanceTypeId !== undefined ? { maintenanceTypeId: input.maintenanceTypeId } : {}),
            ...(input.planId !== undefined ? { planId: input.planId } : {}),
            ...(input.type !== undefined ? { type: input.type } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.diagnosis !== undefined ? { diagnosis: input.diagnosis } : {}),
            ...(input.workDone !== undefined ? { workDone: input.workDone } : {}),
            ...(input.serviceDate !== undefined ? { serviceDate: input.serviceDate } : {}),
            ...(input.odometerKm !== undefined ? { odometerKm: input.odometerKm } : {}),
            ...(input.laborCost !== undefined ? { laborCost: input.laborCost } : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
          },
          include: orderInclude,
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_ORDER_UPDATED', entityType: 'maintenance-order', entityId: row.id, requestId },
        });
        return orderJson(row);
      });
    },

    async completeOrder(actor: Actor, id: string, input: CompleteOrderInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const existing = await tx.maintenanceOrder.findUnique({
          where: { companyId_id: { companyId: actor.companyId, id } },
          include: orderInclude,
        });
        if (!existing) throw notFound('Orden de mantenimiento no encontrada.');
        if (existing.status === 'COMPLETED') throw invalid('Esta orden ya fue completada.');
        if (existing.status === 'CANCELLED') throw invalid('No se puede completar una orden cancelada.');

        const finalOdometerKm = input.odometerKm !== undefined ? input.odometerKm : existing.odometerKm;
        const finalLaborCost = input.laborCost !== undefined ? input.laborCost : existing.laborCost;
        const finalWorkDone = input.workDone !== undefined ? input.workDone : existing.workDone;

        let createdMovementId: string | null = existing.movementId;
        if (input.paid && !createdMovementId) {
          const partsTotal = existing.parts.reduce((acc, part) => acc.plus(part.subtotal), new Prisma.Decimal(0));
          const totalAmount = finalLaborCost.plus(partsTotal).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          if (totalAmount.lte(0)) {
            throw invalid('Para registrar el pago en Egresos, el costo total (mano de obra + repuestos) debe ser mayor a 0.');
          }
          const paymentMethod = await tx.paymentMethod.findFirst({
            where: { companyId: actor.companyId, id: input.paymentMethodId!, active: true },
            select: { id: true },
          });
          if (!paymentMethod) throw invalid('Selecciona un método de pago activo.');

          if (input.relatedUserId) {
            const member = await tx.companyUser.findFirst({
              where: { companyId: actor.companyId, userId: input.relatedUserId, active: true, user: { active: true } },
              select: { id: true },
            });
            if (!member) throw invalid('Selecciona un usuario activo de tu empresa.');
          }

          const category = await tx.financialCategory.findFirst({
            where: { companyId: actor.companyId, type: 'EXPENSE', active: true, name: 'Mantenimiento' },
            select: { id: true },
          }) ?? await tx.financialCategory.findFirst({
            where: { companyId: actor.companyId, type: 'EXPENSE', kind: 'GENERAL', active: true },
            select: { id: true },
          });
          if (!category) throw invalid('No hay una categoría de egreso activa para registrar el mantenimiento.');

          const movementId = randomUUID();
          const period = await ensureFinancialPeriod(tx, actor.companyId, input.completedOn);
          const creationHash = createHash('sha256').update(`maintenance:${id}:${movementId}`).digest('hex');
          const workshopSuffix = existing.workshop ? ` · ${existing.workshop.name}` : '';
          await tx.financialMovement.create({
            data: {
              id: movementId,
              companyId: actor.companyId,
              type: 'EXPENSE',
              vehicleId: existing.vehicleId,
              categoryId: category.id,
              paymentMethodId: paymentMethod.id,
              periodId: period.id,
              relatedUserId: input.relatedUserId ?? null,
              fundingSource: input.fundingSource,
              amount: totalAmount,
              description: `${existing.title}${workshopSuffix}`,
              reference: input.reference ?? `MANT-${id.slice(0, 8).toUpperCase()}`,
              operationDate: input.completedOn,
              createdBy: actor.userId,
              creationHash,
            },
          });
          await tx.auditLog.create({
            data: {
              companyId: actor.companyId,
              actorId: actor.userId,
              action: 'MOVEMENT_CREATED',
              entityType: 'financial-movement',
              entityId: movementId,
              requestId,
              reason: `Pago automático desde orden de mantenimiento ${id}`,
            },
          });
          createdMovementId = movementId;
        }

        if (existing.planId && existing.plan) {
          const nextDueKm = finalOdometerKm != null && existing.plan.intervalKm != null
            ? finalOdometerKm + existing.plan.intervalKm
            : undefined;
          const nextDueDate = existing.plan.intervalDays != null
            ? addDays(input.completedOn, existing.plan.intervalDays)
            : undefined;
          await tx.maintenancePlan.update({
            where: { companyId_id: { companyId: actor.companyId, id: existing.planId } },
            data: {
              ...(finalOdometerKm != null ? { lastDoneKm: finalOdometerKm } : {}),
              lastDoneDate: input.completedOn,
              ...(nextDueKm !== undefined ? { nextDueKm } : {}),
              ...(nextDueDate !== undefined ? { nextDueDate } : {}),
            },
          });
        }

        if (finalOdometerKm != null) {
          const latest = await tx.vehicleOdometerLog.findFirst({
            where: { companyId: actor.companyId, vehicleId: existing.vehicleId, voidedAt: null },
            orderBy: { occurredAt: 'desc' },
            select: { km: true, occurredAt: true },
          });
          if (!latest || finalOdometerKm >= latest.km) {
            const occurredAt = new Date();
            const days = latest ? Math.max((occurredAt.getTime() - latest.occurredAt.getTime()) / (24 * 60 * 60 * 1000), 1) : 1;
            const anomalyFlag = Boolean(latest && (finalOdometerKm - latest.km) / days > 2000);
            await tx.vehicleOdometerLog.create({
              data: {
                companyId: actor.companyId,
                vehicleId: existing.vehicleId,
                km: finalOdometerKm,
                occurredAt,
                source: 'WORKSHOP_EXIT',
                anomalyFlag,
                notes: `Orden ${existing.orderNumber ?? existing.title}`,
                createdBy: actor.userId,
              },
            });
          }
        }

        const updated = await tx.maintenanceOrder.update({
          where: { companyId_id: { companyId: actor.companyId, id } },
          data: {
            status: 'COMPLETED',
            completedOn: input.completedOn,
            odometerKm: finalOdometerKm,
            laborCost: finalLaborCost,
            workDone: finalWorkDone,
            movementId: createdMovementId,
          },
          include: orderInclude,
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_ORDER_COMPLETED', entityType: 'maintenance-order', entityId: id, requestId },
        });
        return orderJson(updated);
      });
    },

    async listAlerts(actor: Actor, includeSuspended = false) {
      await requireRead(actor);
      const plans = await db.maintenancePlan.findMany({
        where: { companyId: actor.companyId, ...(includeSuspended ? {} : { active: true }) },
        include: {
          orders: {
            where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] } },
            select: { id: true, status: true, serviceDate: true },
            take: 1,
          },
          vehicle: {
            select: {
              id: true,
              code: true,
              plate: true,
              brand: true,
              model: true,
              odometer: {
                where: { voidedAt: null },
                orderBy: { occurredAt: 'desc' },
                take: 5,
                select: { km: true, occurredAt: true },
              },
            },
          },
        },
      });

      const today = todayUtcDate();
      const alerts = plans.map((plan) => {
        const readings = plan.vehicle.odometer;
        const currentKm = readings[0]?.km ?? null;
        let avgKmPerDay: number | null = null;
        if (readings.length >= 2) {
          const newest = readings[0];
          const oldest = readings[readings.length - 1];
          const daysSpan = (newest.occurredAt.getTime() - oldest.occurredAt.getTime()) / (24 * 60 * 60 * 1000);
          const kmSpan = newest.km - oldest.km;
          if (daysSpan >= 1 && kmSpan > 0) {
            avgKmPerDay = Math.round((kmSpan / daysSpan) * 10) / 10;
          }
        }

        const remainingKm = plan.nextDueKm != null && currentKm != null ? plan.nextDueKm - currentKm : null;
        const remainingHours = plan.nextDueHours != null && plan.currentHours != null ? plan.nextDueHours - plan.currentHours : null;
        const baseDate = plan.specificDueDate ?? plan.nextDueDate;
        let estimatedDueDate: string | null = dateOnly(baseDate);
        if (remainingKm != null && remainingKm > 0 && avgKmPerDay && avgKmPerDay > 0) {
          const estDays = Math.ceil(remainingKm / avgKmPerDay);
          const kmDate = addDays(today, estDays);
          if (!baseDate || kmDate < baseDate) {
            estimatedDueDate = dateOnly(kmDate);
          }
        }

        const remainingDays = estimatedDueDate
          ? Math.ceil((new Date(`${estimatedDueDate}T00:00:00.000Z`).getTime() - today.getTime()) / (24 * 60 * 60 * 1000))
          : null;

        const openOrder = plan.orders[0];
        let severity: 'OVERDUE' | 'DUE_SOON' | 'IN_PROGRESS' | 'SCHEDULED' | 'OK' | 'SUSPENDED' = 'OK';
        if (!plan.active) {
          severity = 'SUSPENDED';
        } else if (openOrder?.status === 'IN_PROGRESS') {
          severity = 'IN_PROGRESS';
        } else if (openOrder?.status === 'SCHEDULED') {
          severity = 'SCHEDULED';
        } else if (
          (remainingKm != null && remainingKm <= 0) ||
          (remainingDays != null && remainingDays <= 0) ||
          (remainingHours != null && remainingHours <= 0)
        ) {
          severity = 'OVERDUE';
        } else if (
          (remainingKm != null && remainingKm <= plan.alertBeforeKm) ||
          (remainingDays != null && remainingDays <= plan.alertBeforeDays) ||
          (remainingHours != null && remainingHours <= plan.alertBeforeHours)
        ) {
          severity = 'DUE_SOON';
        }

        return {
          planId: plan.id,
          planName: plan.name,
          vehicle: {
            id: plan.vehicle.id,
            code: plan.vehicle.code,
            plate: plan.vehicle.plate,
            brand: plan.vehicle.brand,
            model: plan.vehicle.model,
          },
          currentKm,
          nextDueKm: plan.nextDueKm,
          remainingKm,
          currentHours: plan.currentHours,
          nextDueHours: plan.nextDueHours,
          remainingHours,
          nextDueDate: dateOnly(baseDate),
          estimatedDueDate,
          remainingDays,
          avgKmPerDay,
          severity,
        };
      });

      const rank = { OVERDUE: 0, DUE_SOON: 1, IN_PROGRESS: 2, SCHEDULED: 3, OK: 4, SUSPENDED: 5 };
      return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
    },

    async listFaultReports(
      actor: Actor,
      filters: { vehicleId?: string; status?: 'REPORTED' | 'EVALUATING' | 'APPROVED' | 'REJECTED' | 'LINKED_TO_ORDER' | 'RESOLVED' | 'CLOSED'; severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' },
    ) {
      const readAll = await hasTenantPermission(db, actor, vehiclePermissions.readAll);
      if (!readAll && !await hasTenantPermission(db, actor, vehiclePermissions.readAssigned)) {
        throw forbidden();
      }
      const rows = await db.faultReport.findMany({
        where: {
          companyId: actor.companyId,
          ...(readAll ? {} : { reportedBy: actor.userId }),
          ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.severity ? { severity: filters.severity } : {}),
        },
        orderBy: [{ reportedAt: 'desc' }],
        take: 150,
        include: {
          vehicle: { select: { id: true, code: true, plate: true, brand: true, model: true } },
          category: { select: { id: true, name: true } },
          order: { select: { id: true, title: true, status: true } },
        },
      });
      const reporterIds = [...new Set(rows.map((r) => r.reportedBy))];
      const users = reporterIds.length
        ? await db.user.findMany({ where: { id: { in: reporterIds } }, select: { id: true, name: true, emailNormalized: true } })
        : [];
      const userMap = new Map(users.map((u) => [u.id, u]));
      return rows.map((row) => ({
        id: row.id,
        reportedAt: row.reportedAt.toISOString(),
        odometerKm: row.odometerKm,
        gpsLat: row.gpsLat?.toString() ?? null,
        gpsLng: row.gpsLng?.toString() ?? null,
        gpsLabel: row.gpsLabel,
        description: row.description,
        severity: row.severity,
        availability: row.availability,
        tripReference: row.tripReference,
        observations: row.observations,
        status: row.status,
        vehicle: row.vehicle,
        category: row.category,
        order: row.order,
        reporter: userMap.get(row.reportedBy) ?? { id: row.reportedBy, name: 'Usuario', emailNormalized: '' },
      }));
    },

    async createFaultReport(actor: Actor, input: CreateFaultReportInput, requestId: string) {
      return db.$transaction(async (tx) => {
        const readAll = await hasTenantPermission(tx, actor, vehiclePermissions.readAll);
        const readAssigned = await hasTenantPermission(tx, actor, vehiclePermissions.readAssigned);
        if (!readAll && !readAssigned) throw forbidden();

        const vehicle = await tx.vehicle.findUnique({
          where: { companyId_id: { companyId: actor.companyId, id: input.vehicleId } },
          select: { id: true },
        });
        if (!vehicle) throw invalid('Vehículo no encontrado.');

        if (!readAll) {
          const assigned = await tx.vehicleUser.findFirst({
            where: { companyId: actor.companyId, vehicleId: input.vehicleId, userId: actor.userId, revokedAt: null },
            select: { id: true },
          });
          if (!assigned) throw forbidden();
        }

        const row = await tx.faultReport.create({
          data: {
            companyId: actor.companyId,
            vehicleId: input.vehicleId,
            reportedBy: actor.userId,
            categoryId: input.categoryId ?? null,
            odometerKm: input.odometerKm ?? null,
            gpsLat: input.gpsLat != null ? new Prisma.Decimal(input.gpsLat.toFixed(7)) : null,
            gpsLng: input.gpsLng != null ? new Prisma.Decimal(input.gpsLng.toFixed(7)) : null,
            gpsLabel: input.gpsLabel ?? null,
            description: input.description,
            severity: input.severity,
            availability: input.availability,
            tripReference: input.tripReference ?? null,
            observations: input.observations ?? null,
          },
          include: {
            vehicle: { select: { id: true, code: true, plate: true, brand: true, model: true } },
            category: { select: { id: true, name: true } },
            order: { select: { id: true, title: true, status: true } },
          },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'FAULT_REPORT_CREATED', entityType: 'fault-report', entityId: row.id, requestId },
        });
        return {
          ...row,
          reportedAt: row.reportedAt.toISOString(),
          gpsLat: row.gpsLat?.toString() ?? null,
          gpsLng: row.gpsLng?.toString() ?? null,
        };
      });
    },

    async updateFaultReport(actor: Actor, id: string, input: UpdateFaultReportInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const existing = await tx.faultReport.findUnique({ where: { companyId_id: { companyId: actor.companyId, id } } });
        if (!existing) throw notFound('Reporte de falla no encontrado.');

        const row = await tx.faultReport.update({
          where: { companyId_id: { companyId: actor.companyId, id } },
          data: {
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.severity !== undefined ? { severity: input.severity } : {}),
            ...(input.availability !== undefined ? { availability: input.availability } : {}),
            ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
            ...(input.observations !== undefined ? { observations: input.observations } : {}),
          },
          include: {
            vehicle: { select: { id: true, code: true, plate: true, brand: true, model: true } },
            category: { select: { id: true, name: true } },
            order: { select: { id: true, title: true, status: true } },
          },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'FAULT_REPORT_UPDATED', entityType: 'fault-report', entityId: row.id, requestId },
        });
        return {
          ...row,
          reportedAt: row.reportedAt.toISOString(),
          gpsLat: row.gpsLat?.toString() ?? null,
          gpsLng: row.gpsLng?.toString() ?? null,
        };
      });
    },

    async createOrderFromFaults(actor: Actor, input: GroupFaultsToOrderInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const uniqueIds = [...new Set(input.faultIds)];
        const faults = await tx.faultReport.findMany({
          where: { companyId: actor.companyId, id: { in: uniqueIds } },
          include: { category: { select: { id: true, name: true } } },
        });
        if (faults.length !== uniqueIds.length) throw invalid('Uno o más reportes de falla no fueron encontrados.');
        const vehicleIds = new Set(faults.map((f) => f.vehicleId));
        if (vehicleIds.size !== 1) throw invalid('Solo puedes agrupar reportes de falla que pertenezcan al mismo vehículo.');
        if (faults.some((f) => f.orderId !== null)) throw invalid('Uno o más reportes ya están vinculados a una orden de trabajo.');

        const vehicleId = faults[0].vehicleId;
        const maxKm = faults.reduce<number | null>((acc, f) => (f.odometerKm != null && (acc == null || f.odometerKm > acc) ? f.odometerKm : acc), null);
        const combinedDiagnosis = faults.map((f, i) => `${i + 1}. ${f.category ? `[${f.category.name}] ` : ''}${f.description}`).join('\n');
        const defaultTitle = faults.length === 1
          ? `Reparación: ${faults[0].category?.name ?? faults[0].description.slice(0, 60)}`
          : `Reparación agrupada (${faults.length} fallas)`;

        const orderNumber = await nextOrderNumber(tx, actor.companyId);
        const order = await tx.maintenanceOrder.create({
          data: {
            companyId: actor.companyId,
            orderNumber,
            vehicleId,
            workshopId: input.workshopId ?? null,
            categoryId: faults[0].categoryId ?? null,
            maintenanceTypeId: input.maintenanceTypeId ?? null,
            type: 'CORRECTIVE',
            status: 'SCHEDULED',
            title: input.title ?? defaultTitle,
            diagnosis: combinedDiagnosis.slice(0, 1000),
            serviceDate: input.serviceDate,
            odometerKm: maxKm,
            laborCost: new Prisma.Decimal(0),
            notes: input.notes ?? null,
            createdBy: actor.userId,
          },
          include: orderInclude,
        });

        await tx.faultReport.updateMany({
          where: { companyId: actor.companyId, id: { in: uniqueIds } },
          data: { orderId: order.id, status: 'LINKED_TO_ORDER' },
        });

        await tx.auditLog.create({
          data: {
            companyId: actor.companyId,
            actorId: actor.userId,
            action: 'MAINTENANCE_ORDER_FROM_FAULTS',
            entityType: 'maintenance-order',
            entityId: order.id,
            requestId,
            reason: `Agrupados ${uniqueIds.length} reporte(s) de falla`,
          },
        });
        return orderJson(order);
      });
    },

    async transitionOrder(actor: Actor, id: string, input: TransitionOrderInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const existing = await tx.maintenanceOrder.findUnique({ where: { companyId_id: { companyId: actor.companyId, id } } });
        if (!existing) throw notFound('Orden de trabajo no encontrada.');
        if (existing.status === 'CLOSED' || existing.status === 'CANCELLED') {
          throw invalid('Una orden cerrada o cancelada no puede cambiar de estado.');
        }

        const now = new Date();
        const updated = await tx.maintenanceOrder.update({
          where: { companyId_id: { companyId: actor.companyId, id } },
          data: {
            status: input.status,
            ...(input.status === 'APPROVED' ? { budgetApproved: true } : {}),
            ...(input.budgetApproved !== undefined ? { budgetApproved: input.budgetApproved } : {}),
            ...(input.status === 'IN_PROGRESS' && !existing.workshopEntryAt ? { workshopEntryAt: now } : {}),
            ...(input.status === 'COMPLETED' && !existing.workshopExitAt ? { workshopExitAt: now, completedOn: todayUtcDate() } : {}),
            ...(input.conformityNotes !== undefined ? { conformityNotes: input.conformityNotes } : {}),
            ...(input.cancelReason !== undefined ? { cancelReason: input.cancelReason } : {}),
          },
          include: orderInclude,
        });
        await tx.auditLog.create({
          data: {
            companyId: actor.companyId,
            actorId: actor.userId,
            action: `MAINTENANCE_ORDER_${input.status}`,
            entityType: 'maintenance-order',
            entityId: id,
            requestId,
            reason: input.cancelReason ?? input.conformityNotes ?? undefined,
          },
        });
        return orderJson(updated);
      });
    },

    async renderOrderPdf(actor: Actor, id: string): Promise<{ filename: string; buffer: Buffer }> {
      await requireRead(actor);
      const row = await db.maintenanceOrder.findUnique({
        where: { companyId_id: { companyId: actor.companyId, id } },
        include: { ...orderInclude, company: { select: { name: true, legalName: true, nit: true } } },
      });
      if (!row) throw notFound('Orden de trabajo no encontrada.');
      const data = orderJson(row);

      const lines: string[] = [
        `${row.company.name} - ${row.company.legalName}${row.company.nit ? ` (NIT ${row.company.nit})` : ''}`,
        `ORDEN DE TRABAJO: ${data.orderNumber}`,
        `Estado: ${data.status} | Prioridad: ${data.priority} | Fecha programada: ${data.serviceDate}`,
        '------------------------------------------------------------------------',
        `Vehiculo: ${data.vehicle.brand} ${data.vehicle.model} (${data.vehicle.plate} / ${data.vehicle.code})`,
        `Kilometraje: ${data.odometerKm != null ? `${data.odometerKm} km` : 'No registrado'}`,
        `Taller / Mecanico: ${data.workshop?.name ?? 'Sin asignar'}`,
        `Categoria / Tipo: ${data.category?.name ?? '-'} / ${data.maintenanceType?.name ?? data.type}`,
        '',
        `Titulo: ${data.title}`,
        ...(data.diagnosis ? [`Diagnostico: ${data.diagnosis}`] : []),
        ...(data.workDone ? [`Trabajo realizado: ${data.workDone}`] : []),
        '',
        ...(data.services.length > 0 ? ['Intervenciones realizadas:', ...data.services.map((s, i) => `  ${i + 1}. ${s.description}${s.maintenanceType ? ` [${s.maintenanceType.name}]` : ''}${s.technician ? ` (${s.technician})` : ''} - Bs ${s.cost}`), ''] : []),
        ...(data.parts.length > 0 ? ['Repuestos utilizados:', ...data.parts.map((p, i) => `  ${i + 1}. ${p.name}${p.brand ? ` (${p.brand})` : ''} - ${p.quantity} x Bs ${p.unitPrice} = Bs ${p.subtotal}`), ''] : []),
        'Resumen economico (BOB):',
        ...(data.estimatedCost ? [`  Costo estimado: Bs ${data.estimatedCost}`] : []),
        `  Mano de obra: Bs ${data.laborCost}`,
        `  Servicios: Bs ${data.servicesTotal}`,
        `  Repuestos: Bs ${data.partsTotal}`,
        `  TOTAL REAL: Bs ${data.totalCost}`,
        '',
        '',
        '______________________________        ______________________________',
        '    Responsable / Taller                  Conformidad / Empresa',
      ];

      return { filename: `${data.orderNumber}.pdf`, buffer: buildSimplePdf(lines) };
    },

    async addIntervention(actor: Actor, orderId: string, input: OrderServiceInput, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const existing = await tx.maintenanceOrder.findUnique({ where: { companyId_id: { companyId: actor.companyId, id: orderId } } });
        if (!existing) throw notFound('Orden de trabajo no encontrada.');
        if (existing.status === 'CLOSED' || existing.status === 'CANCELLED') {
          throw invalid('No se pueden agregar intervenciones a una orden cerrada o cancelada.');
        }
        await tx.maintenanceOrderService.create({
          data: {
            companyId: actor.companyId,
            orderId,
            description: input.description,
            maintenanceTypeId: input.maintenanceTypeId ?? null,
            diagnosis: input.diagnosis ?? null,
            failureCause: input.failureCause ?? null,
            workDone: input.workDone ?? null,
            technician: input.technician ?? null,
            startedOn: input.startedOn ?? null,
            finishedOn: input.finishedOn ?? null,
            odometerKm: input.odometerKm ?? null,
            cost: input.cost,
            result: input.result ?? null,
            recommendations: input.recommendations ?? null,
            warrantyUntil: input.warrantyUntil ?? null,
          },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_INTERVENTION_ADDED', entityType: 'maintenance-order', entityId: orderId, requestId },
        });
        const updated = await tx.maintenanceOrder.findUniqueOrThrow({
          where: { companyId_id: { companyId: actor.companyId, id: orderId } },
          include: orderInclude,
        });
        return orderJson(updated);
      });
    },

    async deleteIntervention(actor: Actor, orderId: string, interventionId: string, requestId: string) {
      return db.$transaction(async (tx) => {
        await requireManage(tx, actor);
        const existing = await tx.maintenanceOrder.findUnique({ where: { companyId_id: { companyId: actor.companyId, id: orderId } } });
        if (!existing) throw notFound('Orden de trabajo no encontrada.');
        if (existing.status === 'CLOSED' || existing.status === 'CANCELLED') {
          throw invalid('No se pueden eliminar intervenciones de una orden cerrada o cancelada.');
        }
        await tx.maintenanceOrderService.deleteMany({
          where: { companyId: actor.companyId, orderId, id: interventionId },
        });
        await tx.auditLog.create({
          data: { companyId: actor.companyId, actorId: actor.userId, action: 'MAINTENANCE_INTERVENTION_REMOVED', entityType: 'maintenance-order', entityId: orderId, requestId },
        });
        const updated = await tx.maintenanceOrder.findUniqueOrThrow({
          where: { companyId_id: { companyId: actor.companyId, id: orderId } },
          include: orderInclude,
        });
        return orderJson(updated);
      });
    },
  };
}

export type MaintenanceService = ReturnType<typeof createMaintenanceService>;
