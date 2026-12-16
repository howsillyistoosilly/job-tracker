import type pg from 'pg';
import type {
  ApplicationDetail,
  ApplicationsListResponse,
  ApplicationStatus,
  ApplicationSummary,
  StatusCounts,
  StatusEvent,
} from '../types.js';
import type {
  AppendStatusEventInput,
  CreateApplicationInput,
  ListApplicationsFilters,
  UpdateApplicationInput,
} from '../validation.js';

interface SummaryRow {
  id: number;
  company: string;
  role: string;
  source: string;
  applied_date: string;
  applied_as: string;
  job_url: string;
  current_status: ApplicationStatus;
  next_follow_up: string | null;
  latest_notes: string;
  status_updated_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
  filtered_total?: number;
}

interface DetailRow extends SummaryRow {
  job_description: string;
  claimed_skills: string;
}

interface CountsRow {
  all_count: number;
  applied: number;
  screening: number;
  interview: number;
  offer: number;
  rejected: number;
  withdrawn: number;
}

interface EventRow {
  id: number;
  application_id: number;
  status: ApplicationStatus;
  next_follow_up: string | null;
  notes: string;
  occurred_at: Date | string;
  created_at: Date | string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapSummaryRow(row: SummaryRow): ApplicationSummary {
  return {
    id: row.id,
    company: row.company,
    role: row.role,
    source: row.source,
    appliedDate: row.applied_date,
    appliedAs: row.applied_as ?? '',
    jobUrl: row.job_url ?? '',
    currentStatus: row.current_status,
    nextFollowUp: row.next_follow_up,
    latestNotes: row.latest_notes,
    statusUpdatedAt: toIsoString(row.status_updated_at),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export function mapEventRow(row: EventRow): StatusEvent {
  return {
    id: row.id,
    applicationId: row.application_id,
    status: row.status,
    nextFollowUp: row.next_follow_up,
    notes: row.notes,
    occurredAt: toIsoString(row.occurred_at),
    createdAt: toIsoString(row.created_at),
  };
}

const LATEST_EVENTS_CTE = `
  WITH latest_events AS (
    SELECT
      se.application_id,
      se.status,
      se.next_follow_up,
      se.notes,
      se.occurred_at,
      ROW_NUMBER() OVER (
        PARTITION BY se.application_id
        ORDER BY se.occurred_at DESC, se.id DESC
      ) AS rn
    FROM status_events se
    INNER JOIN applications a ON a.id = se.application_id
    WHERE a.user_id = $1
  )
`;

export async function listApplicationsForUser(
  pool: pg.Pool,
  userId: number,
  filters: ListApplicationsFilters,
): Promise<ApplicationsListResponse> {
  const countsResult = await pool.query<CountsRow>(
    `
    ${LATEST_EVENTS_CTE}
    SELECT
      COUNT(*)::int AS all_count,
      COUNT(*) FILTER (WHERE le.status = 'applied')::int AS applied,
      COUNT(*) FILTER (WHERE le.status = 'screening')::int AS screening,
      COUNT(*) FILTER (WHERE le.status = 'interview')::int AS interview,
      COUNT(*) FILTER (WHERE le.status = 'offer')::int AS offer,
      COUNT(*) FILTER (WHERE le.status = 'rejected')::int AS rejected,
      COUNT(*) FILTER (WHERE le.status = 'withdrawn')::int AS withdrawn
    FROM applications a
    INNER JOIN latest_events le ON le.application_id = a.id AND le.rn = 1
    WHERE a.user_id = $1
    `,
    [userId],
  );

  const countsRow = countsResult.rows[0];
  const counts: StatusCounts = {
    all: countsRow?.all_count ?? 0,
    applied: countsRow?.applied ?? 0,
    screening: countsRow?.screening ?? 0,
    interview: countsRow?.interview ?? 0,
    offer: countsRow?.offer ?? 0,
    rejected: countsRow?.rejected ?? 0,
    withdrawn: countsRow?.withdrawn ?? 0,
  };

  const conditions: string[] = ['a.user_id = $1'];
  const params: unknown[] = [userId];

  if (filters.status) {
    params.push(filters.status);
    conditions.push(`le.status = $${params.length}`);
  }

  if (filters.search) {
    params.push(`%${filters.search}%`);
    const idx = params.length;
    conditions.push(
      `(a.company ILIKE $${idx} OR a.role ILIKE $${idx} OR a.source ILIKE $${idx} OR a.applied_as ILIKE $${idx})`,
    );
  }

  const whereClause = conditions.join(' AND ');
  const offset = (filters.page - 1) * filters.limit;

  params.push(filters.limit);
  const limitIdx = params.length;
  params.push(offset);
  const offsetIdx = params.length;

  const listResult = await pool.query<SummaryRow>(
    `
    ${LATEST_EVENTS_CTE},
    filtered AS (
      SELECT
        a.id,
        a.company,
        a.role,
        a.source,
        a.applied_date,
        a.applied_as,
        a.job_url,
        a.created_at,
        a.updated_at,
        le.status AS current_status,
        le.next_follow_up,
        le.notes AS latest_notes,
        le.occurred_at AS status_updated_at
      FROM applications a
      INNER JOIN latest_events le ON le.application_id = a.id AND le.rn = 1
      WHERE ${whereClause}
    )
    SELECT
      *,
      (SELECT COUNT(*)::int FROM filtered) AS filtered_total
    FROM filtered
    ORDER BY applied_date DESC, id DESC
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `,
    params,
  );

  let total = listResult.rows[0]?.filtered_total ?? 0;
  if (listResult.rows.length === 0 && filters.page > 1) {
    const countOnlyParams = params.slice(0, params.length - 2);
    const totalResult = await pool.query<{ total: number }>(
      `
      ${LATEST_EVENTS_CTE}
      SELECT COUNT(*)::int AS total
      FROM applications a
      INNER JOIN latest_events le ON le.application_id = a.id AND le.rn = 1
      WHERE ${whereClause}
      `,
      countOnlyParams,
    );
    total = totalResult.rows[0]?.total ?? 0;
  }

  const totalPages = Math.max(1, Math.ceil(total / filters.limit));

  return {
    items: listResult.rows.map(mapSummaryRow),
    counts,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages,
    },
  };
}

export async function getApplicationDetailForUser(
  pool: pg.Pool,
  userId: number,
  applicationId: number,
): Promise<ApplicationDetail | null> {
  const appResult = await pool.query<DetailRow>(
    `
    WITH latest_events AS (
      SELECT
        se.application_id,
        se.status,
        se.next_follow_up,
        se.notes,
        se.occurred_at,
        ROW_NUMBER() OVER (
          PARTITION BY se.application_id
          ORDER BY se.occurred_at DESC, se.id DESC
        ) AS rn
      FROM status_events se
      INNER JOIN applications a ON a.id = se.application_id
      WHERE a.user_id = $1 AND a.id = $2
    )
    SELECT
      a.id,
      a.company,
      a.role,
      a.source,
      a.applied_date,
      a.applied_as,
      a.job_url,
      a.job_description,
      a.claimed_skills,
      a.created_at,
      a.updated_at,
      le.status AS current_status,
      le.next_follow_up,
      le.notes AS latest_notes,
      le.occurred_at AS status_updated_at
    FROM applications a
    INNER JOIN latest_events le ON le.application_id = a.id AND le.rn = 1
    WHERE a.user_id = $1 AND a.id = $2
    `,
    [userId, applicationId],
  );

  const row = appResult.rows[0];
  if (!row) {
    return null;
  }

  const eventsResult = await pool.query<EventRow>(
    `
    SELECT
      se.id,
      se.application_id,
      se.status,
      se.next_follow_up,
      se.notes,
      se.occurred_at,
      se.created_at
    FROM status_events se
    INNER JOIN applications a ON a.id = se.application_id
    WHERE se.application_id = $1 AND a.user_id = $2
    ORDER BY se.occurred_at DESC, se.id DESC
    `,
    [applicationId, userId],
  );

  return {
    ...mapSummaryRow(row),
    jobDescription: row.job_description ?? '',
    claimedSkills: row.claimed_skills ?? '',
    events: eventsResult.rows.map(mapEventRow),
  };
}

export async function createApplicationForUser(
  pool: pg.Pool,
  userId: number,
  input: CreateApplicationInput,
): Promise<ApplicationDetail> {
  const client = await pool.connect();
  let applicationId: number;

  try {
    await client.query('BEGIN');
    const appResult = await client.query<{ id: number }>(
      `
      INSERT INTO applications (
        user_id, company, role, source, applied_date,
        applied_as, job_url, job_description, claimed_skills
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id
      `,
      [
        userId,
        input.company,
        input.role,
        input.source,
        input.appliedDate,
        input.appliedAs,
        input.jobUrl,
        input.jobDescription,
        input.claimedSkills,
      ],
    );
    applicationId = appResult.rows[0].id;

    await client.query(
      `
      INSERT INTO status_events (application_id, status, next_follow_up, notes)
      VALUES ($1, $2, $3, $4)
      `,
      [applicationId, input.status, input.nextFollowUp, input.notes],
    );

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const detail = await getApplicationDetailForUser(pool, userId, applicationId);
  if (!detail) {
    throw new Error('Created application could not be reloaded');
  }
  return detail;
}

export async function appendStatusEventForUser(
  pool: pg.Pool,
  userId: number,
  applicationId: number,
  input: AppendStatusEventInput,
): Promise<ApplicationDetail | null> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const owned = await client.query<{ id: number }>(
      'SELECT id FROM applications WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [applicationId, userId],
    );
    if (!owned.rows[0]) {
      await client.query('ROLLBACK');
      return null;
    }

    if (input.occurredAt) {
      await client.query(
        `
        INSERT INTO status_events (application_id, status, next_follow_up, notes, occurred_at)
        VALUES ($1, $2, $3, $4, $5)
        `,
        [applicationId, input.status, input.nextFollowUp, input.notes, input.occurredAt],
      );
    } else {
      await client.query(
        `
        INSERT INTO status_events (application_id, status, next_follow_up, notes)
        VALUES ($1, $2, $3, $4)
        `,
        [applicationId, input.status, input.nextFollowUp, input.notes],
      );
    }

    await client.query(
      'UPDATE applications SET updated_at = NOW() WHERE id = $1 AND user_id = $2',
      [applicationId, userId],
    );

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  return getApplicationDetailForUser(pool, userId, applicationId);
}

export async function updateApplicationForUser(
  pool: pg.Pool,
  userId: number,
  applicationId: number,
  input: UpdateApplicationInput,
): Promise<ApplicationDetail | null> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const owned = await client.query<{ id: number }>(
      'SELECT id FROM applications WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [applicationId, userId],
    );
    if (!owned.rows[0]) {
      await client.query('ROLLBACK');
      return null;
    }

    const setClauses: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];

    if (input.company !== undefined) {
      params.push(input.company);
      setClauses.push(`company = $${params.length}`);
    }
    if (input.role !== undefined) {
      params.push(input.role);
      setClauses.push(`role = $${params.length}`);
    }
    if (input.source !== undefined) {
      params.push(input.source);
      setClauses.push(`source = $${params.length}`);
    }
    if (input.appliedDate !== undefined) {
      params.push(input.appliedDate);
      setClauses.push(`applied_date = $${params.length}`);
    }
    if (input.appliedAs !== undefined) {
      params.push(input.appliedAs);
      setClauses.push(`applied_as = $${params.length}`);
    }
    if (input.jobUrl !== undefined) {
      params.push(input.jobUrl);
      setClauses.push(`job_url = $${params.length}`);
    }
    if (input.jobDescription !== undefined) {
      params.push(input.jobDescription);
      setClauses.push(`job_description = $${params.length}`);
    }
    if (input.claimedSkills !== undefined) {
      params.push(input.claimedSkills);
      setClauses.push(`claimed_skills = $${params.length}`);
    }

    params.push(applicationId, userId);
    await client.query(
      `
      UPDATE applications
      SET ${setClauses.join(', ')}
      WHERE id = $${params.length - 1} AND user_id = $${params.length}
      `,
      params,
    );

    const hasEventUpdate =
      input.status !== undefined ||
      input.nextFollowUp !== undefined ||
      input.notes !== undefined;

    if (hasEventUpdate) {
      const latest = await client.query<{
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
        [applicationId],
      );
      const current = latest.rows[0];
      const nextStatus = input.status ?? current.status;
      const nextFollowUp =
        input.nextFollowUp !== undefined
          ? input.nextFollowUp
          : current.next_follow_up;
      const nextNotes = input.notes !== undefined ? input.notes : '';

      await client.query(
        `
        INSERT INTO status_events (application_id, status, next_follow_up, notes)
        VALUES ($1, $2, $3, $4)
        `,
        [applicationId, nextStatus, nextFollowUp, nextNotes],
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  return getApplicationDetailForUser(pool, userId, applicationId);
}

export async function deleteApplicationForUser(
  pool: pg.Pool,
  userId: number,
  applicationId: number,
): Promise<boolean> {
  const result = await pool.query(
    'DELETE FROM applications WHERE id = $1 AND user_id = $2',
    [applicationId, userId],
  );
  return (result.rowCount ?? 0) > 0;
}
