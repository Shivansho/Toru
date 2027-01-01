import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { campusConfig } from './campus';
import { hashEmail } from './crypto';
import { EMAIL_HASH_PEPPER } from './config';
import { passwordFormat } from './services/password';

const db = new PrismaClient();
async function initialize() {
  const campus = campusConfig(process.env.CAMPUS_NAME, process.env.CAMPUS_DOMAIN);
  const owner = z.string().trim().email().parse(process.env.ADMIN_BOOTSTRAP_EMAIL);
  z.string().email().parse(process.env.MAIL_FROM);
  z.string().regex(passwordFormat).parse(process.env.ADMIN_PASSWORD_HASH);
  const emailHash = hashEmail(owner, EMAIL_HASH_PEPPER);
  await db.$transaction(
    async (tx) => {
      const existing = await tx.admin.findFirst({ where: { role: 'superadmin' } });
      if (existing) {
        if (existing.emailHash !== emailHash) throw Error('Owner mismatch');
        return;
      }
      if ((await tx.college.count()) || (await tx.admin.count())) throw Error('Existing data');
      const college = await tx.college.create({ data: campus });
      const admin = await tx.admin.create({ data: { emailHash, role: 'superadmin' } });
      await tx.auditLog.create({
        data: {
          action: 'INITIALIZE_CAMPUS',
          reason: 'First installation by server owner',
          target: college.id,
          adminId: admin.id,
        },
      });
    },
    { isolationLevel: 'Serializable' },
  );
  console.info('Toru campus and owner ready');
}
initialize()
  .catch(() => {
    console.error(
      'Initialization stopped. Check campus, mail, owner, original keys and database configuration.',
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
