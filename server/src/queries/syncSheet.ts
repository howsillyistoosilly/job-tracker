import type pg from 'pg';
import type { ApplicationStatus } from '../types.js';
import { isValidIsoDate, isValidStatus } from '../validation.js';
import {
  deriveExternalId,
  upsertExternalApplicationsForUser,
  type BatchUpsertSummary,
  type ExternalApplicationRecord,
} from './ingest.js';

export type SheetApplicationRow = ExternalApplicationRecord;
export type SyncResult = BatchUpsertSummary;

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
        : deriveExternalId(company, role, appliedDate);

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
  return upsertExternalApplicationsForUser(pool, userId, rows, externalSource);
}
