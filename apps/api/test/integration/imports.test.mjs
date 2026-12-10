import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import ExcelJS from 'exceljs';
import { createApp } from '../../src/app.ts';
import { createDatabase } from '../../src/infrastructure/database.ts';
import { isLocalDatabase } from '../../src/infrastructure/local-database.ts';
import { createAuthService } from '../../src/modules/auth/auth-service.ts';
import { hashPassword } from '../../src/modules/auth/credentials.ts';
import { createImportService, templateColumns } from '../../src/modules/imports/import-service.ts';
import { createMovementService } from '../../src/modules/movements/movement-service.ts';

async function buildXlsx(rows) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Movimientos');
  sheet.addRow([...templateColumns]);
  for (const row of rows) {
    sheet.addRow(row);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test('importación Excel: plantilla, validación por fila, fechas Excel, deduplicación, sin detalle, commit atómico e idempotencia', { timeout: 45_000 }, async (t) => {
  const databaseUrl = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(databaseUrl && isLocalDatabase(databaseUrl, 'transporte_test'));
  const db = createDatabase(databaseUrl);

  const [companyA, companyB] = [randomUUID(), randomUUID()];
  const [admin, driver, foreignAdmin] = [randomUUID(), randomUUID(), randomUUID()];
  const users = [admin, driver, foreignAdmin];
  const emails = users.map((id) => `${id}@example.invalid`);
  const roleIds = [randomUUID(), randomUUID(), randomUUID()];
  const [vehicleTypeA, vehicleA] = [randomUUID(), randomUUID()];
  const [incomeCat, generalCat, fuelCat, partCat] = Array.from({ length: 4 }, randomUUID);
  const paymentMethod = randomUUID();
  const password = 'Clave importación sintética TASK-014';
  const passwordHash = await hashPassword(password);
  const companies = [companyA, companyB];
  let server;

  t.after(async () => {
    try {
      await db.$transaction([
        db.importRow.deleteMany({ where: { companyId: { in: companies } } }),
        db.importBatch.deleteMany({ where: { companyId: { in: companies } } }),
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
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Empresa import', legalName: 'Empresa import' })) }),
    db.user.createMany({ data: users.map((id, i) => ({ id, name: 'Usuario import', emailNormalized: emails[i], passwordHash })) }),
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
    db.vehicleType.create({ data: { id: vehicleTypeA, companyId: companyA, name: 'Camión' } }),
    db.vehicle.create({ data: { id: vehicleA, companyId: companyA, vehicleTypeId: vehicleTypeA, code: 'IMP-1', plate: '1234IMP', brand: 'Volvo', model: 'FH' } }),
    db.financialCategory.createMany({ data: [
      { id: incomeCat, companyId: companyA, name: 'Transporte', type: 'INCOME', kind: 'GENERAL' },
      { id: generalCat, companyId: companyA, name: 'Administración', type: 'EXPENSE', kind: 'GENERAL' },
      { id: fuelCat, companyId: companyA, name: 'Combustible', type: 'EXPENSE', kind: 'FUEL' },
      { id: partCat, companyId: companyA, name: 'Repuestos', type: 'EXPENSE', kind: 'PART' },
    ] }),
    db.paymentMethod.create({ data: { id: paymentMethod, companyId: companyA, name: 'Efectivo' } }),
  ]);

  const permissions = await db.permission.findMany({
    where: { code: { in: ['imports.manage', 'movements.read_all'] } },
    select: { id: true, code: true },
  });
  const permId = (code) => permissions.find((p) => p.code === code).id;
  await db.rolePermission.createMany({ data: [
    { roleId: roleIds[0], permissionId: permId('imports.manage') },
    { roleId: roleIds[0], permissionId: permId('movements.read_all') },
    { roleId: roleIds[2], permissionId: permId('imports.manage') },
  ] });

  const origin = 'http://localhost:5173';
  const app = createApp(() => db.$queryRaw`SELECT 1`, {
    service: createAuthService(db),
    movements: createMovementService(db),
    imports: createImportService(db),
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

  const [adminToken, driverToken, foreignToken] = await Promise.all(emails.map(login));

  // 1. Solo admin puede descargar plantilla / importar.
  const driverTemplate = await fetch(`${baseUrl}/imports/template`, {
    headers: { Authorization: `Bearer ${driverToken}` },
  });
  assert.equal(driverTemplate.status, 403);

  const adminTemplate = await fetch(`${baseUrl}/imports/template`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminTemplate.status, 200);
  const templateBytes = Buffer.from(await adminTemplate.arrayBuffer());
  assert.equal(templateBytes[0], 0x50);
  assert.equal(templateBytes[1], 0x4b);

  // 2. Archivo inválido rechazado con 415.
  const invalidFile = await fetch(`${baseUrl}/imports/preview`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'X-Import-Filename': 'fake.xlsx',
      'Content-Type': 'application/octet-stream',
    },
    body: Buffer.from('not-a-zip-file'),
  });
  assert.equal(invalidFile.status, 415);

  // 3. Archivo con errores por fila bloquea el commit.
  const badBook = await buildXlsx([
    ['EXT-BAD-1', 'EXPENSE', '', '2026-12-01', '1234IMP', 'NoExiste', 'Efectivo', '100.00', '', ''],
    ['EXT-BAD-1', 'EXPENSE', '', '2026-12-01', '1234IMP', 'Administración', 'Efectivo', '-5', '', ''],
  ]);
  const badPreview = await fetch(`${baseUrl}/imports/preview`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'X-Import-Filename': 'errores.xlsx',
      'Content-Type': 'application/octet-stream',
    },
    body: badBook,
  });
  assert.equal(badPreview.status, 201);
  const badData = await badPreview.json();
  assert.equal(badData.batch.errorCount, 2);

  const blockedCommit = await fetch(`${baseUrl}/imports/${badData.batch.id}/commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert.equal(blockedCommit.status, 422);
  assert.equal(await db.financialMovement.count({ where: { companyId: companyA } }), 0);

  // 4. Lote válido: fecha serial Excel (46357 = 2026-12-01), ingreso SERVICE, gasto FUEL sin detalle, gasto PART sin detalle.
  const goodBook = await buildXlsx([
    ['HIST-1', 'INGRESO', 'SERVICIO', 46357, '1234-imp', 'Transporte', 'Efectivo', '350.50', 'F-1', 'Flete histórico'],
    ['HIST-2', 'EXPENSE', '', '2026-12-02', '1234IMP', 'Combustible', 'Efectivo', 120.25, 'F-2', 'Carga histórica'],
    ['HIST-3', 'EGRESO', '', '2026-12-03', '1234IMP', 'Repuestos', 'Efectivo', '80.00', 'F-3', 'Repuesto histórico'],
  ]);
  const goodPreview = await fetch(`${baseUrl}/imports/preview`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'X-Import-Filename': 'historico.xlsx',
      'Content-Type': 'application/octet-stream',
    },
    body: goodBook,
  });
  assert.equal(goodPreview.status, 201);
  const goodData = await goodPreview.json();
  assert.equal(goodData.batch.errorCount, 0);
  assert.equal(goodData.batch.warningCount, 2); // FUEL y PART sin detalle
  assert.equal(goodData.rows[0].normalized.operationDate, '2026-12-01');
  assert.equal(goodData.rows[1].normalized.importedWithoutDetail, true);
  assert.equal(goodData.rows[2].normalized.importedWithoutDetail, true);

  // Aislamiento entre empresas: otra empresa no puede confirmar el lote.
  const foreignCommit = await fetch(`${baseUrl}/imports/${goodData.batch.id}/commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${foreignToken}`,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert.equal(foreignCommit.status, 404);

  // Commit atómico + idempotencia de repetición.
  const commit1 = await fetch(`${baseUrl}/imports/${goodData.batch.id}/commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert.equal(commit1.status, 200);
  const commit1Body = await commit1.json();
  assert.equal(commit1Body.committedCount, 3);
  assert.equal(commit1Body.alreadyCommitted, false);
  assert.equal(await db.financialMovement.count({ where: { companyId: companyA } }), 3);

  const commit2 = await fetch(`${baseUrl}/imports/${goodData.batch.id}/commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert.equal(commit2.status, 200);
  assert.equal((await commit2.json()).alreadyCommitted, true);
  assert.equal(await db.financialMovement.count({ where: { companyId: companyA } }), 3);

  // Subir el mismo archivo otra vez devuelve alreadyCommitted: true sin duplicar.
  const repeatFile = await fetch(`${baseUrl}/imports/preview`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'X-Import-Filename': 'historico-copia.xlsx',
      'Content-Type': 'application/octet-stream',
    },
    body: goodBook,
  });
  assert.equal(repeatFile.status, 200);
  assert.equal((await repeatFile.json()).alreadyCommitted, true);

  // external_id repetido en otro archivo es bloqueado; fila similar sin external_id genera advertencia.
  const dupBook = await buildXlsx([
    ['HIST-1', 'EXPENSE', '', '2026-12-04', '1234IMP', 'Administración', 'Efectivo', '10.00', '', ''],
    ['', 'EXPENSE', '', '2026-12-02', '1234IMP', 'Combustible', 'Efectivo', '120.25', '', 'Similar sin ID'],
  ]);
  const dupPreview = await fetch(`${baseUrl}/imports/preview`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'X-Import-Filename': 'duplicados.xlsx',
      'Content-Type': 'application/octet-stream',
    },
    body: dupBook,
  });
  assert.equal(dupPreview.status, 201);
  const dupBody = await dupPreview.json();
  assert.equal(dupBody.rows[0].errors.length, 1);
  assert.ok(dupBody.rows[1].warnings.some((w) => w.includes('Posible duplicado')));

  // Los gastos históricos de combustible sin detalle no crean fuel_records (excluidos de métricas de cantidad/km).
  assert.equal(await db.fuelRecord.count({ where: { companyId: companyA } }), 0);
});
