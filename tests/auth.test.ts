import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app.js';
import { createThrowawayDb, type ThrowawayDb } from './helpers/testDb.js';

const TEST_PASSCODE = 'test-passcode-123';

describe('Passcode Authentication & Session Cookies', () => {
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

  it('rejects unauthenticated access to protected endpoints', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });

    const meRes = await request(app).get('/api/auth/me');
    expect(meRes.status).toBe(401);

    const appsRes = await request(app).get('/api/applications');
    expect(appsRes.status).toBe(401);

    const followUpsRes = await request(app).get('/api/follow-ups');
    expect(followUpsRes.status).toBe(401);
  });

  it('disables open user registration', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });

    const res = await request(app).post('/api/auth/register').send({
      name: 'Stranger',
      email: 'stranger@example.com',
      password: 'password123',
    });

    expect(res.status).toBe(404);
  });

  it('rejects wrong or empty passcodes', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });

    const emptyRes = await request(app).post('/api/auth/passcode').send({
      passcode: '',
    });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.error.code).toBe('VALIDATION_ERROR');

    const wrongRes = await request(app).post('/api/auth/passcode').send({
      passcode: '0000000',
    });
    expect(wrongRes.status).toBe(401);
    expect(wrongRes.body.error.code).toBe('INVALID_PASSCODE');
  });

  it('unlocks with valid passcode, sets httpOnly session cookie, and revokes on logout', async () => {
    const app = createApp({ pool: db.pool, passcode: TEST_PASSCODE });
    const agent = request.agent(app);

    const unlockRes = await agent.post('/api/auth/passcode').send({
      passcode: TEST_PASSCODE,
    });

    expect(unlockRes.status).toBe(200);
    expect(unlockRes.body.user).toMatchObject({
      id: 1,
      email: 'owner@jobtracker.local',
    });

    const setCookieHeader = unlockRes.headers['set-cookie'];
    expect(Array.isArray(setCookieHeader)).toBe(true);
    expect(setCookieHeader[0]).toContain('jt_session=');
    expect(setCookieHeader[0]).toContain('HttpOnly');

    const meBeforeLogout = await agent.get('/api/auth/me');
    expect(meBeforeLogout.status).toBe(200);
    expect(meBeforeLogout.body.user.id).toBe(1);

    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(204);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });
});
