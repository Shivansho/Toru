import { route } from '../route';
import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { redisClient } from '../redis';
import crypto from 'crypto';
import { requireAdmin, requireRole } from '../middleware/admin';
import { generateSecret, generateURI } from 'otplib';
import { validTotp } from '../services/totp';
import { issueOtp, redeemOtp, emailInput, otpInput } from '../services/otp';
import { requestOtpLimiter, verifyOtpLimiter, adminStepLimiter } from '../middleware/rateLimiter';
import { hashEmail, encrypt } from '../crypto';
import { DATA_ENCRYPTION_KEY, EMAIL_HASH_PEPPER } from '../config';
import adminReportsRoutes from './admin_reports';
import adminWordlistsRoutes from './admin_wordlists';
import adminCollegeRoutes from './admin_college';
import adminDashboardRoutes from './admin_dashboard';

const router = Router();
const prisma = new PrismaClient();

router.post(
  '/auth/request-otp',
  requestOtpLimiter,
  route(async (req: Request, res: Response) => {
    const email = emailInput.safeParse(req.body?.email);
    if (!email.success) return res.status(400).json({ error: 'Enter a valid email.' });
    const emailHash = hashEmail(email.data, EMAIL_HASH_PEPPER);
    if (await prisma.admin.findUnique({ where: { emailHash } }))
      await issueOtp(email.data, 'admin:' + emailHash);
    return res.json({ message: 'If this address is eligible, a code is on its way.' });
  }),
);
router.post(
  '/auth/verify-otp',
  verifyOtpLimiter,
  route(async (req: Request, res: Response) => {
    const email = emailInput.safeParse(req.body?.email),
      code = otpInput.safeParse(req.body?.code);
    if (!email.success || !code.success)
      return res.status(400).json({ error: 'Check your email and code.' });
    const emailHash = hashEmail(email.data, EMAIL_HASH_PEPPER);
    const admin = await prisma.admin.findUnique({ where: { emailHash } });
    if (
      !admin ||
      !(await redeemOtp(
        'admin:' + emailHash,
        code.data,
        !admin.totpEnabled || validTotp(admin.totpSecret, req.body.totp),
      ))
    ) {
      return res
        .status(401)
        .json({ error: 'Check the email code and your authenticator code if enrolled.' });
    }
    // Issue short-lived admin session (1 hour)
    const sessionId = crypto.randomUUID();
    await redisClient.set(`admin_session:${sessionId}`, admin.id, 'EX', 3600);

    res.cookie('adminSessionId', sessionId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 3600 * 1000,
    });

    return res.json({ message: 'Authenticated', role: admin.role, totpEnabled: admin.totpEnabled });
  }),
);

// Admin-protected routes
router.use(route(requireAdmin));

router.get(
  '/me',
  route(async (req: Request, res: Response) => {
    const admin = await prisma.admin.findUnique({ where: { id: req.adminId } });
    return res.json({ id: admin?.id, role: admin?.role, totpEnabled: admin?.totpEnabled });
  }),
);

router.post(
  '/totp/enroll',
  route(async (req: Request, res: Response) => {
    const admin = await prisma.admin.findUnique({ where: { id: req.adminId } });
    if (admin?.totpEnabled) return res.status(400).json({ error: 'Already enrolled' });

    const secret = generateSecret();
    const uri = generateURI({ label: admin!.emailHash || 'admin', issuer: 'Toru Admin', secret });

    // Temporarily store secret in redis until verified
    await redisClient.set(`totp_enroll:${req.adminId}`, encrypt(secret, DATA_ENCRYPTION_KEY), 'EX', 600);

    return res.json({ secret, uri });
  }),
);

router.post(
  '/totp/verify',
  adminStepLimiter,
  route(async (req: Request, res: Response) => {
    const { token } = req.body;
    const secret = await redisClient.get(`totp_enroll:${req.adminId}`);

    if (!secret) return res.status(400).json({ error: 'Enrollment expired' });

    const isValid = validTotp(secret, token);
    if (!isValid) return res.status(400).json({ error: 'Invalid code' });

    await prisma.admin.update({
      where: { id: req.adminId },
      data: { totpEnabled: true, totpSecret: secret },
    });

    await redisClient.del(`totp_enroll:${req.adminId}`);
    return res.json({ message: 'TOTP Enrolled' });
  }),
);

router.post(
  '/logout',
  route(async (req: Request, res: Response) => {
    const sessionId = req.cookies.adminSessionId;
    if (sessionId) {
      await redisClient.del(`admin_session:${sessionId}`);
    }
    res.clearCookie('adminSessionId');
    return res.json({ message: 'Logged out' });
  }),
);

// Settings access check
router.get(
  '/settings',
  requireRole('superadmin'),
  route(async (req: Request, res: Response) => {
    return res.json({ message: 'Superadmin settings data' });
  }),
);

router.use('/reports', adminReportsRoutes);

router.use('/wordlists', adminWordlistsRoutes);

router.use('/colleges', adminCollegeRoutes);

router.use('/dashboard', adminDashboardRoutes);

export default router;
