import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { createDatabase } from '../../src/infrastructure/database.ts';
import { isLocalDatabase } from '../../src/infrastructure/local-database.ts';
import { createMembershipRepository } from '../../src/modules/tenancy/membership-repository.ts';
import { requireTenant } from '../../src/modules/tenancy/require-tenant.ts';

test('la empresa efectiva proviene de la sesión y exige una membresía activa', async (t) => {
  const databaseUrl = process.env.TENANCY_TEST_DATABASE_URL;
  assert.ok(databaseUrl && isLocalDatabase(databaseUrl, 'transporte_test'),
    'Define TENANCY_TEST_DATABASE_URL para la base local transporte_test.');

  const db = createDatabase(databaseUrl);
  const companyIds = [randomUUID(), randomUUID()];
  const userIds = [randomUUID(), randomUUID()];
  const [companyA, companyB] = companyIds;
  const [userA, userB] = userIds;

  t.after(async () => {
    try {
      await db.companyUser.deleteMany({ where: { companyId: { in: companyIds } } });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
      await db.company.deleteMany({ where: { id: { in: companyIds } } });
    } finally {
      await db.$disconnect();
    }
  });

  await db.$transaction([
    db.company.createMany({
      data: companyIds.map((id) => ({ id, name: 'Empresa de prueba', legalName: 'Empresa de prueba' })),
    }),
    db.user.createMany({
      data: userIds.map((id) => ({
        id,
        emailNormalized: `${id}@example.invalid`,
        name: 'Usuario de prueba',
        passwordHash: 'credencial-inutilizable-de-prueba',
      })),
    }),
    db.companyUser.createMany({
      data: [{ companyId: companyA, userId: userA }, { companyId: companyB, userId: userB }],
    }),
  ]);

  let verifiedSession = null;
  const app = express();
  app.use(express.json());
  app.post('/probe/:companyId',
    requireTenant(async () => verifiedSession, createMembershipRepository(db)),
    (_request, response) => response.json(response.locals.tenant),
  );

  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  });
  await once(server, 'listening');
  const probe = () => fetch(
    `http://127.0.0.1:${server.address().port}/probe/${companyB}?company_id=${companyB}`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', 'X-Company-Id': companyB },
      body: JSON.stringify({ company_id: companyB, companyId: companyB, userId: userB }),
    },
  );

  let response = await probe();
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, 'UNAUTHENTICATED');

  verifiedSession = { companyId: companyA, userId: userA };
  response = await probe();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { companyId: companyA, userId: userA });

  verifiedSession = { companyId: companyB, userId: userA };
  response = await probe();
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'TENANT_ACCESS_DENIED');

  verifiedSession = { companyId: companyB, userId: userB };
  response = await probe();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { companyId: companyB, userId: userB });

  const membership = { companyId_userId: { companyId: companyB, userId: userB } };
  await db.companyUser.update({ where: membership, data: { active: false } });
  response = await probe();
  assert.equal(response.status, 403);
  await response.json();

  await db.companyUser.update({ where: membership, data: { active: true } });
  await db.user.update({ where: { id: userB }, data: { active: false } });
  response = await probe();
  assert.equal(response.status, 403);
  await response.json();

  await db.user.update({ where: { id: userB }, data: { active: true } });
  await db.company.update({ where: { id: companyB }, data: { active: false } });
  response = await probe();
  assert.equal(response.status, 403);
  await response.json();
});
