// server/__tests__/activity-details-migration.test.ts
import { describe, it, expect } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261201_01_activity_details.cjs';

async function legacyDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE activity_element_details (
      element_id TEXT PRIMARY KEY, venue_name TEXT, activity_date TEXT, activity_time TEXT,
      num_tickets INTEGER, ticket_type TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO activity_element_details (element_id, venue_name, activity_date, activity_time, num_tickets)
      VALUES ('a1', 'Park', '2026-06-02', '10:00:00', 2), ('a2', NULL, '2026-06-03', NULL, NULL);
  `);
  return db;
}

const NEW_COLUMNS = ['kind', 'address', 'end_date', 'end_time', 'duration_value', 'duration_unit', 'source_type', 'website'];
const columns = async (db: Database) => (await db.all('PRAGMA table_info(activity_element_details)')).map((c: any) => c.name);

describe('20261201_01_activity_details', () => {
  it('adds the columns, reads old rows as tickets and trims seconds from start times', async () => {
    const db = await legacyDb();
    await migration.up({ db });
    expect(await columns(db)).toEqual(expect.arrayContaining(NEW_COLUMNS));
    expect(await db.all('SELECT element_id, kind, activity_time FROM activity_element_details ORDER BY element_id')).toEqual([
      { element_id: 'a1', kind: 'ticket', activity_time: '10:00' },
      { element_id: 'a2', kind: 'ticket', activity_time: null },
    ]);
    await migration.up({ db });
    expect((await columns(db)).filter(c => c === 'kind')).toHaveLength(1);
  });

  it('down removes the new columns and keeps the data', async () => {
    const db = await legacyDb();
    await migration.up({ db });
    await migration.down({ db });
    const cols = await columns(db);
    for (const c of NEW_COLUMNS) expect(cols).not.toContain(c);
    expect(await db.get("SELECT venue_name, num_tickets FROM activity_element_details WHERE element_id = 'a1'"))
      .toEqual({ venue_name: 'Park', num_tickets: 2 });
  });
});
