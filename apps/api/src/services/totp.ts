import { verifySync } from 'otplib';
import { decrypt } from '../crypto';
import { DATA_ENCRYPTION_KEY } from '../config';
export function validTotp(secret: string | null, token: unknown) {
  if (!secret || typeof token !== 'string' || !/^\d{6}$/.test(token)) return false;
  try {
    return verifySync({ secret: decrypt(secret, DATA_ENCRYPTION_KEY), token }).valid;
  } catch {
    return false;
  }
}
