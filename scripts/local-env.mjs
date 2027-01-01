import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const env = readFileSync('.env.example', 'utf8').replace(
  /^(DATA_ENCRYPTION_KEY|EMAIL_HASH_PEPPER|SESSION_SECRET)=$/gm,
  (_, name) => name + '=' + randomBytes(24).toString('base64url'),
);
writeFileSync('.env', env, { flag: 'wx', mode: 0o600 });
