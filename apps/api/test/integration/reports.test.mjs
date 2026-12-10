import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { createDatabase } from '../../src/infrastructure/database.ts';
import { isLocalDatabase } from '../../src/infrastructure/local-database.ts';
import { createAuthService } from '../../src/modules/auth/auth-service.ts';
import { hashPassword } from '../../src/modules/auth/credentials.ts';
import { createReportService } from '../../src/modules/reports/report-service.ts';

test('dashboard y reportes: conciliación exacta, sin división por cero, gastos generales separados, permisos y exportación XLSX/PDF', { timeout: 45_000 }, async (t) => {
  const databaseUrl = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(databaseUrl && isLocalDatabase(databaseUrl, 'transporte_test'));
  const db = createDatabase(databaseUrl);

  const [companyA, companyB] = [randomUUID(), randomUUID()];
  const [admin, driver, consulta, foreignAdmin] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const users = [admin, driver, consulta, foreignAdmin];
  const emails = users.map((id) => `${id}@example.invalid`);
  const roleIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const [vehicleTypeA, vehicleA] = [randomUUID(), randomUUID()];
  const [incomeCat, generalCat, fuelCat, partCat] = Array.from({ length: 4 }, randomUUID);
  const paymentMethod = randomUUID();
  const password = 'Clave reportes sintética TASK-015';
  const passwordHash = await hashPassword(password);
  const companies = [companyA, companyB];
  let server;

  t.after(async () => {
    try {
      await db.$transaction([
        db.financialMovementItem.deleteMany({ where: { companyId: { in: companies } } }),
        db.fuelRecord.deleteMany({ where: { companyId: { in: companies } } }),
        db.financialMovement.deleteMany({ where: { companyId: { in: companies } } }),
        db.auditLog.deleteMany({ where: { companyId: { in: companies } } }),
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
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Empresa reportes', legalName: 'Empresa reportes' })) }),
    db.user.createMany({ data: users.map((id, i) => ({ id, name: 'Usuario reportes', emailNormalized: emails[i], passwordHash })) }),
    db.companyUser.createMany({ data: [
      { companyId: companyA, userId: admin },
      { companyId: companyA, userId: driver },
      { companyId: companyA, userId: consulta },
      { companyId: companyB, userId: foreignAdmin },
    ] }),
    db.role.createMany({ data: [
      { id: roleIds[0], companyId: companyA, code: 'ADMIN', name: 'Administrador' },
      { id: roleIds[1], companyId: companyA, code: 'CONDUCTOR', name: 'Conductor' },
      { id: roleIds[2], companyId: companyA, code: 'CONSULTA', name: 'Consulta' },
      { id: roleIds[3], companyId: companyB, code: 'ADMIN', name: 'Administrador' },
    ] }),
    db.userRole.createMany({ data: [
      { companyId: companyA, userId: admin, roleId: roleIds[0] },
      { companyId: companyA, userId: driver, roleId: roleIds[1] },
      { companyId: companyA, userId: consulta, roleId: roleIds[2] },
      { companyId: companyB, userId: foreignAdmin, roleId: roleIds[3] },
    ] }),
    db.vehicleType.create({ data: { id: vehicleTypeA, companyId: companyA, name: 'Camión' } }),
    db.vehicle.create({ data: { id: vehicleA, companyId: companyA, vehicleTypeId: vehicleTypeA, code: 'REP-9', plate: '9000REP', brand: 'Volvo', model: 'FH' } }),
    db.vehicleUser.create({ data: { companyId: companyA, vehicleId: vehicleA, userId: driver } }),
    db.financialCategory.createMany({ data: [
      { id: incomeCat, companyId: companyA, name: 'Transporte', type: 'INCOME', kind: 'GENERAL' },
      { id: generalCat, companyId: companyA, name: 'Administración', type: 'EXPENSE', kind: 'GENERAL' },
      { id: fuelCat, companyId: companyA, name: 'Combustible', type: 'EXPENSE', kind: 'FUEL' },
      { id: partCat, companyId: companyA, name: 'Repuestos', type: 'EXPENSE', kind: 'PART' },
    ] }),
    db.paymentMethod.create({ data: { id: paymentMethod, companyId: companyA, name: 'Efectivo' } }),
  ]);

  const permissions = await db.permission.findMany({
    where: { code: { in: ['movements.read_all', 'movements.read_own'] } },
    select: { id: true, code: true },
  });
  const permId = (code) => permissions.find((p) => p.code === code).id;
  await db.rolePermission.createMany({ data: [
    { roleId: roleIds[0], permissionId: permId('movements.read_all') },
    { roleId: roleIds[1], permissionId: permId('movements.read_own') },
    { roleId: roleIds[2], permissionId: permId('movements.read_all') },
    { roleId: roleIds[3], permissionId: permId('movements.read_all') },
  ] });

  const movIncome = randomUUID();
  const movGeneralExp = randomUUID();
  const movPartExp = randomUUID();
  const movVoided = randomUUID();
  await db.financialMovement.createMany({ data: [
    {
      id: movIncome,
      companyId: companyA,
      type: 'INCOME',
      incomeMode: 'SERVICE',
      vehicleId: vehicleA,
      categoryId: incomeCat,
      paymentMethodId: paymentMethod,
      amount: '1000.00',
      operationDate: new Date('2026-12-05T00:00:00.000Z'),
      createdBy: driver,
      creationHash: 'a'.repeat(64),
    },
    {
      id: movGeneralExp,
      companyId: companyA,
      type: 'EXPENSE',
      vehicleId: null,
      categoryId: generalCat,
      paymentMethodId: paymentMethod,
      amount: '150.00',
      operationDate: new Date('2026-12-06T00:00:00.000Z'),
      createdBy: admin,
      creationHash: 'b'.repeat(64),
    },
    {
      id: movPartExp,
      companyId: companyA,
      type: 'EXPENSE',
      vehicleId: vehicleA,
      categoryId: partCat,
      paymentMethodId: paymentMethod,
      amount: '250.00',
      operationDate: new Date('2026-12-07T00:00:00.000Z'),
      createdBy: admin,
      creationHash: 'c'.repeat(64),
    },
    {
      id: movVoided,
      companyId: companyA,
      type: 'EXPENSE',
      vehicleId: vehicleA,
      categoryId: fuelCat,
      paymentMethodId: paymentMethod,
      amount: '999.00',
      status: 'VOIDED',
      voidedBy: admin,
      voidedAt: new Date('2026-12-07T12:00:00.000Z'),
      voidReason: 'Anulado en prueba',
      operationDate: new Date('2026-12-07T00:00:00.000Z'),
      createdBy: admin,
      creationHash: 'd'.repeat(64),
    },
  ] });
  await db.financialMovementItem.createMany({ data: [
    { companyId: companyA, movementId: movPartExp, position: 0, name: 'Filtro', quantity: '1.0000', unitPrice: '100.0000', subtotal: '100.00' },
    { companyId: companyA, movementId: movPartExp, position: 1, name: 'Correa', quantity: '1.0000', unitPrice: '150.0000', subtotal: '150.00' },
  ] });

  const origin = 'http://localhost:5173';
  const app = createApp(() => db.$queryRaw`SELECT 1`, {
    service: createAuthService(db),
    reports: createReportService(db),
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

  const [adminToken, driverToken, consultaToken, foreignToken] = await Promise.all(emails.map(login));

  // 1. Conciliación total (ACTIVE solamente, sin duplicar ítems como egresos, gastos generales separados).
  const dashRes = await fetch(`${baseUrl}/reports/dashboard`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(dashRes.status, 200);
  const dash = await dashRes.json();
  assert.equal(dash.kpis.totalIncome, '1000.00');
  assert.equal(dash.kpis.totalExpense, '400.00');
  assert.equal(dash.kpis.netCashFlow, '600.00');
  assert.equal(dash.kpis.cashMarginPercent, '60.00');
  assert.equal(dash.kpis.generalExpense, '150.00');
  assert.equal(dash.kpis.vehicleExpense, '250.00');
  assert.equal(dash.parts.itemsCount, 2);

  // 2. Denominador cero -> margen null (sin división por cero).
  const zeroIncomeRes = await fetch(`${baseUrl}/reports/dashboard?from=2026-12-06&to=2026-12-07`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(zeroIncomeRes.status, 200);
  const zeroIncome = await zeroIncomeRes.json();
  assert.equal(zeroIncome.kpis.totalIncome, '0.00');
  assert.equal(zeroIncome.kpis.cashMarginPercent, null);

  // 3. Conductor solo ve sus movimientos propios en vehículos asignados y no puede exportar (403).
  const driverDash = await (await fetch(`${baseUrl}/reports/dashboard`, {
    headers: { Authorization: `Bearer ${driverToken}` },
  })).json();
  assert.equal(driverDash.scope, 'OWN');
  assert.equal(driverDash.kpis.totalIncome, '1000.00');
  assert.equal(driverDash.kpis.totalExpense, '0.00');

  const driverExport = await fetch(`${baseUrl}/reports/export?format=xlsx`, {
    headers: { Authorization: `Bearer ${driverToken}` },
  });
  assert.equal(driverExport.status, 403);

  // 4. Consulta puede exportar XLSX y PDF; empresa ajena ve 0.
  const xlsxRes = await fetch(`${baseUrl}/reports/export?format=xlsx`, {
    headers: { Authorization: `Bearer ${consultaToken}` },
  });
  assert.equal(xlsxRes.status, 200);
  const xlsxBytes = Buffer.from(await xlsxRes.arrayBuffer());
  assert.equal(xlsxBytes[0], 0x50);
  assert.equal(xlsxBytes[1], 0x4b);

  const pdfRes = await fetch(`${baseUrl}/reports/export?format=pdf`, {
    headers: { Authorization: `Bearer ${consultaToken}` },
  });
  assert.equal(pdfRes.status, 200);
  const pdfText = Buffer.from(await pdfRes.arrayBuffer()).toString('latin1');
  assert.ok(pdfText.startsWith('%PDF-1.4'));
  assert.ok(pdfText.includes('1000.00'));

  const foreignDash = await (await fetch(`${baseUrl}/reports/dashboard`, {
    headers: { Authorization: `Bearer ${foreignToken}` },
  })).json();
  assert.equal(foreignDash.kpis.movementsCount, 0);
});
