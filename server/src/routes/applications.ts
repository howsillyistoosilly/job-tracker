import { Router } from 'express';
import type pg from 'pg';
import { AppError } from '../errors.js';
import {
  appendStatusEventForUser,
  createApplicationForUser,
  deleteApplicationForUser,
  getApplicationDetailForUser,
  listApplicationsForUser,
  updateApplicationForUser,
} from '../queries/applications.js';
import {
  parseListApplicationsQuery,
  parsePositiveInt,
  validateAppendStatusEventInput,
  validateCreateApplicationInput,
  validateUpdateApplicationInput,
} from '../validation.js';

export function createApplicationsRouter(pool: pg.Pool): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const filters = parseListApplicationsQuery(req.query as Record<string, unknown>);
    const result = await listApplicationsForUser(pool, res.locals.userId as number, filters);
    res.json(result);
  });

  router.post('/', async (req, res) => {
    const input = validateCreateApplicationInput(req.body);
    const created = await createApplicationForUser(
      pool,
      res.locals.userId as number,
      input,
    );
    res.status(201).json(created);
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

  router.patch('/:id', async (req, res) => {
    const applicationId = parsePositiveInt(req.params.id, 'id');
    const input = validateUpdateApplicationInput(req.body);
    const updated = await updateApplicationForUser(
      pool,
      res.locals.userId as number,
      applicationId,
      input,
    );
    if (!updated) {
      throw new AppError(404, 'APPLICATION_NOT_FOUND', 'Application not found');
    }
    res.json(updated);
  });

  router.post('/:id/events', async (req, res) => {
    const applicationId = parsePositiveInt(req.params.id, 'id');
    const input = validateAppendStatusEventInput(req.body);
    const updated = await appendStatusEventForUser(
      pool,
      res.locals.userId as number,
      applicationId,
      input,
    );
    if (!updated) {
      throw new AppError(404, 'APPLICATION_NOT_FOUND', 'Application not found');
    }
    res.status(201).json(updated);
  });

  router.delete('/:id', async (req, res) => {
    const applicationId = parsePositiveInt(req.params.id, 'id');
    const deleted = await deleteApplicationForUser(
      pool,
      res.locals.userId as number,
      applicationId,
    );
    if (!deleted) {
      throw new AppError(404, 'APPLICATION_NOT_FOUND', 'Application not found');
    }
    res.status(204).send();
  });

  return router;
}
