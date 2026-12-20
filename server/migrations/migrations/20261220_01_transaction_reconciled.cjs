/*
  Migration: transactions.reconciled_at, set when a transaction is matched against a card statement.
  Idempotent: fresh databases already get the column from server/db.ts.
*/
'use strict';

const columns = async (db, table) => (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);

async function up({ db }) {
  if (!(await columns(db, 'transactions')).includes('reconciled_at')) {
    await db.exec(`ALTER TABLE transactions ADD COLUMN reconciled_at TEXT`);
  }
}

async function down({ db }) {
  if ((await columns(db, 'transactions')).includes('reconciled_at')) {
    await db.exec(`ALTER TABLE transactions DROP COLUMN reconciled_at`);
  }
}

module.exports = { up, down };
