import { Router, type Request } from 'express';
import type pg from 'pg';
import { ensureOwnerUser, verifyPasscode } from '../auth.js';
import { AppError } from '../errors.js';
import { getApplicationDetailForUser } from '../queries/applications.js';
import { upsertExternalApplicationForUser } from '../queries/ingest.js';
import { validateIngestApplicationInput } from '../validation.js';

function extractIngestToken(req: Request): string {
  const authHeader = req.header('authorization');
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  const apiKeyHeader = req.header('x-api-key');
  return apiKeyHeader ? apiKeyHeader.trim() : '';
}

export function createIngestRouter(pool: pg.Pool, expectedApiKey?: string): Router {
  const router = Router();

  router.post('/application', async (req, res) => {
    const configured = (expectedApiKey ?? process.env.INGEST_API_KEY ?? '').trim();
    if (!configured) {
      throw new AppError(
        503,
        'INGEST_NOT_CONFIGURED',
        'Ingest API key is not configured on the server',
      );
    }

    const provided = extractIngestToken(req);
    if (!provided || !verifyPasscode(provided, configured)) {
      throw new AppError(401, 'INVALID_INGEST_KEY', 'Invalid or missing ingest API key');
    }

    const { externalSource, record } = validateIngestApplicationInput(req.body);
    const owner = await ensureOwnerUser(pool);
    const result = await upsertExternalApplicationForUser(
      pool,
      owner.id,
      record,
      externalSource,
    );
    const application = await getApplicationDetailForUser(
      pool,
      owner.id,
      result.applicationId,
    );

    res.status(result.action === 'created' ? 201 : 200).json({
      action: result.action,
      externalId: result.externalId,
      application,
    });
  });

  return router;
}
