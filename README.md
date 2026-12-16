# Job Tracker

A full-stack job application tracker built with React 19, TypeScript, Express 5, and PostgreSQL (`pg`, no ORM).

**Live URL:** _Not yet deployed — deploy this repo on Render with a Neon PostgreSQL database using the instructions below and replace this line with your `https://<service>.onrender.com` URL._

## Architecture Highlights

- **Append-only status history (`status_events`)**: Nothing is overwritten when an application moves stages. Every stage update inserts a new row into `status_events` with `status`, `next_follow_up`, `notes`, and `occurred_at`.
- **Single-query derived state via window functions**: Both the current stage (`current_status`) and `next_follow_up` are derived from the newest event per application in one SQL query using `ROW_NUMBER() OVER (PARTITION BY application_id ORDER BY occurred_at DESC, id DESC)`, backed by a composite index `(application_id, occurred_at DESC, id DESC)`.
- **No ORM**: Explicit parameterized SQL via `pg`, a custom transactional migration runner (`server/src/migrate.ts`), and `DATE` type parsing preserved as ISO `YYYY-MM-DD` strings to prevent timezone drift.
- **Session cookie auth**: `bcrypt` password hashing + SHA-256-hashed 256-bit random session tokens stored in PostgreSQL `sessions` and delivered via `httpOnly`, `sameSite: 'lax'` cookies (`jt_session`). Every query scopes strictly by `user_id`.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite
- **API:** Node 22 LTS, Express 5, `pg`, `bcrypt`, `cookie-parser`
- **Database:** PostgreSQL (Neon in production, local Postgres in dev/test)
- **Tests:** Vitest + Supertest against a throwaway Postgres database
- **Deploy:** Render free web service (Express serves the built React app)

## API Table

All `/api/applications*` and `/api/follow-ups` routes require a valid `jt_session` cookie and scope results to the authenticated user.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Database connectivity check (`{ status: "ok" }`) |
| `POST` | `/api/auth/register` | Public | Register user (`name`, `email`, `password`), sets `jt_session` cookie |
| `POST` | `/api/auth/login` | Public | Authenticate (`email`, `password`), sets `jt_session` cookie |
| `POST` | `/api/auth/logout` | Public | Revoke session token and clear `jt_session` cookie |
| `GET` | `/api/auth/me` | Required | Return signed-in user profile |
| `GET` | `/api/applications` | Required | Paginated applications list with `status`, `search`, `page`, `limit`, and per-stage `counts` |
| `POST` | `/api/applications` | Required | Create application and initial `status_events` row in one transaction |
| `GET` | `/api/applications/:id` | Required | Fetch application summary and full chronological `status_events` history |
| `PATCH` | `/api/applications/:id` | Required | Update application details (`company`, `role`, `source`, `appliedDate`) and optionally append a status event |
| `POST` | `/api/applications/:id/events` | Required | Append a new round/status event (`status`, `nextFollowUp`, `notes`) |
| `DELETE` | `/api/applications/:id` | Required | Delete application and cascade its `status_events` |
| `GET` | `/api/follow-ups` | Required | Single SQL query returning overdue and due-today applications (`?asOf=YYYY-MM-DD` optional) |

## Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   ```bash
   cp .env.example .env
   ```
   Update `DATABASE_URL` in `.env` (and `TEST_ADMIN_DATABASE_URL` for running tests).

3. **Create local database & run migrations:**
   ```bash
   createdb job_tracker
   npm run migrate
   ```

4. **Start API and Vite dev servers (in two terminals):**
   ```bash
   npm run dev
   npm run dev:client
   ```
   Vite runs on `http://localhost:5173` and proxies `/api` to Express on `http://localhost:3001`.

## Running Tests

The integration suite creates a fresh throwaway PostgreSQL database, runs all SQL migrations, executes Supertest requests against Express, and drops the throwaway database in `afterAll`.

```bash
npm test
```

## Deploying to Render + Neon

1. Create a PostgreSQL database on [Neon](https://neon.tech) and copy its pooled/direct connection string (`?sslmode=require`).
2. Create a new **Web Service** on [Render](https://render.com) connected to this GitHub repository (or use the included `render.yaml` Blueprint).
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. Set environment variables on Render:
   - `NODE_ENV=production`
   - `DATABASE_URL=<your Neon PostgreSQL connection string>`
4. On startup, `npm start` runs `runMigrations()` automatically before Express begins listening and serving `client/dist`.
