import cookieParser from 'cookie-parser';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type pg from 'pg';
import { errorHandler, notFoundHandler } from './errors.js';
import { createApplicationsRouter } from './routes/applications.js';

export interface CreateAppOptions {
  pool: pg.Pool;
}

async function ensureDefaultUserMiddleware(
  pool: pg.Pool,
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const existing = await pool.query<{ id: number }>(
    'SELECT id FROM users ORDER BY id ASC LIMIT 1',
  );
  if (existing.rows[0]) {
    res.locals.userId = existing.rows[0].id;
    next();
    return;
  }

  const inserted = await pool.query<{ id: number }>(
    `INSERT INTO users (email, name, password_hash)
     VALUES ('demo@jobtracker.local', 'Demo User', 'placeholder-hash')
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
  );
  res.locals.userId = inserted.rows[0].id;
  next();
}

export function createApp({ pool }: CreateAppOptions): Express {
  const app = express();

  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.use('/api/applications', (req, res, next) =>
    ensureDefaultUserMiddleware(pool, req, res, next),
  );
  app.use('/api/applications', createApplicationsRouter(pool));

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
