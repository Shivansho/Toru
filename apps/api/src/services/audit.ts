import { PrismaClient, Prisma } from '@prisma/client';

export async function withAudit<T>(
  prisma: PrismaClient | Prisma.TransactionClient,
  adminId: string,
  action: string,
  target: string,
  reason: string,
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!reason?.trim()) throw Error('Audit reason cannot be empty');
  const apply = async (tx: Prisma.TransactionClient) => {
    const result = await operation(tx);
    await tx.auditLog.create({ data: { adminId, action, target, reason } });
    return result;
  };
  return '$transaction' in prisma ? prisma.$transaction(apply) : apply(prisma);
}
