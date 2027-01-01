import { beforeAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { redisClient } from './src/redis';

if (
  !/(_test|_testdb)$/.test(new URL(process.env.DATABASE_URL!).pathname) ||
  new URL(process.env.REDIS_URL!).pathname !== '/14' ||
  !['localhost', '127.0.0.1', 'redis'].includes(new URL(process.env.REDIS_URL!).hostname)
)
  throw Error('Tests require an isolated *_test database and a dedicated local Redis /14');
const prisma = new PrismaClient();

beforeAll(async () => {
  const tablenames = await prisma.$queryRaw<
    Array<{ tablename: string }>
  >`SELECT tablename FROM pg_tables WHERE schemaname='public'`;
  for (const { tablename } of tablenames) {
    if (tablename !== '_prisma_migrations') {
      try {
        await prisma.$executeRawUnsafe(`TRUNCATE TABLE "${tablename}" CASCADE;`);
      } catch (e) {}
    }
  }
  await redisClient.flushdb();
});
