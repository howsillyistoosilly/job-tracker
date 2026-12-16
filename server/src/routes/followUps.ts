import { Router } from 'express';
import type pg from 'pg';
import { AppError } from '../errors.js';
import { listFollowUpsForUser } from '../queries/followUps.js';
import { isValidIsoDate } from '../validation.js';

export function createFollowUpsRouter(pool: pg.Pool): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    let asOfDate: string | undefined;
    if (req.query.asOf !== undefined && req.query.asOf !== '') {
      if (!isValidIsoDate(req.query.asOf)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters', {
          asOf: 'asOf must be a valid YYYY-MM-DD date',
        });
      }
      asOfDate = req.query.asOf.trim();
    }

    const result = await listFollowUpsForUser(
      pool,
      res.locals.userId as number,
      asOfDate,
    );
    res.json(result);
  });

  return router;
}
