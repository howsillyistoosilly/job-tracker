import type pg from 'pg';
import type {
  ApplicationDetail,
  ApplicationsListResponse,
  ApplicationStatus,
  ApplicationSummary,
  StatusCounts,
  StatusEvent,
} from '../types.js';
import type { ListApplicationsFilters } from '../validation.js';

interface SummaryRow {
  id: number;
  company: string;
  role: string;
  source: string;
  applied_date: string;
  current_status: ApplicationStatus;
  next_follow_up: string | null;
  latest_notes: string;
  status_updated_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
  filtered_total?: number;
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
      `(a.company ILIKE $${idx} OR a.role ILIKE $${idx} OR a.source ILIKE $${idx})`,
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
  const appResult = await pool.query<SummaryRow>(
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
    events: eventsResult.rows.map(mapEventRow),
  };
}
