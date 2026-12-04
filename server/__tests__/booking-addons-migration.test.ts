import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261203_01_booking_addons.cjs';

async function baseDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`CREATE TABLE bookings (id TEXT PRIMARY KEY); INSERT INTO bookings VALUES ('b1');`);
  return db;
}

const tables = async (db: Database) =>
  (await db.all(`SELECT name FROM sqlite_master WHERE type IN ('table', 'index') AND name LIKE '%booking_addons%' AND NOT name LIKE 'sqlite_autoindex%'`)).map((r: { name: string }) => r.name).sort();

describe('20261203_01_booking_addons migration', () => {
  let db: Database;
  beforeEach(async () => { db = await baseDb(); });

  it('creates booking_addons with its index', async () => {
    await migration.up({ db });
    expect(await tables(db)).toEqual(['booking_addons', 'idx_booking_addons_booking']);
    await db.run(`INSERT INTO booking_addons (id, booking_id, label, price_cash, position) VALUES ('a1', 'b1', 'Trip Protection Plus', 68.44, 0)`);
    expect(await db.get('SELECT label, price_cash AS priceCash FROM booking_addons')).toEqual({ label: 'Trip Protection Plus', priceCash: 68.44 });
  });

  it('is idempotent', async () => {
    await migration.up({ db });
    await migration.up({ db });
    expect(await tables(db)).toEqual(['booking_addons', 'idx_booking_addons_booking']);
  });

  it('down drops the table and keeps bookings', async () => {
    await migration.up({ db });
    await migration.down({ db });
    expect(await tables(db)).toEqual([]);
    expect(await db.get('SELECT id FROM bookings')).toEqual({ id: 'b1' });
    await migration.down({ db });
  });
});
