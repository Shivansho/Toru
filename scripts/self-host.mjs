import console from 'node:console';
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createOwnerPassword } from './owner.mjs';

if (existsSync('.env.production') || existsSync('.env.owner')) {
  throw Error('Existing configuration detected. Keep your original keys and owner password.');
}
const secret = () => randomBytes(24).toString('base64url');
const configuration = `# Fill in the blank fields. Use single quotes around SMTP credentials.
TORU_HOST=
ADMIN_BOOTSTRAP_EMAIL=
SUPPORT_EMAIL=
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
MAIL_FROM=
CAMPUS_NAME='GLA University'
CAMPUS_DOMAIN=gla.ac.in
ADMIN_PASSWORD_HASH=${createOwnerPassword()}
POSTGRES_PASSWORD=${secret()}
REDIS_PASSWORD=${secret()}
DATA_ENCRYPTION_KEY=${secret()}
EMAIL_HASH_PEPPER=${secret()}
SESSION_SECRET=${secret()}
`;
writeFileSync('.env.production', configuration, { flag: 'wx', mode: 0o600 });
console.log('Complete .env.production and save the password in .env.owner to your password manager.');
