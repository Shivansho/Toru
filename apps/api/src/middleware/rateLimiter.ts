import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redisClient } from '../redis';
import { hashEmail } from '../crypto';
import { EMAIL_HASH_PEPPER } from '../config';
import type { Request } from 'express';

function limiter(prefix: string, limit: number, keyGenerator: (req: Request) => string, minutes = 15) {
  return rateLimit({
    store: new RedisStore({
      prefix: 'rl:' + prefix + ':',
      sendCommand: (...args: string[]) =>
        redisClient.call(args[0], ...args.slice(1)) as Promise<number | string | (number | string)[]>,
    }),
    windowMs: minutes * 60000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    message: { error: 'Too many attempts. Please try again later.' },
  });
}
const byAccount = (req: Request) =>
  hashEmail(typeof req.body?.email === 'string' ? req.body.email : 'invalid', EMAIL_HASH_PEPPER);
const ip = limiter('ip', 80, (req) => ipKeyGenerator(req.ip || '127.0.0.1'));
export const setupLimiter = [
  ip,
  limiter('setup', 10, (req) =>
    hashEmail(typeof req.body?.token === 'string' ? req.body.token : 'invalid', EMAIL_HASH_PEPPER),
  ),
];
export const linkLimiter = [ip, limiter('send', 5, byAccount)];
export const loginLimiter = [ip, limiter('verify', 15, byAccount)];
export const reportLimiter = limiter('report', 10, (req) => req.userId!, 60);
export const adminStepLimiter = limiter('step', 10, (req) => req.adminId!);
