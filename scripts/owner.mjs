import { randomBytes, scryptSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';

export function createOwnerPassword() {
  const password = randomBytes(24).toString('base64url');
  const salt = randomBytes(16);
  const digest = scryptSync(password, salt, 32, { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 ** 2 });
  writeFileSync('.env.owner', password + '\n', { flag: 'wx', mode: 0o600 });
  return 's1:' + salt.toString('hex') + ':' + digest.toString('hex');
}
