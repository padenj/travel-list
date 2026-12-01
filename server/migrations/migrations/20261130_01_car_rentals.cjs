/*
  Migration: car rentals. Rebuilds car_rental_element_details with the new columns and adds car_rental_drivers.
  See docs/superpowers/specs/2026-11-30-car-rentals-design.md. The old table never had a UI and holds no rows,
  so nothing is converted. Idempotent: fresh databases already get this schema from server/db.ts.
  The runner does not wrap migrations in a transaction, so this one manages its own.
*/
'use strict';

const NEW_DETAILS = `
  CREATE TABLE car_rental_element_details (
    element_id TEXT PRIMARY KEY,
    car_class TEXT,
    example_model TEXT,
    pickup_date TEXT,
    pickup_time TEXT,
    pickup_location_type TEXT,
    pickup_airport_code TEXT,
    pickup_address TEXT,
    pickup_phone TEXT,
    return_same_as_pickup INTEGER NOT NULL DEFAULT 1,
    return_date TEXT,
    return_time TEXT,
    return_location_type TEXT,
    return_airport_code TEXT,
    return_address TEXT,
    return_phone TEXT,
    actual_make_model TEXT,
    actual_color TEXT,
    actual_plate TEXT,
    destination_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE,
    FOREIGN KEY (destination_id) REFERENCES trip_destinations(id) ON DELETE SET NULL
  )`;

const LEGACY_DETAILS = `
  CREATE TABLE car_rental_element_details (
    element_id TEXT PRIMARY KEY,
    rental_company TEXT,
    car_size TEXT,
    pickup_location TEXT,
    pickup_datetime TEXT,
    dropoff_location TEXT,
    dropoff_datetime TEXT,
    prepaid_price DECIMAL,
    at_counter_price DECIMAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE
  )`;

const DRIVERS = `
  CREATE TABLE IF NOT EXISTS car_rental_drivers (
    element_id TEXT NOT NULL,
    participant_id TEXT NOT NULL,
    is_primary INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (element_id, participant_id),
    FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE,
    FOREIGN KEY (participant_id) REFERENCES trip_participants(id) ON DELETE CASCADE
  )`;

const columns = async (db, table) => (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);

async function up({ db }) {
  await db.exec('BEGIN');
  try {
    if (!(await columns(db, 'car_rental_element_details')).includes('pickup_date')) {
      await db.exec('DROP TABLE IF EXISTS car_rental_element_details');
      await db.exec(NEW_DETAILS);
    }
    await db.exec(DRIVERS);
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

async function down({ db }) {
  await db.exec('BEGIN');
  try {
    await db.exec('DROP TABLE IF EXISTS car_rental_drivers');
    if ((await columns(db, 'car_rental_element_details')).includes('pickup_date')) {
      await db.exec('DROP TABLE car_rental_element_details');
      await db.exec(LEGACY_DETAILS);
    }
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { up, down };
