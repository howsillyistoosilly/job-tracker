import { Router } from 'express';
import type pg from 'pg';
import {
  clearSessionCookie,
  createSession,
  deleteSessionByToken,
  ensureOwnerUser,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyPasscode,
} from '../auth.js';
import { AppError } from '../errors.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validatePasscodeInput } from '../validation.js';

export function createAuthRouter(pool: pg.Pool, expectedPasscode?: string): Router {
  const router = Router();
  const requireAuth = createRequireAuth(pool);

  router.post('/passcode', async (req, res) => {
    const configured = (expectedPasscode ?? process.env.APP_PASSCODE ?? '').trim();
    if (!configured) {
      throw new AppError(
        500,
        'PASSCODE_NOT_CONFIGURED',
        'Server passcode is not configured',
      );
    }

    const { passcode } = validatePasscodeInput(req.body);
    if (!verifyPasscode(passcode, configured)) {
      throw new AppError(401, 'INVALID_PASSCODE', 'Invalid passcode', {
        passcode: 'Incorrect passcode',
      });
    }

    const user = await ensureOwnerUser(pool);
    const token = await createSession(pool, user.id);
    setSessionCookie(res, token);

    res.json({ user });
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
