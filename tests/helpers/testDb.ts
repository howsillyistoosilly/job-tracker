import crypto from 'node:crypto';
import pg from 'pg';
import { createPool } from '../../server/src/db.js';
import { runMigrations } from '../../server/src/migrate.js';

export interface ThrowawayDb {
  dbName: string;
  pool: pg.Pool;
  resetTables: () => Promise<void>;
  destroy: () => Promise<void>;
}

function buildDatabaseUrl(adminUrl: string, dbName: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${dbName}`;
  return url.toString();
}

export async function createThrowawayDb(): Promise<ThrowawayDb> {
  const adminUrl =
    process.env.TEST_ADMIN_DATABASE_URL ?? 'postgresql://localhost:5432/postgres';
  const suffix = crypto.randomBytes(4).toString('hex');
  const dbName = `job_tracker_test_${Date.now()}_${suffix}`;

  const adminPool = new pg.Pool({ connectionString: adminUrl });
  await adminPool.query(`CREATE DATABASE "${dbName}"`);
  await adminPool.end();

  const testUrl = buildDatabaseUrl(adminUrl, dbName);
  const pool = createPool(testUrl);
  await runMigrations(pool);

  return {
    dbName,
    pool,
    async resetTables() {
      await pool.query(
        'TRUNCATE TABLE status_events, applications, sessions, users RESTART IDENTITY CASCADE',
      );
    },
    async destroy() {
      await pool.end();
      const cleanupPool = new pg.Pool({ connectionString: adminUrl });
      try {
        await cleanupPool.query(
          `
          SELECT pg_terminate_backend(pid)
          FROM pg_stat_activity
          WHERE datname = $1 AND pid <> pg_backend_pid()
          `,
          [dbName],
        );
        await cleanupPool.query(`DROP DATABASE IF EXISTS "${dbName}"`);
      } finally {
        await cleanupPool.end();
      }
    },
  };
}
