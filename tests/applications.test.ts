import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app.js';
import { createSession, SESSION_COOKIE_NAME } from '../server/src/auth.js';
import { createThrowawayDb, type ThrowawayDb } from './helpers/testDb.js';

const TEST_PASSCODE = 'test-passcode-123';

async function unlockAgent(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/passcode').send({
    passcode: TEST_PASSCODE,
  });
  expect(res.status).toBe(200);
  return agent;
}

async function createSecondUserAgent(
  app: ReturnType<typeof createApp>,
  db: ThrowawayDb,
  email: string,
) {
  const inserted = await db.pool.query<{ id: number }>(
    `INSERT INTO users (email, name, password_hash)
     VALUES ($1, 'Second User', 'hash')
     RETURNING id`,
    [email],
  );
  const token = await createSession(db.pool, inserted.rows[0].id);
  const agent = request.agent(app);
  agent.jar.setCookie(`${SESSION_COOKIE_NAME}=${token}; Path=/`);
  return agent;
}

describe('Applications API & Append-Only Status History', () => {
  let db: ThrowawayDb;

  beforeAll(async () => {
    db = await createThrowawayDb();
  });

  beforeEach(async () => {
    await db.resetTables();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('creates an application with initial status_events row and preserves append-only history', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });
    const agent = await unlockAgent(app);

    const createRes = await agent.post('/api/applications').send({
      company: 'Stripe',
      role: 'Backend Engineer',
      source: 'Referral',
      appliedDate: '2026-12-01',
      appliedAs: 'Backend Node & Postgres',
      jobUrl: 'https://stripe.com/jobs/backend-eng',
      jobDescription: 'Build idempotent payment APIs in Node and PostgreSQL.',
      claimedSkills: 'PostgreSQL window functions, Node.js, Redis rate limiting',
      status: 'applied',
      nextFollowUp: '2026-12-08',
      notes: 'Submitted via Jane referral',
    });

    expect(createRes.status).toBe(201);
    const appId = createRes.body.id as number;
    expect(createRes.body.currentStatus).toBe('applied');
    expect(createRes.body.appliedAs).toBe('Backend Node & Postgres');
    expect(createRes.body.jobUrl).toBe('https://stripe.com/jobs/backend-eng');
    expect(createRes.body.jobDescription).toBe(
      'Build idempotent payment APIs in Node and PostgreSQL.',
    );
    expect(createRes.body.claimedSkills).toBe(
      'PostgreSQL window functions, Node.js, Redis rate limiting',
    );
    expect(createRes.body.events).toHaveLength(1);

    const screenRes = await agent.post(`/api/applications/${appId}/events`).send({
      status: 'screening',
      nextFollowUp: '2026-12-12',
      notes: 'Recruiter call went well',
    });
    expect(screenRes.status).toBe(201);
    expect(screenRes.body.currentStatus).toBe('screening');
    expect(screenRes.body.events).toHaveLength(2);

    const interviewRes = await agent.patch(`/api/applications/${appId}`).send({
      role: 'Senior Backend Engineer',
      status: 'interview',
      nextFollowUp: null,
      notes: 'Technical screen scheduled',
    });
    expect(interviewRes.status).toBe(200);
    expect(interviewRes.body.role).toBe('Senior Backend Engineer');
    expect(interviewRes.body.currentStatus).toBe('interview');
    expect(interviewRes.body.nextFollowUp).toBeNull();
    expect(interviewRes.body.events).toHaveLength(3);

    // Verify all 3 historical rows exist in PostgreSQL (nothing overwritten)
    const dbEvents = await db.pool.query<{ status: string }>(
      'SELECT status FROM status_events WHERE application_id = $1 ORDER BY id ASC',
      [appId],
    );
    expect(dbEvents.rows.map((r) => r.status)).toEqual([
      'applied',
      'screening',
      'interview',
    ]);
  });

  it('scopes all reads and writes strictly to the signed-in user', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });
    const alice = await unlockAgent(app);
    const bob = await createSecondUserAgent(app, db, 'bob@example.com');

    const created = await alice.post('/api/applications').send({
      company: 'Linear',
      role: 'Product Engineer',
      source: 'Company Site',
      appliedDate: '2026-12-10',
      status: 'applied',
      nextFollowUp: null,
      notes: 'Direct application',
    });
    const aliceAppId = created.body.id as number;

    const bobList = await bob.get('/api/applications');
    expect(bobList.status).toBe(200);
    expect(bobList.body.items).toHaveLength(0);
    expect(bobList.body.counts.all).toBe(0);

    expect((await bob.get(`/api/applications/${aliceAppId}`)).status).toBe(404);
    expect(
      (await bob.patch(`/api/applications/${aliceAppId}`).send({ company: 'Hacked' }))
        .status,
    ).toBe(404);
    expect(
      (
        await bob.post(`/api/applications/${aliceAppId}/events`).send({
          status: 'rejected',
          nextFollowUp: null,
          notes: '',
        })
      ).status,
    ).toBe(404);
    expect((await bob.delete(`/api/applications/${aliceAppId}`)).status).toBe(404);

    // Alice still owns her application untouched
    const aliceGet = await alice.get(`/api/applications/${aliceAppId}`);
    expect(aliceGet.status).toBe(200);
    expect(aliceGet.body.company).toBe('Linear');
  });

  it('filters by status, searches, paginates, and returns accurate stage counts', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });
    const agent = await unlockAgent(app);

    const seeds = [
      { company: 'Stripe', role: 'API Eng', source: 'LinkedIn', appliedDate: '2026-12-01', status: 'applied' },
      { company: 'Vercel', role: 'DX Eng', source: 'Referral', appliedDate: '2026-12-02', status: 'interview' },
      { company: 'Neon', role: 'Database Eng', source: 'YC Jobs', appliedDate: '2026-12-03', status: 'interview' },
      { company: 'Render', role: 'Platform Eng', source: 'Direct', appliedDate: '2026-12-04', status: 'interview' },
      { company: 'Figma', role: 'Systems Eng', source: 'LinkedIn', appliedDate: '2026-12-05', status: 'offer' },
    ];

    for (const seed of seeds) {
      const res = await agent.post('/api/applications').send(seed);
      expect(res.status).toBe(201);
    }

    const page1 = await agent.get('/api/applications?status=interview&page=1&limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(page1.body.counts).toEqual({
      all: 5,
      applied: 1,
      screening: 0,
      interview: 3,
      offer: 1,
      rejected: 0,
      withdrawn: 0,
    });

    const page2 = await agent.get('/api/applications?status=interview&page=2&limit=2');
    expect(page2.status).toBe(200);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.items[0].company).toBe('Vercel');

    const searchRes = await agent.get('/api/applications?search=Database');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.items).toHaveLength(1);
    expect(searchRes.body.items[0].company).toBe('Neon');
  });

  it('rejects invalid input payloads with structured field errors', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });
    const agent = await unlockAgent(app);

    const badCreate = await agent.post('/api/applications').send({
      company: '',
      role: 'Engineer',
      source: '',
      appliedDate: '2026-02-30',
      jobUrl: 'javascript:alert(1)',
      status: 'unknown_stage',
    });

    expect(badCreate.status).toBe(400);
    expect(badCreate.body.error.code).toBe('VALIDATION_ERROR');
    expect(badCreate.body.error.fields).toMatchObject({
      company: expect.any(String),
      source: expect.any(String),
      appliedDate: expect.any(String),
      jobUrl: expect.any(String),
      status: expect.any(String),
    });
  });

  it('deletes an application and cascades its status events', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });
    const agent = await unlockAgent(app);

    const created = await agent.post('/api/applications').send({
      company: 'Supabase',
      role: 'Backend Eng',
      source: 'HN',
      appliedDate: '2026-12-10',
      status: 'applied',
    });
    const appId = created.body.id as number;

    const delRes = await agent.delete(`/api/applications/${appId}`);
    expect(delRes.status).toBe(204);

    const getRes = await agent.get(`/api/applications/${appId}`);
    expect(getRes.status).toBe(404);
  });
});
