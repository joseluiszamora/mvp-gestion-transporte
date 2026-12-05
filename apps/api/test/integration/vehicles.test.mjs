import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { createDatabase } from '../../src/infrastructure/database.ts';
import { isLocalDatabase } from '../../src/infrastructure/local-database.ts';
import { createPrivateStorage } from '../../src/modules/files/private-storage.ts';
import { createAuthService } from '../../src/modules/auth/auth-service.ts';
import { hashPassword } from '../../src/modules/auth/credentials.ts';
import { createVehicleFiles } from '../../src/modules/vehicles/vehicle-files.ts';
import { createVehicleService } from '../../src/modules/vehicles/vehicle-service.ts';

test('vehículos, credenciales de flota, asignación y kilometraje histórico', { timeout: 30_000 }, async (t) => {
  const url = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(url && isLocalDatabase(url, 'transporte_test'));
  const db = createDatabase(url);
  const filesRoot = await mkdtemp(join(tmpdir(), 'transporte-vehiculos-'));
  t.after(() => rm(filesRoot, { recursive: true, force: true }));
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
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XKq8AAAAASUVORK5CYII=', 'base64');

  t.after(async () => {
    try {
      await db.$transaction([
        db.auditLog.deleteMany({ where: scope }), db.vehicleOdometerLog.deleteMany({ where: scope }),
        db.vehiclePhoto.deleteMany({ where: scope }), db.vehicleDocumentFile.deleteMany({ where: scope }),
        db.vehicleDocument.deleteMany({ where: scope }),
        db.vehicleFuelType.deleteMany({ where: scope }),
        db.vehicleUser.deleteMany({ where: scope }), db.vehicle.deleteMany({ where: scope }),
        db.fuelType.deleteMany({ where: scope }), db.unitOfMeasure.deleteMany({ where: scope }),
        db.documentType.deleteMany({ where: scope }), db.vehicleType.deleteMany({ where: scope }),
        db.syncChange.deleteMany({ where: scope }),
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
    service: createAuthService(db), vehicles: createVehicleService(db),
    vehicleFiles: createVehicleFiles(db, createPrivateStorage(filesRoot)), origins: new Set([origin]),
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
  const fileRequest = (target, access, { bytes, mime = 'image/png', csrf = true } = {}) => fetch(urlBase + target, {
    method: bytes ? 'POST' : 'GET', body: bytes, signal: AbortSignal.timeout(5000),
    headers: {
      ...(access ? { authorization: `Bearer ${access}` } : {}),
      ...(bytes ? { 'content-type': mime } : {}),
      ...(csrf ? { origin, 'x-csrf-protection': '1' } : {}),
    },
  });
  const fileStatus = async (target, access, options) => {
    const response = await fileRequest(target, access, options);
    await response.arrayBuffer();
    return response.status;
  };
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

  await t.test('adjuntos privados con verificación de contenido, aislamiento e idempotencia', async () => {
    const filePath = `${path}/documents/${document.id}/content`;
    const status = (access, { target = filePath, ...options } = {}) => fileStatus(target, access, options);
    assert.equal((await call(`${path}/documents`, { access: adminAccess })).body.data[0].attachment, null);
    assert.equal(await status(adminAccess), 404);
    assert.equal(await status(undefined, { bytes: png }), 401);
    assert.equal(await status(adminAccess, { bytes: png, csrf: false }), 403);
    assert.equal(await status(foreignAccess, { bytes: png }), 404);
    assert.equal(await status(driverAccess, { bytes: png }), 403);
    assert.equal(await status(adminAccess, { bytes: png, target: `${path}/documents/no-es-un-uuid/content` }), 400);
    assert.equal(await status(adminAccess, { bytes: Buffer.from('Archivo de texto') }), 415);
    assert.equal(await status(adminAccess, { bytes: png, mime: 'application/pdf' }), 415);
    assert.equal(await status(adminAccess, { bytes: Buffer.alloc(10 * 1024 * 1024 + 1) }), 413);

    const uploads = await Promise.all([fileRequest(filePath, adminAccess, { bytes: png }), fileRequest(filePath, adminAccess, { bytes: png })]);
    assert.deepEqual(uploads.map((response) => response.status).sort(), [200, 201]);
    const [attachment, replay] = await Promise.all(uploads.map((response) => response.json()));
    assert.deepEqual(replay, attachment);
    assert.deepEqual(await readdir(join(filesRoot, companyA)), [attachment.id]);
    assert.deepEqual((await call(`${path}/documents`, { access: adminAccess })).body.data[0].attachment, attachment);
    assert.equal(await status(foreignAccess), 404);
    assert.equal(await status(driverAccess), 403);
    assert.equal(await status(adminAccess, { target: `/vehicles/${randomUUID()}/documents/${document.id}/content` }), 404);
    assert.equal(await status(adminAccess, { bytes: Buffer.from('%PDF-1.7\n%%EOF\n'), mime: 'application/pdf' }), 409);

    const download = await fileRequest(filePath, adminAccess);
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('content-type'), 'image/png');
    assert.match(download.headers.get('content-disposition'), /^attachment;/);
    assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(download.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
    const storedPath = join(filesRoot, companyA, attachment.id);
    await writeFile(storedPath, Buffer.alloc(png.length));
    assert.equal(await status(adminAccess), 503);
    await writeFile(storedPath, png);
    assert.equal(await status(adminAccess), 200);
    assert.equal(await db.auditLog.count({ where: { companyId: companyA, action: 'VEHICLE_DOCUMENT_FILE_CREATED' } }), 1);
  });

  await t.test('foto privada, reintentos y alcance por asignación vigente', async () => {
    const photoPath = `${path}/photo`;
    assert.equal(assigned.body.photo, null);
    assert.equal(await fileStatus(photoPath, adminAccess), 404);
    assert.equal(await fileStatus(photoPath, adminAccess, { bytes: Buffer.from('%PDF-1.7\n%%EOF\n'), mime: 'application/pdf' }), 415);
    assert.equal(await fileStatus(photoPath, adminAccess, { bytes: png, csrf: false }), 403);
    assert.equal(await fileStatus(photoPath, driverAccess, { bytes: png }), 403);
    assert.equal(await fileStatus(photoPath, foreignAccess, { bytes: png }), 404);
    const upload = () => fileRequest(photoPath, adminAccess, { bytes: png });
    const results = await Promise.all([upload(), upload()]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 201]);
    const [photo, replay] = await Promise.all(results.map((response) => response.json()));
    assert.deepEqual(photo, replay);
    assert.deepEqual((await call(path, { access: driverAccess })).body.photo, photo);
    assert.deepEqual((await call('/vehicles', { access: driverAccess })).body.data[0].photo, photo);
    assert.equal(await fileStatus(photoPath, foreignAccess), 404);
    assert.equal(await fileStatus(photoPath, undefined), 401);
    const download = await fileRequest(photoPath, driverAccess);
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('cache-control'), 'no-store');
    assert.match(download.headers.get('content-disposition'), /^attachment;/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
    assert.equal(await db.vehiclePhoto.count({ where: { companyId: companyA, vehicleId: vehicle.id } }), 1);
    assert.equal(await db.auditLog.count({ where: { companyId: companyA, action: 'VEHICLE_PHOTO_CREATED' } }), 1);
  });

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
  assert.equal(await fileStatus(`${path}/photo`, driverAccess), 404);
  assert.equal(await db.auditLog.count({ where: { companyId: companyA, action: 'VEHICLE_ASSIGNMENT_REVOKED' } }), 1);
  assert.equal(await db.vehicleOdometerLog.count({ where: { companyId: companyA, vehicleId: vehicle.id } }), 3);
});
