// server/migrations/migrations/20261201_02_trip_transactions.cjs
/*
  Migration: trip expenses. See docs/superpowers/specs/2026-12-01-trip-expenses-design.md.
  Idempotent. On startup server/db.ts runs first and may already have created the new (empty) tables.
*/
'use strict';

const { randomUUID } = require('crypto');

const DEFAULT_CATEGORIES = [
  ['Flight', 'flight'], ['Lodging', 'lodging'], ['Transit', 'transit'], ['Food', null], ['Parking', null], ['Gas', null],
  ['Activities / Entertainment', null], ['Tickets', null], ['Gifts / Shopping', null], ['Fees', null],
  ['Cash withdrawal', 'cash_withdrawal'], ['Other', null],
];
const ACTIVITY_DEFAULTS = { ticket: 'Tickets', tour: 'Activities / Entertainment', reservation: 'Food' };

const columns = async (db, table) => (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);
const hasTable = async (db, name) => Boolean(await db.get(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, [name]));

const NEW_TABLES = `
  CREATE TABLE IF NOT EXISTS loyalty_programs (
    id TEXT PRIMARY KEY,
    family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    archived_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_loyalty_programs_family ON loyalty_programs(family_id);

  CREATE TABLE IF NOT EXISTS expense_categories (
    id TEXT PRIMARY KEY,
    family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    system_key TEXT CHECK (system_key IN ('flight','lodging','transit','cash_withdrawal')),
    archived_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_expense_categories_family ON expense_categories(family_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_expense_categories_system ON expense_categories(family_id, system_key) WHERE system_key IS NOT NULL;

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    booking_id TEXT REFERENCES bookings(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('payment','refund','expense','withdrawal')),
    item TEXT,
    category_id TEXT REFERENCES expense_categories(id),
    amount_cash DECIMAL NOT NULL DEFAULT 0,
    amount_points INTEGER NOT NULL DEFAULT 0,
    loyalty_program_id TEXT REFERENCES loyalty_programs(id),
    transaction_date TEXT NOT NULL,
    notes TEXT,
    payment_method_id TEXT REFERENCES payment_methods(id),
    foreign_currency TEXT,
    foreign_amount DECIMAL,
    exchange_rate DECIMAL,
    fx_fee_cash DECIMAL NOT NULL DEFAULT 0,
    other_fees_cash DECIMAL NOT NULL DEFAULT 0,
    other_fees_label TEXT,
    withdrawal_mode TEXT CHECK (withdrawal_mode IN ('track','spend')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_transactions_trip ON transactions(trip_id);
  CREATE INDEX IF NOT EXISTS idx_transactions_booking ON transactions(booking_id);
`;

async function seedCategories(db, familyId) {
  const insert = 'INSERT INTO expense_categories (id, family_id, name, position, system_key) VALUES (?, ?, ?, ?, ?)';
  const existing = await db.all('SELECT system_key FROM expense_categories WHERE family_id = ?', [familyId]);
  if (existing.length === 0) {
    for (const [i, [name, key]] of DEFAULT_CATEGORIES.entries()) await db.run(insert, [randomUUID(), familyId, name, i, key]);
    return;
  }
  const keys = new Set(existing.map(r => r.system_key));
  let { maxPos } = await db.get('SELECT COALESCE(MAX(position), -1) AS maxPos FROM expense_categories WHERE family_id = ?', [familyId]);
  for (const [name, key] of DEFAULT_CATEGORIES) {
    if (key && !keys.has(key)) await db.run(insert, [randomUUID(), familyId, name, ++maxPos, key]);
  }
}

async function setActivityCategories(db) {
  if (!(await hasTable(db, 'activity_element_details'))) return;
  if (!(await columns(db, 'activity_element_details')).includes('kind')) return;
  const rows = await db.all(`
    SELECT DISTINCT b.id AS bookingId, t.family_id AS familyId, a.kind AS kind
    FROM bookings b
    JOIN trips t ON t.id = b.trip_id
    JOIN booking_links bl ON bl.booking_id = b.id
    JOIN activity_element_details a ON a.element_id = bl.element_id
    WHERE b.category_id IS NULL`);
  for (const r of rows) {
    const name = ACTIVITY_DEFAULTS[r.kind];
    if (!name) continue;
    const cat = await db.get(
      `SELECT id FROM expense_categories WHERE family_id = ? AND lower(name) = lower(?) AND archived_at IS NULL AND system_key IS NULL`,
      [r.familyId, name]);
    if (cat) await db.run('UPDATE bookings SET category_id = ? WHERE id = ?', [cat.id, r.bookingId]);
  }
}

async function convertLoyaltyText(db) {
  const rows = await db.all(`
    SELECT b.id AS bookingId, t.family_id AS familyId, trim(b.loyalty_program) AS name
    FROM bookings b JOIN trips t ON t.id = b.trip_id
    WHERE b.loyalty_program IS NOT NULL AND trim(b.loyalty_program) != ''
    ORDER BY b.created_at, b.id`);
  for (const r of rows) {
    let program = await db.get(
      `SELECT id FROM loyalty_programs WHERE family_id = ? AND lower(name) = lower(?) AND archived_at IS NULL`, [r.familyId, r.name]);
    if (!program) {
      program = { id: randomUUID() };
      await db.run('INSERT INTO loyalty_programs (id, family_id, name) VALUES (?, ?, ?)', [program.id, r.familyId, r.name]);
    }
    await db.run('UPDATE bookings SET loyalty_program_id = ? WHERE id = ?', [program.id, r.bookingId]);
  }
  await db.exec('ALTER TABLE bookings DROP COLUMN loyalty_program');
}

async function up({ db }) {
  await db.exec('PRAGMA foreign_keys = OFF');
  await db.exec('BEGIN');
  try {
    await db.exec(NEW_TABLES);
    if (!(await columns(db, 'payment_methods')).includes('is_cash')) {
      await db.exec('ALTER TABLE payment_methods ADD COLUMN is_cash INTEGER NOT NULL DEFAULT 0');
    }
    const bookingCols = await columns(db, 'bookings');
    if (!bookingCols.includes('category_id')) {
      await db.exec('ALTER TABLE bookings ADD COLUMN category_id TEXT REFERENCES expense_categories(id)');
    }
    if (!bookingCols.includes('loyalty_program_id')) {
      await db.exec('ALTER TABLE bookings ADD COLUMN loyalty_program_id TEXT REFERENCES loyalty_programs(id)');
    }
    for (const { id } of await db.all('SELECT id FROM families')) await seedCategories(db, id);
    await setActivityCategories(db);
    if (bookingCols.includes('loyalty_program')) await convertLoyaltyText(db);

    if (await hasTable(db, 'booking_transactions')) {
      await db.exec(`
        INSERT INTO transactions (id, trip_id, booking_id, kind, amount_cash, amount_points, loyalty_program_id,
                                  transaction_date, notes, payment_method_id, created_at, updated_at)
        SELECT bt.id, b.trip_id, bt.booking_id, COALESCE(bt.kind, 'payment'), bt.amount_cash, bt.amount_points,
               CASE WHEN bt.amount_points != 0 THEN b.loyalty_program_id END,
               bt.transaction_date, bt.notes, bt.payment_method_id, bt.created_at, bt.created_at
        FROM booking_transactions bt JOIN bookings b ON b.id = bt.booking_id
        WHERE bt.id NOT IN (SELECT id FROM transactions)`);
      await db.exec('DROP INDEX IF EXISTS idx_booking_transactions_booking');
      await db.exec('DROP TABLE booking_transactions');
    }
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
}

// Manual transactions are lost. Foreign-key columns on bookings are cleared (not dropped) and the lookup tables kept,
// because SQLite cannot drop a foreign-key column without rebuilding bookings.
async function down({ db }) {
  await db.exec('PRAGMA foreign_keys = OFF');
  await db.exec('BEGIN');
  try {
    if (!(await hasTable(db, 'booking_transactions'))) {
      await db.exec(`
        CREATE TABLE booking_transactions (
          id TEXT PRIMARY KEY,
          booking_id TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'payment' CHECK (kind IN ('payment','refund')),
          amount_cash DECIMAL NOT NULL DEFAULT 0,
          amount_points INTEGER NOT NULL DEFAULT 0,
          transaction_date TEXT NOT NULL,
          notes TEXT,
          payment_method_id TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
          FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id)
        );
        CREATE INDEX IF NOT EXISTS idx_booking_transactions_booking ON booking_transactions(booking_id);`);
    }
    if (await hasTable(db, 'transactions')) {
      await db.exec(`
        INSERT OR IGNORE INTO booking_transactions (id, booking_id, kind, amount_cash, amount_points, transaction_date, notes, payment_method_id, created_at)
        SELECT id, booking_id, kind, amount_cash, amount_points, transaction_date, notes, payment_method_id, created_at
        FROM transactions WHERE booking_id IS NOT NULL AND kind IN ('payment','refund')`);
      await db.exec('DROP INDEX IF EXISTS idx_transactions_trip');
      await db.exec('DROP INDEX IF EXISTS idx_transactions_booking');
      await db.exec('DROP TABLE transactions');
    }
    const bookingCols = await columns(db, 'bookings');
    if (!bookingCols.includes('loyalty_program')) {
      await db.exec('ALTER TABLE bookings ADD COLUMN loyalty_program TEXT');
      if (bookingCols.includes('loyalty_program_id')) {
        await db.exec('UPDATE bookings SET loyalty_program = (SELECT name FROM loyalty_programs lp WHERE lp.id = bookings.loyalty_program_id)');
      }
    }
    if (bookingCols.includes('loyalty_program_id')) await db.exec('UPDATE bookings SET loyalty_program_id = NULL');
    if (bookingCols.includes('category_id')) await db.exec('UPDATE bookings SET category_id = NULL');
    if ((await columns(db, 'payment_methods')).includes('is_cash')) await db.exec('ALTER TABLE payment_methods DROP COLUMN is_cash');
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
}

module.exports = { up, down };
