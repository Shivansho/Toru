import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { io as Client } from 'socket.io-client';
import { httpServer } from '../index';
import { PrismaClient } from '@prisma/client';
import { redisClient } from '../redis';
import { createSession } from '../services/auth';
import { decrypt } from '../crypto';

const prisma = new PrismaClient();

describe('1-on-1 Session Flow', () => {
  let port: number;
  let userA: any, userB: any, college: any;
  let sessionA: string, sessionB: string;
  let chatSessionId: string;

  beforeAll(async () => {
    if (!httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    }
    port = (httpServer.address() as any).port;

    college = await prisma.college.create({
      data: {
        name: 'Chat College',
        domains: ['chat.c'],
        studentPattern: '.*',
        staffPattern: '.*',
        programmeLengths: {},
        retentionSettings: {},
        status: 'ACTIVE',
      },
    });

    userA = await prisma.user.create({
      data: {
        collegeId: college.id,
        emailEncrypted: 'A',
        emailHash: 'c_chat_A',
        joiningYear: 2024,
        branch: 'cs',
        programme: 'cs',
        ageVerified: true,
        consents: {
          create: ['terms', 'privacy', 'guidelines'].map((document) => ({ document, version: 'v1.0' })),
        },
        profile: { create: { alias: 'AliasA' } },
      },
    });
    sessionA = await createSession(userA.id);

    userB = await prisma.user.create({
      data: {
        collegeId: college.id,
        emailEncrypted: 'B',
        emailHash: 'c_chat_B',
        joiningYear: 2024,
        branch: 'cs',
        programme: 'cs',
        ageVerified: true,
        consents: {
          create: ['terms', 'privacy', 'guidelines'].map((document) => ({ document, version: 'v1.0' })),
        },
        profile: { create: { alias: 'AliasB' } },
      },
    });
    sessionB = await createSession(userB.id);

    const chatSession = await prisma.chatSession.create({
      data: {
        collegeId: college.id,
        userAId: userA.id,
        userBId: userB.id,
      },
    });
    chatSessionId = chatSession.id;

    // Manually set active session in Redis to simulate matching engine output
    await redisClient.set(`active_session:${userA.id}`, chatSessionId);
    await redisClient.set(`active_session:${userB.id}`, chatSessionId);
  });

  afterAll(async () => {
    try {
      await prisma.sessionMessage.deleteMany();
      await prisma.chatSession.deleteMany();
      await prisma.profile.deleteMany();
      await prisma.consent.deleteMany();
      await prisma.user.deleteMany();
      await prisma.college.deleteMany();
    } catch (e) {}
  });

  const connectClient = (sessionId: string) =>
    Client(`http://localhost:${port}`, { extraHeaders: { cookie: `sessionId=${sessionId}` } });

  async function clients() {
    const a = connectClient(sessionA),
      b = connectClient(sessionB);
    await Promise.all(
      [a, b].map(
        (c) =>
          new Promise<void>((resolve, reject) =>
            c.once('connect', () => resolve()).once('connect_error', reject),
          ),
      ),
    );
    return { a, b };
  }
  it('delivers messages anonymously, encrypts storage, moderates contact data and relays typing', async () => {
    const { a, b } = await clients();
    try {
      const received = new Promise<{ body: string; id: string; createdAt: string }>((resolve) =>
        b.once('session:receive', resolve),
      );
      a.emit('session:message', { body: 'hello secret friend' });
      const msg = await received;
      expect(msg.body).toBe('hello secret friend');
      expect(msg).not.toHaveProperty('senderId');
      expect(msg.createdAt).toBeTruthy();
      const row = await prisma.sessionMessage.findUniqueOrThrow({ where: { id: msg.id } });
      expect(row.body).not.toContain(msg.body);
      expect(decrypt(row.body, process.env.DATA_ENCRYPTION_KEY!)).toBe(msg.body);
      const rejected = new Promise((resolve) => a.once('error', resolve));
      a.emit('session:message', { body: 'https://example.com' });
      expect(await rejected).toMatchObject({ code: 'MOD_REJECT' });
      const typing = new Promise((resolve) => b.once('session:typing', resolve));
      a.emit('session:typing', { isTyping: true });
      expect(await typing).toMatchObject({ isTyping: true });
    } finally {
      a.disconnect();
      b.disconnect();
    }
  });
});
