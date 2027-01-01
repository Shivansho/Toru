import { PrismaClient } from '@prisma/client';
import { verifyOtpHash } from './auth';
import { z } from 'zod';
const db = new PrismaClient();
export const emailInput = z.string().trim().max(254).email().toLowerCase();
export const otpInput = z.string().regex(/^\d{6}$/);
// Legacy step-up records are separate from student and owner sign-in.
export async function redeemOtp(emailHash: string, code: string, secondFactor = true) {
  const record = await db.otpCode.findUnique({ where: { emailHash } });
  if (!record) return false;
  const filter = { emailHash, codeHash: record.codeHash };
  if (record.expiresAt <= new Date() || record.attempts >= 5) {
    await db.otpCode.deleteMany({ where: filter });
    return false;
  }
  if (!verifyOtpHash(record.codeHash, code, emailHash) || !secondFactor) {
    await db.otpCode.updateMany({ where: filter, data: { attempts: { increment: 1 } } });
    return false;
  }
  return (
    (
      await db.otpCode.deleteMany({
        where: { ...filter, expiresAt: { gt: new Date() }, attempts: { lt: 5 } },
      })
    ).count === 1
  );
}
