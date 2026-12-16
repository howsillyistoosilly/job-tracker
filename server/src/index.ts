import 'dotenv/config';
import { createApp } from './app.js';
import { closeDefaultPool, getPool } from './db.js';
import { runMigrations } from './migrate.js';

const port = Number.parseInt(process.env.PORT ?? '3001', 10);

async function start(): Promise<void> {
  const pool = getPool();
  await runMigrations(pool);

  const app = createApp({ pool });
  const server = app.listen(port, () => {
    console.log(`Server listening on http://localhost:${port}`);
  });

  const shutdown = async (): Promise<void> => {
    server.close(async () => {
      await closeDefaultPool();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
