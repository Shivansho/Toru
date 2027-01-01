import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';
import { redisClient } from '../redis';

const prisma = new PrismaClient();

export const SAFETY_PERCENTAGE = 0.5; // Max 50% can be deleted per run

export async function runRetentionJob(dryRun = false, force = false): Promise<any> {
  // Try to acquire distributed lock
  const lockKey = 'job:retention:lock';
  const acquired = await redisClient.set(lockKey, 'locked', 'EX', 300, 'NX');
  if (!acquired) {
    return { status: 'LOCKED', message: 'Job already running' };
  }

  const jobRun = await prisma.jobRun.create({
    data: { jobName: 'retention', status: dryRun ? 'DRY_RUN' : 'RUNNING' },
  });

  let totalDeleted = 0;
  const report = [];

  try {
    const colleges = await prisma.college.findMany();

    // 1. Expired OTP codes
    const otpTotal = await prisma.otpCode.count();
    const otpExpired = await prisma.otpCode.count({ where: { expiresAt: { lt: new Date() } } });
    if (otpExpired > 0) {
      if (!force && otpTotal >= 20 && otpExpired / otpTotal > SAFETY_PERCENTAGE) {
        throw new Error('Safety limit exceeded for OTP codes');
      }
      report.push({ type: 'OTP', count: otpExpired });
      if (!dryRun) {
        await prisma.otpCode.deleteMany({ where: { expiresAt: { lt: new Date() } } });
        totalDeleted += otpExpired;
      }
    }

    // 2. Expired sanctions
    const now = new Date();
    const expired = await prisma.sanction.findMany({
      where: { expiresAt: { lte: now } },
      select: { userId: true, id: true },
    });
    if (expired.length) {
      report.push({ type: 'Sanctions', count: expired.length });
      if (!dryRun)
        await prisma.$transaction(
          async (tx) => {
            await tx.sanction.deleteMany({
              where: { id: { in: expired.map((s) => s.id) }, expiresAt: { lte: now } },
            });
            for (const id of new Set(expired.map((s) => s.userId))) {
              const remaining = await tx.sanction.findMany({
                where: { userId: id },
                select: { type: true },
              });
              const types = new Set(remaining.map((row) => row.type));
              const status = types.has('BAN')
                ? 'BANNED'
                : types.has('SUSPENSION')
                  ? 'SUSPENDED'
                  : types.has('MUTE')
                    ? 'MUTED'
                    : 'ACTIVE';
              await tx.user.updateMany({
                where: { id, status: { in: ['MUTED', 'SUSPENDED'] } },
                data: { status },
              });
            }
            totalDeleted += expired.length;
          },
          { isolationLevel: 'Serializable' },
        );
    }

    // Per college retentions
    for (const college of colleges) {
      const settings = (college.retentionSettings || {}) as any;

      // Global messages
      const globalDays = settings.globalMessages || 30;
      const globalCutoff = new Date(Date.now() - globalDays * 24 * 60 * 60 * 1000);

      const globalTotal = await prisma.globalMessage.count({ where: { collegeId: college.id } });
      const globalTargets = await prisma.globalMessage.findMany({
        where: {
          collegeId: college.id,
          createdAt: { lt: globalCutoff },
          reports: { none: { status: { in: ['OPEN', 'IN_REVIEW'] } } },
        },
        select: { id: true },
      });
      const globalToDelete = globalTargets.map((row) => row.id);

      if (globalToDelete.length > 0) {
        if (!force && globalTotal >= 20 && globalToDelete.length / globalTotal > SAFETY_PERCENTAGE) {
          throw new Error(`Safety limit exceeded for GlobalMessages college ${college.id}`);
        }
        report.push({ type: 'GlobalMessage', college: college.id, count: globalToDelete.length });
        if (!dryRun) {
          await prisma.globalMessage.deleteMany({
            where: {
              collegeId: college.id,
              id: { in: globalToDelete },
              reports: { none: { status: { in: ['OPEN', 'IN_REVIEW'] } } },
            },
          });
          totalDeleted += globalToDelete.length;
        }
      }

      // Chat sessions
      const sessionDays = settings.chatSessions || 3;
      const sessionCutoff = new Date(Date.now() - sessionDays * 24 * 60 * 60 * 1000);

      const sessionTotal = await prisma.chatSession.count({ where: { collegeId: college.id } });
      const sessionTargets = await prisma.chatSession.findMany({
        where: {
          collegeId: college.id,
          endedAt: { lt: sessionCutoff },
          reports: { none: { status: { in: ['OPEN', 'IN_REVIEW'] } } },
          locked: false,
        },
        select: { id: true },
      });
      const sessionIds = sessionTargets.map((s) => s.id);

      if (sessionIds.length > 0) {
        if (!force && sessionTotal >= 20 && sessionIds.length / sessionTotal > SAFETY_PERCENTAGE) {
          throw new Error(`Safety limit exceeded for ChatSession college ${college.id}`);
        }

        const messagesCount = await prisma.sessionMessage.count({
          where: { sessionId: { in: sessionIds } },
        });

        report.push({
          type: 'ChatSession',
          college: college.id,
          count: sessionIds.length,
          messagesCount,
        });

        if (!dryRun) {
          await prisma.$transaction(
            async (tx) => {
              const safe = await tx.chatSession.findMany({
                where: {
                  collegeId: college.id,
                  id: { in: sessionIds },
                  locked: false,
                  reports: { none: { status: { in: ['OPEN', 'IN_REVIEW'] } } },
                },
                select: { id: true },
              });
              const ids = safe.map((session) => session.id);
              await tx.sessionMessage.deleteMany({ where: { sessionId: { in: ids } } });
              await tx.chatSession.deleteMany({ where: { collegeId: college.id, id: { in: ids } } });
            },
            { isolationLevel: 'Serializable' },
          );
          totalDeleted += sessionIds.length;
        }
      }

      // Alias rotation
      const flags = (college.featureFlags || {}) as any;
      if (flags.dailyAliasRotation) {
        // Rotate aliases older than 24h
        const aliasCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const aliases = await prisma.profile.findMany({
          where: { user: { collegeId: college.id }, aliasRotatedAt: { lt: aliasCutoff } },
        });
        if (aliases.length > 0) {
          report.push({ type: 'AliasRotation', college: college.id, count: aliases.length });
          if (!dryRun) {
            for (const profile of aliases) {
              const newAlias = `Alias_${Math.floor(Math.random() * 9000) + 1000}`; // Simplified generator
              await prisma.profile.update({
                where: { userId: profile.userId },
                data: { alias: newAlias, aliasRotatedAt: new Date() },
              });
            }
          }
        }
      }
    }

    await prisma.jobRun.update({
      where: { id: jobRun.id },
      data: { status: 'COMPLETED', completedAt: new Date(), recordsDeleted: totalDeleted },
    });

    await redisClient.del(lockKey);
    return { status: dryRun ? 'DRY_RUN' : 'COMPLETED', report, totalDeleted };
  } catch (error: any) {
    await prisma.jobRun.update({
      where: { id: jobRun.id },
      data: { status: 'FAILED', completedAt: new Date(), error: error.message },
    });
    await redisClient.del(lockKey);
    throw error;
  }
}

export function startCronJobs() {
  // Run every hour
  cron.schedule('0 * * * *', () => {
    runRetentionJob().catch(() => console.error('Retention failed. Review job history.'));
  });
}
