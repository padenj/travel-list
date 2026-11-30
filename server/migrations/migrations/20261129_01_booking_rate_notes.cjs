/*
  Migration: bookings.rate_notes — the rate options chosen on the booking site
  (e.g. "Breakfast buffet +$18/nt · Fully refundable · Pay now").
  See docs/superpowers/specs/2026-11-29-stay-pricing-and-paid-totals-design.md.
  Idempotent: fresh databases already get this column from server/db.ts.
*/
'use strict';

const columns = async (db, table) => (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);

async function up({ db }) {
  await db.exec('BEGIN');
  try {
    if (!(await columns(db, 'bookings')).includes('rate_notes')) {
      await db.exec('ALTER TABLE bookings ADD COLUMN rate_notes TEXT');
    }
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

// rate_notes has no index or foreign key, so SQLite (3.35+) can drop it in place.
async function down({ db }) {
  await db.exec('BEGIN');
  try {
    if ((await columns(db, 'bookings')).includes('rate_notes')) {
      await db.exec('ALTER TABLE bookings DROP COLUMN rate_notes');
    }
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { up, down };
