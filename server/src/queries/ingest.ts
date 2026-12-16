import crypto from 'node:crypto';
import type pg from 'pg';
import type { ApplicationStatus } from '../types.js';

export interface ExternalApplicationRecord {
  externalId: string;
  company: string;
  role: string;
  source: string;
  appliedDate: string;
  appliedAs: string;
  jobUrl: string;
  jobDescription: string;
  claimedSkills: string;
  status: ApplicationStatus;
  nextFollowUp: string | null;
  notes: string;
  occurredAt?: string;
}

export type UpsertAction = 'created' | 'updated' | 'unchanged';

export interface UpsertExternalResult {
  applicationId: number;
  externalId: string;
  action: UpsertAction;
}

export interface BatchUpsertSummary {
  total: number;
  created: number;
  updated: number;
  unchanged: number;
}

export function deriveExternalId(
  company: string,
  role: string,
  appliedDate: string,
): string {
  return crypto
    .createHash('sha256')
    .update(`${company.toLowerCase()}|${role.toLowerCase()}|${appliedDate}`)
    .digest('hex')
    .slice(0, 24);
}

/**
 * Idempotently creates or updates one external application inside a transaction
 * and appends a status_events row only when status, nextFollowUp, or notes change.
 */
export async function upsertExternalApplicationForUser(
  pool: pg.Pool,
  userId: number,
  row: ExternalApplicationRecord,
  externalSource: string,
): Promise<UpsertExternalResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingApp = await client.query<{
      id: number;
      company: string;
      role: string;
      source: string;
      applied_date: string;
      applied_as: string;
      job_url: string;
      job_description: string;
      claimed_skills: string;
    }>(
      `
      SELECT id, company, role, source, applied_date,
             applied_as, job_url, job_description, claimed_skills
      FROM applications
      WHERE user_id = $1 AND external_source = $2 AND external_id = $3
      FOR UPDATE
      `,
      [userId, externalSource, row.externalId],
    );

    if (!existingApp.rows[0]) {
      const inserted = await client.query<{ id: number }>(
        `
        INSERT INTO applications (
          user_id, company, role, source, applied_date,
          applied_as, job_url, job_description, claimed_skills,
          external_source, external_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING id
        `,
        [
          userId,
          row.company,
          row.role,
          row.source,
          row.appliedDate,
          row.appliedAs,
          row.jobUrl,
          row.jobDescription,
          row.claimedSkills,
          externalSource,
          row.externalId,
        ],
      );

      await client.query(
        `
        INSERT INTO status_events (application_id, status, next_follow_up, notes, occurred_at)
        VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()))
        `,
        [inserted.rows[0].id, row.status, row.nextFollowUp, row.notes, row.occurredAt ?? null],
      );

      await client.query('COMMIT');
      return {
        applicationId: inserted.rows[0].id,
        externalId: row.externalId,
        action: 'created',
      };
    }

    const app = existingApp.rows[0];
    const metadataChanged =
      app.company !== row.company ||
      app.role !== row.role ||
      app.source !== row.source ||
      app.applied_date !== row.appliedDate ||
      (row.appliedAs !== '' && app.applied_as !== row.appliedAs) ||
      (row.jobUrl !== '' && app.job_url !== row.jobUrl) ||
      (row.jobDescription !== '' && app.job_description !== row.jobDescription) ||
      (row.claimedSkills !== '' && app.claimed_skills !== row.claimedSkills);

    if (metadataChanged) {
      await client.query(
        `
        UPDATE applications
        SET company = $1,
            role = $2,
            source = $3,
            applied_date = $4,
            applied_as = COALESCE(NULLIF($5, ''), applied_as),
            job_url = COALESCE(NULLIF($6, ''), job_url),
            job_description = COALESCE(NULLIF($7, ''), job_description),
            claimed_skills = COALESCE(NULLIF($8, ''), claimed_skills),
            updated_at = NOW()
        WHERE id = $9 AND user_id = $10
        `,
        [
          row.company,
          row.role,
          row.source,
          row.appliedDate,
          row.appliedAs,
          row.jobUrl,
          row.jobDescription,
          row.claimedSkills,
          app.id,
          userId,
        ],
      );
    }

    const latestEvent = await client.query<{
      status: ApplicationStatus;
      next_follow_up: string | null;
      notes: string;
    }>(
      `
      SELECT status, next_follow_up, notes
      FROM status_events
      WHERE application_id = $1
      ORDER BY occurred_at DESC, id DESC
      LIMIT 1
      `,
      [app.id],
    );

    const current = latestEvent.rows[0];
    const eventChanged =
      !current ||
      current.status !== row.status ||
      current.next_follow_up !== row.nextFollowUp ||
      current.notes !== row.notes;

    if (eventChanged) {
      await client.query(
        `
        INSERT INTO status_events (application_id, status, next_follow_up, notes, occurred_at)
        VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()))
        `,
        [app.id, row.status, row.nextFollowUp, row.notes, row.occurredAt ?? null],
      );
      if (!metadataChanged) {
        await client.query(
          'UPDATE applications SET updated_at = NOW() WHERE id = $1 AND user_id = $2',
          [app.id, userId],
        );
      }
    }

    await client.query('COMMIT');
    return {
      applicationId: app.id,
      externalId: row.externalId,
      action: metadataChanged || eventChanged ? 'updated' : 'unchanged',
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function upsertExternalApplicationsForUser(
  pool: pg.Pool,
  userId: number,
  rows: ExternalApplicationRecord[],
  externalSource: string,
): Promise<BatchUpsertSummary> {
  let created = 0;
  let updated = 0;
  let unchanged = 0;

  for (const row of rows) {
    const result = await upsertExternalApplicationForUser(pool, userId, row, externalSource);
    if (result.action === 'created') {
      created += 1;
    } else if (result.action === 'updated') {
      updated += 1;
    } else {
      unchanged += 1;
    }
  }

  return {
    total: rows.length,
    created,
    updated,
    unchanged,
  };
}
