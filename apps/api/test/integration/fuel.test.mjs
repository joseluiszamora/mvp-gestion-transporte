import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { createDatabase } from '../../src/infrastructure/database.ts';
import { isLocalDatabase } from '../../src/infrastructure/local-database.ts';
import { createAuthService } from '../../src/modules/auth/auth-service.ts';
import { hashPassword } from '../../src/modules/auth/credentials.ts';
import { createCatalogService } from '../../src/modules/catalogs/catalog-service.ts';
import { createMovementService } from '../../src/modules/movements/movement-service.ts';
import { createSyncService } from '../../src/modules/sync/sync-service.ts';
import { createVehicleService } from '../../src/modules/vehicles/vehicle-service.ts';

test('combustible 1:1, Gasolina/GNV, decimal exacto, odómetro transaccional, anulación y proyección', { timeout: 45_000 }, async (t) => {
  const databaseUrl = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(databaseUrl && isLocalDatabase(databaseUrl, 'transporte_test'));
  const db = createDatabase(databaseUrl);

  const [companyA, companyB] = [randomUUID(), randomUUID()];
  const [admin, driver, foreignAdmin] = [randomUUID(), randomUUID(), randomUUID()];
  const users = [admin, driver, foreignAdmin];
  const emails = users.map((id) => `${id}@example.invalid`);
  const roleIds = [randomUUID(), randomUUID(), randomUUID()];
  const [vehicleTypeA, vehicleTypeB, dualVehicle, singleVehicle, foreignVehicle] = Array.from({ length: 5 }, randomUUID);
  const [unitL, unitM3] = [randomUUID(), randomUUID()];
  const [gasolina, gnv, diesel] = [randomUUID(), randomUUID(), randomUUID()];
  const [fuelCategory, generalCategory, partCategory] = [randomUUID(), randomUUID(), randomUUID()];
  const paymentMethod = randomUUID();
  const password = 'Clave combustible sintética TASK-012';
  const passwordHash = await hashPassword(password);
  const companies = [companyA, companyB];
  let server;

  t.after(async () => {
    try {
      await db.$transaction([
        db.fuelRecord.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleOdometerLog.deleteMany({ where: { companyId: { in: companies } } }),
        db.financialMovementAttachment.deleteMany({ where: { companyId: { in: companies } } }),
        db.financialMovement.deleteMany({ where: { companyId: { in: companies } } }),
        db.syncOperation.deleteMany({ where: { companyId: { in: companies } } }),
        db.auditLog.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleFuelType.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleUser.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicle.deleteMany({ where: { companyId: { in: companies } } }),
        db.fuelType.deleteMany({ where: { companyId: { in: companies } } }),
        db.unitOfMeasure.deleteMany({ where: { companyId: { in: companies } } }),
        db.financialCategory.deleteMany({ where: { companyId: { in: companies } } }),
        db.paymentMethod.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleType.deleteMany({ where: { companyId: { in: companies } } }),
        db.session.deleteMany({ where: { companyId: { in: companies } } }),
        db.userRole.deleteMany({ where: { companyId: { in: companies } } }),
        db.rolePermission.deleteMany({ where: { roleId: { in: roleIds } } }),
        db.role.deleteMany({ where: { companyId: { in: companies } } }),
        db.syncChange.deleteMany({ where: { companyId: { in: companies } } }),
        db.companyUser.deleteMany({ where: { companyId: { in: companies } } }),
        db.user.deleteMany({ where: { id: { in: users } } }),
        db.company.deleteMany({ where: { id: { in: companies } } }),
      ]);
    } finally {
      if (server?.listening) await new Promise((resolve) => server.close(resolve));
      await db.$disconnect();
    }
  });

  await db.$transaction([
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Empresa combustible', legalName: 'Empresa combustible' })) }),
    db.user.createMany({ data: users.map((id, i) => ({ id, name: 'Usuario combustible', emailNormalized: emails[i], passwordHash })) }),
    db.companyUser.createMany({ data: [
      { companyId: companyA, userId: admin },
      { companyId: companyA, userId: driver },
      { companyId: companyB, userId: foreignAdmin },
    ] }),
    db.role.createMany({ data: roleIds.map((id, i) => ({
      id,
      companyId: i === 2 ? companyB : companyA,
      code: i === 1 ? 'CONDUCTOR' : 'ADMIN',
      name: i === 1 ? 'Conductor' : 'Administrador',
    })) }),
    db.userRole.createMany({ data: [
      { companyId: companyA, userId: admin, roleId: roleIds[0] },
      { companyId: companyA, userId: driver, roleId: roleIds[1] },
      { companyId: companyB, userId: foreignAdmin, roleId: roleIds[2] },
    ] }),
    db.unitOfMeasure.createMany({ data: [
      { id: unitL, companyId: companyA, code: 'L', name: 'Litro' },
      { id: unitM3, companyId: companyA, code: 'M3', name: 'Metro cúbico' },
    ] }),
    db.fuelType.createMany({ data: [
      { id: gasolina, companyId: companyA, name: 'Gasolina', unitId: unitL },
      { id: gnv, companyId: companyA, name: 'GNV', unitId: unitM3 },
      { id: diesel, companyId: companyA, name: 'Diésel', unitId: unitL },
    ] }),
    db.vehicleType.createMany({ data: [
      { id: vehicleTypeA, companyId: companyA, name: 'Camioneta' },
      { id: vehicleTypeB, companyId: companyB, name: 'Camión' },
    ] }),
    db.vehicle.createMany({ data: [
      { id: dualVehicle, companyId: companyA, vehicleTypeId: vehicleTypeA, code: 'DUAL-1', plate: '1111DUA', brand: 'Toyota', model: 'Hilux' },
      { id: singleVehicle, companyId: companyA, vehicleTypeId: vehicleTypeA, code: 'MONO-1', plate: '2222MON', brand: 'Nissan', model: 'Frontier' },
      { id: foreignVehicle, companyId: companyB, vehicleTypeId: vehicleTypeB, code: 'EXT-1', plate: '9999EXT', brand: 'Volvo', model: 'FH' },
    ] }),
    db.vehicleFuelType.createMany({ data: [
      { companyId: companyA, vehicleId: dualVehicle, fuelTypeId: gasolina },
      { companyId: companyA, vehicleId: dualVehicle, fuelTypeId: gnv },
      { companyId: companyA, vehicleId: singleVehicle, fuelTypeId: gasolina },
    ] }),
    db.vehicleUser.create({ data: { companyId: companyA, vehicleId: dualVehicle, userId: driver } }),
    db.financialCategory.createMany({ data: [
      { id: fuelCategory, companyId: companyA, name: 'Combustible', type: 'EXPENSE', kind: 'FUEL' },
      { id: generalCategory, companyId: companyA, name: 'Administración', type: 'EXPENSE', kind: 'GENERAL' },
      { id: partCategory, companyId: companyA, name: 'Repuestos', type: 'EXPENSE', kind: 'PART' },
    ] }),
    db.paymentMethod.create({ data: { id: paymentMethod, companyId: companyA, name: 'Efectivo' } }),
  ]);

  const neededPerms = ['movements.read_all', 'movements.read_own', 'movements.create', 'movements.manage', 'vehicles.read_all', 'vehicles.read_assigned'];
  const permissions = await db.permission.findMany({ where: { code: { in: neededPerms } } });
  await db.rolePermission.createMany({ data: [
    ...permissions.filter(({ code }) => !code.endsWith('_own') && !code.endsWith('_assigned')).map(({ id }) => ({ roleId: roleIds[0], permissionId: id })),
    ...permissions.filter(({ code }) => ['movements.read_own', 'movements.create', 'vehicles.read_assigned'].includes(code)).map(({ id }) => ({ roleId: roleIds[1], permissionId: id })),
    ...permissions.filter(({ code }) => !code.endsWith('_own') && !code.endsWith('_assigned')).map(({ id }) => ({ roleId: roleIds[2], permissionId: id })),
  ] });

  const auth = createAuthService(db);
  const catalogs = createCatalogService(db);
  const vehicles = createVehicleService(db);
  const movements = createMovementService(db);
  const sync = createSyncService(db, catalogs, vehicles, {
    CREATE_MOVEMENT: (tx, actor, operation, requestId) => movements.createFromSync(tx, actor, operation, requestId),
  }, 'fuel-test-secret-with-at-least-32-bytes-ok', movements);
  const origin = 'https://admin.example.invalid';
  server = createApp(undefined, {
    service: auth, catalogs, vehicles, movements, sync, origins: new Set([origin]),
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  const call = async (path, { access, method, data } = {}) => {
    const response = await fetch(base + path, {
      method: method ?? (data ? 'POST' : 'GET'),
      headers: {
        ...(data ? { 'content-type': 'application/json' } : {}),
        origin,
        'x-csrf-protection': '1',
        ...(access ? { authorization: `Bearer ${access}` } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(7000),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };
  const login = async (email) => (await call('/auth/login', { data: { email, password, client: 'mobile' } })).body.accessToken;
  const [adminAccess, driverAccess, foreignAccess] = await Promise.all(emails.map(login));

  const fuelPayload = (overrides = {}) => ({
    id: randomUUID(),
    type: 'EXPENSE',
    vehicleId: dualVehicle,
    categoryId: fuelCategory,
    paymentMethodId: paymentMethod,
    amount: '93.97', // 25.1250 * 3.7400 = 93.9675 -> half-up 93.97
    operationDate: '2026-12-07',
    occurredAt: '2026-12-07T08:00:00-04:00',
    fuel: {
      fuelTypeId: gasolina,
      quantity: '25.1250',
      unitPrice: '3.7400',
      odometerKm: 15000,
      fullTank: true,
      station: 'Surtidor Norte',
    },
    ...overrides,
  });

  // 1. Exact decimal half-up + concurrent idempotent create
  const gasFill = fuelPayload();
  const concurrent = await Promise.all([
    call('/movements', { access: adminAccess, data: gasFill }),
    call('/movements', { access: adminAccess, data: gasFill }),
  ]);
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [200, 201]);
  assert.equal(concurrent[0].body.amount, '93.97');
  assert.equal(concurrent[0].body.fuel.quantity, '25.1250');
  assert.equal(concurrent[0].body.fuel.unitPrice, '3.7400');
  assert.equal(concurrent[0].body.fuel.fuelType.unit.code, 'L');
  assert.equal(await db.financialMovement.count({ where: { companyId: companyA, id: gasFill.id } }), 1);
  assert.equal(await db.fuelRecord.count({ where: { companyId: companyA, movementId: gasFill.id } }), 1);
  assert.equal(await db.vehicleOdometerLog.count({ where: { companyId: companyA, sourceMovementId: gasFill.id, voidedAt: null } }), 1);

  // Conflict on same UUID with different fuel payload
  assert.equal((await call('/movements', {
    access: adminAccess,
    data: { ...gasFill, amount: '37.40', fuel: { ...gasFill.fuel, quantity: '10.0000' } },
  })).status, 409);

  // Validation rejections: wrong amount, unadmitted fuel, missing fuel detail, fuel on general category, PART category
  assert.equal((await call('/movements', { access: adminAccess, data: fuelPayload({ amount: '93.96' }) })).status, 400);
  assert.equal((await call('/movements', {
    access: adminAccess,
    data: fuelPayload({ fuel: { ...gasFill.fuel, fuelTypeId: diesel } }),
  })).status, 422);
  assert.equal((await call('/movements', {
    access: adminAccess,
    data: { id: randomUUID(), type: 'EXPENSE', vehicleId: dualVehicle, categoryId: fuelCategory, paymentMethodId: paymentMethod, amount: '50.00', operationDate: '2026-12-07' },
  })).status, 422);
  assert.equal((await call('/movements', {
    access: adminAccess,
    data: fuelPayload({ categoryId: generalCategory }),
  })).status, 422);
  assert.equal((await call('/movements', {
    access: adminAccess,
    data: { id: randomUUID(), type: 'EXPENSE', vehicleId: dualVehicle, categoryId: partCategory, paymentMethodId: paymentMethod, amount: '50.00', operationDate: '2026-12-07' },
  })).status, 422);

  // 2. GNV fill-up on SAME dual-fuel vehicle + chronological odometer check
  assert.equal((await call('/movements', {
    access: adminAccess,
    data: fuelPayload({
      amount: '30.71',
      operationDate: '2026-12-08',
      occurredAt: '2026-12-08T09:00:00-04:00',
      fuel: { fuelTypeId: gnv, quantity: '18.5000', unitPrice: '1.6600', odometerKm: 14999, fullTank: false },
    }),
  })).status, 422);

  const gnvFill = await call('/movements', {
    access: adminAccess,
    data: fuelPayload({
      amount: '30.71',
      operationDate: '2026-12-08',
      occurredAt: '2026-12-08T09:00:00-04:00',
      fuel: { fuelTypeId: gnv, quantity: '18.5000', unitPrice: '1.6600', odometerKm: 15250, fullTank: false, station: 'GNV Central' },
    }),
  });
  assert.equal(gnvFill.status, 201, JSON.stringify(gnvFill.body));
  assert.equal(gnvFill.body.fuel.fuelType.unit.code, 'M3');

  // Dual-fuel projection: distanceKm=250 on GNV fill, dualFuel=true, costPerKm=null (no misattribution!)
  const dualProjection = await call(`/fuel-records?vehicleId=${dualVehicle}`, { access: adminAccess });
  assert.equal(dualProjection.status, 200);
  const gnvRow = dualProjection.body.data.find((row) => row.id === gnvFill.body.id);
  assert.equal(gnvRow.distanceKm, 250);
  assert.equal(gnvRow.dualFuel, true);
  assert.equal(gnvRow.costPerKm, null);

  // 3. Single-fuel vehicle: cost/km ONLY with valid positive distance, no division by zero
  const mono1 = await call('/movements', {
    access: adminAccess,
    data: fuelPayload({
      vehicleId: singleVehicle,
      amount: '50.00',
      operationDate: '2026-12-07',
      occurredAt: '2026-12-07T08:00:00-04:00',
      fuel: { fuelTypeId: gasolina, quantity: '10.0000', unitPrice: '5.0000', odometerKm: 10000, fullTank: true },
    }),
  });
  assert.equal(mono1.status, 201);
  const mono2 = await call('/movements', {
    access: adminAccess,
    data: fuelPayload({
      vehicleId: singleVehicle,
      amount: '100.00',
      operationDate: '2026-12-08',
      occurredAt: '2026-12-08T08:00:00-04:00',
      fuel: { fuelTypeId: gasolina, quantity: '20.0000', unitPrice: '5.0000', odometerKm: 10200, fullTank: true },
    }),
  });
  assert.equal(mono2.status, 201);
  const monoSameKm = await call('/movements', {
    access: adminAccess,
    data: fuelPayload({
      vehicleId: singleVehicle,
      amount: '20.00',
      operationDate: '2026-12-08',
      occurredAt: '2026-12-08T10:00:00-04:00',
      fuel: { fuelTypeId: gasolina, quantity: '4.0000', unitPrice: '5.0000', odometerKm: 10200, fullTank: false },
    }),
  });
  assert.equal(monoSameKm.status, 201);

  const monoProjection = await call(`/fuel-records?vehicleId=${singleVehicle}`, { access: adminAccess });
  assert.equal(monoProjection.status, 200);
  const row1 = monoProjection.body.data.find((r) => r.id === mono1.body.id);
  const row2 = monoProjection.body.data.find((r) => r.id === mono2.body.id);
  const rowSame = monoProjection.body.data.find((r) => r.id === monoSameKm.body.id);
  assert.equal(row1.distanceKm, null);
  assert.equal(row1.costPerKm, null);
  assert.equal(row2.dualFuel, false);
  assert.equal(row2.distanceKm, 200);
  assert.equal(row2.costPerKm, '0.5000');
  assert.equal(rowSame.distanceKm, null);
  assert.equal(rowSame.costPerKm, null);

  // 4. Versioned correction updates fuel record and replaces active odometer log via history
  const patched = await call(`/movements/${monoSameKm.body.id}`, {
    access: adminAccess,
    method: 'PATCH',
    data: {
      amount: '25.00',
      fuel: { fuelTypeId: gasolina, quantity: '5.0000', unitPrice: '5.0000', odometerKm: 10250, fullTank: true, station: 'Estación Corregida' },
      expectedVersion: 1,
      reason: 'Corrección de kilometraje y litros',
    },
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(patched.body.version, 2);
  assert.equal(patched.body.fuel.odometerKm, 10250);
  assert.equal((await call(`/vehicles/${singleVehicle}`, { access: adminAccess })).body.latestOdometer.km, 10250);
  assert.equal(await db.vehicleOdometerLog.count({ where: { companyId: companyA, sourceMovementId: monoSameKm.body.id, voidedAt: null } }), 1);
  assert.equal(await db.vehicleOdometerLog.count({ where: { companyId: companyA, sourceMovementId: monoSameKm.body.id, voidedAt: { not: null } } }), 1);

  // 5. Voiding movement reverts linked odometer reading & excludes from active fuel projection
  const voided = await call(`/movements/${monoSameKm.body.id}/void`, {
    access: adminAccess,
    data: { expectedVersion: 2, reason: 'Carga anulada por error' },
  });
  assert.equal(voided.status, 200);
  assert.equal((await call(`/vehicles/${singleVehicle}`, { access: adminAccess })).body.latestOdometer.km, 10200);
  assert.equal(await db.vehicleOdometerLog.count({ where: { companyId: companyA, sourceMovementId: monoSameKm.body.id, voidedAt: null } }), 0);
  const afterVoidProjection = await call(`/fuel-records?vehicleId=${singleVehicle}`, { access: adminAccess });
  assert.equal(afterVoidProjection.body.data.some((r) => r.id === monoSameKm.body.id), false);

  // 6. Offline sync push with fuel + idempotent replay + tenant/role isolation
  const syncFuelId = randomUUID();
  const syncOp = {
    operationId: randomUUID(),
    entityId: syncFuelId,
    action: 'CREATE_MOVEMENT',
    payload: {
      type: 'EXPENSE',
      vehicleId: dualVehicle,
      categoryId: fuelCategory,
      paymentMethodId: paymentMethod,
      amount: '16.60',
      operationDate: '2026-12-09',
      occurredAt: '2026-12-09T10:00:00-04:00',
      fuel: { fuelTypeId: gnv, quantity: '10.0000', unitPrice: '1.6600', odometerKm: 15400, fullTank: true, station: 'GNV Ruta' },
    },
  };
  const push = () => call('/sync/push', { access: driverAccess, data: { operations: [syncOp] } });
  const pushes = await Promise.all([push(), push()]);
  assert.deepEqual(pushes.map(({ body }) => body.results[0].status).sort(), ['APPLIED', 'REPLAYED']);
  assert.equal(await db.fuelRecord.count({ where: { companyId: companyA, movementId: syncFuelId } }), 1);
  assert.equal((await call(`/vehicles/${dualVehicle}`, { access: adminAccess })).body.latestOdometer.km, 15400);

  // Driver only sees own fuel record on assigned vehicle; foreign tenant sees zero
  const driverFuel = await call('/fuel-records', { access: driverAccess });
  assert.equal(driverFuel.status, 200);
  assert.deepEqual(driverFuel.body.data.map(({ id }) => id), [syncFuelId]);
  const foreignFuel = await call('/fuel-records', { access: foreignAccess });
  assert.equal(foreignFuel.status, 200);
  assert.equal(foreignFuel.body.data.length, 0);
});
