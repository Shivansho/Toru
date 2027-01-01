import { createOwnerPassword } from './owner.mjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
if (existsSync('.env')) throw Error('Existing .env detected. Keep your original keys.');
const env = readFileSync('.env.example', 'utf8').replace(
  /^(DATA_ENCRYPTION_KEY|EMAIL_HASH_PEPPER|SESSION_SECRET)=$/gm,
  (_, name) => name + '=' + randomBytes(24).toString('base64url'),
);
writeFileSync('.env', env + '\nADMIN_PASSWORD_HASH=' + createOwnerPassword() + '\n', {
  flag: 'wx',
  mode: 0o600,
});
