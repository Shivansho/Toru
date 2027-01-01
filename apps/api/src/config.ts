function secret(name: string, exact = false): string {
  const value = process.env[name] || '';
  const length = Buffer.byteLength(value);
  if (exact ? length !== 32 : length < 32)
    throw Error(name + (exact ? ' must be exactly 32 bytes' : ' must be at least 32 bytes'));
  return value;
}
export const DATA_ENCRYPTION_KEY = secret('DATA_ENCRYPTION_KEY', true);
export const EMAIL_HASH_PEPPER = secret('EMAIL_HASH_PEPPER');
export const SESSION_SECRET = secret('SESSION_SECRET');
if (
  process.env.NODE_ENV === 'production' &&
  (!process.env.ALLOWED_ORIGINS || !process.env.SMTP_HOST || !process.env.REDIS_URL)
) {
  throw Error('Configure ALLOWED_ORIGINS, SMTP_HOST and REDIS_URL before starting Toru');
}

export const publicOrigin = process.env.PUBLIC_URL || 'http://localhost:3000';
if (process.env.NODE_ENV === 'production') {
  if (
    !process.env.PUBLIC_URL ||
    !publicOrigin.startsWith('https://') ||
    new URL(publicOrigin).origin !== publicOrigin ||
    process.env.ALLOWED_ORIGINS !== publicOrigin
  )
    throw Error('Set PUBLIC_URL and ALLOWED_ORIGINS to the same HTTPS origin');
  if (
    !process.env.MAIL_FROM ||
    !process.env.SMTP_USER ||
    !process.env.SMTP_PASS ||
    !['465', '587', '2525'].includes(process.env.SMTP_PORT || '')
  )
    throw Error('Configure an authenticated SMTP sender on port 465, 587 or 2525');
  if (!process.env.ADMIN_BOOTSTRAP_EMAIL || !process.env.ADMIN_PASSWORD_HASH)
    throw Error('Configure the owner email and password hash');
}
