import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const passwordInput = z
  .string()
  .min(15)
  .max(128)
  .refine((p) => p.trim().length >= 15);
export const passwordFormat = /^s1:[0-9a-f]{32}:[0-9a-f]{64}$/;
const dummy = 's1:' + '0'.repeat(32) + ':' + '0'.repeat(64);
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      Buffer.from(salt, 'hex'),
      32,
      { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 ** 2 },
      (err, key) => (err ? reject(err) : resolve(key)),
    );
  });
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return 's1:' + salt + ':' + (await derive(password, salt)).toString('hex');
}
export async function matchesPassword(password: string, stored?: string | null) {
  const valid = !!stored && passwordFormat.test(stored);
  const [, salt, digest] = (valid ? stored : dummy).split(':');
  return timingSafeEqual(await derive(password, salt), Buffer.from(digest, 'hex')) && valid;
}
