import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { app } from '../index';
import { PrismaClient } from '@prisma/client';
import { redisClient } from '../redis';
import { hashEmail } from '../crypto';
import { EMAIL_HASH_PEPPER } from '../config';
import { campusConfig } from '../campus';
import { sendAccountLink } from '../mailer';
import { parseCollegeEmail } from '@shared/core';

vi.mock('../mailer', () => ({ sendAccountLink: vi.fn().mockResolvedValue(undefined) }));
const mail = vi.mocked(sendAccountLink);
const db = new PrismaClient();
const campus = campusConfig('Test Campus', 'college.example');
const year = String(new Date().getUTCFullYear() - 1);
const password = randomBytes(20).toString('hex');
const email = 'first.last_cs.h' + year.slice(-2) + '@college.example';
const emailHash = hashEmail(email, EMAIL_HASH_PEPPER);
async function link(purpose = 'register') {
  const calls = mail.mock.calls.length;
  const res = await request(app).post('/auth/request-link').send({ email, purpose }).expect(200);
  expect(JSON.stringify(res.body)).not.toContain(email);
  await vi.waitFor(() => expect(mail).toHaveBeenCalledTimes(calls + 1));
  const url = new URL(mail.mock.calls[calls][1]);
  expect(url.search).toBe('');
  return url.hash.split('=')[1];
}
async function activate() {
  const token = await link();
  const agent = request.agent(app);
  await agent.post('/auth/set-password').send({ password, token }).expect(200);
  expect(await db.user.count()).toBe(0);
  await agent.post('/onboarding/age-check').send({ dob: '2000-03-01' }).expect(200);
  return agent;
}
describe('Password accounts', () => {
  beforeAll(async () => {
    await db.college.create({ data: campus });
  });
  beforeEach(async () => {
    await db.user.deleteMany();
    await db.bannedHash.deleteMany();
    await redisClient.flushdb();
    mail.mockClear();
  });
  it('reads both year formats and preserves branch and subbranch', () => {
    for (const branch of ['cs', 'cse'])
      for (const suffix of [year, year.slice(-2)])
        expect(
          parseCollegeEmail(
            'aa.bb_' + branch + '.aiml' + suffix + '@college.example',
            campus,
            new Date(),
          ),
        ).toEqual({ type: 'student', branch, programme: 'aiml', joiningYear: Number(year) });
    expect(parseCollegeEmail('aa.bb_cs.25@college.example', campus, new Date()).type).toBe('rejected');
  });
  it('sends nothing for staff, unlisted branches, alumni, unknown domains, bans or missing accounts', async () => {
    await db.bannedHash.create({ data: { hash: emailHash, type: 'EMAIL', reason: 'test' } });
    for (const address of [
      email,
      'aa.bb@college.example',
      email.replace('cs', 'it'),
      'aa.bb_cs.h01@college.example',
      email.replace('college', 'other'),
    ]) {
      await request(app)
        .post('/auth/request-link')
        .send({ email: address, purpose: 'register' })
        .expect(200);
    }
    await request(app).post('/auth/request-link').send({ email, purpose: 'reset' }).expect(200);
    expect(mail).not.toHaveBeenCalled();
  });
  it('rejects login by OTP and short passwords', async () => {
    await request(app).post('/auth/verify-otp').send({ email }).expect(404);
    await request(app)
      .post('/auth/set-password')
      .send({ token: await link(), password: 'bad' })
      .expect(400);
  });
  it('expires links and rejects superseded links and replays', async () => {
    const first = await link();
    const token = await link();
    const submit = (token: string) => request(app).post('/auth/set-password').send({ password, token });
    await submit(first).expect(401);
    const keys = await redisClient.keys('link:*');
    expect(await redisClient.ttl(keys[0])).toBeLessThanOrEqual(900);
    await submit(token).expect(200);
    await submit(token).expect(401);
    const expired = await link();
    await redisClient.del(...(await redisClient.keys('link:*')));
    await submit(expired).expect(401);
  });
  it('stores a digest only, signs in, and revokes sessions on recovery', async () => {
    const agent = await activate();
    const credential = await db.studentCredential.findFirstOrThrow();
    expect(credential.passwordHash).not.toContain(password);
    const other = request.agent(app);
    await other.post('/auth/login').send({ email, password }).expect(200);
    const token = await link('reset');
    await agent.get('/auth/me').expect(200);
    await request(app)
      .post('/auth/set-password')
      .send({ token, password: password + '!' })
      .expect(200);
    await agent.get('/auth/me').expect(401);
    await other.get('/auth/me').expect(401);
    await request(app).post('/auth/login').send({ email, password }).expect(401);
    await request(app)
      .post('/auth/login')
      .send({ email, password: password + '!' })
      .expect(200);
  });
  it('enforces the age gate before saving credentials', async () => {
    const agent = request.agent(app);
    await agent
      .post('/auth/set-password')
      .send({ password, token: await link() })
      .expect(200);
    await agent
      .post('/onboarding/age-check')
      .send({ dob: Number(year) - 12 + '-01-01' })
      .expect(200);
    expect(await db.studentCredential.count()).toBe(0);
    await agent.get('/auth/me').expect(401);
  });
  it('rate limits repeated email requests', async () => {
    for (let i = 0; i < 6; i++)
      await request(app)
        .post('/auth/request-link')
        .send({ email, purpose: 'reset' })
        .expect(i === 5 ? 429 : 200);
  });
});
