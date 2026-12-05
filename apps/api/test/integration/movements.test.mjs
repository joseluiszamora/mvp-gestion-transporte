import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { createDatabase } from '../../src/infrastructure/database.ts';
import { isLocalDatabase } from '../../src/infrastructure/local-database.ts';
import { createPrivateStorage } from '../../src/modules/files/private-storage.ts';
import { createAuthService } from '../../src/modules/auth/auth-service.ts';
import { hashPassword } from '../../src/modules/auth/credentials.ts';
import { createCatalogService } from '../../src/modules/catalogs/catalog-service.ts';
import { createMovementService } from '../../src/modules/movements/movement-service.ts';
import { createMovementAttachments } from '../../src/modules/movements/movement-attachments.ts';
import { createSyncService } from '../../src/modules/sync/sync-service.ts';
import { createVehicleService } from '../../src/modules/vehicles/vehicle-service.ts';

test('movimientos exactos, idempotencia, reglas de ingreso, versiones, anulación y alcance', { timeout: 45_000 }, async (t) => {
  const databaseUrl = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(databaseUrl && isLocalDatabase(databaseUrl, 'transporte_test'));
  const db = createDatabase(databaseUrl);
  const filesRoot = await mkdtemp(join(tmpdir(), 'transporte-movimientos-'));
  t.after(() => rm(filesRoot, { recursive: true, force: true }));
  const [companyA, companyB] = [randomUUID(), randomUUID()];
  const [admin, driver, foreignAdmin] = [randomUUID(), randomUUID(), randomUUID()];
  const users = [admin, driver, foreignAdmin];
  const emails = users.map((id) => `${id}@example.invalid`);
  const roleIds = [randomUUID(), randomUUID(), randomUUID()];
  const [vehicleTypeA, vehicleTypeB, vehicleA, vehicleB] = Array.from({ length: 4 }, randomUUID);
  const [incomeCategory, expenseCategory, fuelCategory, foreignExpenseCategory] = Array.from({ length: 4 }, randomUUID);
  const [paymentMethod, foreignPaymentMethod] = [randomUUID(), randomUUID()];
  const password = 'Clave financiera sintética TASK-009';
  const passwordHash = await hashPassword(password);
  const companies = [companyA, companyB];
  let server;

  t.after(async () => {
    try {
      await db.$transaction([
        db.financialMovementAttachment.deleteMany({ where: { companyId: { in: companies } } }),
        db.financialMovement.deleteMany({ where: { companyId: { in: companies } } }),
        db.syncOperation.deleteMany({ where: { companyId: { in: companies } } }),
        db.auditLog.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleOdometerLog.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicleUser.deleteMany({ where: { companyId: { in: companies } } }),
        db.vehicle.deleteMany({ where: { companyId: { in: companies } } }),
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
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Empresa sintética', legalName: 'Empresa sintética' })) }),
    db.user.createMany({ data: users.map((id, i) => ({ id, name: 'Usuario sintético', emailNormalized: emails[i], passwordHash })) }),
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
      { id: vehicleTypeA, companyId: companyA, name: 'Camioneta' },
      { id: vehicleTypeB, companyId: companyB, name: 'Camión' },
    ] }),
    db.vehicle.createMany({ data: [
      { id: vehicleA, companyId: companyA, vehicleTypeId: vehicleTypeA, code: 'A-001', plate: '1234ABC', brand: 'Marca', model: 'Modelo' },
      { id: vehicleB, companyId: companyB, vehicleTypeId: vehicleTypeB, code: 'B-001', plate: '9876ZYX', brand: 'Otra', model: 'Unidad' },
    ] }),
    db.vehicleUser.create({ data: { companyId: companyA, vehicleId: vehicleA, userId: driver } }),
    db.financialCategory.createMany({ data: [
      { id: incomeCategory, companyId: companyA, name: 'Transporte', type: 'INCOME', kind: 'GENERAL' },
      { id: expenseCategory, companyId: companyA, name: 'Administración', type: 'EXPENSE', kind: 'GENERAL' },
      { id: fuelCategory, companyId: companyA, name: 'Combustible', type: 'EXPENSE', kind: 'FUEL' },
      { id: foreignExpenseCategory, companyId: companyB, name: 'Administración', type: 'EXPENSE', kind: 'GENERAL' },
    ] }),
    db.paymentMethod.createMany({ data: [
      { id: paymentMethod, companyId: companyA, name: 'Efectivo' },
      { id: foreignPaymentMethod, companyId: companyB, name: 'Efectivo' },
    ] }),
  ]);

  const financePermissions = ['movements.read_all', 'movements.read_own', 'movements.create', 'movements.manage'];
  const permissions = await db.permission.findMany({ where: { code: { in: financePermissions } } });
  assert.deepEqual(new Set(permissions.map(({ code }) => code)), new Set(financePermissions));
  await db.rolePermission.createMany({ data: [
    ...permissions.filter(({ code }) => code !== 'movements.read_own').map(({ id }) => ({ roleId: roleIds[0], permissionId: id })),
    ...permissions.filter(({ code }) => code === 'movements.read_own' || code === 'movements.create')
      .map(({ id }) => ({ roleId: roleIds[1], permissionId: id })),
    ...permissions.filter(({ code }) => code !== 'movements.read_own').map(({ id }) => ({ roleId: roleIds[2], permissionId: id })),
  ] });

  const auth = createAuthService(db);
  const catalogs = createCatalogService(db);
  const vehicles = createVehicleService(db);
  const movements = createMovementService(db);
  const sync = createSyncService(db, catalogs, vehicles, {
    CREATE_MOVEMENT: (tx, actor, operation, requestId) => movements.createFromSync(tx, actor, operation, requestId),
  }, 'movement-test-secret-with-at-least-32-bytes');
  const origin = 'https://admin.example.invalid';
  server = createApp(undefined, {
    service: auth,
    catalogs,
    vehicles,
    movements,
    movementAttachments: createMovementAttachments(db, createPrivateStorage(filesRoot)),
    sync,
    origins: new Set([origin]),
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
  const fileCall = async (path, { access, attachmentId, bytes, mime, csrf = true } = {}) => fetch(base + path, {
    method: bytes ? 'POST' : 'GET',
    headers: {
      origin,
      ...(csrf ? { 'x-csrf-protection': '1' } : {}),
      ...(access ? { authorization: `Bearer ${access}` } : {}),
      ...(attachmentId ? { 'x-attachment-id': attachmentId } : {}),
      ...(bytes ? { 'content-type': mime ?? 'application/octet-stream' } : {}),
    },
    body: bytes,
    signal: AbortSignal.timeout(7000),
  });
  const login = async (email) => {
    const result = await call('/auth/login', { data: { email, password, client: 'mobile' } });
    assert.equal(result.status, 200);
    return result.body.accessToken;
  };
  const [adminAccess, driverAccess, foreignAccess] = await Promise.all(emails.map(login));

  const expense = (overrides = {}) => ({
    id: randomUUID(),
    type: 'EXPENSE',
    vehicleId: null,
    categoryId: expenseCategory,
    paymentMethodId: paymentMethod,
    amount: '25.00',
    operationDate: '2026-12-05',
    ...overrides,
  });
  const income = (mode, operationDate, overrides = {}) => ({
    id: randomUUID(),
    type: 'INCOME',
    incomeMode: mode,
    vehicleId: vehicleA,
    categoryId: incomeCategory,
    paymentMethodId: paymentMethod,
    amount: '100.00',
    operationDate,
    ...overrides,
  });
  const create = (access, data) => call('/movements', { access, data });

  const exact = expense({ amount: '123456789.35' });
  const duplicate = await Promise.all([create(adminAccess, exact), create(adminAccess, exact)]);
  assert.deepEqual(duplicate.map(({ status }) => status).sort(), [200, 201]);
  assert.equal(duplicate[0].body.amount, '123456789.35');
  assert.equal(duplicate[1].body.amount, '123456789.35');
  assert.equal(await db.financialMovement.count({ where: { companyId: companyA, id: exact.id } }), 1);
  assert.equal(await db.auditLog.count({ where: { companyId: companyA, entityId: exact.id, action: 'MOVEMENT_CREATED' } }), 1);
  assert.equal((await create(adminAccess, { ...exact, amount: '123456789.36' })).status, 409);
  assert.equal((await create(adminAccess, expense({ amount: 25.1 }))).status, 400);
  assert.equal((await create(adminAccess, expense({ amount: '25.001' }))).status, 400);
  assert.equal((await create(adminAccess, { ...expense(), companyId: companyB })).status, 400);
  assert.equal((await create(adminAccess, expense({ categoryId: fuelCategory }))).status, 422);

  const driverMovement = await create(driverAccess, expense({ vehicleId: vehicleA }));
  assert.equal(driverMovement.status, 201, JSON.stringify(driverMovement.body));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XKq8AAAAASUVORK5CYII=', 'base64');
  const attachmentId = randomUUID();
  const attachmentPath = `/movements/${exact.id}/attachments`;
  const preflight = await fetch(base + attachmentPath, {
    method: 'OPTIONS',
    headers: {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type,x-csrf-protection,x-attachment-id',
    },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /X-Attachment-Id/i);
  assert.equal((await fileCall(attachmentPath, { access: adminAccess, attachmentId: randomUUID(), bytes: Buffer.from('texto') })).status, 415);
  assert.equal((await fileCall(attachmentPath, { access: adminAccess, attachmentId: randomUUID(), bytes: png, mime: 'application/pdf' })).status, 415);
  assert.equal((await fileCall(attachmentPath, {
    access: adminAccess, attachmentId: randomUUID(), bytes: Buffer.alloc(10 * 1024 * 1024 + 1), mime: 'application/octet-stream',
  })).status, 413);
  assert.equal((await fileCall(attachmentPath, { access: adminAccess, bytes: png, attachmentId, csrf: false })).status, 403);
  const managerUploads = await Promise.all([
    fileCall(attachmentPath, { access: adminAccess, attachmentId, bytes: png, mime: 'image/png' }),
    fileCall(attachmentPath, { access: adminAccess, attachmentId, bytes: png, mime: 'image/png' }),
  ]);
  assert.deepEqual(managerUploads.map(({ status }) => status).sort(), [200, 201]);
  const savedAttachment = await managerUploads[0].json();
  assert.deepEqual(await managerUploads[1].json(), savedAttachment);
  assert.equal((await call(`/movements/${exact.id}`, { access: adminAccess })).body.attachments.length, 1);
  assert.equal((await fileCall(attachmentPath, {
    access: driverAccess, attachmentId: randomUUID(), bytes: png, mime: 'image/png',
  })).status, 404);
  assert.equal((await fileCall(`/attachments/${savedAttachment.id}/content`, { access: driverAccess })).status, 404);
  assert.equal((await fileCall(`/attachments/${savedAttachment.id}/content`, { access: foreignAccess })).status, 404);
  assert.equal((await fileCall(`/attachments/${savedAttachment.id}/content`)).status, 401);
  const download = await fileCall(`/attachments/${savedAttachment.id}/content`, { access: adminAccess });
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'image/png');
  assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
  assert.equal((await fileCall(attachmentPath, {
    access: adminAccess, attachmentId, bytes: Buffer.from('%PDF-1.7\n%%EOF\n'), mime: 'application/pdf',
  })).status, 409);

  const driverAttachmentId = randomUUID();
  const driverAttachment = await fileCall(`/movements/${driverMovement.body.id}/attachments`, {
    access: driverAccess, attachmentId: driverAttachmentId, bytes: png, mime: 'image/png',
  });
  assert.equal(driverAttachment.status, 201);
  assert.equal((await fileCall(`/attachments/${driverAttachmentId}/content`, { access: driverAccess })).status, 200);
  assert.equal((await db.auditLog.count({ where: { companyId: companyA, action: 'MOVEMENT_ATTACHMENT_CREATED' } })), 2);
  assert.equal((await create(driverAccess, expense())).status, 422);
  assert.equal((await create(driverAccess, expense({ vehicleId: vehicleB }))).status, 404);
  const ownList = await call('/movements', { access: driverAccess });
  assert.equal(ownList.status, 200);
  assert.deepEqual(ownList.body.data.map(({ id }) => id), [driverMovement.body.id]);

  const foreign = await create(foreignAccess, expense({ categoryId: foreignExpenseCategory, paymentMethodId: foreignPaymentMethod }));
  assert.equal(foreign.status, 201);
  assert.equal((await call(`/movements/${foreign.body.id}`, { access: adminAccess })).status, 404);
  assert.equal((await call(`/movements/${exact.id}`, { access: driverAccess })).status, 404);

  const correctable = await create(adminAccess, expense({ amount: '50.00' }));
  assert.equal(correctable.status, 201);
  const update = await call(`/movements/${correctable.body.id}`, {
    access: adminAccess,
    method: 'PATCH',
    data: { amount: '60.10', expectedVersion: 1, reason: 'Corrección de recibo' },
  });
  assert.equal(update.status, 200, JSON.stringify(update.body));
  assert.equal(update.body.amount, '60.10');
  assert.equal(update.body.version, 2);
  const stale = await call(`/movements/${correctable.body.id}`, {
    access: adminAccess,
    method: 'PATCH',
    data: { amount: '61.00', expectedVersion: 1, reason: 'Versión anterior' },
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.details.currentVersion, 2);

  const voided = await call(`/movements/${correctable.body.id}/void`, {
    access: adminAccess,
    data: { expectedVersion: 2, reason: 'Registro duplicado' },
  });
  assert.equal(voided.status, 200);
  assert.equal(voided.body.status, 'VOIDED');
  assert.equal(voided.body.version, 3);
  assert.equal((await call('/movements', { access: adminAccess })).body.data.some(({ id }) => id === correctable.body.id), false);
  assert.equal((await call('/movements?status=VOIDED', { access: adminAccess })).body.data.some(({ id }) => id === correctable.body.id), true);
  const movementAudits = await db.auditLog.findMany({
    where: { companyId: companyA, entityId: correctable.body.id },
    orderBy: { createdAt: 'asc' },
  });
  assert.deepEqual(new Set(movementAudits.map(({ action }) => action)), new Set(['MOVEMENT_CREATED', 'MOVEMENT_UPDATED', 'MOVEMENT_VOIDED']));
  const updateAudit = movementAudits.find(({ action }) => action === 'MOVEMENT_UPDATED');
  const voidAudit = movementAudits.find(({ action }) => action === 'MOVEMENT_VOIDED');
  assert.equal(updateAudit.reason, 'Corrección de recibo');
  assert.equal(updateAudit.beforeData.amount, '50.00');
  assert.equal(voidAudit.reason, 'Registro duplicado');

  assert.equal((await create(adminAccess, income('SERVICE', '2026-12-02'))).status, 201);
  assert.equal((await create(adminAccess, income('SERVICE', '2026-12-02'))).status, 201);
  assert.equal((await create(adminAccess, income('DAILY', '2026-12-02'))).status, 409);

  const daily = await create(adminAccess, income('DAILY', '2026-12-03'));
  assert.equal(daily.status, 201);
  assert.equal((await create(adminAccess, income('SERVICE', '2026-12-03'))).status, 409);
  assert.equal((await call(`/movements/${daily.body.id}/void`, {
    access: adminAccess,
    data: { expectedVersion: 1, reason: 'Jornada anulada' },
  })).status, 200);
  assert.equal((await create(adminAccess, income('SERVICE', '2026-12-03'))).status, 201);

  const concurrentDate = '2026-12-04';
  const incomeRace = await Promise.all([
    create(adminAccess, income('DAILY', concurrentDate)),
    create(adminAccess, income('SERVICE', concurrentDate)),
  ]);
  assert.deepEqual(incomeRace.map(({ status }) => status).sort(), [201, 409]);

  const syncMovement = expense({ id: randomUUID(), amount: '19.95', vehicleId: vehicleA });
  const operation = {
    operationId: randomUUID(),
    entityId: syncMovement.id,
    action: 'CREATE_MOVEMENT',
    payload: Object.fromEntries(Object.entries(syncMovement).filter(([key]) => key !== 'id')),
  };
  const push = () => call('/sync/push', { access: driverAccess, data: { operations: [operation] } });
  const pushes = await Promise.all([push(), push()]);
  assert.deepEqual(pushes.map(({ body }) => body.results[0].status).sort(), ['APPLIED', 'REPLAYED']);
  assert.equal(await db.financialMovement.count({ where: { companyId: companyA, id: syncMovement.id } }), 1);
  assert.equal((await push()).body.results[0].status, 'REPLAYED');
  await db.vehicleUser.updateMany({ where: { companyId: companyA, vehicleId: vehicleA, userId: driver }, data: { revokedAt: new Date() } });
  assert.equal((await call(`/movements/${driverMovement.body.id}`, { access: driverAccess })).status, 404);
  assert.equal((await fileCall(`/attachments/${driverAttachmentId}/content`, { access: driverAccess })).status, 404);
  assert.equal((await fileCall(`/attachments/${driverAttachmentId}/content`, { access: adminAccess })).status, 200);
});
