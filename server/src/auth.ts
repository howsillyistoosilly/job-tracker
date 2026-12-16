import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import type { CookieOptions, Response } from 'express';
import type pg from 'pg';
import type { PublicUser } from './types.js';

export const SESSION_COOKIE_NAME = 'jt_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function getBcryptRounds(): number {
  return process.env.NODE_ENV === 'test' ? 4 : 10;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, getBcryptRounds());
}

export async function verifyPassword(
  password: string,
  passwordHash: string,
): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export function verifyPasscode(candidate: string, expected: string): boolean {
  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function getSessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

export async function ensureOwnerUser(pool: pg.Pool): Promise<PublicUser> {
  const existing = await pool.query<Omit<UserRow, 'password_hash'>>(
    `
    SELECT id, email, name, created_at
    FROM users
    ORDER BY id ASC
    LIMIT 1
    `,
  );
  if (existing.rows[0]) {
    return toPublicUser(existing.rows[0]);
  }

  const randomSecret = crypto.randomBytes(32).toString('hex');
  const passwordHash = await hashPassword(randomSecret);
  const inserted = await pool.query<Omit<UserRow, 'password_hash'>>(
    `
    INSERT INTO users (email, name, password_hash)
    VALUES ('owner@jobtracker.local', 'Owner', $1)
    ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
    RETURNING id, email, name, created_at
    `,
    [passwordHash],
  );
  return toPublicUser(inserted.rows[0]);
}

export async function createSession(
  pool: pg.Pool,
  userId: number,
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await pool.query(
    `
    INSERT INTO sessions (id, user_id, expires_at)
    VALUES ($1, $2, $3)
    `,
    [tokenHash, userId, expiresAt.toISOString()],
  );

  return rawToken;
}

export async function deleteSessionByToken(
  pool: pg.Pool,
  rawToken: string,
): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await pool.query('DELETE FROM sessions WHERE id = $1', [tokenHash]);
}

export function setSessionCookie(res: Response, rawToken: string): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, getSessionCookieOptions());
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

export interface UserRow {
  id: number;
  email: string;
  name: string;
  password_hash: string;
  created_at: Date | string;
}

export function toPublicUser(row: Omit<UserRow, 'password_hash'>): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
  };
}
