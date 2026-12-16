import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type pg from 'pg';
import { errorHandler, notFoundHandler } from './errors.js';
import { createRequireAuth } from './middleware/requireAuth.js';
import { createApplicationsRouter } from './routes/applications.js';
import { createAuthRouter } from './routes/auth.js';
import { createFollowUpsRouter } from './routes/followUps.js';
import { createIngestRouter } from './routes/ingest.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveClientDistDir(): string | null {
  const candidates = [
    path.resolve(__dirname, '../client/dist'),
    path.resolve(__dirname, '../../client/dist'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  return null;
}

export interface CreateAppOptions {
  pool: pg.Pool;
  serveClient?: boolean;
  passcode?: string;
  ingestApiKey?: string;
}

export function createApp({
  pool,
  serveClient = process.env.NODE_ENV === 'production',
  passcode,
  ingestApiKey,
}: CreateAppOptions): Express {
  const app = express();
  const requireAuth = createRequireAuth(pool);

  app.set('trust proxy', 1);
  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', createAuthRouter(pool, passcode));
  app.use('/api/ingest', createIngestRouter(pool, ingestApiKey));
  app.use('/api/applications', requireAuth, createApplicationsRouter(pool));
  app.use('/api/follow-ups', requireAuth, createFollowUpsRouter(pool));

  app.use('/api', notFoundHandler);

  if (serveClient) {
    const clientDistDir = resolveClientDistDir();
    if (clientDistDir) {
      app.use(express.static(clientDistDir));
      app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api')) {
          next();
          return;
        }
        res.sendFile(path.join(clientDistDir, 'index.html'));
      });
    }
  }

  app.use(errorHandler);

  return app;
}
