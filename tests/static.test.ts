import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app.js';
import { createThrowawayDb, type ThrowawayDb } from './helpers/testDb.js';

describe('Production Static Serving & Healthcheck', () => {
  let db: ThrowawayDb;

  beforeAll(async () => {
    db = await createThrowawayDb();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('serves health check and built React SPA fallback without hijacking /api routes', async () => {
    const app = createApp({ pool: db.pool, serveClient: true });

    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body).toEqual({ status: 'ok' });

    const api404 = await request(app).get('/api/does-not-exist');
    expect(api404.status).toBe(404);
    expect(api404.body.error.code).toBe('NOT_FOUND');

    const rootRes = await request(app).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.headers['content-type']).toContain('text/html');

    const spaFallbackRes = await request(app).get('/applications/42');
    expect(spaFallbackRes.status).toBe(200);
    expect(spaFallbackRes.headers['content-type']).toContain('text/html');
  });
});
