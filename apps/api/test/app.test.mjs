import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import SwaggerParser from '@apidevtools/swagger-parser';
import { createApp } from '../src/app.ts';

let server;
let baseUrl;

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('health devuelve el estado del proceso', async () => {
  const response = await fetch(`${baseUrl}/health`, {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^application\/json\b/);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('readiness devuelve 503 si PostgreSQL no está configurado', async () => {
  const response = await fetch(`${baseUrl}/ready`, {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { status: 'unavailable' });
});

test('OpenAPI expone el contrato válido de las rutas base', async () => {
  const response = await fetch(`${baseUrl}/openapi.json`, {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  const document = await SwaggerParser.validate(await response.json());
  assert.equal(document.servers[0].url, '/api/v1');
  for (const path of ['/health', '/openapi.json', '/ready', '/auth/login', '/auth/refresh', '/auth/logout',
    '/auth/me', '/auth/sessions', '/auth/sessions/{id}', '/roles', '/users', '/users/{id}/password', '/catalogs', '/catalogs/{catalog}', '/catalogs/{catalog}/{id}', '/settings/company', '/vehicles', '/vehicles/{id}', '/vehicles/assignable-users', '/vehicles/{id}/assignments', '/vehicles/{id}/odometer', '/vehicles/{id}/documents']) {
    assert.ok(document.paths[path], `Falta ${path} en OpenAPI`);
  }
  assert.equal(
    document.paths['/health'].get.responses['200'].content['application/json']
      .schema.properties.status.const,
    'ok',
  );
});
