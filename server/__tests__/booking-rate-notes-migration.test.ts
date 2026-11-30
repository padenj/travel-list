import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261129_01_booking_rate_notes.cjs';

async function baseDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE bookings (id TEXT PRIMARY KEY, trip_id TEXT, cancellation_policy TEXT);
    INSERT INTO bookings VALUES ('b1', 't1', 'No refunds');
  `);
  return db;
}

const cols = async (db: Database, table: string) =>
  (await db.all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);

describe('20261129_01_booking_rate_notes migration', () => {
  let db: Database;
  beforeEach(async () => { db = await baseDb(); });

  it('adds a nullable rate_notes column and keeps existing rows', async () => {
    await migration.up({ db });
    expect(await cols(db, 'bookings')).toContain('rate_notes');
    expect(await db.get('SELECT id, rate_notes AS rateNotes FROM bookings')).toEqual({ id: 'b1', rateNotes: null });
  });

  it('is idempotent', async () => {
    await migration.up({ db });
    await migration.up({ db });
    expect((await cols(db, 'bookings')).filter(c => c === 'rate_notes')).toHaveLength(1);
  });

  it('down drops the column and keeps the rows', async () => {
    await migration.up({ db });
    await db.run(`UPDATE bookings SET rate_notes = 'Pay now'`);
    await migration.down({ db });
    expect(await cols(db, 'bookings')).not.toContain('rate_notes');
    expect(await db.get('SELECT id, cancellation_policy AS policy FROM bookings')).toEqual({ id: 'b1', policy: 'No refunds' });
    await migration.down({ db });
    expect(await cols(db, 'bookings')).not.toContain('rate_notes');
  });
});
