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
