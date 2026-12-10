/*
  Migration: receipt-first expense entry.
  - transactions: needs_attention, parent_transaction_id (tips), included_tip, atm_fee_foreign, bank_fee_cash and refund statuses
  - payment_methods: default refund flags
  - trips: default_currency
  - trip_cash_entries: starting cash and count corrections
  Idempotent: fresh databases already get all of this from server/db.ts.
*/
'use strict';

const columns = async (db, table) => (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);

const REFUND = (name) => `${name} TEXT NOT NULL DEFAULT 'none' CHECK (${name} IN ('none','expected','refunded'))`;

const TRANSACTION_COLUMNS = [
  ['needs_attention', 'needs_attention INTEGER NOT NULL DEFAULT 0'],
  ['parent_transaction_id', 'parent_transaction_id TEXT'],
  ['included_tip', 'included_tip DECIMAL'],
  ['atm_fee_foreign', 'atm_fee_foreign DECIMAL'],
  ['bank_fee_cash', 'bank_fee_cash DECIMAL NOT NULL DEFAULT 0'],
  ['fx_fee_refund', REFUND('fx_fee_refund')],
  ['atm_fee_refund', REFUND('atm_fee_refund')],
  ['bank_fee_refund', REFUND('bank_fee_refund')],
];

const PAYMENT_METHOD_COLUMNS = [
  ['refunds_fx_fees', 'refunds_fx_fees INTEGER NOT NULL DEFAULT 0'],
  ['refunds_atm_fees', 'refunds_atm_fees INTEGER NOT NULL DEFAULT 0'],
  ['refunds_bank_fees', 'refunds_bank_fees INTEGER NOT NULL DEFAULT 0'],
];

async function addColumns(db, table, list) {
  const existing = await columns(db, table);
  for (const [name, definition] of list) {
    if (!existing.includes(name)) await db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  }
}

async function dropColumns(db, table, list) {
  const existing = await columns(db, table);
  for (const [name] of [...list].reverse()) {
    if (existing.includes(name)) await db.exec(`ALTER TABLE ${table} DROP COLUMN ${name}`);
  }
}

async function up({ db }) {
  await addColumns(db, 'transactions', TRANSACTION_COLUMNS);
  await addColumns(db, 'payment_methods', PAYMENT_METHOD_COLUMNS);
  await addColumns(db, 'trips', [['default_currency', 'default_currency TEXT']]);
  await db.exec(`
    CREATE TABLE IF NOT EXISTS trip_cash_entries (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      currency TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('start','correction')),
      amount DECIMAL NOT NULL,
      exchange_rate DECIMAL,
      entry_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_trip_cash_entries_trip ON trip_cash_entries(trip_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_cash_entries_start ON trip_cash_entries(trip_id, currency) WHERE kind = 'start';
  `);
}

async function down({ db }) {
  await db.exec(`DROP TABLE IF EXISTS trip_cash_entries`);
  if ((await columns(db, 'transactions')).includes('parent_transaction_id')) {
    // Tips would otherwise remain as unlinked expenses and double-count.
    await db.exec(`DELETE FROM transactions WHERE parent_transaction_id IS NOT NULL`);
  }
  await dropColumns(db, 'transactions', TRANSACTION_COLUMNS);
  await dropColumns(db, 'payment_methods', PAYMENT_METHOD_COLUMNS);
  await dropColumns(db, 'trips', [['default_currency']]);
}

module.exports = { up, down };
