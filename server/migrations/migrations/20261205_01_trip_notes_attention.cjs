/*
  Migration: trip-level notes (trips.notes) and a "needs attention" flag on elements (trip_elements.needs_attention).
  Idempotent: fresh databases already get these columns from server/db.ts.
*/
'use strict';

const columns = async (db, table) => (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);

async function up({ db }) {
  if (!(await columns(db, 'trips')).includes('notes')) {
    await db.exec(`ALTER TABLE trips ADD COLUMN notes TEXT`);
  }
  if (!(await columns(db, 'trip_elements')).includes('needs_attention')) {
    await db.exec(`ALTER TABLE trip_elements ADD COLUMN needs_attention INTEGER NOT NULL DEFAULT 0`);
  }
}

async function down({ db }) {
  if ((await columns(db, 'trip_elements')).includes('needs_attention')) {
    await db.exec(`ALTER TABLE trip_elements DROP COLUMN needs_attention`);
  }
  if ((await columns(db, 'trips')).includes('notes')) {
    await db.exec(`ALTER TABLE trips DROP COLUMN notes`);
  }
}

module.exports = { up, down };
