import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type pg from 'pg';
import { errorHandler, notFoundHandler } from './errors.js';
import { createRequireAuth } from './middleware/requireAuth.js';
import { createApplicationsRouter } from './routes/applications.js';
import { createAuthRouter } from './routes/auth.js';
import { createFollowUpsRouter } from './routes/followUps.js';

export interface CreateAppOptions {
  pool: pg.Pool;
}

export function createApp({ pool }: CreateAppOptions): Express {
  const app = express();
  const requireAuth = createRequireAuth(pool);

  app.set('trust proxy', 1);
  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', createAuthRouter(pool));
  app.use('/api/applications', requireAuth, createApplicationsRouter(pool));
  app.use('/api/follow-ups', requireAuth, createFollowUpsRouter(pool));

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
