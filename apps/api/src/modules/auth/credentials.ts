import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

// Argon2id is the default algorithm of the binding.
const argonOptions = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
let dummyHash: Promise<string> | undefined;

export const newToken = () => randomBytes(32).toString('base64url');
export const digestToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const hashPassword = (password: string) => hash(password, argonOptions);

export async function checkPassword(password: string, encodedHash?: string) {
  const lookupHash = encodedHash ?? await (dummyHash ??= hashPassword(newToken()));
  try {
    const matches = await verify(lookupHash, password);
    return Boolean(encodedHash) && matches;
  } catch {
    return false;
  }
}
