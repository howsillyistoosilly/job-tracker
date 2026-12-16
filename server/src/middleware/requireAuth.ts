import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type pg from 'pg';
import {
  hashSessionToken,
  SESSION_COOKIE_NAME,
  toPublicUser,
} from '../auth.js';
import { AppError } from '../errors.js';

interface SessionUserRow {
  user_id: number;
  email: string;
  name: string;
  created_at: Date | string;
}

export function createRequireAuth(pool: pg.Pool): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== 'string' || rawToken.length === 0) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const result = await pool.query<SessionUserRow>(
      `
      SELECT
        u.id AS user_id,
        u.email,
        u.name,
        u.created_at
      FROM sessions s
      INNER JOIN users u ON u.id = s.user_id
      WHERE s.id = $1 AND s.expires_at > NOW()
      `,
      [tokenHash],
    );

    const row = result.rows[0];
    if (!row) {
      next(new AppError(401, 'UNAUTHORIZED', 'Session expired or invalid'));
      return;
    }

    res.locals.userId = row.user_id;
    res.locals.user = toPublicUser({
      id: row.user_id,
      email: row.email,
      name: row.name,
      created_at: row.created_at,
    });
    next();
  };
}
