/*
  Migration: per-trip estimated exchange rates, used to estimate the USD value of
  foreign-currency expenses that have no entered USD value yet.
  Idempotent: fresh databases already get the table from server/db.ts.
*/
'use strict';

async function up({ db }) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS trip_estimated_rates (
      trip_id TEXT NOT NULL,
      currency TEXT NOT NULL,
      rate DECIMAL NOT NULL CHECK (rate > 0),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (trip_id, currency),
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
    );
  `);
}

async function down({ db }) {
  await db.exec(`DROP TABLE IF EXISTS trip_estimated_rates`);
}

module.exports = { up, down };
