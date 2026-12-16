import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app.js';
import { createThrowawayDb, type ThrowawayDb } from './helpers/testDb.js';

describe('Authentication & Session Cookies', () => {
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
    const app = createApp({ pool: db.pool });

    const meRes = await request(app).get('/api/auth/me');
    expect(meRes.status).toBe(401);

    const appsRes = await request(app).get('/api/applications');
    expect(appsRes.status).toBe(401);

    const followUpsRes = await request(app).get('/api/follow-ups');
    expect(followUpsRes.status).toBe(401);
  });

  it('registers a user with bcrypt hash and sets an httpOnly session cookie', async () => {
    const app = createApp({ pool: db.pool });
    const agent = request.agent(app);

    const registerRes = await agent.post('/api/auth/register').send({
      name: 'Adarsh',
      email: 'Adarsh@Example.com',
      password: 'supersecretpassword',
    });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.user).toMatchObject({
      name: 'Adarsh',
      email: 'adarsh@example.com',
    });
    expect(registerRes.body.user.password_hash).toBeUndefined();

    const setCookieHeader = registerRes.headers['set-cookie'];
    expect(Array.isArray(setCookieHeader)).toBe(true);
    expect(setCookieHeader[0]).toContain('jt_session=');
    expect(setCookieHeader[0]).toContain('HttpOnly');

    const dbUser = await db.pool.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE email = $1',
      ['adarsh@example.com'],
    );
    expect(dbUser.rows[0].password_hash).not.toBe('supersecretpassword');
    expect(
      await bcrypt.compare('supersecretpassword', dbUser.rows[0].password_hash),
    ).toBe(true);

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('adarsh@example.com');
  });

  it('rejects duplicate email registration case-insensitively', async () => {
    const app = createApp({ pool: db.pool });

    await request(app).post('/api/auth/register').send({
      name: 'First',
      email: 'dup@example.com',
      password: 'password123',
    });

    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Second',
      email: 'DUP@example.com',
      password: 'password123',
    });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('validates login credentials and revokes session on logout', async () => {
    const app = createApp({ pool: db.pool });

    await request(app).post('/api/auth/register').send({
      name: 'Ada',
      email: 'ada@example.com',
      password: 'correcthorsebattery',
    });

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'ada@example.com',
      password: 'wrongpassword',
    });
    expect(badLogin.status).toBe(401);

    const agent = request.agent(app);
    const goodLogin = await agent.post('/api/auth/login').send({
      email: 'ada@example.com',
      password: 'correcthorsebattery',
    });
    expect(goodLogin.status).toBe(200);

    const meBeforeLogout = await agent.get('/api/auth/me');
    expect(meBeforeLogout.status).toBe(200);

    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(204);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });
});
