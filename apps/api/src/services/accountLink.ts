import { createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { DATA_ENCRYPTION_KEY, SESSION_SECRET, publicOrigin } from '../config';
import { encrypt, decrypt } from '../crypto';
import { redisClient as redis } from '../redis';
import { sendAccountLink } from '../mailer';

export const linkInput = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const digest = (token: string) => createHmac('sha256', SESSION_SECRET).update(token).digest('hex');
const payload = z.object({
  email: z.string().email(),
  emailHash: z.string(),
  userId: z.string().nullable(),
});
export async function sendLink(email: string, emailHash: string, userId: string | null) {
  const token = randomBytes(32).toString('base64url');
  const id = digest(token);
  const data = encrypt(JSON.stringify({ email, emailHash, userId }), DATA_ENCRYPTION_KEY);
  await redis
    .multi()
    .set('link:' + id, data, 'EX', 900)
    .set('latest:' + emailHash, id, 'EX', 900)
    .exec();
  try {
    await sendAccountLink(email, publicOrigin + '/account#setup=' + token, !!userId);
  } catch {
    await redis.del('link:' + id);
    throw Error('Account email failed');
  }
}

export async function consumeLink(token: string) {
  const id = digest(token);
  const body = await redis.getdel('link:' + id);
  if (!body) return;
  const account = payload.parse(JSON.parse(decrypt(body, DATA_ENCRYPTION_KEY)));
  const current = await redis.eval(
    "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",
    1,
    'latest:' + account.emailHash,
    id,
  );
  if (current === 1) return account;
}
