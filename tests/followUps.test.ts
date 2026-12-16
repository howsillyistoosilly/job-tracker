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

describe('Follow-ups SQL Query & Endpoint', () => {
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

  it('returns only due today and overdue applications based on each application’s newest status_event', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });
    const alice = await unlockAgent(app);
    const bob = await createSecondUserAgent(app, db, 'bob@example.com');

    // Overdue by 5 days relative to 2026-12-17
    await alice.post('/api/applications').send({
      company: 'Overdue Corp',
      role: 'SWE',
      source: 'LinkedIn',
      appliedDate: '2026-12-01',
      status: 'applied',
      nextFollowUp: '2026-12-12',
      notes: 'Ping recruiter',
    });

    // Due today relative to 2026-12-17
    await alice.post('/api/applications').send({
      company: 'Today Inc',
      role: 'Backend Eng',
      source: 'Referral',
      appliedDate: '2026-12-10',
      status: 'screening',
      nextFollowUp: '2026-12-17',
      notes: 'Follow up after screen',
    });

    // Future follow-up -> excluded
    await alice.post('/api/applications').send({
      company: 'Future Labs',
      role: 'Full Stack',
      source: 'Direct',
      appliedDate: '2026-12-15',
      status: 'applied',
      nextFollowUp: '2026-12-24',
      notes: 'Wait until next week',
    });

    // Initially overdue, then superseded by a newer event clearing nextFollowUp -> excluded
    const resolved = await alice.post('/api/applications').send({
      company: 'Resolved Co',
      role: 'Platform Eng',
      source: 'HN',
      appliedDate: '2026-12-02',
      status: 'applied',
      nextFollowUp: '2026-12-10',
      notes: 'Need to follow up',
    });
    await alice.post(`/api/applications/${resolved.body.id}/events`).send({
      status: 'interview',
      nextFollowUp: '2026-12-28',
      notes: 'Scheduled interview for late Dec',
    });

    // Other user's overdue application -> excluded for Alice
    await bob.post('/api/applications').send({
      company: 'Bobs Secret Co',
      role: 'Staff Eng',
      source: 'Referral',
      appliedDate: '2026-12-01',
      status: 'applied',
      nextFollowUp: '2026-12-05',
      notes: 'Bob only',
    });

    const res = await alice.get('/api/follow-ups?asOf=2026-12-17');
    expect(res.status).toBe(200);
    expect(res.body.overdueCount).toBe(1);
    expect(res.body.dueTodayCount).toBe(1);
    expect(res.body.items).toHaveLength(2);

    expect(res.body.items[0]).toMatchObject({
      company: 'Overdue Corp',
      urgency: 'overdue',
      daysOverdue: 5,
      nextFollowUp: '2026-12-12',
    });
    expect(res.body.items[1]).toMatchObject({
      company: 'Today Inc',
      urgency: 'due_today',
      daysOverdue: 0,
      nextFollowUp: '2026-12-17',
    });
  });

  it('rejects invalid asOf date query parameter', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });
    const agent = await unlockAgent(app);

    const res = await agent.get('/api/follow-ups?asOf=not-a-date');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
