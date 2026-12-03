/*
  Migration: booking_addons — named per-person extras on a flight booking (e.g. "Trip Protection Plus" $68.44/person).
  See docs/superpowers/specs/2026-12-03-flight-booking-addons-and-site-design.md.
  Idempotent: fresh databases already get this table from server/db.ts.
*/
'use strict';

async function inTransaction(db, sql) {
  await db.exec('BEGIN');
  try {
    await db.exec(sql);
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

async function up({ db }) {
  await inTransaction(db, `
    CREATE TABLE IF NOT EXISTS booking_addons (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      label TEXT NOT NULL,
      price_cash DECIMAL NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_booking_addons_booking ON booking_addons(booking_id);
  `);
}

async function down({ db }) {
  await inTransaction(db, `
    DROP INDEX IF EXISTS idx_booking_addons_booking;
    DROP TABLE IF EXISTS booking_addons;
  `);
}

module.exports = { up, down };
