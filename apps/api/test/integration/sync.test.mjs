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
import { createMovement, patchMovement } from '../../src/modules/movements/movement-input.ts';
import { createSyncService } from '../../src/modules/sync/sync-service.ts';
import { createVehicleService } from '../../src/modules/vehicles/vehicle-service.ts';

test('sincronización registra dispositivos, limita snapshots, pagina cambios y repite operaciones sin duplicar', { timeout: 45_000 }, async (t) => {
  const databaseUrl = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(databaseUrl && isLocalDatabase(databaseUrl, 'transporte_test'));
  const db = createDatabase(databaseUrl);
  const companies = [randomUUID(), randomUUID()];
  const [companyA, companyB] = companies;
  const users = [randomUUID(), randomUUID(), randomUUID()];
  const driverA = users[1];
  const roleIds = users.map(() => randomUUID());
  const [vehicleTypeA, vehicleTypeB, paymentMethodId, supplierId, incomeCategoryId] = Array.from({ length: 5 }, randomUUID);
  const password = 'Clave sintética para sincronización TASK-008';
  const passwordHash = await hashPassword(password);
  let server;

  t.after(async () => {
    try {
      await db.$transaction([
        db.syncOperation.deleteMany({ where: { companyId: { in: companies } } }),
        db.device.deleteMany({ where: { companyId: { in: companies } } }),
        db.auditLog.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleOdometerLog.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleDocument.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleFuelType.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleUser.deleteMany({ where: { companyId: { in: companies } } }),
        db.financialMovement.deleteMany({ where: { companyId: { in: companies } } }),
        db.financialCategory.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicle.deleteMany({ where: { companyId: { in: companies } } }),
        db.paymentMethod.deleteMany({ where: { companyId: { in: companies } } }),
        db.supplier.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleType.deleteMany({ where: { companyId: { in: companies } } }),
        db.syncChange.deleteMany({ where: { companyId: { in: companies } } }),
        db.session.deleteMany({ where: { companyId: { in: companies } } }),
        db.userRole.deleteMany({ where: { companyId: { in: companies } } }),
        db.rolePermission.deleteMany({ where: { roleId: { in: roleIds } } }),
        db.role.deleteMany({ where: { companyId: { in: companies } } }),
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
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Empresa sintética', legalName: 'Empresa sintética' })) }),
    db.user.createMany({ data: users.map((id) => ({ id, name: 'Usuario sintético', emailNormalized: `${id}@example.invalid`, passwordHash })) }),
    db.companyUser.createMany({ data: users.map((userId, i) => ({
      userId, companyId: i === 2 ? companyB : companyA,
    })) }),
    db.role.createMany({ data: roleIds.map((id, i) => ({
      id, companyId: i === 2 ? companyB : companyA,
      code: i === 1 ? 'CONDUCTOR' : 'ADMIN', name: i === 1 ? 'Conductor' : 'Administrador',
    })) }),
    db.userRole.createMany({ data: users.map((userId, i) => ({
      userId, companyId: i === 2 ? companyB : companyA, roleId: roleIds[i],
    })) }),
    db.vehicleType.createMany({ data: [
      { id: vehicleTypeA, companyId: companyA, name: 'Camioneta' },
      { id: vehicleTypeB, companyId: companyB, name: 'Camión' },
    ] }),
    db.paymentMethod.create({ data: { id: paymentMethodId, companyId: companyA, name: 'Efectivo' } }),
    db.supplier.create({ data: { id: supplierId, companyId: companyA, name: 'Proveedor privado', contact: 'dato reservado' } }),
    db.financialCategory.create({ data: { id: incomeCategoryId, companyId: companyA, name: 'Transporte', type: 'INCOME', kind: 'GENERAL' } }),
  ]);

  const permissionCodes = [
    'vehicles.read_all', 'vehicles.read_assigned', 'vehicles.manage', 'catalogs.manage',
    'movements.read_all', 'movements.read_own', 'movements.create', 'movements.manage',
  ];
  const permissions = await db.permission.findMany({ where: { code: { in: permissionCodes } } });
  assert.deepEqual(new Set(permissions.map(({ code }) => code)), new Set(permissionCodes));
  const rolePermissionRows = [
    ...permissions.filter(({ code }) => !['vehicles.read_assigned', 'movements.read_own'].includes(code)).map(({ id }) => ({ roleId: roleIds[0], permissionId: id })),
    ...permissions.filter(({ code }) => ['vehicles.read_assigned', 'movements.read_own', 'movements.create'].includes(code)).map(({ id }) => ({ roleId: roleIds[1], permissionId: id })),
    ...permissions.filter(({ code }) => !['vehicles.read_assigned', 'movements.read_own'].includes(code)).map(({ id }) => ({ roleId: roleIds[2], permissionId: id })),
  ];
  await db.rolePermission.createMany({ data: rolePermissionRows });

  const auth = createAuthService(db);
  const catalogs = createCatalogService(db);
  const vehicles = createVehicleService(db);
  const movements = createMovementService(db);
  let appliedCount = 0;
  const sync = createSyncService(db, catalogs, vehicles, {
    CREATE_MOVEMENT: async (_tx, _actor, operation) => {
      if (operation.payload.defer === true) return null;
      const result = await movements.createFromSync(_tx, _actor, operation, randomUUID());
      if (result.status === 'APPLIED') appliedCount += 1;
      return result;
    },
  }, 'sync-test-secret-at-least-32-bytes', movements);
  const origin = 'https://admin.example.invalid';
  server = createApp(undefined, { service: auth, catalogs, vehicles, sync, origins: new Set([origin]) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const api = `http://127.0.0.1:${server.address().port}/api/v1`;

  const call = async (path, { access, method, data } = {}) => {
    const response = await fetch(api + path, {
      method: method ?? (data ? 'POST' : 'GET'),
      headers: {
        ...(access ? { authorization: `Bearer ${access}` } : {}),
        ...(data ? { 'content-type': 'application/json' } : {}),
        origin, 'x-csrf-protection': '1',
      },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(7000),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };
  const login = async (id) => {
    const response = await call('/auth/login', { data: { email: `${id}@example.invalid`, password, client: 'mobile' } });
    assert.equal(response.status, 200);
    return response.body.accessToken;
  };
  const [adminAccess, driverAccess, foreignAccess] = await Promise.all(users.map(login));
  const [adminActor, driverActor, foreignActor] = await Promise.all(
    [adminAccess, driverAccess, foreignAccess].map((access) => auth.readSession(`Bearer ${access}`)),
  );
  assert.ok(adminActor && driverActor && foreignActor);

  const vehicleA = await vehicles.create(adminActor, {
    vehicleTypeId: vehicleTypeA, code: 'A-001', plate: '1234ABC', brand: 'Marca', model: 'Modelo', fuelTypeIds: [],
  }, randomUUID());
  await vehicles.assign(adminActor, vehicleA.id, driverA, randomUUID());
  const vehicleB = await vehicles.create(foreignActor, {
    vehicleTypeId: vehicleTypeB, code: 'B-001', plate: '9876ZYX', brand: 'Otra', model: 'Unidad', fuelTypeIds: [],
  }, randomUUID());

  const installationId = randomUUID();
  const [registeredFirst, registeredAgain] = await Promise.all([
    call('/sync/devices', { access: driverAccess, data: { installationId } }),
    call('/sync/devices', { access: driverAccess, data: { installationId } }),
  ]);
  assert.equal(registeredFirst.status, 200);
  assert.equal(registeredAgain.status, 200);
  assert.equal(registeredFirst.body.id, registeredAgain.body.id);
  assert.equal((await call('/sync/devices', { access: driverAccess, data: { installationId, companyId: companyB } })).status, 400);
  const [foreignDevice] = await Promise.all([
    call('/sync/devices', { access: foreignAccess, data: { installationId } }),
  ]);
  assert.notEqual(foreignDevice.body.id, registeredFirst.body.id);

  const driverPull = await call('/sync/pull', { access: driverAccess });
  assert.equal(driverPull.status, 200);
  assert.equal(driverPull.body.resetRequired, true);
  assert.deepEqual(driverPull.body.snapshot.vehicles.map(({ id }) => id), [vehicleA.id]);
  assert.equal(driverPull.body.snapshot.catalogs.suppliers[0].contact, undefined);
  const adminPull = await call('/sync/pull', { access: adminAccess });
  assert.deepEqual(new Set(adminPull.body.snapshot.vehicles.map(({ id }) => id)), new Set([vehicleA.id]));
  assert.deepEqual(driverPull.body.snapshot.financialMovements, []);
  assert.deepEqual(adminPull.body.snapshot.financialMovements, []);

  const movementId = randomUUID();
  await movements.create(driverActor, createMovement.parse({
    id: movementId,
    type: 'INCOME',
    incomeMode: 'SERVICE',
    vehicleId: vehicleA.id,
    categoryId: incomeCategoryId,
    paymentMethodId,
    amount: '25.00',
    operationDate: '2026-12-05',
  }), randomUUID());
  const driverMovementChanges = await call(`/sync/pull?cursor=${encodeURIComponent(driverPull.body.cursor)}`, { access: driverAccess });
  const createdMovementChange = driverMovementChanges.body.changes.find(({ entityType }) => entityType === 'financial-movements');
  assert.equal(createdMovementChange.operation, 'UPSERT');
  assert.equal(createdMovementChange.payload.id, movementId);
  assert.equal(createdMovementChange.payload.amount, '25.00');
  const companyMovementChanges = await call(`/sync/pull?cursor=${encodeURIComponent(adminPull.body.cursor)}`, { access: adminAccess });
  assert.equal(companyMovementChanges.body.changes.some(({ entityType, payload }) => entityType === 'financial-movements' && payload.id === movementId), true);

  const foreignPull = await call(`/sync/pull?cursor=${encodeURIComponent(driverPull.body.cursor)}`, { access: foreignAccess });
  assert.equal(foreignPull.body.resetRequired, true);
  assert.deepEqual(foreignPull.body.snapshot.vehicles.map(({ id }) => id), [vehicleB.id]);
  assert.equal(foreignPull.body.snapshot.vehicles.some(({ id }) => id === vehicleA.id), false);
  assert.deepEqual(foreignPull.body.snapshot.financialMovements, []);
  assert.equal((await call('/sync/pull', { access: driverAccess })).status, 200);
  assert.equal((await call('/sync/pull', {})).status, 401);

  await catalogs.update(adminActor, 'payment-methods', paymentMethodId, { name: 'QR' }, randomUUID());
  const catalogChanges = await call(`/sync/pull?cursor=${encodeURIComponent(adminPull.body.cursor)}`, { access: adminAccess });
  assert.equal(catalogChanges.body.resetRequired, false);
  assert.equal(catalogChanges.body.changes.some((change) => change.entityType === 'payment-methods' && change.payload.name === 'QR'), true);

  await movements.update(adminActor, movementId, patchMovement.parse({
    amount: '30.50', expectedVersion: 1, reason: 'Corrección de recibo',
  }), randomUUID());
  const correctedMovementChanges = await call(`/sync/pull?cursor=${encodeURIComponent(driverMovementChanges.body.cursor)}`, { access: driverAccess });
  assert.equal(correctedMovementChanges.body.changes.find(({ entityType }) => entityType === 'financial-movements')?.payload.amount, '30.50');
  await movements.void(adminActor, movementId, { expectedVersion: 2, reason: 'Registro duplicado' }, randomUUID());
  const voidedMovementChanges = await call(`/sync/pull?cursor=${encodeURIComponent(correctedMovementChanges.body.cursor)}`, { access: driverAccess });
  assert.equal(voidedMovementChanges.body.changes.find(({ entityType }) => entityType === 'financial-movements')?.payload.status, 'VOIDED');

  const revoked = await vehicles.revoke(adminActor, vehicleA.id, driverA, randomUUID());
  assert.equal(revoked, undefined);
  const revokedPull = await call(`/sync/pull?cursor=${encodeURIComponent(driverPull.body.cursor)}`, { access: driverAccess });
  assert.equal(revokedPull.body.resetRequired, true);
  assert.deepEqual(revokedPull.body.snapshot.vehicles, []);
  assert.deepEqual(revokedPull.body.snapshot.financialMovements, []);

  await db.rolePermission.deleteMany({
    where: {
      roleId: roleIds[1],
      permission: { code: 'movements.read_own' },
    },
  });
  const noFinanceReadPull = await call(
    `/sync/pull?cursor=${encodeURIComponent(revokedPull.body.cursor)}`,
    { access: driverAccess },
  );
  assert.equal(noFinanceReadPull.body.resetRequired, true);
  assert.deepEqual(noFinanceReadPull.body.snapshot.financialMovements, []);
  const syncedMovementId = randomUUID();
  const syncedOperation = {
    operationId: randomUUID(),
    entityId: syncedMovementId,
    action: 'CREATE_MOVEMENT',
    payload: {
      id: syncedMovementId,
      type: 'INCOME',
      incomeMode: 'SERVICE',
      vehicleId: vehicleA.id,
      categoryId: incomeCategoryId,
      paymentMethodId,
      amount: '45.00',
      operationDate: '2026-12-06',
    },
  };
  const sendSyncedMovement = () => call('/sync/push', {
    access: adminAccess,
    data: { operations: [syncedOperation] },
  });
  const concurrentMovementPushes = await Promise.all([
    sendSyncedMovement(),
    sendSyncedMovement(),
  ]);
  assert.deepEqual(
    concurrentMovementPushes.map(({ body }) => body.results[0].status).sort(),
    ['APPLIED', 'REPLAYED'],
  );
  assert.equal(await db.financialMovement.count({ where: { companyId: companyA, id: syncedMovementId } }), 1);
  assert.equal(await db.syncChange.count({ where: {
    companyId: companyA,
    entityType: 'financial-movements',
    entityId: syncedMovementId,
  } }), 1);
  assert.equal(await sendSyncedMovement().then(({ body }) => body.results[0].status), 'REPLAYED');
  assert.equal(appliedCount, 1);
  assert.equal(await db.syncOperation.count({ where: {
    companyId: companyA,
    userId: adminActor.userId,
    operationId: syncedOperation.operationId,
  } }), 1);
  const deniedMovementReadChanges = await call(
    `/sync/pull?cursor=${encodeURIComponent(noFinanceReadPull.body.cursor)}`,
    { access: driverAccess },
  );
  assert.equal(deniedMovementReadChanges.body.changes.some(({ entityType }) => entityType === 'financial-movements'), false);

  const operation = {
    operationId: randomUUID(),
    entityId: randomUUID(),
    action: 'CREATE_MOVEMENT',
    payload: { amount: '25.00' },
  };
  const send = () => call('/sync/push', { access: driverAccess, data: { operations: [operation] } });
  const concurrent = await Promise.all([send(), send()]);
  assert.deepEqual(concurrent.map(({ body }) => body.results[0].status).sort(), ['REJECTED', 'REPLAYED']);
  assert.equal(appliedCount, 1);
  assert.equal(await db.syncOperation.count({ where: { companyId: companyA, userId: driverA } }), 1);
  assert.equal((await call('/sync/push', { access: driverAccess, data: {
    operations: [{ ...operation, payload: { amount: '25.01' } }],
  } })).body.results[0].status, 'CONFLICT');
  assert.equal(appliedCount, 1);

  const tampered = driverPull.body.cursor.slice(0, -1) + (driverPull.body.cursor.endsWith('a') ? 'b' : 'a');
  assert.equal((await call(`/sync/pull?cursor=${encodeURIComponent(tampered)}`, { access: driverAccess })).body.resetRequired, true);

  const deferredOperation = { operationId: randomUUID(), entityId: randomUUID(), action: 'CREATE_MOVEMENT', payload: { defer: true } };
  const deferred = await call('/sync/push', { access: driverAccess, data: { operations: [deferredOperation] } });
  assert.equal(deferred.body.results[0].status, 'RETRY');
  assert.equal(await db.syncOperation.count({ where: { companyId: companyA, userId: driverA } }), 1);

});
