import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

export function createPrivateStorage(root: string) {
  return {
    async write(companyId: string, id: string, bytes: Buffer) {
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

    read(companyId: string, id: string) {
      return readFile(join(root, companyId, id));
    },
  };
}

export type PrivateStorage = ReturnType<typeof createPrivateStorage>;
