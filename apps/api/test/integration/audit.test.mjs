import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { createDatabase } from '../../src/infrastructure/database.ts';
import { isLocalDatabase } from '../../src/infrastructure/local-database.ts';
import { createAuditService, redactAuditPayload } from '../../src/modules/audit/audit-service.ts';
import { createAuthService } from '../../src/modules/auth/auth-service.ts';
import { hashPassword } from '../../src/modules/auth/credentials.ts';

test('auditoría y hardening: solo lectura, autorización por rol, aislamiento, redacción de secretos y cabeceras', { timeout: 45_000 }, async (t) => {
  const databaseUrl = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(databaseUrl && isLocalDatabase(databaseUrl, 'transporte_test'));
  const db = createDatabase(databaseUrl);

  assert.deepEqual(
    redactAuditPayload({ name: 'OK', passwordHash: 'secret', nested: { refreshToken: 'abc', amount: '10.00' } }),
    { name: 'OK', nested: { amount: '10.00' } },
  );

  const [companyA, companyB] = [randomUUID(), randomUUID()];
  const [admin, supervisor, driver, consulta, foreignAdmin] = Array.from({ length: 5 }, randomUUID);
  const users = [admin, supervisor, driver, consulta, foreignAdmin];
  const emails = users.map((id) => `${id}@example.invalid`);
  const roleIds = Array.from({ length: 5 }, randomUUID);
  const password = 'Clave auditoría sintética TASK-016';
  const passwordHash = await hashPassword(password);
  const companies = [companyA, companyB];
  let server;

  t.after(async () => {
    try {
      await db.$transaction([
        db.auditLog.deleteMany({ where: { companyId: { in: companies } } }),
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
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Empresa audit', legalName: 'Empresa audit' })) }),
    db.user.createMany({ data: users.map((id, i) => ({ id, name: `Usuario ${i}`, emailNormalized: emails[i], passwordHash })) }),
    db.companyUser.createMany({ data: [
      { companyId: companyA, userId: admin },
      { companyId: companyA, userId: supervisor },
      { companyId: companyA, userId: driver },
      { companyId: companyA, userId: consulta },
      { companyId: companyB, userId: foreignAdmin },
    ] }),
    db.role.createMany({ data: [
      { id: roleIds[0], companyId: companyA, code: 'ADMIN', name: 'Administrador' },
      { id: roleIds[1], companyId: companyA, code: 'SUPERVISOR', name: 'Supervisor' },
      { id: roleIds[2], companyId: companyA, code: 'CONDUCTOR', name: 'Conductor' },
      { id: roleIds[3], companyId: companyA, code: 'CONSULTA', name: 'Consulta' },
      { id: roleIds[4], companyId: companyB, code: 'ADMIN', name: 'Administrador' },
    ] }),
    db.userRole.createMany({ data: [
      { companyId: companyA, userId: admin, roleId: roleIds[0] },
      { companyId: companyA, userId: supervisor, roleId: roleIds[1] },
      { companyId: companyA, userId: driver, roleId: roleIds[2] },
      { companyId: companyA, userId: consulta, roleId: roleIds[3] },
      { companyId: companyB, userId: foreignAdmin, roleId: roleIds[4] },
    ] }),
  ]);

  await db.permission.upsert({
    where: { code: 'roles.read' },
    create: { code: 'roles.read', description: 'Consultar roles de la empresa' },
    update: {},
  });
  const permissions = await db.permission.findMany({
    where: { code: { in: ['roles.read', 'movements.manage', 'movements.read_all', 'movements.read_own'] } },
    select: { id: true, code: true },
  });
  const permId = (code) => permissions.find((p) => p.code === code).id;
  await db.rolePermission.createMany({ data: [
    { roleId: roleIds[0], permissionId: permId('roles.read') },
    { roleId: roleIds[0], permissionId: permId('movements.manage') },
    { roleId: roleIds[1], permissionId: permId('movements.manage') },
    { roleId: roleIds[2], permissionId: permId('movements.read_own') },
    { roleId: roleIds[3], permissionId: permId('movements.read_all') },
    { roleId: roleIds[4], permissionId: permId('roles.read') },
  ] });

  await db.auditLog.createMany({ data: [
    {
      companyId: companyA,
      actorId: admin,
      action: 'MOVEMENT_CREATED',
      entityType: 'financial-movement',
      entityId: randomUUID(),
      requestId: randomUUID(),
      afterData: { amount: '120.00', passwordHash: 'must-be-redacted' },
    },
    {
      companyId: companyA,
      actorId: admin,
      action: 'USER_PASSWORD_RESET',
      entityType: 'user',
      entityId: driver,
      requestId: randomUUID(),
    },
  ] });

  const origin = 'http://localhost:5173';
  const app = createApp(() => db.$queryRaw`SELECT 1`, {
    service: createAuthService(db),
    audit: createAuditService(db),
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

  const [adminToken, supervisorToken, driverToken, consultaToken, foreignToken] = await Promise.all(emails.map(login));

  // 1. Cabeceras de seguridad globales.
  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('x-frame-options'), 'DENY');
  assert.equal(health.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

  // 2. Admin consulta toda la auditoría de su empresa y secretos redactados.
  const adminAudit = await (await fetch(`${baseUrl}/audit-logs`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  })).json();
  assert.equal(adminAudit.scope, 'COMPANY');
  const movEvent = adminAudit.data.find((e) => e.action === 'MOVEMENT_CREATED');
  assert.ok(movEvent);
  assert.equal(movEvent.after.amount, '120.00');
  assert.equal('passwordHash' in movEvent.after, false);

  // 3. Supervisor solo ve eventos financial-movement (no USER_PASSWORD_RESET).
  const supAudit = await (await fetch(`${baseUrl}/audit-logs?entityType=user`, {
    headers: { Authorization: `Bearer ${supervisorToken}` },
  })).json();
  assert.equal(supAudit.scope, 'FINANCIAL');
  assert.ok(supAudit.data.every((e) => e.entityType === 'financial-movement'));

  // 4. Conductor y Consulta reciben 403; sin token recibe 401; DELETE/POST no existen (404).
  assert.equal((await fetch(`${baseUrl}/audit-logs`, { headers: { Authorization: `Bearer ${driverToken}` } })).status, 403);
  assert.equal((await fetch(`${baseUrl}/audit-logs`, { headers: { Authorization: `Bearer ${consultaToken}` } })).status, 403);
  assert.equal((await fetch(`${baseUrl}/audit-logs`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/audit-logs`, { method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` } })).status, 404);

  // 5. Aislamiento entre empresas.
  const foreignAudit = await (await fetch(`${baseUrl}/audit-logs`, {
    headers: { Authorization: `Bearer ${foreignToken}` },
  })).json();
  assert.ok(foreignAudit.data.every((e) => e.action !== 'MOVEMENT_CREATED'));
});
