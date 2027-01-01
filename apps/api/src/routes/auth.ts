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
import { emailInput } from '../services/otp';
import { z } from 'zod';
import { matchesPassword, hashPassword, passwordInput } from '../services/password';
import { sendLink, consumeLink, linkInput } from '../services/accountLink';
import { linkLimiter, setupLimiter, loginLimiter } from '../middleware/rateLimiter';
import { requireAuth } from '../middleware/auth';
import { redisClient as redis } from '../redis';

import { io } from '../index';
const router = Router(),
  db = new PrismaClient();
const generic = { message: 'If eligible, you’ll receive a private link shortly.' };

async function eligible(email: string) {
  const emailHash = hashEmail(email, EMAIL_HASH_PEPPER);
  const college = await db.college.findFirst({
    where: { domains: { has: email.split('@')[1] }, status: 'ACTIVE' },
  });
  if (!college) return;
  const config = { ...college, programmeLengths: college.programmeLengths as Record<string, number> };
  const parsed = parseCollegeEmail(email, config, new Date());
  if (parsed.type !== 'student') return;
  const user = await db.user.findUnique({ where: { emailHash }, include: { credential: true } });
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
  '/request-link',
  linkLimiter,
  route(async (req, res) => {
    const input = z
      .object({ email: emailInput, purpose: z.enum(['register', 'reset']) })
      .safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Enter a valid college email.' });
    const { email, purpose } = input.data;
    const account = await eligible(email);
    res.json(generic);
    if (account && (purpose === 'reset') === !!account.user) {
      await sendLink(email, account.emailHash, account.user?.id ?? null).catch(() =>
        console.error('Account email failed. Check SMTP configuration.'),
      );
    }
  }),
);

router.post(
  '/set-password',
  setupLimiter,
  route(async (req, res) => {
    const input = z.object({ token: linkInput, password: passwordInput }).safeParse(req.body);
    if (!input.success)
      return res.status(400).json({ error: 'Use a valid link and a password of 15–128 characters.' });
    const link = await consumeLink(input.data.token);
    const account = link && (await eligible(link.email));
    if (
      !link ||
      !account ||
      account.emailHash !== link.emailHash ||
      (account.user?.id ?? null) !== link.userId
    )
      return res.status(401).json({ error: 'This link is invalid or expired. Request a new one.' });
    const { user, emailHash, parsed, college } = account;
    const passwordHash = await hashPassword(input.data.password);
    if (user) {
      await db.studentCredential.upsert({
        where: { userId: user.id },
        update: { passwordHash },
        create: { userId: user.id, passwordHash },
      });
      await destroyAllUserSessions(user.id);
      io.in('account:' + user.id).disconnectSockets(true);
      res.clearCookie('sessionId');
      return res.json({ reset: true });
    }
    const token = randomUUID();
    const pending = {
      emailHash,
      passwordHash,
      emailEncrypted: encrypt(link.email, DATA_ENCRYPTION_KEY),
      collegeId: college.id,
      branch: parsed.branch,
      programme: parsed.programme,
      joiningYear: parsed.joiningYear,
    };
    await redis.set('pending:' + token, JSON.stringify(pending), 'EX', 600);
    res.cookie('sessionId', token, { ...sessionCookie, maxAge: 600000 });
    return res.json({ reset: false });
  }),
);

router.post(
  '/login',
  loginLimiter,
  route(async (req, res) => {
    const input = z.object({ email: emailInput, password: passwordInput }).safeParse(req.body);
    const account = input.success ? await eligible(input.data.email) : undefined;
    const valid =
      input.success &&
      (await matchesPassword(input.data.password, account?.user?.credential?.passwordHash));
    if (!valid || !account?.user)
      return res.status(401).json({ error: 'Check your email and password or reset your password.' });
    res.cookie('sessionId', await createSession(account.user.id), sessionCookie);
    return res.json({ message: 'Signed in' });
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
