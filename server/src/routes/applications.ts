import { Router } from 'express';
import type pg from 'pg';
import { AppError } from '../errors.js';
import {
  getApplicationDetailForUser,
  listApplicationsForUser,
} from '../queries/applications.js';
import { parseListApplicationsQuery, parsePositiveInt } from '../validation.js';

export function createApplicationsRouter(pool: pg.Pool): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const filters = parseListApplicationsQuery(req.query as Record<string, unknown>);
    const result = await listApplicationsForUser(pool, res.locals.userId as number, filters);
    res.json(result);
  });

  router.get('/:id', async (req, res) => {
    const applicationId = parsePositiveInt(req.params.id, 'id');
    const detail = await getApplicationDetailForUser(
      pool,
      res.locals.userId as number,
      applicationId,
    );
    if (!detail) {
      throw new AppError(404, 'APPLICATION_NOT_FOUND', 'Application not found');
    }
    res.json(detail);
  });

  return router;
}
