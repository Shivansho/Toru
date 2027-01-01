import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server as HttpServer } from 'http';
import { parseCookie } from 'cookie';
import { PrismaClient } from '@prisma/client';
import { ClientEventSchemas, hasCurrentConsent } from '@shared/core';
import { redisClient as redis } from './redis';
import { getSessionUser } from './services/auth';
import { encrypt } from './crypto';
import { DATA_ENCRYPTION_KEY } from './config';
import { moderateMessage } from './services/moderation';
import { isCompatible, MatchCandidate, MatchFilter } from './services/matcher';

const db = new PrismaClient();
const active = (uid: string) => 'active_session:' + uid;
const connected = (uid: string) => 'active_socket:' + uid;
const pair = (a: string, b: string) => 'recent:' + [a, b].sort().join(':');
const blocked = (a: string, b: string) =>
  db.block.findFirst({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
  });
const release = (key: string, id: string) =>
  redis.eval(
    "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0",
    1,
    key,
    id,
  );
const localRules = { analyze: async () => [] };

export function setupSocketIO(server: HttpServer) {
  const origins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000').split(',');
  const io = new Server(server, {
    cors: { origin: origins, credentials: true },
    allowRequest: (req, done) => done(null, !req.headers.origin || origins.includes(req.headers.origin)),
  });
  io.adapter(createAdapter(redis.duplicate(), redis.duplicate()));
  io.use(async (socket, next) => {
    try {
      const sid = parseCookie(socket.request.headers.cookie || '').sessionId;
      const uid = sid && (await getSessionUser(sid));
      if (!uid) return next(Error('Authentication error'));
      const u = await db.user.findUnique({
        where: { id: uid },
        include: { consents: true, profile: true, college: true },
      });
      if (!u || u.status !== 'ACTIVE' || u.college.status !== 'ACTIVE')
        return next(Error('Account unavailable'));
      if (!u.ageVerified || !u.profile || !hasCurrentConsent(u.consents))
        return next(Error('Incomplete onboarding'));
      if (!(await redis.set(connected(uid), socket.id, 'EX', 75, 'NX')))
        return next(Error('Session active elsewhere'));
      socket.data = { uid, sid, campus: u.collegeId, year: u.joiningYear, alias: u.profile.alias };
      next();
    } catch {
      next(Error('Connection unavailable'));
    }
  });

  io.on('connection', (socket) => {
    const { uid, sid, campus, year, alias } = socket.data as {
      uid: string;
      sid: string;
      campus: string;
      year: number;
      alias: string;
    };
    const room = 'college:' + campus,
      queue = 'waiting:' + campus;
    const failure = (message: string, code = 'CHAT_ERROR') => {
      socket.emit('error', { message, code });
    };
    const offline = () => {
      failure('Please sign in again.', 'EXPIRED');
      socket.disconnect(true);
    };
    const guard = async () => {
      if ((await getSessionUser(sid)) !== uid || (await redis.get(connected(uid))) !== socket.id)
        return false;
      return !!(await db.user.findFirst({
        where: { id: uid, status: 'ACTIVE', college: { id: campus, status: 'ACTIVE' } },
        select: { id: true },
      }));
    };
    const count = async () => io.to(room).emit('online-count', (await io.in(room).allSockets()).size);
    const presence = setInterval(async () => {
      try {
        if (!(await guard())) return offline();
        await redis.expire(connected(uid), 75);
      } catch {
        offline();
      }
    }, 20000);
    const current = async () => {
      const id = await redis.get(active(uid));
      if (!id) return null;
      const row = await db.chatSession.findFirst({
        where: { id, collegeId: campus, endedAt: null, OR: [{ userAId: uid }, { userBId: uid }] },
      });
      if (!row) {
        await release(active(uid), id);
        return null;
      }
      const peer = row.userAId === uid ? row.userBId : row.userAId;
      return { id, peer };
    };
    const end = async (reason: string, expected?: string) => {
      const chat = await current();
      if (!chat || (expected && expected !== chat.id)) return;
      const { id, peer } = chat;
      if (
        !(
          await db.chatSession.updateMany({
            where: { id, endedAt: null },
            data: { endedAt: new Date() },
          })
        ).count
      )
        return;
      await Promise.all([
        release(active(uid), id),
        release(active(peer), id),
        redis.set(pair(uid, peer), '1', 'EX', 600),
      ]);
      const other = await redis.get(connected(peer));
      if (other) io.to(other).emit('match:ended', { reason, sessionId: id });
      socket.emit('match:ended', { reason, sessionId: id });
    };
    let offer: ReturnType<typeof setTimeout> | undefined;
    async function search(filter: MatchFilter) {
      if (await current()) return;
      const me: MatchCandidate = { userId: uid, joiningYear: year, filter, timestamp: Date.now() };
      const entry = JSON.stringify(me);
      await redis.hset(queue, uid, entry);
      await redis.expire(queue, 7200);
      const candidates: MatchCandidate[] = (await redis.hvals(queue)).map((value) => JSON.parse(value));
      for (const other of candidates.sort((a, b) => a.timestamp - b.timestamp)) {
        const peer = other.userId;
        if (peer === uid || !isCompatible(me, other)) continue;
        const target = await redis.get(connected(peer));
        if (!target) {
          await redis.hdel(queue, peer);
          continue;
        }
        if ((await redis.exists(pair(uid, peer))) || (await blocked(uid, peer))) continue;
        if (!(await db.user.findFirst({ where: { id: peer, collegeId: campus, status: 'ACTIVE' } })))
          continue;
        // Only one worker may claim these exact queue entries.
        const claimed = await redis.eval(
          "if redis.call('hget',KEYS[1],ARGV[1])==ARGV[3] and redis.call('hget',KEYS[1],ARGV[2])==ARGV[4] and redis.call('exists',KEYS[2],KEYS[3])==0 then redis.call('hdel',KEYS[1],ARGV[1],ARGV[2]); return 1 end return 0",
          3,
          queue,
          active(uid),
          active(peer),
          uid,
          peer,
          entry,
          JSON.stringify(other),
        );
        if (!claimed) continue;
        const chat = await db.chatSession.create({
          data: { collegeId: campus, userAId: uid, userBId: peer },
        });
        await redis
          .multi()
          .set(active(uid), chat.id, 'EX', 7200)
          .set(active(peer), chat.id, 'EX', 7200)
          .exec();
        io.to(target).to(socket.id).emit('match:joined', { sessionId: chat.id });
        return;
      }
      clearTimeout(offer);
      if (filter !== 'ANY')
        offer = setTimeout(() => {
          redis
            .hexists(queue, uid)
            .then((waiting) => {
              if (waiting) socket.emit('match:widen-offer', {});
            })
            .catch(() => {});
        }, 25000);
    }
    async function send(text: string, global: boolean) {
      const body = text.trim();
      if (!body) return failure('Type a message.');
      const result = await moderateMessage(body, campus, localRules);
      if (result.decision !== 'allow')
        return failure(result.reasons[0] || 'Message held by moderation.', 'MOD_REJECT');
      if (global) {
        const msg = await db.globalMessage.create({ data: { collegeId: campus, userId: uid, body } });
        const blocks = await db.block.findMany({
          where: { OR: [{ blockerId: uid }, { blockedId: uid }] },
        });
        const excluded = blocks.map(
          (b) => 'account:' + (b.blockerId === uid ? b.blockedId : b.blockerId),
        );
        io.to(room)
          .except(excluded)
          .emit('global:receive', { id: msg.id, body, alias, createdAt: msg.createdAt.toISOString() });
        return;
      }
      const chat = await current();
      if (!chat) return failure('This chat has ended.');
      const { id, peer } = chat;
      if (await blocked(uid, peer)) return end('Chat closed');
      const other = await redis.get(connected(peer));
      if (!other || (await redis.get(active(peer))) !== id)
        return failure('Your partner is reconnecting. Try again shortly.');
      const msg = await db.sessionMessage.create({
        data: { sessionId: id, senderId: uid, body: encrypt(body, DATA_ENCRYPTION_KEY) },
      });
      const event = { id: msg.id, body, createdAt: msg.createdAt.toISOString(), sessionId: id };
      io.to(other).emit('session:receive', event);
      socket.emit('session:receive', { ...event, mine: true });
    }
    async function handle(name: string, payload: unknown) {
      if (!socket.connected) return;
      const key = 'events:' + uid;
      const hits = await redis.incr(key);
      if (hits === 1) await redis.expire(key, 10);
      if (hits > 50) {
        failure('Rate limit exceeded', 'FLOODING');
        socket.disconnect(true);
        return;
      }
      if (!Object.hasOwn(ClientEventSchemas, name)) return failure('Unknown event');
      const parsed = ClientEventSchemas[name as keyof typeof ClientEventSchemas].safeParse(
        payload ?? {},
      );
      if (!parsed.success) return failure('Check the message length and try again.');
      if (name === 'heartbeat') return;
      if (!(await guard())) return offline();
      const data = parsed.data;
      if (name === 'match:search' && 'filter' in data) await search(data.filter as MatchFilter);
      if (name === 'match:cancel') {
        clearTimeout(offer);
        await redis.hdel(queue, uid);
        await end('Cancelled');
      }
      if (name === 'match:leave' || name === 'match:skip') await end('Chat ended');
      if (name === 'match:skip') await search('ANY');
      if ((name === 'global:send' || name === 'session:message') && 'body' in data)
        await send(data.body as string, name === 'global:send');
      if (name === 'session:typing' && 'isTyping' in data) {
        const chat = await current();
        if (!chat || (await blocked(uid, chat.peer))) return;
        const id = await redis.get(connected(chat.peer));
        if (id) io.to(id).emit('session:typing', { isTyping: data.isTyping, sessionId: chat.id });
      }
    }
    socket.join([room, 'account:' + uid]);
    socket.join('login:' + sid);
    let chain = Promise.resolve()
      .then(async () => {
        await count();
        const chat = await current();
        if (chat) socket.emit('match:joined', { sessionId: chat.id });
      })
      .catch(() => {
        offline();
      });
    socket.onAny((name, payload) => {
      chain = chain
        .then(() => handle(name, payload))
        .catch(() => {
          failure('Chat unavailable. Try again.');
        });
    });
    socket.on('disconnect', () => {
      clearInterval(presence);
      clearTimeout(offer);
      void (async () => {
        if (!(await release(connected(uid), socket.id))) return;
        await redis.hdel(queue, uid);
        await count();
        const chat = await current();
        if (chat)
          setTimeout(() => {
            redis
              .get(connected(uid))
              .then((id) => (id ? undefined : end('Partner disconnected', chat.id)))
              .catch(() => {});
          }, 15000).unref();
      })().catch(() => {});
    });
  });
  return io;
}
