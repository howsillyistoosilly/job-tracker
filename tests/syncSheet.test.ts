import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  gridToSheetRows,
  parseCsv,
  syncSheetRowsForUser,
} from '../server/src/queries/syncSheet.js';
import { createThrowawayDb, type ThrowawayDb } from './helpers/testDb.js';

describe('Google Sheet Sync', () => {
  let db: ThrowawayDb;
  let userId: number;

  beforeAll(async () => {
    db = await createThrowawayDb();
  });

  beforeEach(async () => {
    await db.resetTables();
    const userRes = await db.pool.query<{ id: number }>(
      `INSERT INTO users (email, name, password_hash)
       VALUES ('sync@example.com', 'Sync User', 'hash')
       RETURNING id`,
    );
    userId = userRes.rows[0].id;
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('parses RFC-4180 CSV with quoted commas and flexible headers', () => {
    const csv = [
      'Company,Role,Where You Found It,Applied Date,Stage,Next Follow-up,Notes',
      '"Acme, Inc.",Backend Engineer,LinkedIn,12/05/2026,Phone Screen,2026-12-20,"Talked to recruiter, went well"',
      'Beta Labs,Platform Eng,,2026-12-06,Interview,,Round 1 done',
    ].join('\n');

    const grid = parseCsv(csv);
    const rows = gridToSheetRows(grid, '2026-12-17');

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      company: 'Acme, Inc.',
      role: 'Backend Engineer',
      source: 'LinkedIn',
      appliedDate: '2026-12-05',
      status: 'screening',
      nextFollowUp: '2026-12-20',
      notes: 'Talked to recruiter, went well',
    });
    expect(rows[1]).toMatchObject({
      company: 'Beta Labs',
      role: 'Platform Eng',
      source: 'Google Sheet',
      appliedDate: '2026-12-06',
      status: 'interview',
      nextFollowUp: null,
      notes: 'Round 1 done',
    });
  });

  it('inserts new rows, stays idempotent on unchanged re-syncs, and appends status_events on changes', async () => {
    const initialRows = gridToSheetRows([
      ['Company', 'Role', 'Source', 'Applied Date', 'Status', 'Next Follow-up', 'Notes'],
      ['Stripe', 'Backend Eng', 'Referral', '2026-12-01', 'applied', '2026-12-10', 'Initial referral'],
    ]);

    const first = await syncSheetRowsForUser(db.pool, userId, initialRows);
    expect(first).toEqual({ total: 1, created: 1, updated: 0, unchanged: 0 });

    const second = await syncSheetRowsForUser(db.pool, userId, initialRows);
    expect(second).toEqual({ total: 1, created: 0, updated: 0, unchanged: 1 });

    const updatedRows = gridToSheetRows([
      ['Company', 'Role', 'Source', 'Applied Date', 'Status', 'Next Follow-up', 'Notes'],
      ['Stripe', 'Backend Eng', 'Referral', '2026-12-01', 'interview', '2026-12-19', 'Technical screen booked'],
    ]);

    const third = await syncSheetRowsForUser(db.pool, userId, updatedRows);
    expect(third).toEqual({ total: 1, created: 0, updated: 1, unchanged: 0 });

    const eventsRes = await db.pool.query<{ status: string; notes: string }>(
      'SELECT status, notes FROM status_events ORDER BY id ASC',
    );
    expect(eventsRes.rows).toEqual([
      { status: 'applied', notes: 'Initial referral' },
      { status: 'interview', notes: 'Technical screen booked' },
    ]);
  });
});
