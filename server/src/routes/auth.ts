import { Router } from 'express';
import type pg from 'pg';
import {
  clearSessionCookie,
  createSession,
  deleteSessionByToken,
  hashPassword,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  toPublicUser,
  type UserRow,
  verifyPassword,
} from '../auth.js';
import { AppError } from '../errors.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validateLoginInput, validateRegisterInput } from '../validation.js';

export function createAuthRouter(pool: pg.Pool): Router {
  const router = Router();
  const requireAuth = createRequireAuth(pool);

  router.post('/register', async (req, res) => {
    const input = validateRegisterInput(req.body);

    const existing = await pool.query<{ id: number }>(
      'SELECT id FROM users WHERE email = $1',
      [input.email],
    );
    if (existing.rows[0]) {
      throw new AppError(
        409,
        'EMAIL_TAKEN',
        'An account with that email already exists',
        { email: 'Email is already registered' },
      );
    }

    const passwordHash = await hashPassword(input.password);
    const inserted = await pool.query<Omit<UserRow, 'password_hash'>>(
      `
      INSERT INTO users (email, name, password_hash)
      VALUES ($1, $2, $3)
      RETURNING id, email, name, created_at
      `,
      [input.email, input.name, passwordHash],
    );

    const user = toPublicUser(inserted.rows[0]);
    const token = await createSession(pool, user.id);
    setSessionCookie(res, token);

    res.status(201).json({ user });
  });

  router.post('/login', async (req, res) => {
    const input = validateLoginInput(req.body);

    const result = await pool.query<UserRow>(
      `
      SELECT id, email, name, password_hash, created_at
      FROM users
      WHERE email = $1
      `,
      [input.email],
    );

    const row = result.rows[0];
    if (!row) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const valid = await verifyPassword(input.password, row.password_hash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const token = await createSession(pool, row.id);
    setSessionCookie(res, token);

    res.json({ user: toPublicUser(row) });
  });

  router.post('/logout', async (req, res) => {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken === 'string' && rawToken.length > 0) {
      await deleteSessionByToken(pool, rawToken);
    }
    clearSessionCookie(res);
    res.status(204).send();
  });

  router.get('/me', requireAuth, (req, res) => {
    void req;
    res.json({ user: res.locals.user });
  });

  return router;
}
