# Job Tracker

A full-stack job application tracker built with React 19, TypeScript, Express 5, and PostgreSQL (`pg`, no ORM).

**Live URL:** https://job-tracker-e5kz.onrender.com

## Architecture Highlights

- **Append-only status history (`status_events`)**: Nothing is overwritten when an application moves stages. Every stage update inserts a new row into `status_events` with `status`, `next_follow_up`, `notes`, and `occurred_at`.
- **Single-query derived state via window functions**: Both the current stage (`current_status`) and `next_follow_up` are derived from the newest event per application in one SQL query using `ROW_NUMBER() OVER (PARTITION BY application_id ORDER BY occurred_at DESC, id DESC)`, backed by a composite index `(application_id, occurred_at DESC, id DESC)`.
- **No ORM**: Explicit parameterized SQL via `pg`, a custom transactional migration runner (`server/src/migrate.ts`), and `DATE` type parsing preserved as ISO `YYYY-MM-DD` strings to prevent timezone drift.
- **Passcode session auth**: Single-owner passcode verification (`APP_PASSCODE`) using constant-time SHA-256 comparison + SHA-256-hashed 256-bit random session tokens stored in PostgreSQL `sessions` and delivered via `httpOnly`, `sameSite: 'lax'` cookies (`jt_session`). Every query scopes strictly by `user_id`.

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
| `POST` | `/api/auth/passcode` | Public | Verify `APP_PASSCODE` and set `jt_session` cookie for the owner account |
| `POST` | `/api/auth/logout` | Public | Revoke session token and clear `jt_session` cookie |
| `GET` | `/api/auth/me` | Required | Return active session user |
| `GET` | `/api/applications` | Required | Paginated applications list with `status`, `search`, `page`, `limit`, and per-stage `counts` |
| `POST` | `/api/applications` | Required | Create application and initial `status_events` row in one transaction |
| `GET` | `/api/applications/:id` | Required | Fetch application summary and full chronological `status_events` history |
| `PATCH` | `/api/applications/:id` | Required | Update application details (`company`, `role`, `source`, `appliedDate`) and optionally append a status event |
| `POST` | `/api/applications/:id/events` | Required | Append a new round/status event (`status`, `nextFollowUp`, `notes`) |
| `DELETE` | `/api/applications/:id` | Required | Delete application and cascade its `status_events` |
| `GET` | `/api/follow-ups` | Required | Single SQL query returning overdue and due-today applications (`?asOf=YYYY-MM-DD` optional) |
| `POST` | `/api/ingest/application` | Bearer `INGEST_API_KEY` | Idempotent bot/agent upsert keyed by `(externalSource, externalId)` without needing UI passcode or DB credentials |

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
   - `APP_PASSCODE=<your private unlock passcode>`
   - `INGEST_API_KEY=<random secret bearer key for automated ingest>`
4. On startup, `npm start` runs `runMigrations()` automatically before Express begins listening and serving `client/dist`.

## Google Sheet Sync (GitHub Actions Cron)

[`.github/workflows/sync-google-sheet.yml`](.github/workflows/sync-google-sheet.yml) runs hourly (`0 * * * *`) and manually via `workflow_dispatch` to sync rows from a Google Sheet into Neon PostgreSQL without overwriting status history (`status_events` rows are appended only when `status`, `next_follow_up`, or `notes` change).

### Premade Google Sheet Tabs (`Applications!A:Z`)

The linked **Job Tracker** workbook contains 5 tabs for manual edits, email automation bots, and AI agents:

1. **`Applications`** *(synced hourly to Neon Postgres)*: `External ID`, `Company`, `Role`, `Source`, `Applied Date`, `Applied As`, `Job URL`, `Status`, `Next Follow-up`, `Job Description`, `Said I Know`, `Notes`, `Mail Thread ID`
2. **`Email Log`**: `Email ID`, `Thread ID`, `Received At`, `From`, `Subject`, `Company`, `Role`, `Detected Stage`, `Follow-up Date`, `Summary`, `Action Needed`, `Synced to Applications`
3. **`Rounds & Interviews`**: `Application External ID`, `Company`, `Round`, `Date`, `Interviewer`, `Stage`, `Questions Asked`, `What I Claimed`, `Next Follow-up`, `Outcome / Notes`
4. **`Follow-up Queue`**: live `FILTER` formula pulling active overdue/today follow-ups from `Applications`
5. **`Resume & Tracks`**: reference table of resume tracks (`Track / Applied As`, `Target Roles`, `Resume Link`, `Core Skills Claimed`, `Key Projects & Metrics`, `Notes`)

Header matching on `Applications` is case-insensitive and flexible (`Company`, `Role`, `Source`, `Applied Date`, `Applied As`, `Job URL`, `Status`, `Next Follow-up`, `Job Description`, `Said I Know` / `Claimed Skills`, `Notes`, `External ID`).

### Repository Secrets

`DATABASE_URL`, `GOOGLE_SHEET_ID`, `GOOGLE_SHEET_RANGE`, and `GOOGLE_SERVICE_ACCOUNT_JSON` are configured in GitHub repository secrets. Supported variables:

- `SYNC_USER_EMAIL` *(optional when only one user row exists)*: email of the Job Tracker owner user
- **Option 1 (Private Sheet via Service Account):**
  - `GOOGLE_SHEET_ID`: spreadsheet ID from the sheet URL
  - `GOOGLE_SERVICE_ACCOUNT_JSON`: service account JSON key (raw or base64); share the Google Sheet with the service account's `client_email`
  - `GOOGLE_SHEET_RANGE` *(optional)*: defaults to `Applications!A:Z`
- **Option 2 (Published CSV):**
  - `GOOGLE_SHEET_CSV_URL`: published CSV export URL from Google Sheets
