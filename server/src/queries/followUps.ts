import type pg from 'pg';
import type {
  ApplicationStatus,
  FollowUpItem,
  FollowUpsResponse,
} from '../types.js';
import { mapSummaryRow } from './applications.js';

interface FollowUpRow {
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
  urgency: 'overdue' | 'due_today';
  days_overdue: number;
}

export async function listFollowUpsForUser(
  pool: pg.Pool,
  userId: number,
  asOfDate?: string,
): Promise<FollowUpsResponse> {
  const result = await pool.query<FollowUpRow>(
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
      WHERE a.user_id = $1
    ),
    reference_date AS (
      SELECT COALESCE($2::date, CURRENT_DATE) AS today
    )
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
      le.occurred_at AS status_updated_at,
      CASE
        WHEN le.next_follow_up < rd.today THEN 'overdue'
        ELSE 'due_today'
      END AS urgency,
      (rd.today - le.next_follow_up)::int AS days_overdue
    FROM applications a
    INNER JOIN latest_events le
      ON le.application_id = a.id AND le.rn = 1
    CROSS JOIN reference_date rd
    WHERE a.user_id = $1
      AND le.next_follow_up IS NOT NULL
      AND le.next_follow_up <= rd.today
    ORDER BY le.next_follow_up ASC, a.id ASC
    `,
    [userId, asOfDate ?? null],
  );

  const items: FollowUpItem[] = result.rows.map((row) => ({
    ...mapSummaryRow(row),
    urgency: row.urgency,
    daysOverdue: row.days_overdue,
  }));

  let overdueCount = 0;
  let dueTodayCount = 0;
  for (const item of items) {
    if (item.urgency === 'overdue') {
      overdueCount += 1;
    } else {
      dueTodayCount += 1;
    }
  }

  return {
    items,
    overdueCount,
    dueTodayCount,
  };
}
