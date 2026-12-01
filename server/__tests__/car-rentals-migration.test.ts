import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261130_01_car_rentals.cjs';

async function baseDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE trip_elements (id TEXT PRIMARY KEY);
    CREATE TABLE trip_destinations (id TEXT PRIMARY KEY);
    CREATE TABLE trip_participants (id TEXT PRIMARY KEY);
    CREATE TABLE car_rental_element_details (
      element_id TEXT PRIMARY KEY, rental_company TEXT, car_size TEXT, pickup_location TEXT, pickup_datetime TEXT,
      dropoff_location TEXT, dropoff_datetime TEXT, prepaid_price DECIMAL, at_counter_price DECIMAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO trip_elements VALUES ('e1');
    INSERT INTO trip_participants VALUES ('p1');
  `);
  return db;
}

const cols = async (db: Database, table: string) =>
  (await db.all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);
const tables = async (db: Database) =>
  (await db.all(`SELECT name FROM sqlite_master WHERE type = 'table'`)).map((r: { name: string }) => r.name);

describe('20261130_01_car_rentals migration', () => {
  let db: Database;
  beforeEach(async () => { db = await baseDb(); });

  it('replaces the legacy car table and adds the drivers table', async () => {
    await migration.up({ db });
    const car = await cols(db, 'car_rental_element_details');
    expect(car).toEqual(expect.arrayContaining([
      'car_class', 'example_model', 'pickup_date', 'pickup_time', 'pickup_location_type', 'pickup_airport_code',
      'return_same_as_pickup', 'return_location_type', 'actual_make_model', 'actual_plate', 'destination_id',
    ]));
    expect(car).not.toContain('rental_company');
    expect(await cols(db, 'car_rental_drivers')).toEqual(['element_id', 'participant_id', 'is_primary', 'position']);
    await db.run(`INSERT INTO car_rental_element_details (element_id, pickup_date) VALUES ('e1', '2027-03-01')`);
    expect(await db.get('SELECT return_same_as_pickup AS same FROM car_rental_element_details')).toEqual({ same: 1 });
  });

  it('is idempotent and keeps rows on a second run', async () => {
    await migration.up({ db });
    await db.run(`INSERT INTO car_rental_element_details (element_id, pickup_date) VALUES ('e1', '2027-03-01')`);
    await db.run(`INSERT INTO car_rental_drivers (element_id, participant_id, is_primary) VALUES ('e1', 'p1', 1)`);
    await migration.up({ db });
    expect(await db.get('SELECT pickup_date AS d FROM car_rental_element_details')).toEqual({ d: '2027-03-01' });
    expect(await db.get('SELECT COUNT(*) AS n FROM car_rental_drivers')).toEqual({ n: 1 });
  });

  it('down restores the legacy table and drops the drivers table', async () => {
    await migration.up({ db });
    await migration.down({ db });
    expect(await cols(db, 'car_rental_element_details')).toContain('rental_company');
    expect(await cols(db, 'car_rental_element_details')).not.toContain('pickup_date');
    expect(await tables(db)).not.toContain('car_rental_drivers');
    await migration.down({ db });
    expect(await cols(db, 'car_rental_element_details')).toContain('rental_company');
  });
});
