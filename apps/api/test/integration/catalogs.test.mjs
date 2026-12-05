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
import { seedCatalogs } from '../../prisma/seed-catalogs.ts';

test('catálogos por empresa, jerarquías, baja lógica, permisos y configuración', { timeout: 30_000 }, async (t) => {
  const url = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(url && isLocalDatabase(url, 'transporte_test'));
  const db = createDatabase(url);
  const companies = [randomUUID(), randomUUID()];
  const [companyA, companyB] = companies;
  const users = [randomUUID(), randomUUID()];
  const [admin] = users;
  const emails = users.map((id) => `${id}@example.invalid`);
  const password = 'Frase de prueba sintética 005';
  const passwordHash = await hashPassword(password);
  const role = randomUUID();
  const cleanup = { companyId: { in: companies } };

  t.after(async () => {
    try {
      await db.$transaction([
        db.auditLog.deleteMany({ where: cleanup }),
        db.session.deleteMany({ where: cleanup }),
        db.userRole.deleteMany({ where: cleanup }),
        db.rolePermission.deleteMany({ where: { roleId: role } }),
        db.role.deleteMany({ where: cleanup }),
        db.companyUser.deleteMany({ where: cleanup }),
        db.fuelType.deleteMany({ where: cleanup }),
        db.unitOfMeasure.deleteMany({ where: cleanup }),
        db.financialCategory.updateMany({ where: cleanup, data: { parentId: null } }),
        db.financialCategory.deleteMany({ where: cleanup }),
        db.supplier.deleteMany({ where: cleanup }),
        db.paymentMethod.deleteMany({ where: cleanup }),
        db.vehicleType.deleteMany({ where: cleanup }),
        db.documentType.deleteMany({ where: cleanup }),
        db.companySettings.deleteMany({ where: cleanup }),
        db.syncChange.deleteMany({ where: cleanup }),
        db.user.deleteMany({ where: { id: { in: users } } }),
        db.company.deleteMany({ where: { id: { in: companies } } }),
      ]);
    } finally {
      await db.$disconnect();
    }
  });

  await db.$transaction([
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Empresa de prueba', legalName: 'Empresa de prueba' })) }),
    db.user.createMany({ data: users.map((id, i) => ({ id, emailNormalized: emails[i], passwordHash, name: 'Pruebas' })) }),
    db.companyUser.createMany({ data: users.map((userId) => ({ companyId: companyA, userId })) }),
    db.role.create({ data: { id: role, companyId: companyA, name: 'Administrador', code: 'ADMIN' } }),
    db.userRole.create({ data: { companyId: companyA, userId: admin, roleId: role } }),
  ]);
  const permission = await db.permission.findUniqueOrThrow({ where: { code: 'catalogs.manage' } });
  await db.rolePermission.create({ data: { roleId: role, permissionId: permission.id } });
  await db.$transaction((tx) => seedCatalogs(tx, companyA));
  const cash = await db.paymentMethod.findFirstOrThrow({ where: { companyId: companyA, name: 'Efectivo' } });
  await db.paymentMethod.update({ where: { id: cash.id }, data: { name: 'Efectivo local', active: false } });
  await db.$transaction((tx) => seedCatalogs(tx, companyA));
  assert.equal(await db.paymentMethod.count({ where: { companyId: companyA } }), 5);
  assert.equal((await db.paymentMethod.findUniqueOrThrow({ where: { id: cash.id } })).active, false);
  assert.equal(await db.financialCategory.count({ where: { companyId: companyA } }), 17);
  const foreignUnit = await db.unitOfMeasure.create({ data: { companyId: companyB, name: 'Ajena', code: 'EXT' } });

  const origin = 'https://admin.example.invalid';
  const server = createApp(undefined, {
    service: createAuthService(db), catalogs: createCatalogService(db), origins: new Set([origin]),
  }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  });
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  const call = async (path, { method, data, access, csrf = true } = {}) => {
    const response = await fetch(base + path, {
      method: method ?? (data ? 'POST' : 'GET'),
      signal: AbortSignal.timeout(5000),
      headers: {
        ...(data ? { 'content-type': 'application/json' } : {}),
        ...(csrf ? { origin, 'x-csrf-protection': '1' } : {}),
        ...(access ? { authorization: `Bearer ${access}` } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const body = await response.json();
    return { status: response.status, body };
  };

  const login = async (email) => {
    const result = await call('/auth/login', { data: { email, password, client: 'mobile' } });
    assert.equal(result.status, 200);
    return result.body.accessToken;
  };
  const access = await login(emails[0]);
  const viewer = await login(emails[1]);
  const write = (path, data, method = 'POST') => call(path, { access, method, data });
  const unit = await write('/catalogs/units', { name: 'Galón', code: 'gal' });
  assert.equal(unit.status, 201, JSON.stringify(unit.body));
  assert.equal(unit.body.code, 'GAL');
  assert.equal((await write('/catalogs/units', { name: 'GALÓN', code: 'G' })).status, 409);
  assert.equal((await call('/catalogs/units', { access: viewer, data: { name: 'Inyección', code: 'X' } })).status, 403);
  assert.equal((await call('/catalogs/units', { access, csrf: false, data: { name: 'Sin CSRF', code: 'X' } })).status, 403);
  assert.equal((await call(`/catalogs/units/${foreignUnit.id}`, { access })).status, 404);
  assert.equal((await write(`/catalogs/units/${foreignUnit.id}`, { active: false }, 'PATCH')).status, 404);
  assert.equal((await write('/catalogs/fuel-types', { name: 'Combustible ajeno', unitId: foreignUnit.id })).status, 422);
  const fuel = await write('/catalogs/fuel-types', { name: 'Diésel', unitId: unit.body.id });
  assert.equal(fuel.status, 201);
  assert.equal((await write(`/catalogs/units/${unit.body.id}`, { active: false }, 'PATCH')).status, 422);
  assert.equal((await write(`/catalogs/fuel-types/${fuel.body.id}`, { active: false }, 'PATCH')).status, 200);
  assert.equal((await write(`/catalogs/units/${unit.body.id}`, { active: false }, 'PATCH')).status, 200);
  assert.equal((await write(`/catalogs/fuel-types/${fuel.body.id}`, { active: true }, 'PATCH')).status, 422);

  const path = '/catalogs/financial-categories';
  const root = await write(path, { name: 'Administración interna', type: 'EXPENSE' });
  assert.equal(root.status, 201, JSON.stringify(root.body));
  const child = await write(path, { name: 'Oficina', type: 'EXPENSE', parentId: root.body.id });
  assert.equal(child.status, 201);
  assert.equal((await write(path, { name: 'Cruce', type: 'INCOME', parentId: root.body.id })).status, 422);
  assert.equal((await write(path, { name: 'Ingreso especial', type: 'INCOME', kind: 'FUEL' })).status, 422);
  assert.equal((await write(`${path}/${root.body.id}`, { parentId: child.body.id }, 'PATCH')).status, 422);
  assert.equal((await write(`${path}/${root.body.id}`, { active: false }, 'PATCH')).status, 422);
  const independent = await write(path, { name: 'Administración paralela', type: 'EXPENSE' });
  const concurrent = await Promise.all([
    write(`${path}/${root.body.id}`, { parentId: independent.body.id }, 'PATCH'),
    write(`${path}/${independent.body.id}`, { parentId: root.body.id }, 'PATCH'),
  ]);
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [200, 422]);

  const supplier = await write('/catalogs/suppliers', { name: 'Proveedor', contact: 'Contacto sintético' });
  assert.equal(supplier.status, 201);
  assert.equal((await call(`/catalogs/suppliers/${supplier.body.id}`, { access: viewer })).body.contact, undefined);
  const snapshot = await call('/catalogs', { access: viewer });
  assert.equal(snapshot.status, 200);
  assert.equal(Object.keys(snapshot.body.catalogs).length, 7);
  assert.equal(snapshot.body.catalogs.units.some(({ id }) => id === unit.body.id || id === foreignUnit.id), false);
  assert.equal(snapshot.body.catalogs.suppliers[0].contact, undefined);
  for (const pathName of ['vehicle-types', 'document-types', 'payment-methods']) {
    const entry = await write(`/catalogs/${pathName}`, { name: 'Registro sintético' });
    assert.equal(entry.status, 201);
    assert.equal((await write(`/catalogs/${pathName}/${entry.body.id}`, { active: false }, 'PATCH')).status, 200);
  }
  const history = await call(`/catalogs/payment-methods/${cash.id}`, { access: viewer });
  assert.deepEqual(history.body, { id: cash.id, name: 'Efectivo local', active: false });
  assert.equal((await call('/catalogs/payment-methods?includeInactive=true', { access: viewer })).status, 403);
  const page = await call('/catalogs/payment-methods?limit=1&includeInactive=true', { access });
  assert.equal(page.body.data.length, 1);
  const page2 = await call(`/catalogs/payment-methods?includeInactive=true&cursor=${page.body.nextCursor}`, { access });
  assert.ok(page2.body.data.every(({ id }) => id !== page.body.data[0].id));

  assert.equal((await call('/settings/company', { access: viewer })).status, 403);
  const settings = await write('/settings/company', { name: 'Nueva razón visible', contact: 'Contacto sintético' }, 'PATCH');
  assert.equal(settings.body.name, 'Nueva razón visible');
  assert.equal(settings.body.timezone, 'America/La_Paz');
  assert.equal(settings.body.settings.contact, 'Contacto sintético');
  assert.equal((await write('/settings/company', { companyId: companyB }, 'PATCH')).status, 400);
  assert.equal(await db.auditLog.count({ where: { companyId: companyA, entityId: unit.body.id, action: 'CATALOG_DEACTIVATED' } }), 1);
  assert.equal(await db.auditLog.count({ where: { companyId: companyB } }), 0);
});
