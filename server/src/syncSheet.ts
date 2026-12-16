import crypto from 'node:crypto';
import 'dotenv/config';
import type pg from 'pg';
import { createPool } from './db.js';
import { runMigrations } from './migrate.js';
import {
  gridToSheetRows,
  parseCsv,
  syncSheetRowsForUser,
} from './queries/syncSheet.js';

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
}

function parseServiceAccountJson(raw: string): ServiceAccountCredentials {
  const trimmed = raw.trim();
  const decoded = trimmed.startsWith('{')
    ? trimmed
    : Buffer.from(trimmed, 'base64').toString('utf8');
  const parsed = JSON.parse(decoded) as Partial<ServiceAccountCredentials>;
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error(
      'GOOGLE_SERVICE_ACCOUNT_JSON must contain client_email and private_key',
    );
  }
  return {
    client_email: parsed.client_email,
    private_key: parsed.private_key,
  };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleAccessToken(
  creds: ServiceAccountCredentials,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    }),
  );

  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  const assertion = `${signingInput}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    const body = await tokenRes.text();
    throw new Error(`Google OAuth token request failed (${tokenRes.status}): ${body}`);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error('Google OAuth response did not include access_token');
  }
  return tokenData.access_token;
}

async function fetchSheetGrid(): Promise<string[][]> {
  const csvUrl = process.env.GOOGLE_SHEET_CSV_URL?.trim();
  if (csvUrl) {
    const res = await fetch(csvUrl);
    if (!res.ok) {
      throw new Error(`Failed to fetch GOOGLE_SHEET_CSV_URL (${res.status})`);
    }
    const text = await res.text();
    return parseCsv(text);
  }

  const sheetId = process.env.GOOGLE_SHEET_ID?.trim();
  const saJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  const range = process.env.GOOGLE_SHEET_RANGE?.trim() || 'Applications!A:Z';

  if (!sheetId || !saJson) {
    throw new Error(
      'Set either GOOGLE_SHEET_CSV_URL or both GOOGLE_SHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON',
    );
  }

  const creds = parseServiceAccountJson(saJson);
  const token = await getGoogleAccessToken(creds);
  const apiUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    sheetId,
  )}/values/${encodeURIComponent(range)}`;

  const res = await fetch(apiUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Sheets API error (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { values?: string[][] };
  return data.values ?? [];
}

async function resolveTargetUserId(pool: pg.Pool): Promise<number> {
  const syncEmail = process.env.SYNC_USER_EMAIL?.trim().toLowerCase();
  if (syncEmail) {
    const res = await pool.query<{ id: number }>(
      'SELECT id FROM users WHERE email = $1',
      [syncEmail],
    );
    if (!res.rows[0]) {
      throw new Error(`No user found with SYNC_USER_EMAIL=${syncEmail}`);
    }
    return res.rows[0].id;
  }

  const users = await pool.query<{ id: number }>(
    'SELECT id FROM users ORDER BY id ASC LIMIT 2',
  );
  if (users.rows.length === 1) {
    return users.rows[0].id;
  }

  throw new Error(
    'Set SYNC_USER_EMAIL so the sync knows which user account owns the imported rows',
  );
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  const pool = createPool(connectionString);
  try {
    await runMigrations(pool);
    const userId = await resolveTargetUserId(pool);
    const grid = await fetchSheetGrid();
    const rows = gridToSheetRows(grid);
    const result = await syncSheetRowsForUser(pool, userId, rows);
    console.log('Google Sheet sync complete:', result);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Google Sheet sync failed:', error);
  process.exit(1);
});
