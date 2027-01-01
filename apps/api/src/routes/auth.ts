import { route } from '../route';
import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { parseCollegeEmail, hasCurrentConsent, computeYearOfStudy } from '@shared/core';
import { hashEmail, encrypt } from '../crypto';
import { EMAIL_HASH_PEPPER, DATA_ENCRYPTION_KEY } from '../config';
import {
  createSession,
  destroySession,
  destroyAllUserSessions,
  sessionCookie,
  readPending,
} from '../services/auth';
import { emailInput, otpInput, issueOtp, redeemOtp } from '../services/otp';
import { requestOtpLimiter, verifyOtpLimiter } from '../middleware/rateLimiter';
import { requireAuth } from '../middleware/auth';
import { redisClient as redis } from '../redis';

import { io } from '../index';
const router = Router(),
  db = new PrismaClient();
const generic = { message: 'If the email belongs to an active student, a code has been sent.' };

async function eligible(email: string) {
  const emailHash = hashEmail(email, EMAIL_HASH_PEPPER);
  const college = await db.college.findFirst({
    where: { domains: { has: email.split('@')[1] }, status: 'ACTIVE' },
  });
  if (!college) return;
  const config = { ...college, programmeLengths: college.programmeLengths as Record<string, number> };
  const parsed = parseCollegeEmail(email, config, new Date());
  if (parsed.type !== 'student') return;
  const user = await db.user.findUnique({ where: { emailHash } });
  if (user && (user.collegeId !== college.id || !['ACTIVE', 'MUTED'].includes(user.status))) return;
  if (
    computeYearOfStudy(user?.joiningYear ?? parsed.joiningYear, parsed.branch, config, new Date())
      .status !== 'active'
  )
    return;
  if (
    (await db.bannedHash.findUnique({ where: { hash: emailHash } })) ||
    (await redis.exists('cooldown:age:' + emailHash))
  )
    return;
  return { user, emailHash, parsed, college };
}
router.post(
  '/request-otp',
  requestOtpLimiter,
  route(async (req: Request, res: Response) => {
    const email = emailInput.safeParse(req.body?.email);
    if (!email.success) return res.status(400).json({ error: 'Enter a valid college email.' });
    const account = await eligible(email.data);
    if (account) await issueOtp(email.data, account.emailHash);
    return res.json(generic);
  }),
);
router.post(
  '/verify-otp',
  verifyOtpLimiter,
  route(async (req: Request, res: Response) => {
    const email = emailInput.safeParse(req.body?.email),
      code = otpInput.safeParse(req.body?.code);
    if (!email.success || !code.success)
      return res.status(400).json({ error: 'Check your email and six-digit code.' });
    const account = await eligible(email.data);
    if (!account || !(await redeemOtp(account.emailHash, code.data)))
      return res.status(401).json({ error: 'Invalid or expired code' });
    const { user, emailHash, parsed, college } = account;
    if (user) {
      res.cookie('sessionId', await createSession(user.id), sessionCookie);
    } else {
      const token = randomUUID();
      const pending = {
        emailHash,
        emailEncrypted: encrypt(email.data, DATA_ENCRYPTION_KEY),
        collegeId: college.id,
        branch: parsed.branch,
        programme: parsed.programme,
        joiningYear: parsed.joiningYear,
      };
      await redis.set('pending:' + token, JSON.stringify(pending), 'EX', 600);
      res.cookie('sessionId', token, { ...sessionCookie, maxAge: 600000 });
    }
    return res.json({ message: 'Email verified' });
  }),
);
router.post(
  ['/logout', '/logout-all'],
  route(async (req: Request, res: Response) => {
    const id = req.cookies.sessionId;
    if (id) {
      const uid = await redis.get('session:' + id);
      if (uid) {
        io.in(req.path === '/logout-all' ? 'account:' + uid : 'login:' + id).disconnectSockets(true);
        if (req.path === '/logout-all') await destroyAllUserSessions(uid);
        else await destroySession(uid, id);
      }
      await redis.del('pending:' + id);
    }
    res.clearCookie('sessionId').json({ message: 'Logged out' });
  }),
);
router.get(
  '/me',
  route(async (req, res, next) => {
    if (await readPending(req.cookies.sessionId))
      return res.json({ ageVerified: false, hasProfile: false, hasConsented: false });
    next();
  }),
  route(requireAuth),
  route(async (req: Request, res: Response) => {
    const user = await db.user.findUnique({
      where: { id: req.userId },
      include: { profile: true, consents: true, college: true },
    });
    if (!user || !['ACTIVE', 'MUTED'].includes(user.status) || user.college.status !== 'ACTIVE')
      return res.status(401).json({ error: 'Account unavailable' });
    return res.json({
      id: user.id,
      ageVerified: user.ageVerified,
      yearCorrected: user.yearCorrected,
      status: user.status,
      hasProfile: !!user.profile,
      alias: user.profile?.alias,
      college: user.college.name,
      hasConsented: hasCurrentConsent(user.consents),
    });
  }),
);
export default router;
