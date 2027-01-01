import { route } from '../route';
import { Router, Request, Response } from 'express';
import { PrismaClient, Prisma, ReportStatus } from '@prisma/client';
import { requireAdmin } from '../middleware/admin';
import { withAudit } from '../services/audit';
import { DATA_ENCRYPTION_KEY } from '../config';
import { decrypt } from '../crypto';
import { io } from '../index';
import { destroyAllUserSessions } from '../services/auth';
import { z } from 'zod';

const router = Router();
const prisma = new PrismaClient();

router.use(route(requireAdmin));

// 1. Report Queue
router.get(
  '/',
  route(async (req: Request, res: Response) => {
    const query = z
      .object({
        status: z.nativeEnum(ReportStatus).optional(),
        reason: z.string().max(100).optional(),
        collegeId: z.string().uuid().optional(),
        assignedTo: z.string().uuid().optional(),
        cursor: z.string().uuid().optional(),
      })
      .safeParse(req.query);
    if (!query.success) return res.status(400).json({ error: 'Invalid report filter' });
    const { status, reason, collegeId, assignedTo, cursor } = query.data;
    const where: Prisma.ReportWhereInput = {};
    if (status) where.status = status;
    if (reason) where.reason = reason;
    if (collegeId) where.reported = { collegeId };
    if (assignedTo) where.reviewerId = assignedTo;

    const reports = await prisma.report.findMany({
      where,
      take: 50,
      ...(cursor ? { skip: 1, cursor: { id: cursor as string } } : {}),
      orderBy: [
        { priority: 'desc' },
        { createdAt: 'asc' }, // Oldest high-priority first
      ],
      include: {
        reported: {
          include: { profile: true, _count: { select: { reportsReceived: true } } },
        },
      },
    });

    const payload = reports.map((r) => ({
      id: r.id,
      reason: r.reason,
      priority: r.priority,
      status: r.status,
      reviewerId: r.reviewerId,
      createdAt: r.createdAt.toISOString(),
      reported: {
        alias: r.reported?.profile?.alias || 'Unknown',
        internalId: r.reported?.id,
        priorReportsCount: Math.max(0, r.reported._count.reportsReceived - 1),
      },
    }));

    return res.json(payload);
  }),
);

// 2. Report Detail
router.get(
  '/:id',
  route(async (req: Request, res: Response) => {
    const report = await prisma.report.findUnique({
      where: { id: req.params.id },
      include: {
        reported: {
          select: {
            id: true,
            profile: { select: { alias: true } },
            _count: { select: { reportsReceived: true, sanctions: true } },
          },
        },
        session: { include: { messages: { orderBy: { createdAt: 'asc' } } } },
        globalMessage: true,
      },
    });

    if (!report) return res.status(404).json({ error: 'Not found' });

    let transcript: any[] = [];

    if (report.session) {
      transcript = report.session.messages.map((m) => ({
        id: m.id,
        isReportedUser: m.senderId === report.reportedId,
        body: decrypt(m.body, DATA_ENCRYPTION_KEY),
        createdAt: m.createdAt.toISOString(),
      }));
    } else if (report.globalMessage) {
      transcript = [
        {
          id: report.globalMessage.id,
          isReportedUser: true,
          body: report.globalMessage.body,
          createdAt: report.globalMessage.createdAt.toISOString(),
        },
      ];
    }

    return res.json({
      id: report.id,
      reason: report.reason,
      status: report.status,
      priority: report.priority,
      reviewerId: report.reviewerId,
      createdAt: report.createdAt.toISOString(),
      reported: {
        internalId: report.reported?.id,
        alias: report.reported?.profile?.alias,
        priorReportsCount: Math.max(0, report.reported._count.reportsReceived - 1),
        sanctionCount: report.reported._count.sanctions,
      },
      sessionId: report.sessionId,
      transcript,
    });
  }),
);

// 3. Assign
router.patch(
  '/:id/assign',
  route(async (req: Request, res: Response) => {
    try {
      await withAudit(
        prisma,
        req.adminId!,
        'ASSIGN_REPORT',
        req.params.id,
        'Claimed report for review',
        async (tx) => {
          const report = await tx.report.updateMany({
            where: {
              id: req.params.id,
              status: 'OPEN',
              reviewerId: null, // Prevent double-assignment
            },
            data: { reviewerId: req.adminId, status: 'IN_REVIEW' },
          });

          if (!report.count) throw Error('Already assigned');
        },
      );

      return res.json({ message: 'Assigned successfully' });
    } catch (e) {
      if (e instanceof Error && e.message === 'Already assigned')
        return res.status(409).json({ error: e.message });
      return res.status(500).json({ error: 'Server error' });
    }
  }),
);

// 4. Actions
router.post(
  '/:id/action',
  route(async (req: Request, res: Response) => {
    const parsed = z
      .object({
        action: z.enum(['dismiss', 'warn', 'mute', 'suspend', 'ban', 'suspected_minor']),
        reason: z.string().trim().min(1).max(1000),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: 'Choose an action and provide a reason.' });
    const { action, reason } = parsed.data;
    const report = await prisma.report.findUnique({
      where: { id: req.params.id },
      include: { reported: true },
    });

    if (!report) return res.status(404).json({ error: 'Report not found' });
    if (!report.reportedId || !report.reported)
      return res.status(404).json({ error: 'Reported user missing' });

    const rId = report.reportedId;
    const user = report.reported;

    const performAction = async (tx: Prisma.TransactionClient) => {
      const reportStatus = action === 'dismiss' ? 'DISMISSED' : 'RESOLVED';
      const resolution = `${action}: ${reason}`;

      const changed = await tx.report.updateMany({
        where: { id: report.id, status: { in: ['OPEN', 'IN_REVIEW'] } },
        data: { status: reportStatus, resolution, reviewerId: req.adminId },
      });
      if (!changed.count) throw Error('Report already closed');
      if (action === 'warn') {
        await tx.sanction.create({ data: { userId: rId, type: 'WARNING', reason } });
      } else if (action === 'mute') {
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await tx.sanction.create({ data: { userId: rId, type: 'MUTE', reason, expiresAt } });
        await tx.user.update({
          where: { id: rId, status: { in: ['ACTIVE', 'MUTED'] } },
          data: { status: 'MUTED' },
        });
      } else if (action === 'suspend') {
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        await tx.sanction.create({ data: { userId: rId, type: 'SUSPENSION', reason, expiresAt } });
        await tx.user.update({
          where: { id: rId, status: { in: ['ACTIVE', 'MUTED', 'SUSPENDED'] } },
          data: { status: 'SUSPENDED' },
        });
      } else if (action === 'ban') {
        await tx.sanction.create({ data: { userId: rId, type: 'BAN', reason } });
        await tx.user.update({ where: { id: rId }, data: { status: 'BANNED' } });
        await tx.bannedHash.upsert({
          where: { hash: user.emailHash },
          update: { reason },
          create: { hash: user.emailHash, type: 'EMAIL', reason },
        });
      } else if (action === 'suspected_minor') {
        await tx.bannedHash.upsert({
          where: { hash: user.emailHash },
          update: { reason: 'Underage' },
          create: { hash: user.emailHash, type: 'EMAIL', reason: 'Underage' },
        });
        // Keep the ban hash and audit history while removing account credentials.
        await tx.studentCredential.deleteMany({ where: { userId: rId } });
        await tx.profile.deleteMany({ where: { userId: rId } });
        await tx.preference.deleteMany({ where: { userId: rId } });
        await tx.consent.deleteMany({ where: { userId: rId } });
        await tx.user.update({
          where: { id: rId },
          data: { status: 'DELETED', emailEncrypted: 'DELETED', branch: 'DEL', programme: 'DEL' },
        });
      }
      if (report.sessionId)
        await tx.chatSession.updateMany({
          where: { id: report.sessionId, reports: { none: { status: { in: ['OPEN', 'IN_REVIEW'] } } } },
          data: { locked: false },
        });
      return { success: true };
    };

    try {
      await withAudit(
        prisma,
        req.adminId as string,
        `REPORT_ACTION_${action.toUpperCase()}`,
        report.id,
        reason,
        performAction,
      );
      if (action === 'mute')
        io.to('account:' + rId).emit('error', { message: 'You have been muted', code: 'MUTED' });
      if (['suspend', 'ban', 'suspected_minor'].includes(action)) {
        await destroyAllUserSessions(rId);
        io.in('account:' + rId).disconnectSockets(true);
      }
      return res.json({ message: 'Action applied' });
    } catch (e: any) {
      return res.status(400).json({ error: 'Unable to update report. Refresh and try again.' });
    }
  }),
);

// 5. Escalate
router.post(
  '/:id/escalate',
  route(async (req: Request, res: Response) => {
    const parsed = z.string().trim().min(1).max(1000).safeParse(req.body?.reason);
    if (!parsed.success) return res.status(400).json({ error: 'Provide a reason.' });
    const reason = parsed.data;

    const performAction = async (tx: any) => {
      await tx.report.update({
        where: { id: req.params.id },
        data: { priority: 99, reviewerId: req.adminId }, // Mark urgent
      });
      // The owner reviews urgent items at the top of the queue.
      return { success: true };
    };

    try {
      await withAudit(
        prisma,
        req.adminId as string,
        'REPORT_ESCALATE',
        req.params.id,
        reason,
        performAction,
      );
      return res.json({ message: 'Report escalated' });
    } catch (e: any) {
      return res.status(400).json({ error: 'Unable to update report. Refresh and try again.' });
    }
  }),
);

export default router;
