import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createPrivateStorage, createVercelBlobStorage } from '../src/modules/files/private-storage.ts';

test('almacenamiento local escribe y lee por empresa y archivo y rechaza rutas inválidas', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transporte-storage-'));
  try {
    const storage = createPrivateStorage(root);
    const companyId = randomUUID();
    const fileId = randomUUID();
    const content = Buffer.from('comprobante-prueba');

    await storage.write(companyId, fileId, content);
    assert.deepEqual(await storage.read(companyId, fileId), content);

    await assert.rejects(() => storage.write('../escape', fileId, content));
    await assert.rejects(() => storage.read(companyId, '../escape'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('adaptador de Vercel Blob privado guarda y lee con ruta privada determinista', async () => {
  const objects = new Map();
  const calls = [];
  const client = {
    async put(pathname, body, options) {
      calls.push({ op: 'put', pathname, options });
      objects.set(pathname, Buffer.from(body));
      return { pathname, url: `https://example.private.blob.vercel-storage.com/${pathname}` };
    },
    async get(pathname, options) {
      calls.push({ op: 'get', pathname, options });
      const data = objects.get(pathname);
      if (!data) return null;
      return {
        statusCode: 200,
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(data));
            controller.close();
          },
        }),
      };
    },
  };

  const storage = createVercelBlobStorage({
    token: 'vercel_blob_rw_test_token',
    prefix: 'mvp',
    client,
  });
  const companyId = randomUUID();
  const fileId = randomUUID();
  const content = Buffer.from('pdf-binario-privado');

  await storage.write(companyId, fileId, content);
  const loaded = await storage.read(companyId, fileId);
  assert.deepEqual(loaded, content);

  const expectedPath = `mvp/${companyId}/${fileId}`;
  assert.equal(calls[0].op, 'put');
  assert.equal(calls[0].pathname, expectedPath);
  assert.equal(calls[0].options.access, 'private');
  assert.equal(calls[0].options.addRandomSuffix, false);
  assert.equal(calls[0].options.allowOverwrite, true);
  assert.equal(calls[1].op, 'get');
  assert.equal(calls[1].pathname, expectedPath);
  assert.equal(calls[1].options.access, 'private');
  assert.equal(calls[1].options.useCache, false);

  await assert.rejects(() => storage.read(companyId, randomUUID()), /BLOB_NOT_FOUND/);
  await assert.rejects(() => storage.write('invalid-company', fileId, content));
});
