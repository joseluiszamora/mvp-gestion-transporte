import { json } from 'express';
import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  AuthError,
  authErrors,
  createManagementRouter,
  guardWeb,
  requireActor,
  requirePermission,
} from '../auth/auth-router.js';
import type { AuthService } from '../auth/auth-service.js';

const decimalStr = z.string().trim().regex(/^\d+(\.\d{1,2})?$/, 'Monto decimal inválido.');
const dateStr = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD).');

const clientCreateSchema = z.strictObject({
  name: z.string().trim().min(2).max(120),
  nit: z.string().trim().max(40).optional(),
  contactName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(240).optional(),
});

const clientUpdateSchema = clientCreateSchema.extend({
  active: z.boolean().optional(),
}).partial();

const tripBaseSchema = z.strictObject({
  serviceType: z.enum(['CONTRACT', 'DISTRIBUTION', 'CRATE_PICKUP']),
  tripMode: z.enum(['ONE_WAY', 'ROUND_TRIP']).nullable().optional(),
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  clientId: z.uuid().nullable().optional(),
  vehicleId: z.uuid(),
  driverUserId: z.uuid(),
  helperUserId: z.uuid().nullable().optional(),
  departureDate: dateStr,
  returnDate: dateStr.nullable().optional(),
  origin: z.string().trim().max(160).nullable().optional(),
  destination: z.string().trim().max(160).nullable().optional(),
  routeName: z.string().trim().max(160).nullable().optional(),
  deliveryPointsCount: z.number().int().min(0).max(500).nullable().optional(),
  collectedAmount: decimalStr.nullable().optional(),
  crateCount: z.number().int().min(0).max(50000).nullable().optional(),
  agreedAmount: decimalStr.nullable().optional(),
  startOdometerKm: z.number().int().min(0).max(9999999).nullable().optional(),
  endOdometerKm: z.number().int().min(0).max(9999999).nullable().optional(),
  cargoDescription: z.string().trim().max(240).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  cancelReason: z.string().trim().max(300).nullable().optional(),
});

const tripUpdateSchema = tripBaseSchema.partial();

const listQuerySchema = z.strictObject({
  serviceType: z.enum(['CONTRACT', 'DISTRIBUTION', 'CRATE_PICKUP']).optional(),
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  vehicleId: z.uuid().optional(),
  clientId: z.uuid().optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
});

const idParam = z.uuid();

function toDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function toDec(value: string | null | undefined) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return new Prisma.Decimal(value);
}

async function nextTripCode(tx: Prisma.TransactionClient, companyId: string, year: number) {
  const prefix = `VJ-${year}-`;
  const last = await tx.trip.findFirst({
    where: { companyId, code: { startsWith: prefix } },
    orderBy: { code: 'desc' },
    select: { code: true },
  });
  const seq = last ? Number.parseInt(last.code.slice(prefix.length), 10) + 1 : 1;
  return `${prefix}${String(Number.isFinite(seq) ? seq : 1).padStart(6, '0')}`;
}

async function recordTripOdometer(
  tx: Prisma.TransactionClient,
  companyId: string,
  vehicleId: string,
  createdBy: string,
  km: number,
  source: 'TRIP_START' | 'TRIP_END',
  tripCode: string,
) {
  await tx.vehicleOdometerLog.create({
    data: {
      companyId,
      vehicleId,
      km,
      source,
      occurredAt: new Date(),
      createdBy,
      notes: `Registrado desde viaje ${tripCode}`,
    },
  });
}

function summarizeMovements(
  movements: { type: string; status: string; amount: Prisma.Decimal }[],
) {
  let income = new Prisma.Decimal(0);
  let expense = new Prisma.Decimal(0);
  let activeCount = 0;
  for (const m of movements) {
    if (m.status !== 'ACTIVE') continue;
    activeCount += 1;
    if (m.type === 'INCOME') income = income.add(m.amount);
    else if (m.type === 'EXPENSE') expense = expense.add(m.amount);
  }
  return {
    incomeTotal: income.toFixed(2),
    expenseTotal: expense.toFixed(2),
    netMargin: income.sub(expense).toFixed(2),
    movementsCount: activeCount,
  };
}

export function createTripRouter(auth: AuthService, prisma: PrismaClient, origins: ReadonlySet<string>) {
  const router = createManagementRouter(origins);
  const read = requirePermission(auth, 'trips.read');
  const manage = requirePermission(auth, 'trips.manage');
  router.use(requireActor(auth));

  router.get('/lookups', read, async (_request, response) => {
    const actor = response.locals.actor;
    const [clients, vehicles, members] = await Promise.all([
      prisma.client.findMany({
        where: { companyId: actor.companyId, active: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, nit: true, contactName: true, phone: true, address: true },
      }),
      prisma.vehicle.findMany({
        where: { companyId: actor.companyId, status: { not: 'INACTIVE' } },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, plate: true, brand: true, model: true },
      }),
      prisma.companyUser.findMany({
        where: { companyId: actor.companyId, active: true },
        orderBy: { user: { name: 'asc' } },
        select: {
          id: true,
          user: { select: { name: true, emailNormalized: true } },
          roles: { select: { role: { select: { code: true, name: true } } } },
        },
      }),
    ]);

    response.json({
      clients,
      vehicles,
      users: members.map((m) => ({
        id: m.id,
        name: m.user.name,
        email: m.user.emailNormalized,
        roles: m.roles.map((r) => r.role.code),
      })),
    });
  });

  router.get('/clients', read, async (_request, response) => {
    const actor = response.locals.actor;
    const clients = await prisma.client.findMany({
      where: { companyId: actor.companyId },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
    response.json({ data: clients });
  });

  router.post('/clients', manage, json({ limit: '16kb' }), async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const actor = response.locals.actor;
    const input = clientCreateSchema.parse(request.body);
    const created = await prisma.client.create({
      data: {
        companyId: actor.companyId,
        name: input.name,
        nit: input.nit || null,
        contactName: input.contactName || null,
        phone: input.phone || null,
        address: input.address || null,
      },
    });
    response.status(201).json(created);
  });

  router.patch('/clients/:id', manage, json({ limit: '16kb' }), async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const actor = response.locals.actor;
    const id = idParam.parse(request.params.id);
    const input = clientUpdateSchema.parse(request.body);
    const existing = await prisma.client.findFirst({ where: { id, companyId: actor.companyId } });
    if (!existing) throw new AuthError(404, 'NOT_FOUND', 'Cliente no encontrado.');
    const updated = await prisma.client.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.nit !== undefined ? { nit: input.nit || null } : {}),
        ...(input.contactName !== undefined ? { contactName: input.contactName || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
        ...(input.address !== undefined ? { address: input.address || null } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
      },
    });
    response.json(updated);
  });

  router.get('/', read, async (request, response) => {
    const actor = response.locals.actor;
    const filters = listQuerySchema.parse(request.query);
    const trips = await prisma.trip.findMany({
      where: {
        companyId: actor.companyId,
        ...(filters.serviceType ? { serviceType: filters.serviceType } : {}),
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
        ...(filters.clientId ? { clientId: filters.clientId } : {}),
        ...(filters.from || filters.to
          ? {
              departureDate: {
                ...(filters.from ? { gte: toDate(filters.from) } : {}),
                ...(filters.to ? { lte: toDate(filters.to) } : {}),
              },
            }
          : {}),
      },
      orderBy: [{ departureDate: 'desc' }, { createdAt: 'desc' }],
      take: 100,
      include: {
        client: { select: { id: true, name: true } },
        vehicle: { select: { id: true, code: true, plate: true, brand: true, model: true } },
        driver: { select: { id: true, user: { select: { name: true } } } },
        helper: { select: { id: true, user: { select: { name: true } } } },
        financialMovements: {
          where: { status: 'ACTIVE' },
          select: { type: true, status: true, amount: true },
        },
      },
    });

    response.json({
      data: trips.map((t) => ({
        id: t.id,
        code: t.code,
        serviceType: t.serviceType,
        tripMode: t.tripMode,
        status: t.status,
        departureDate: t.departureDate.toISOString().slice(0, 10),
        returnDate: t.returnDate ? t.returnDate.toISOString().slice(0, 10) : null,
        origin: t.origin,
        destination: t.destination,
        routeName: t.routeName,
        deliveryPointsCount: t.deliveryPointsCount,
        collectedAmount: t.collectedAmount?.toFixed(2) ?? null,
        crateCount: t.crateCount,
        agreedAmount: t.agreedAmount?.toFixed(2) ?? null,
        startOdometerKm: t.startOdometerKm,
        endOdometerKm: t.endOdometerKm,
        cargoDescription: t.cargoDescription,
        notes: t.notes,
        cancelReason: t.cancelReason,
        client: t.client,
        vehicle: t.vehicle,
        driver: { id: t.driver.id, name: t.driver.user.name },
        helper: t.helper ? { id: t.helper.id, name: t.helper.user.name } : null,
        financials: summarizeMovements(t.financialMovements),
      })),
    });
  });

  router.get('/:id', read, async (request, response) => {
    const actor = response.locals.actor;
    const id = idParam.parse(request.params.id);
    const t = await prisma.trip.findFirst({
      where: { id, companyId: actor.companyId },
      include: {
        client: { select: { id: true, name: true } },
        vehicle: { select: { id: true, code: true, plate: true, brand: true, model: true } },
        driver: { select: { id: true, user: { select: { name: true } } } },
        helper: { select: { id: true, user: { select: { name: true } } } },
        financialMovements: {
          where: { status: 'ACTIVE' },
          orderBy: { operationDate: 'desc' },
          select: {
            id: true,
            type: true,
            status: true,
            operationDate: true,
            amount: true,
            description: true,
            reference: true,
            category: { select: { name: true } },
          },
        },
      },
    });
    if (!t) throw new AuthError(404, 'NOT_FOUND', 'Viaje no encontrado.');

    response.json({
      id: t.id,
      code: t.code,
      serviceType: t.serviceType,
      tripMode: t.tripMode,
      status: t.status,
      departureDate: t.departureDate.toISOString().slice(0, 10),
      returnDate: t.returnDate ? t.returnDate.toISOString().slice(0, 10) : null,
      origin: t.origin,
      destination: t.destination,
      routeName: t.routeName,
      deliveryPointsCount: t.deliveryPointsCount,
      collectedAmount: t.collectedAmount?.toFixed(2) ?? null,
      crateCount: t.crateCount,
      agreedAmount: t.agreedAmount?.toFixed(2) ?? null,
      startOdometerKm: t.startOdometerKm,
      endOdometerKm: t.endOdometerKm,
      cargoDescription: t.cargoDescription,
      notes: t.notes,
      cancelReason: t.cancelReason,
      client: t.client,
      vehicle: t.vehicle,
      driver: { id: t.driver.id, name: t.driver.user.name },
      helper: t.helper ? { id: t.helper.id, name: t.helper.user.name } : null,
      financials: summarizeMovements(t.financialMovements),
      movements: t.financialMovements.map((m) => ({
        id: m.id,
        type: m.type,
        operationDate: m.operationDate.toISOString().slice(0, 10),
        amount: m.amount.toFixed(2),
        description: m.description,
        reference: m.reference,
        categoryName: m.category.name,
      })),
    });
  });

  router.post('/', manage, json({ limit: '32kb' }), async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const actor = response.locals.actor;
    const input = tripBaseSchema.parse(request.body);

    const [vehicle, driver, membership] = await Promise.all([
      prisma.vehicle.findFirst({ where: { id: input.vehicleId, companyId: actor.companyId }, select: { id: true } }),
      prisma.companyUser.findFirst({ where: { id: input.driverUserId, companyId: actor.companyId }, select: { id: true } }),
      prisma.companyUser.findUnique({
        where: { companyId_userId: { companyId: actor.companyId, userId: actor.userId } },
        select: { id: true },
      }),
    ]);
    if (!vehicle) throw new AuthError(400, 'INVALID_VEHICLE', 'El vehículo no pertenece a la empresa.');
    if (!driver) throw new AuthError(400, 'INVALID_DRIVER', 'El conductor no pertenece a la empresa.');
    if (input.helperUserId) {
      const helper = await prisma.companyUser.findFirst({
        where: { id: input.helperUserId, companyId: actor.companyId },
        select: { id: true },
      });
      if (!helper) throw new AuthError(400, 'INVALID_HELPER', 'El ayudante no pertenece a la empresa.');
    }
    if (input.clientId) {
      const client = await prisma.client.findFirst({
        where: { id: input.clientId, companyId: actor.companyId },
        select: { id: true },
      });
      if (!client) throw new AuthError(400, 'INVALID_CLIENT', 'El cliente no pertenece a la empresa.');
    }

    const year = Number.parseInt(input.departureDate.slice(0, 4), 10);
    const created = await prisma.$transaction(async (tx) => {
      const code = await nextTripCode(tx, actor.companyId, year);
      const row = await tx.trip.create({
        data: {
          companyId: actor.companyId,
          code,
          serviceType: input.serviceType,
          tripMode: input.serviceType === 'CONTRACT' ? (input.tripMode ?? 'ONE_WAY') : null,
          status: input.status ?? 'SCHEDULED',
          clientId: input.clientId ?? null,
          vehicleId: input.vehicleId,
          driverUserId: input.driverUserId,
          helperUserId: input.helperUserId ?? null,
          departureDate: toDate(input.departureDate),
          returnDate: input.returnDate ? toDate(input.returnDate) : null,
          origin: input.origin ?? null,
          destination: input.destination ?? null,
          routeName: input.routeName ?? null,
          deliveryPointsCount: input.deliveryPointsCount ?? null,
          collectedAmount: toDec(input.collectedAmount) ?? null,
          crateCount: input.crateCount ?? null,
          agreedAmount: toDec(input.agreedAmount) ?? null,
          startOdometerKm: input.startOdometerKm ?? null,
          endOdometerKm: input.endOdometerKm ?? null,
          cargoDescription: input.cargoDescription ?? null,
          notes: input.notes ?? null,
        },
      });
      if (input.startOdometerKm != null && membership) {
        await recordTripOdometer(tx, actor.companyId, input.vehicleId, actor.userId, input.startOdometerKm, 'TRIP_START', code);
      }
      return row;
    });

    response.status(201).json({ id: created.id, code: created.code });
  });

  router.patch('/:id', manage, json({ limit: '32kb' }), async (request, response) => {
    if (request.get('origin')) guardWeb(request, origins);
    const actor = response.locals.actor;
    const id = idParam.parse(request.params.id);
    const input = tripUpdateSchema.parse(request.body);

    const [existing, membership] = await Promise.all([
      prisma.trip.findFirst({ where: { id, companyId: actor.companyId } }),
      prisma.companyUser.findUnique({
        where: { companyId_userId: { companyId: actor.companyId, userId: actor.userId } },
        select: { id: true },
      }),
    ]);
    if (!existing) throw new AuthError(404, 'NOT_FOUND', 'Viaje no encontrado.');

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.trip.update({
        where: { id },
        data: {
          ...(input.serviceType !== undefined ? { serviceType: input.serviceType } : {}),
          ...(input.tripMode !== undefined ? { tripMode: input.tripMode } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.clientId !== undefined ? { clientId: input.clientId } : {}),
          ...(input.vehicleId !== undefined ? { vehicleId: input.vehicleId } : {}),
          ...(input.driverUserId !== undefined ? { driverUserId: input.driverUserId } : {}),
          ...(input.helperUserId !== undefined ? { helperUserId: input.helperUserId } : {}),
          ...(input.departureDate !== undefined ? { departureDate: toDate(input.departureDate) } : {}),
          ...(input.returnDate !== undefined ? { returnDate: input.returnDate ? toDate(input.returnDate) : null } : {}),
          ...(input.origin !== undefined ? { origin: input.origin } : {}),
          ...(input.destination !== undefined ? { destination: input.destination } : {}),
          ...(input.routeName !== undefined ? { routeName: input.routeName } : {}),
          ...(input.deliveryPointsCount !== undefined ? { deliveryPointsCount: input.deliveryPointsCount } : {}),
          ...(input.collectedAmount !== undefined ? { collectedAmount: toDec(input.collectedAmount) } : {}),
          ...(input.crateCount !== undefined ? { crateCount: input.crateCount } : {}),
          ...(input.agreedAmount !== undefined ? { agreedAmount: toDec(input.agreedAmount) } : {}),
          ...(input.startOdometerKm !== undefined ? { startOdometerKm: input.startOdometerKm } : {}),
          ...(input.endOdometerKm !== undefined ? { endOdometerKm: input.endOdometerKm } : {}),
          ...(input.cargoDescription !== undefined ? { cargoDescription: input.cargoDescription } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.cancelReason !== undefined ? { cancelReason: input.cancelReason } : {}),
        },
      });
      if (
        input.endOdometerKm != null &&
        input.endOdometerKm !== existing.endOdometerKm &&
        membership
      ) {
        await recordTripOdometer(tx, actor.companyId, row.vehicleId, actor.userId, input.endOdometerKm, 'TRIP_END', row.code);
      }
      return row;
    });

    response.json({ id: updated.id, code: updated.code, status: updated.status });
  });

  router.use(authErrors);
  return router;
}
