import pg from 'pg';

const { Pool, types } = pg;

// Keep PostgreSQL DATE values (OID 1082) as ISO YYYY-MM-DD strings
// so local timezone offsets never shift applied_date or next_follow_up.
types.setTypeParser(1082, (value: string) => value);

export type DbPool = pg.Pool;

export function createPool(connectionString: string): pg.Pool {
  const needsSsl =
    connectionString.includes('neon.tech') ||
    connectionString.includes('sslmode=require') ||
    process.env.PGSSL === 'true';

  return new Pool({
    connectionString,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  });
}

let defaultPool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!defaultPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is required');
    }
    defaultPool = createPool(connectionString);
  }
  return defaultPool;
}

export async function closeDefaultPool(): Promise<void> {
  if (defaultPool) {
    await defaultPool.end();
    defaultPool = null;
  }
}
