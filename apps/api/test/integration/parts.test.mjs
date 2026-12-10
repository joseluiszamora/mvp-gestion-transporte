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

test('repuestos multiítem, suma exacta half-up, proveedor, reintentos, corrección, anulación y sync offline', { timeout: 45_000 }, async (t) => {
  const databaseUrl = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(databaseUrl && isLocalDatabase(databaseUrl, 'transporte_test'));
  const db = createDatabase(databaseUrl);

  const [companyA, companyB] = [randomUUID(), randomUUID()];
  const [admin, driver, foreignAdmin] = [randomUUID(), randomUUID(), randomUUID()];
  const users = [admin, driver, foreignAdmin];
  const emails = users.map((id) => `${id}@example.invalid`);
  const roleIds = [randomUUID(), randomUUID(), randomUUID()];
  const [vehicleTypeA, vehicleTypeB, vehicleA, foreignVehicle] = Array.from({ length: 4 }, randomUUID);
  const [partCategory, generalCategory, foreignPartCategory] = [randomUUID(), randomUUID(), randomUUID()];
  const [paymentMethod, supplierA, foreignSupplier] = [randomUUID(), randomUUID(), randomUUID()];
  const password = 'Clave repuestos sintética TASK-013';
  const passwordHash = await hashPassword(password);
  const companies = [companyA, companyB];
  let server;

  t.after(async () => {
    try {
      await db.$transaction([
        db.financialMovementItem.deleteMany({ where: { companyId: { in: companies } } }),
        db.fuelRecord.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleOdometerLog.deleteMany({ where: { companyId: { in: companies } } }),
        db.financialMovementAttachment.deleteMany({ where: { companyId: { in: companies } } }),
        db.financialMovement.deleteMany({ where: { companyId: { in: companies } } }),
        db.syncOperation.deleteMany({ where: { companyId: { in: companies } } }),
        db.auditLog.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleUser.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicle.deleteMany({ where: { companyId: { in: companies } } }),
        db.supplier.deleteMany({ where: { companyId: { in: companies } } }),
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
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Empresa repuestos', legalName: 'Empresa repuestos' })) }),
    db.user.createMany({ data: users.map((id, i) => ({ id, name: 'Usuario repuestos', emailNormalized: emails[i], passwordHash })) }),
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
    db.vehicleType.createMany({ data: [
      { id: vehicleTypeA, companyId: companyA, name: 'Camión' },
      { id: vehicleTypeB, companyId: companyB, name: 'Camioneta' },
    ] }),
    db.vehicle.createMany({ data: [
      { id: vehicleA, companyId: companyA, vehicleTypeId: vehicleTypeA, code: 'REP-1', plate: '5555REP', brand: 'Volvo', model: 'FH' },
      { id: foreignVehicle, companyId: companyB, vehicleTypeId: vehicleTypeB, code: 'EXT-2', plate: '8888EXT', brand: 'Toyota', model: 'Hilux' },
    ] }),
    db.vehicleUser.create({ data: { companyId: companyA, vehicleId: vehicleA, userId: driver } }),
    db.financialCategory.createMany({ data: [
      { id: partCategory, companyId: companyA, name: 'Repuestos', type: 'EXPENSE', kind: 'PART' },
      { id: generalCategory, companyId: companyA, name: 'Varios', type: 'EXPENSE', kind: 'GENERAL' },
      { id: foreignPartCategory, companyId: companyB, name: 'Repuestos B', type: 'EXPENSE', kind: 'PART' },
    ] }),
    db.paymentMethod.create({ data: { id: paymentMethod, companyId: companyA, name: 'Transferencia' } }),
    db.supplier.createMany({ data: [
      { id: supplierA, companyId: companyA, name: 'Repuestos El Camino', contact: '70012345' },
      { id: foreignSupplier, companyId: companyB, name: 'Proveedor Ajeno', contact: '79999999' },
    ] }),
  ]);

  const permissions = await db.permission.findMany({
    where: { code: { in: ['vehicles.read_all', 'vehicles.read_assigned', 'movements.read_all', 'movements.read_own', 'movements.create', 'movements.manage'] } },
    select: { id: true, code: true },
  });
  const permId = (code) => permissions.find((p) => p.code === code).id;
  await db.rolePermission.createMany({ data: [
    ...['vehicles.read_all', 'movements.read_all', 'movements.create', 'movements.manage'].map((code) => ({ roleId: roleIds[0], permissionId: permId(code) })),
    ...['vehicles.read_assigned', 'movements.read_own', 'movements.create'].map((code) => ({ roleId: roleIds[1], permissionId: permId(code) })),
    ...['vehicles.read_all', 'movements.read_all', 'movements.create', 'movements.manage'].map((code) => ({ roleId: roleIds[2], permissionId: permId(code) })),
  ] });

  const origin = 'http://localhost:5173';
  const catalogs = createCatalogService(db);
  const vehicles = createVehicleService(db);
  const movements = createMovementService(db);
  const sync = createSyncService(db, catalogs, vehicles, {
    CREATE_MOVEMENT: (tx, actor, operation, requestId) => movements.createFromSync(tx, actor, operation, requestId),
  }, 'test-secret-for-parts-sync-cursors-32-bytes-minimum', movements);

  const app = createApp(() => db.$queryRaw`SELECT 1`, {
    service: createAuthService(db),
    catalogs,
    vehicles,
    movements,
    sync,
    origins: new Set([origin]),
  });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

  async function login(email) {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, client: 'mobile' }),
    });
    assert.equal(res.status, 200);
    return (await res.json()).accessToken;
  }

  async function api(token, path, method = 'GET', body) {
    const headers = { Authorization: `Bearer ${token}` };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers.Origin = origin;
      headers['X-CSRF-Protection'] = '1';
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  }

  const [adminToken, driverToken, foreignToken] = await Promise.all(emails.map(login));

  // 1. Validaciones: PART sin ítems, ítems en GENERAL, subtotal o suma inconsistente, instalación sin vehículo, proveedor ajeno.
  const missingItems = await api(adminToken, '/movements', 'POST', {
    id: randomUUID(),
    type: 'EXPENSE',
    vehicleId: vehicleA,
    categoryId: partCategory,
    paymentMethodId: paymentMethod,
    amount: '100.00',
    operationDate: '2026-12-09',
  });
  assert.equal(missingItems.status, 422);
  assert.equal(missingItems.body.code, 'FINANCIAL_DETAIL_REQUIRED');

  const itemsOnGeneral = await api(adminToken, '/movements', 'POST', {
    id: randomUUID(),
    type: 'EXPENSE',
    vehicleId: vehicleA,
    categoryId: generalCategory,
    paymentMethodId: paymentMethod,
    amount: '50.00',
    operationDate: '2026-12-09',
    items: [{ name: 'Filtro', quantity: '1', unitPrice: '50.00' }],
  });
  assert.equal(itemsOnGeneral.status, 422);

  // Half-up: 1.5 * 33.335 = 50.0025 -> 50.00; 2 * 10.005 = 20.01 -> total = 70.01 (not 70.00).
  const badSubtotal = await api(adminToken, '/movements', 'POST', {
    id: randomUUID(),
    type: 'EXPENSE',
    vehicleId: vehicleA,
    categoryId: partCategory,
    paymentMethodId: paymentMethod,
    amount: '70.01',
    operationDate: '2026-12-09',
    items: [
      { name: 'Filtro de aceite', quantity: '1.5000', unitPrice: '33.3350', subtotal: '50.01' },
      { name: 'Bujía', quantity: '2', unitPrice: '10.005', subtotal: '20.01' },
    ],
  });
  assert.equal(badSubtotal.status, 400);

  const badTotal = await api(adminToken, '/movements', 'POST', {
    id: randomUUID(),
    type: 'EXPENSE',
    vehicleId: vehicleA,
    categoryId: partCategory,
    paymentMethodId: paymentMethod,
    amount: '70.00',
    operationDate: '2026-12-09',
    items: [
      { name: 'Filtro de aceite', quantity: '1.5000', unitPrice: '33.3350' },
      { name: 'Bujía', quantity: '2', unitPrice: '10.005' },
    ],
  });
  assert.equal(badTotal.status, 400);

  const installWithoutVehicle = await api(adminToken, '/movements', 'POST', {
    id: randomUUID(),
    type: 'EXPENSE',
    categoryId: partCategory,
    paymentMethodId: paymentMethod,
    amount: '120.00',
    operationDate: '2026-12-09',
    items: [{ name: 'Correa', quantity: '1', unitPrice: '120.00', installedOn: '2026-12-09', installationKm: 45000 }],
  });
  assert.equal(installWithoutVehicle.status, 400);

  const crossTenantSupplier = await api(adminToken, '/movements', 'POST', {
    id: randomUUID(),
    type: 'EXPENSE',
    vehicleId: vehicleA,
    categoryId: partCategory,
    paymentMethodId: paymentMethod,
    supplierId: foreignSupplier,
    amount: '120.00',
    operationDate: '2026-12-09',
    items: [{ name: 'Correa', quantity: '1', unitPrice: '120.00' }],
  });
  assert.equal(crossTenantSupplier.status, 422);

  // 2. Alta multiítem válida -> 1 único egreso + N ítems en orden + proveedor + campos opcionales.
  const purchaseId = randomUUID();
  const purchasePayload = {
    id: purchaseId,
    type: 'EXPENSE',
    vehicleId: vehicleA,
    categoryId: partCategory,
    paymentMethodId: paymentMethod,
    supplierId: supplierA,
    amount: '70.01',
    description: 'Compra de repuestos de afinación',
    reference: 'FAC-1042',
    operationDate: '2026-12-09',
    items: [
      {
        name: 'Filtro de aceite',
        quantity: '1.5',
        unitPrice: '33.335',
        subtotal: '50.00',
        brand: 'Bosch',
        warrantyUntil: '2027-06-09',
        installedOn: '2026-12-09',
        installationKm: 82500,
      },
      {
        name: 'Bujía iridium',
        quantity: '2',
        unitPrice: '10.005',
        brand: 'NGK',
      },
    ],
  };

  const created = await api(adminToken, '/movements', 'POST', purchasePayload);
  assert.equal(created.status, 201);
  assert.equal(created.body.amount, '70.01');
  assert.equal(created.body.supplier.id, supplierA);
  assert.equal(created.body.items.length, 2);
  assert.equal(created.body.items[0].name, 'Filtro de aceite');
  assert.equal(created.body.items[0].subtotal, '50.00');
  assert.equal(created.body.items[0].brand, 'Bosch');
  assert.equal(created.body.items[0].warrantyUntil, '2027-06-09');
  assert.equal(created.body.items[0].installedOn, '2026-12-09');
  assert.equal(created.body.items[0].installationKm, 82500);
  assert.equal(created.body.items[1].name, 'Bujía iridium');
  assert.equal(created.body.items[1].subtotal, '20.01');
  assert.equal(created.body.items[1].warrantyUntil, null);

  assert.equal(await db.financialMovement.count({ where: { companyId: companyA } }), 1);
  assert.equal(await db.financialMovementItem.count({ where: { companyId: companyA, movementId: purchaseId } }), 2);

  // 3. Reintento idempotente (200) y conflicto con ítems alterados (409).
  const replayed = await api(adminToken, '/movements', 'POST', purchasePayload);
  assert.equal(replayed.status, 200);
  assert.equal(replayed.body.id, purchaseId);
  assert.equal(await db.financialMovement.count({ where: { companyId: companyA } }), 1);

  const conflicted = await api(adminToken, '/movements', 'POST', {
    ...purchasePayload,
    amount: '90.02',
    items: [
      ...purchasePayload.items,
      { name: 'Empaque', quantity: '1', unitPrice: '20.01' },
    ],
  });
  assert.equal(conflicted.status, 409);

  // Aislamiento entre empresas.
  const foreignRead = await api(foreignToken, `/movements/${purchaseId}`);
  assert.equal(foreignRead.status, 404);

  // 4. Corrección versionada (PATCH) reemplaza ítems y audita before/after.
  const updated = await api(adminToken, `/movements/${purchaseId}`, 'PATCH', {
    expectedVersion: 1,
    reason: 'Se agregó filtro de aire de la misma factura',
    amount: '105.01',
    items: [
      { name: 'Filtro de aceite', quantity: '1.5', unitPrice: '33.335', brand: 'Bosch' },
      { name: 'Bujía iridium', quantity: '2', unitPrice: '10.005', brand: 'NGK' },
      { name: 'Filtro de aire', quantity: '1', unitPrice: '35.00', brand: 'Mann' },
    ],
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.version, 2);
  assert.equal(updated.body.amount, '105.01');
  assert.equal(updated.body.items.length, 3);
  assert.equal(updated.body.items[2].name, 'Filtro de aire');
  assert.equal(updated.body.items[2].subtotal, '35.00');
  assert.equal(await db.financialMovementItem.count({ where: { companyId: companyA, movementId: purchaseId } }), 3);

  const stalePatch = await api(adminToken, `/movements/${purchaseId}`, 'PATCH', {
    expectedVersion: 1,
    reason: 'Versión obsoleta',
    description: 'No debe aplicar',
  });
  assert.equal(stalePatch.status, 409);

  const updateAudit = await db.auditLog.findFirst({
    where: { companyId: companyA, entityId: purchaseId, action: 'MOVEMENT_UPDATED' },
  });
  assert.ok(updateAudit);
  assert.equal(updateAudit.beforeData.items.length, 2);
  assert.equal(updateAudit.afterData.items.length, 3);

  // 5. Anulación conserva ítems históricos y excluye del listado activo por defecto.
  const voided = await api(adminToken, `/movements/${purchaseId}/void`, 'POST', {
    expectedVersion: 2,
    reason: 'Factura duplicada',
  });
  assert.equal(voided.status, 200);
  assert.equal(voided.body.status, 'VOIDED');
  assert.equal(voided.body.items.length, 3);
  assert.equal(await db.financialMovementItem.count({ where: { companyId: companyA, movementId: purchaseId } }), 3);

  const activeList = await api(adminToken, '/movements');
  assert.equal(activeList.status, 200);
  assert.equal(activeList.body.data.length, 0);

  // 6. Sincronización offline (conductor con vehículo asignado): APPLIED -> REPLAYED -> CONFLICT y /sync/pull con items.
  const offlineId = randomUUID();
  const opId = randomUUID();
  const offlinePayload = {
    type: 'EXPENSE',
    vehicleId: vehicleA,
    categoryId: partCategory,
    paymentMethodId: paymentMethod,
    supplierId: supplierA,
    amount: '45.50',
    operationDate: '2026-12-09',
    description: 'Repuesto en ruta',
    items: [
      { name: 'Foco H4', quantity: '2', unitPrice: '15.25', brand: 'Osram' },
      { name: 'Fusible 15A', quantity: '3', unitPrice: '5.00' },
    ],
  };

  const push1 = await api(driverToken, '/sync/push', 'POST', {
    operations: [{ operationId: opId, entityId: offlineId, action: 'CREATE_MOVEMENT', payload: offlinePayload }],
  });
  assert.equal(push1.status, 200);
  assert.equal(push1.body.results[0].status, 'APPLIED');

  const push2 = await api(driverToken, '/sync/push', 'POST', {
    operations: [{ operationId: opId, entityId: offlineId, action: 'CREATE_MOVEMENT', payload: offlinePayload }],
  });
  assert.equal(push2.status, 200);
  assert.equal(push2.body.results[0].status, 'REPLAYED');

  const pushConflict = await api(driverToken, '/sync/push', 'POST', {
    operations: [{
      operationId: opId,
      entityId: offlineId,
      action: 'CREATE_MOVEMENT',
      payload: { ...offlinePayload, amount: '50.00', items: [{ name: 'Otro', quantity: '1', unitPrice: '50.00' }] },
    }],
  });
  assert.equal(pushConflict.status, 200);
  assert.equal(pushConflict.body.results[0].status, 'CONFLICT');

  const pulled = await api(driverToken, '/sync/pull');
  assert.equal(pulled.status, 200);
  const syncedMovement = pulled.body.snapshot.financialMovements.find((m) => m.id === offlineId);
  assert.ok(syncedMovement);
  assert.equal(syncedMovement.items.length, 2);
  assert.equal(syncedMovement.items[0].name, 'Foco H4');
  assert.equal(syncedMovement.items[0].subtotal, '30.50');
  assert.equal(syncedMovement.items[1].subtotal, '15.00');
});
