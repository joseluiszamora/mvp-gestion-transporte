import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { createDatabase } from '../../src/infrastructure/database.ts';
import { isLocalDatabase } from '../../src/infrastructure/local-database.ts';
import { createAuthService } from '../../src/modules/auth/auth-service.ts';
import { hashPassword } from '../../src/modules/auth/credentials.ts';
import { createVehicleService } from '../../src/modules/vehicles/vehicle-service.ts';

test('vehículos, credenciales de flota, asignación y kilometraje histórico', { timeout: 30_000 }, async (t) => {
  const url = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(url && isLocalDatabase(url, 'transporte_test'));
  const db = createDatabase(url);
  const companies = [randomUUID(), randomUUID()];
  const [companyA, companyB] = companies;
  const [admin, driver, foreign] = [randomUUID(), randomUUID(), randomUUID()];
  const users = [admin, driver, foreign];
  const roleIds = users.map(() => randomUUID());
  const typeA = randomUUID();
  const typeB = randomUUID();
  const unit = randomUUID();
  const fuelIds = [randomUUID(), randomUUID()];
  const documentType = randomUUID();
  const password = 'Clave sintética para vehículo 006';
  const passwordHash = await hashPassword(password);
  const scope = { companyId: { in: companies } };

  t.after(async () => {
    try {
      await db.$transaction([
        db.auditLog.deleteMany({ where: scope }), db.vehicleOdometerLog.deleteMany({ where: scope }),
        db.vehicleDocument.deleteMany({ where: scope }), db.vehicleFuelType.deleteMany({ where: scope }),
        db.vehicleUser.deleteMany({ where: scope }), db.vehicle.deleteMany({ where: scope }),
        db.fuelType.deleteMany({ where: scope }), db.unitOfMeasure.deleteMany({ where: scope }),
        db.documentType.deleteMany({ where: scope }), db.vehicleType.deleteMany({ where: scope }),
        db.session.deleteMany({ where: scope }), db.userRole.deleteMany({ where: scope }),
        db.rolePermission.deleteMany({ where: { roleId: { in: roleIds } } }), db.role.deleteMany({ where: scope }),
        db.companyUser.deleteMany({ where: scope }), db.user.deleteMany({ where: { id: { in: users } } }),
        db.company.deleteMany({ where: { id: { in: companies } } }),
      ]);
    } finally { await db.$disconnect(); }
  });

  const roleCodes = ['ADMIN', 'CONDUCTOR', 'ADMIN'];
  const userCompanies = [companyA, companyA, companyB];
  await db.$transaction([
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Flota de prueba', legalName: 'Flota de prueba' })) }),
    db.user.createMany({ data: users.map((id) => ({ id, name: 'Usuario sintético', emailNormalized: `${id}@example.invalid`, passwordHash })) }),
    db.companyUser.createMany({ data: users.map((userId, i) => ({ userId, companyId: userCompanies[i] })) }),
    db.role.createMany({ data: roleIds.map((id, i) => ({ id, companyId: userCompanies[i], code: roleCodes[i], name: roleCodes[i] })) }),
    db.userRole.createMany({ data: users.map((userId, i) => ({ userId, companyId: userCompanies[i], roleId: roleIds[i] })) }),
    db.vehicleType.createMany({ data: [{ id: typeA, companyId: companyA, name: 'Minibús' }, { id: typeB, companyId: companyB, name: 'Bus' }] }),
    db.unitOfMeasure.create({ data: { id: unit, companyId: companyA, name: 'Litro', code: 'L' } }),
    db.fuelType.createMany({ data: fuelIds.map((id, i) => ({ id, companyId: companyA, unitId: unit, name: ['Gasolina', 'GNV'][i] })) }),
    db.documentType.create({ data: { id: documentType, companyId: companyA, name: 'SOAT' } }),
  ]);
  const permissions = await db.permission.findMany({ where: { code: { startsWith: 'vehicles.' } } });
  await db.rolePermission.createMany({
    data: roleIds.flatMap((roleId, i) => permissions.filter(({ code }) => (
      i === 1 ? code === 'vehicles.read_assigned' : code !== 'vehicles.read_assigned'
    )).map(({ id }) => ({ roleId, permissionId: id }))),
  });

  const origin = 'https://admin.example.invalid';
  const server = createApp(undefined, {
    service: createAuthService(db), vehicles: createVehicleService(db), origins: new Set([origin]),
  }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  });
  await once(server, 'listening');
  const urlBase = `http://127.0.0.1:${server.address().port}/api/v1`;
  const call = async (path, { access, method, data, csrf = true } = {}) => {
    const requestMethod = method ?? (data ? 'POST' : 'GET');
    const response = await fetch(urlBase + path, {
      method: requestMethod,
      signal: AbortSignal.timeout(5000),
      headers: {
        ...(access ? { authorization: `Bearer ${access}` } : {}),
        ...(data ? { 'content-type': 'application/json' } : {}),
        ...(csrf ? { origin, 'x-csrf-protection': '1' } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    }).catch((cause) => {
      throw new Error(`No respondió ${requestMethod} ${path}`, { cause });
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };
  const login = async (id) => {
    const response = await call('/auth/login', { data: { email: `${id}@example.invalid`, password, client: 'mobile' } });
    assert.equal(response.status, 200);
    return response.body.accessToken;
  };
  const [adminAccess, driverAccess, foreignAccess] = await Promise.all(users.map(login));
  const data = { vehicleTypeId: typeA, code: 'flota-01', plate: '1234-abc', brand: 'Marca', model: 'Modelo',
    purchaseAmount: '180000.50', fuelTypeIds: fuelIds };
  assert.equal((await call('/vehicles', { access: adminAccess, data: { ...data, vehicleTypeId: typeB } })).status, 422);
  assert.equal((await call('/vehicles', { access: adminAccess, data, csrf: false })).status, 403);
  assert.equal((await call('/vehicles', { access: driverAccess, data })).status, 403);
  const creation = await call('/vehicles', { access: adminAccess, data });
  assert.equal(creation.status, 201, JSON.stringify(creation.body));
  const vehicle = creation.body;
  const path = `/vehicles/${vehicle.id}`;
  assert.equal(vehicle.plate, '1234ABC');
  assert.equal(vehicle.purchaseAmount, '180000.50');
  assert.equal(vehicle.fuelTypes.length, 2);
  assert.equal((await call('/vehicles', { access: adminAccess, data: { ...data, code: 'SEGUNDO', plate: '1234 ABC' } })).status, 409);
  assert.equal((await call('/vehicles', { access: foreignAccess, data: { ...data, vehicleTypeId: typeB, fuelTypeIds: [] } })).status, 201);
  assert.equal((await call(path, { access: foreignAccess })).status, 404);
  assert.equal((await call(path, { access: driverAccess })).status, 404);
  assert.equal((await call('/vehicles', { access: driverAccess })).body.data.length, 0);
  assert.deepEqual((await call('/vehicles/assignable-users', { access: adminAccess })).body.data.map(({ id }) => id), [driver]);
  assert.equal((await call(`${path}/assignments`, { access: adminAccess, data: { userId: foreign } })).status, 422);
  const assign = () => call(`${path}/assignments`, { access: adminAccess, data: { userId: driver } });
  assert.deepEqual((await Promise.all([assign(), assign()])).map(({ status }) => status).sort(), [200, 201]);
  const assigned = await call(path, { access: driverAccess });
  assert.equal(assigned.status, 200);
  assert.equal(assigned.body.purchaseAmount, undefined);
  assert.equal((await call(`${path}/documents`, { access: driverAccess })).status, 403);
  const updated = await call(path, { access: adminAccess, method: 'PATCH', data: { status: 'MAINTENANCE', fuelTypeIds: [fuelIds[1]] } });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body.fuelTypes.map(({ id }) => id), [fuelIds[1]]);
  assert.equal((await call('/vehicles?status=MAINTENANCE&search=1234-AB', { access: adminAccess })).body.data[0].id, vehicle.id);

  const document = { id: randomUUID(), documentTypeId: documentType, number: 'SOAT-001', issuedOn: '2026-10-01', expiresOn: '2027-09-30' };
  const saveDoc = (input) => call(`${path}/documents`, { access: adminAccess, data: input });
  assert.equal((await saveDoc({ ...document, expiresOn: '2026-09-30' })).status, 400);
  assert.equal((await saveDoc({ ...document, issuedOn: '2026-02-30' })).status, 400);
  assert.equal((await saveDoc(document)).status, 201);
  assert.equal((await saveDoc(document)).status, 200);
  assert.equal((await saveDoc({ ...document, number: 'SOAT-002' })).status, 409);

  const start = { id: randomUUID(), km: 1000, occurredAt: '2026-10-01T07:00:00-04:00' };
  const end = { id: randomUUID(), km: 1200, occurredAt: '2026-10-10T07:00:00-04:00' };
  const middle = { id: randomUUID(), km: 1100, occurredAt: '2026-10-05T07:00:00-04:00' };
  const save = (input) => call(`${path}/odometer`, { access: adminAccess, data: input });
  assert.equal((await save(start)).status, 201);
  assert.equal((await save(end)).status, 201);
  assert.equal((await save({ ...middle, km: 1300 })).status, 422);
  assert.equal((await save({ ...middle, km: 900 })).status, 422);
  assert.equal((await save(middle)).status, 201);
  assert.equal((await save(middle)).status, 200);
  assert.equal((await save({ ...middle, km: 1101 })).status, 409);
  assert.equal((await save({ ...middle, id: randomUUID() })).status, 409);
  const page = await call(`${path}/odometer?limit=1`, { access: driverAccess });
  assert.equal(page.body.data[0].km, 1200);
  const next = await call(`${path}/odometer?limit=1&cursor=${page.body.nextCursor}`, { access: driverAccess });
  assert.equal(next.body.data[0].km, 1100);
  const revoke = () => call(`${path}/assignments/${driver}`, { access: adminAccess, method: 'DELETE' });
  assert.equal((await revoke()).status, 204);
  assert.equal((await revoke()).status, 204);
  assert.equal((await call(`${path}/odometer`, { access: driverAccess })).status, 404);
  assert.equal(await db.auditLog.count({ where: { companyId: companyA, action: 'VEHICLE_ASSIGNMENT_REVOKED' } }), 1);
  assert.equal(await db.vehicleOdometerLog.count({ where: { companyId: companyA, vehicleId: vehicle.id } }), 3);
});
