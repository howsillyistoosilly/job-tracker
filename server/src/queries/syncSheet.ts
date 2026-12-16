import crypto from 'node:crypto';
import type pg from 'pg';
import type { ApplicationStatus } from '../types.js';
import { isValidIsoDate, isValidStatus } from '../validation.js';

export interface SheetApplicationRow {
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
}

export interface SyncResult {
  total: number;
  created: number;
  updated: number;
  unchanged: number;
}

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeDate(raw: string | undefined, fallback: string | null): string | null {
  const value = (raw ?? '').trim();
  if (!value) {
    return fallback;
  }
  if (isValidIsoDate(value)) {
    return value;
  }

  // Handle MM/DD/YYYY or M/D/YYYY commonly returned by Google Sheets
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (slashMatch) {
    const month = slashMatch[1].padStart(2, '0');
    const day = slashMatch[2].padStart(2, '0');
    const candidate = `${slashMatch[3]}-${month}-${day}`;
    if (isValidIsoDate(candidate)) {
      return candidate;
    }
  }

  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    const iso = parsed.toISOString().slice(0, 10);
    if (isValidIsoDate(iso)) {
      return iso;
    }
  }

  return fallback;
}

function normalizeStatus(raw: string | undefined): ApplicationStatus {
  const value = (raw ?? '').trim().toLowerCase();
  if (!value) {
    return 'applied';
  }
  if (isValidStatus(value)) {
    return value;
  }
  if (value.includes('screen')) {
    return 'screening';
  }
  if (value.includes('interview') || value.includes('onsite') || value.includes('technical')) {
    return 'interview';
  }
  if (value.includes('offer')) {
    return 'offer';
  }
  if (value.includes('reject') || value.includes('declined')) {
    return 'rejected';
  }
  if (value.includes('withdraw')) {
    return 'withdrawn';
  }
  return 'applied';
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      row.push(cell);
      if (row.some((v) => v.trim() !== '')) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((v) => v.trim() !== '')) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  if (row.some((v) => v.trim() !== '')) {
    rows.push(row);
  }

  return rows;
}

function getColumn(
  record: Record<string, string>,
  aliases: string[],
): string | undefined {
  for (const alias of aliases) {
    if (alias in record && record[alias].trim() !== '') {
      return record[alias];
    }
  }
  return undefined;
}

export function gridToSheetRows(
  grid: string[][],
  todayIso = new Date().toISOString().slice(0, 10),
): SheetApplicationRow[] {
  if (grid.length < 2) {
    return [];
  }

  const headers = grid[0].map(normalizeHeader);
  const parsed: SheetApplicationRow[] = [];

  for (let r = 1; r < grid.length; r += 1) {
    const rawRow = grid[r];
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      if (headers[c]) {
        record[headers[c]] = (rawRow[c] ?? '').trim();
      }
    }

    const company = getColumn(record, ['company', 'company_name', 'organization'])?.trim() ?? '';
    const role = getColumn(record, ['role', 'title', 'position', 'job_title'])?.trim() ?? '';
    if (!company || !role) {
      continue;
    }

    const source =
      getColumn(record, ['source', 'where_you_found_it', 'platform', 'channel'])?.trim() ??
      'Google Sheet';
    const appliedDate =
      normalizeDate(
        getColumn(record, ['applied_date', 'date', 'applied', 'date_applied']),
        todayIso,
      ) ?? todayIso;
    const status = normalizeStatus(
      getColumn(record, ['status', 'stage', 'current_status']),
    );
    const nextFollowUp = normalizeDate(
      getColumn(record, ['next_follow_up', 'follow_up', 'followup', 'follow_up_date']),
      null,
    );
    const notes = getColumn(record, ['notes', 'note', 'round_notes', 'comments'])?.trim() ?? '';
    const appliedAs = getColumn(record, ['applied_as', 'track', 'profile', 'resume_version'])?.trim() ?? '';
    const jobUrl = getColumn(record, ['job_url', 'url', 'link', 'posting_url'])?.trim() ?? '';
    const jobDescription = getColumn(record, ['job_description', 'job_desc', 'jd', 'description'])?.trim() ?? '';
    const claimedSkills = getColumn(record, ['claimed_skills', 'skills', 'said_i_know', 'talking_points'])?.trim() ?? '';

    const explicitId = getColumn(record, ['external_id', 'id', 'row_id', 'key'])?.trim();
    const externalId =
      explicitId && explicitId.length > 0
        ? explicitId
        : crypto
            .createHash('sha256')
            .update(`${company.toLowerCase()}|${role.toLowerCase()}|${appliedDate}`)
            .digest('hex')
            .slice(0, 24);

    parsed.push({
      externalId,
      company: company.slice(0, 120),
      role: role.slice(0, 120),
      source: source.slice(0, 80),
      appliedDate,
      appliedAs: appliedAs.slice(0, 160),
      jobUrl: jobUrl.slice(0, 500),
      jobDescription: jobDescription.slice(0, 20000),
      claimedSkills: claimedSkills.slice(0, 8000),
      status,
      nextFollowUp,
      notes: notes.slice(0, 4000),
    });
  }

  return parsed;
}

export async function syncSheetRowsForUser(
  pool: pg.Pool,
  userId: number,
  rows: SheetApplicationRow[],
  externalSource = 'google_sheet',
): Promise<SyncResult> {
  let created = 0;
  let updated = 0;
  let unchanged = 0;

  for (const row of rows) {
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
          INSERT INTO status_events (application_id, status, next_follow_up, notes)
          VALUES ($1, $2, $3, $4)
          `,
          [inserted.rows[0].id, row.status, row.nextFollowUp, row.notes],
        );

        await client.query('COMMIT');
        created += 1;
        continue;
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
          INSERT INTO status_events (application_id, status, next_follow_up, notes)
          VALUES ($1, $2, $3, $4)
          `,
          [app.id, row.status, row.nextFollowUp, row.notes],
        );
        if (!metadataChanged) {
          await client.query(
            'UPDATE applications SET updated_at = NOW() WHERE id = $1 AND user_id = $2',
            [app.id, userId],
          );
        }
      }

      await client.query('COMMIT');
      if (metadataChanged || eventChanged) {
        updated += 1;
      } else {
        unchanged += 1;
      }
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    total: rows.length,
    created,
    updated,
    unchanged,
  };
}
