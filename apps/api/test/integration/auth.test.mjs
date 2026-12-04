import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { createDatabase } from '../../src/infrastructure/database.ts';
import { isLocalDatabase } from '../../src/infrastructure/local-database.ts';
import { createAuthService } from '../../src/modules/auth/auth-service.ts';
import { digestToken, hashPassword } from '../../src/modules/auth/credentials.ts';

test('autenticación, aislamiento, revocación, expiración y cambio administrativo', { timeout: 30_000 }, async (t) => {
  const url = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(url && isLocalDatabase(url, 'transporte_test'));
  const db = createDatabase(url);
  const companies = [randomUUID(), randomUUID()];
  const users = [randomUUID(), randomUUID(), randomUUID()];
  const [companyA, companyB] = companies;
  const [userA, userB, userC] = users;
  const roles = [randomUUID(), randomUUID()];
  const permissionId = randomUUID();
  const permissionCode = 'roles.read';
  const emails = users.map((id) => `${id}@example.invalid`);
  const password = 'Frase de prueba sintética 01';
  const newPassword = 'Frase de prueba sintética 02';
  const passwordHash = await hashPassword(password);
  const origin = 'https://admin.example.invalid';
  const csrf = { origin, 'x-csrf-protection': '1' };
  let timestamp = Date.now();
  const auth = createAuthService(db, () => new Date(timestamp));
  t.after(async () => {
    try {
      await db.$transaction([
        db.auditLog.deleteMany({ where: { companyId: { in: companies } } }),
        db.session.deleteMany({ where: { userId: { in: users } } }),
        db.userRole.deleteMany({ where: { roleId: { in: roles } } }),
        db.rolePermission.deleteMany({ where: { roleId: { in: roles } } }),
        db.permission.deleteMany({ where: { id: permissionId } }),
        db.role.deleteMany({ where: { id: { in: roles } } }),
        db.companyUser.deleteMany({ where: { userId: { in: users } } }),
        db.user.deleteMany({ where: { id: { in: users } } }),
        db.company.deleteMany({ where: { id: { in: companies } } }),
      ]);
    } finally {
      await db.$disconnect();
    }
  });

  await db.$transaction([
    db.company.createMany({ data: companies.map((id) => ({ id, name: 'Empresa', legalName: 'Empresa de pruebas' })) }),
    db.user.createMany({ data: users.map((id, i) => ({ id, emailNormalized: emails[i], passwordHash, name: 'Pruebas' })) }),
    db.companyUser.createMany({ data: [{ companyId: companyA, userId: userA }, { companyId: companyB, userId: userB }, { companyId: companyA, userId: userC }] }),
    db.role.createMany({ data: companies.map((companyId, i) => ({ id: roles[i], companyId, code: 'ADMIN', name: 'Admin' })) }),
    db.permission.createMany({ data: { id: permissionId, code: permissionCode, description: 'Prueba de permisos' }, skipDuplicates: true }),
    db.userRole.create({ data: { companyId: companyA, userId: userA, roleId: roles[0] } }),
  ]);
  const permission = await db.permission.findUniqueOrThrow({ where: { code: permissionCode } });
  const passwordPermission = await db.permission.findUniqueOrThrow({ where: { code: 'users.password.reset' } });
  await db.rolePermission.createMany({
    data: [permission, passwordPermission].map(({ id }) => ({ roleId: roles[0], permissionId: id })),
  });
  await assert.rejects(db.userRole.create({ data: { companyId: companyB, userId: userB, roleId: roles[0] } }), { code: 'P2003' });

  const server = createApp(undefined, { service: auth, origins: new Set([origin]) }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  });
  await once(server, 'listening');

  async function call(path, { method = 'GET', data, access, headers = {} } = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
      method, signal: AbortSignal.timeout(5000),
      headers: { ...headers, ...(data ? { 'content-type': 'application/json' } : {}),
        ...(access ? { authorization: `Bearer ${access}` } : {}) },
      body: data ? JSON.stringify(data) : undefined,
    });
    const body = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
    return { status: response.status, body, cookie: response.headers.get('set-cookie') };
  }

  const login = (index, client = 'mobile', headers = {}, pwd = password) => call('/auth/login', {
    method: 'POST', data: { email: emails[index].toUpperCase(), password: pwd, client }, headers,
  });
  const rotate = (refreshToken) => call('/auth/refresh', { method: 'POST', data: { client: 'mobile', refreshToken } });

  assert.equal((await login(0, 'web', { ...csrf, origin: 'https://otro.example.invalid' })).status, 403);
  assert.equal((await login(0, 'web', { origin })).status, 403);
  const web = await login(0, 'web', csrf);
  assert.equal(web.status, 200);
  assert.equal(web.body.refreshToken, undefined);
  assert.match(web.cookie, /HttpOnly; Secure; SameSite=Strict/);

  const mobileA = await login(0);
  const mobileB = await login(1);
  const mobileC = await login(2);
  assert.equal(mobileC.status, 200);
  assert.equal(mobileA.status, 200);
  assert.equal(mobileB.status, 200);
  const { accessToken: accessA, refreshToken: refreshA } = mobileA.body;
  const { accessToken: accessB, refreshToken: refreshB } = mobileB.body;
  const changePassword = (id, access, headers = csrf, passwordValue = newPassword) => call(
    `/users/${id}/password`,
    { method: 'PATCH', data: { password: passwordValue }, access, headers },
  );
  assert.equal((await changePassword(userC, undefined)).status, 401);
  assert.equal((await changePassword(userC, mobileC.body.accessToken)).status, 403);
  assert.equal((await changePassword(userC, accessA, { origin })).status, 403);
  assert.equal((await changePassword(userC, accessA, csrf, 'corta')).status, 400);
  assert.equal((await changePassword(userB, accessA)).status, 404);
  assert.equal((await call('/users', { access: accessB })).status, 403);
  const people = await call('/users', { access: accessA });
  assert.deepEqual(people.body.data.map(({ id }) => id).sort(), [userA, userC].sort());
  assert.ok(people.body.data.every((entry) => !Object.hasOwn(entry, 'passwordHash')));
  const firstPage = await call('/users?limit=1', { access: accessA });
  assert.equal(firstPage.body.data.length, 1);
  const secondPage = await call(`/users?limit=1&cursor=${firstPage.body.nextCursor}`, { access: accessA });
  assert.equal(secondPage.body.data.length, 1);
  assert.notEqual(firstPage.body.data[0].id, secondPage.body.data[0].id);
  assert.equal(secondPage.body.nextCursor, null);
  await db.companyUser.create({ data: { companyId: companyB, userId: userC, active: false } });
  assert.equal((await changePassword(userC, accessA)).status, 409);
  await db.companyUser.delete({ where: { companyId_userId: { companyId: companyB, userId: userC } } });
  assert.equal((await changePassword(userC, accessA)).status, 204);
  assert.equal((await call('/auth/me', { access: mobileC.body.accessToken })).status, 401);
  assert.equal((await rotate(mobileC.body.refreshToken)).status, 401);
  assert.equal((await login(2)).status, 401);
  assert.equal((await login(2, 'mobile', {}, newPassword)).status, 200);
  const audit = await db.auditLog.findFirstOrThrow({
    where: { companyId: companyA, action: 'AUTH_ADMIN_PASSWORD_CHANGED', entityId: userC },
  });
  assert.equal(audit.actorId, userA);
  const record = await db.session.findUniqueOrThrow({ where: { refreshHash: digestToken(refreshA) } });
  assert.equal(record.accessHash, digestToken(accessA));
  assert.equal((await call('/auth/me', { access: accessA })).body.company.id, companyA);
  const listed = await call('/roles', { access: accessA });
  assert.deepEqual(listed.body.data.map(({ id }) => id), [roles[0]]);
  assert.equal((await call('/roles', { access: accessB })).status, 403);
  const sessionsA = await call('/auth/sessions', { access: accessA });
  const sessionsB = await call('/auth/sessions', { access: accessB });
  assert.equal(sessionsA.body.data.length, 2);
  assert.equal(sessionsB.body.data.length, 1);
  assert.equal((await call(`/auth/sessions/${sessionsA.body.data[0].id}`, { access: accessB, method: 'DELETE' })).status, 404);

  timestamp += 16 * 60_000;
  assert.equal((await call('/auth/me', { access: accessA })).status, 401);
  const rotations = await Promise.all([rotate(refreshA), rotate(refreshA)]);
  assert.deepEqual(rotations.map(({ status }) => status).sort(), [200, 401]);
  const refreshed = rotations.find(({ status }) => status === 200).body;
  assert.equal((await call('/auth/me', { access: refreshed.accessToken })).status, 401);
  assert.equal((await rotate(refreshed.refreshToken)).status, 401);

  const browserRefresh = await call('/auth/refresh', {
    method: 'POST', data: { client: 'web' }, headers: { ...csrf, cookie: web.cookie.split(';')[0] },
  });
  assert.equal(browserRefresh.status, 200);
  assert.equal(browserRefresh.body.refreshToken, undefined);
  assert.equal((await call('/auth/logout', { method: 'POST',
    data: { client: 'mobile', refreshToken: refreshB } })).status, 204);
  assert.equal((await rotate(refreshB)).status, 401);
  assert.equal((await call('/auth/password/forgot', { method: 'POST', data: { email: emails[0] } })).status, 404);
  const selfChange = await changePassword(userA, browserRefresh.body.accessToken);
  assert.equal(selfChange.status, 204);
  assert.match(selfChange.cookie, /Expires=Thu, 01 Jan 1970/);
  assert.equal((await call('/auth/me', { access: browserRefresh.body.accessToken })).status, 401);
  assert.equal((await login(0)).status, 401);
  const recovered = await login(0, 'mobile', {}, newPassword);
  assert.equal(recovered.status, 200);

  const current = (await call('/auth/sessions', { access: recovered.body.accessToken })).body.data[0].id;
  assert.equal((await call(`/auth/sessions/${current}`, { access: recovered.body.accessToken, method: 'DELETE' })).status, 204);
  assert.equal((await rotate(recovered.body.refreshToken)).status, 401);
  const finalLogin = await login(0, 'mobile', {}, newPassword);
  timestamp += 31 * 24 * 60 * 60_000;
  assert.equal((await rotate(finalLogin.body.refreshToken)).status, 401);
  assert.equal(await db.auditLog.count({ where: { companyId: companyA, action: 'AUTH_REFRESH_REUSE' } }), 1);
  assert.equal(await db.auditLog.count({ where: { companyId: companyA, action: 'AUTH_ADMIN_PASSWORD_CHANGED' } }), 2);

  let limited = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    limited = (await login(0, 'mobile', {}, 'fallo intencional de autenticación')).status;
  }
  assert.equal(limited, 429);
});
