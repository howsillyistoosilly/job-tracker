import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app.js';
import { createThrowawayDb, type ThrowawayDb } from './helpers/testDb.js';

const TEST_PASSCODE = 'test-passcode-123';
const TEST_INGEST_KEY = 'instinct-test-ingest-key-xyz';

describe('Ingest API Key Endpoint', () => {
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

  it('fails closed when INGEST_API_KEY is not configured', async () => {
    const previous = process.env.INGEST_API_KEY;
    delete process.env.INGEST_API_KEY;
    try {
      const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });
      const res = await request(app)
        .post('/api/ingest/application')
        .set('Authorization', `Bearer ${TEST_INGEST_KEY}`)
        .send({ company: 'Acme', role: 'Engineer' });

      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('INGEST_NOT_CONFIGURED');
    } finally {
      if (previous !== undefined) {
        process.env.INGEST_API_KEY = previous;
      }
    }
  });

  it('rejects missing or invalid bearer tokens and isolates ingest key from passcode auth', async () => {
    const app = createApp({
      pool: db.pool,
      passcode: TEST_PASSCODE,
      ingestApiKey: TEST_INGEST_KEY,
    });

    const missingRes = await request(app)
      .post('/api/ingest/application')
      .send({ company: 'Acme', role: 'Engineer' });
    expect(missingRes.status).toBe(401);

    const wrongRes = await request(app)
      .post('/api/ingest/application')
      .set('Authorization', 'Bearer wrong-key')
      .send({ company: 'Acme', role: 'Engineer' });
    expect(wrongRes.status).toBe(401);

    const passcodeRes = await request(app)
      .post('/api/auth/passcode')
      .send({ passcode: TEST_INGEST_KEY });
    expect(passcodeRes.status).toBe(401);
  });

  it('upserts idempotently via externalId, preserves status history, and shows up in authenticated UI queries', async () => {
    const app = createApp({
      pool: db.pool,
      passcode: TEST_PASSCODE,
      ingestApiKey: TEST_INGEST_KEY,
    });

    const firstRes = await request(app)
      .post('/api/ingest/application')
      .set('Authorization', `Bearer ${TEST_INGEST_KEY}`)
      .send({
        externalId: 'thread-abc-123',
        company: 'Vercel',
        role: 'Full-Stack Engineer',
        source: 'Email',
        appliedDate: '2026-12-16',
        appliedAs: 'Full-Stack React/Node',
        jobUrl: 'https://vercel.com/careers/fullstack',
        jobDescription: 'Build edge & Next.js developer workflows.',
        claimedSkills: 'React 19, TypeScript, Express, PostgreSQL, Neon',
        status: 'applied',
        nextFollowUp: '2026-12-23',
        notes: 'Sent intro email with portfolio link',
      });

    expect(firstRes.status).toBe(201);
    expect(firstRes.body.action).toBe('created');
    expect(firstRes.body.externalId).toBe('thread-abc-123');
    expect(firstRes.body.application).toMatchObject({
      company: 'Vercel',
      role: 'Full-Stack Engineer',
      appliedAs: 'Full-Stack React/Node',
      currentStatus: 'applied',
      nextFollowUp: '2026-12-23',
    });
    expect(firstRes.body.application.events).toHaveLength(1);

    // Repeating same payload should not duplicate application or status_events
    const repeatRes = await request(app)
      .post('/api/ingest/application')
      .set('Authorization', `Bearer ${TEST_INGEST_KEY}`)
      .send({
        externalId: 'thread-abc-123',
        company: 'Vercel',
        role: 'Full-Stack Engineer',
        source: 'Email',
        appliedDate: '2026-12-16',
        status: 'applied',
        nextFollowUp: '2026-12-23',
        notes: 'Sent intro email with portfolio link',
      });

    expect(repeatRes.status).toBe(200);
    expect(repeatRes.body.action).toBe('unchanged');
    expect(repeatRes.body.application.events).toHaveLength(1);

    // Stage update via follow-up email appends a second status_events row
    const updateRes = await request(app)
      .post('/api/ingest/application')
      .set('Authorization', `Bearer ${TEST_INGEST_KEY}`)
      .send({
        externalId: 'thread-abc-123',
        company: 'Vercel',
        role: 'Full-Stack Engineer',
        source: 'Email',
        appliedDate: '2026-12-16',
        status: 'screening',
        nextFollowUp: '2026-12-20',
        notes: 'Recruiter replied to schedule 30m screen',
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.action).toBe('updated');
    expect(updateRes.body.application.currentStatus).toBe('screening');
    expect(updateRes.body.application.events).toHaveLength(2);

    // Verify owner sees it after unlocking with passcode
    const agent = request.agent(app);
    await agent.post('/api/auth/passcode').send({ passcode: TEST_PASSCODE }).expect(200);
    const listRes = await agent.get('/api/applications').expect(200);
    expect(listRes.body.counts.all).toBe(1);
    expect(listRes.body.items[0]).toMatchObject({
      company: 'Vercel',
      currentStatus: 'screening',
      appliedAs: 'Full-Stack React/Node',
    });
  });

  it('validates payload fields and rejects bad URLs or statuses', async () => {
    const app = createApp({
      pool: db.pool,
      passcode: TEST_PASSCODE,
      ingestApiKey: TEST_INGEST_KEY,
    });

    const badRes = await request(app)
      .post('/api/ingest/application')
      .set('Authorization', `Bearer ${TEST_INGEST_KEY}`)
      .send({
        company: '',
        role: 'Engineer',
        jobUrl: 'javascript:alert(1)',
        status: 'ghosted',
      });

    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(badRes.body.error.fields).toHaveProperty('company');
    expect(badRes.body.error.fields).toHaveProperty('jobUrl');
    expect(badRes.body.error.fields).toHaveProperty('status');
  });
});
