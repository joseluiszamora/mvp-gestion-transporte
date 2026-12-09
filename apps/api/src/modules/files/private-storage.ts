import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { get as getBlob, put as putBlob } from '@vercel/blob';

export type PrivateStorage = {
  write(companyId: string, id: string, bytes: Buffer): Promise<void>;
  read(companyId: string, id: string): Promise<Buffer>;
};

const segmentPattern = /^[0-9a-f-]{36}$/i;

function assertSafeSegment(value: string, label: string) {
  if (!segmentPattern.test(value)) {
    throw new Error(`Segmento de almacenamiento inválido (${label}).`);
  }
}

export function createPrivateStorage(root: string): PrivateStorage {
  return {
    async write(companyId: string, id: string, bytes: Buffer) {
      assertSafeSegment(companyId, 'companyId');
      assertSafeSegment(id, 'id');
      const directory = join(root, companyId);
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const temporary = join(directory, `${randomUUID()}.tmp`);
      const file = await open(temporary, 'wx', 0o600);
      try {
        try {
          await file.writeFile(bytes);
          await file.sync();
        } finally {
          await file.close();
        }
        await rename(temporary, join(directory, id));
      } finally {
        await rm(temporary, { force: true });
      }
    },

    async read(companyId: string, id: string) {
      assertSafeSegment(companyId, 'companyId');
      assertSafeSegment(id, 'id');
      return readFile(join(root, companyId, id));
    },
  };
}

export type VercelBlobClient = {
  put: typeof putBlob;
  get: typeof getBlob;
};

export type VercelBlobStorageOptions = {
  token?: string;
  storeId?: string;
  prefix?: string;
  client?: VercelBlobClient;
};

export function createVercelBlobStorage(options: VercelBlobStorageOptions = {}): PrivateStorage {
  const client = options.client ?? { put: putBlob, get: getBlob };
  const prefix = options.prefix?.replace(/^\/+|\/+$/g, '') ?? '';
  const auth = {
    ...(options.token ? { token: options.token } : {}),
    ...(options.storeId ? { storeId: options.storeId } : {}),
  };

  function objectPath(companyId: string, id: string) {
    assertSafeSegment(companyId, 'companyId');
    assertSafeSegment(id, 'id');
    return prefix ? `${prefix}/${companyId}/${id}` : `${companyId}/${id}`;
  }

  return {
    async write(companyId: string, id: string, bytes: Buffer) {
      await client.put(objectPath(companyId, id), bytes, {
        ...auth,
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/octet-stream',
      });
    },

    async read(companyId: string, id: string) {
      const result = await client.get(objectPath(companyId, id), {
        ...auth,
        access: 'private',
        useCache: false,
      });
      if (!result || result.statusCode !== 200) {
        throw new Error('BLOB_NOT_FOUND');
      }
      return Buffer.from(await new Response(result.stream).arrayBuffer());
    },
  };
}
