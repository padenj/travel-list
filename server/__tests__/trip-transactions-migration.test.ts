// server/__tests__/trip-transactions-migration.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261201_02_trip_transactions.cjs';

// The schema as it is before this migration (only the columns the migration touches).
async function legacyDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE families (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE trips (id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id));
    CREATE TABLE trip_elements (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, element_type TEXT NOT NULL, name TEXT, deleted_at TEXT);
    CREATE TABLE activity_element_details (element_id TEXT PRIMARY KEY, kind TEXT);
    CREATE TABLE bookings (
      id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id), confirmation_number TEXT, loyalty_program TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE booking_links (booking_id TEXT NOT NULL, element_id TEXT NOT NULL, PRIMARY KEY (booking_id, element_id));
    CREATE TABLE payment_methods (
      id TEXT PRIMARY KEY, family_id TEXT NOT NULL, nickname TEXT NOT NULL, archived_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE booking_transactions (
      id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'payment' CHECK (kind IN ('payment','refund')),
      amount_cash DECIMAL NOT NULL DEFAULT 0, amount_points INTEGER NOT NULL DEFAULT 0,
      transaction_date TEXT NOT NULL, notes TEXT, payment_method_id TEXT REFERENCES payment_methods(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_booking_transactions_booking ON booking_transactions(booking_id);

    INSERT INTO families VALUES ('f1', 'One'), ('f2', 'Two');
    INSERT INTO trips VALUES ('t1', 'f1'), ('t2', 'f2');
    INSERT INTO trip_elements VALUES ('e-stay', 't1', 'hotel', 'Casa', NULL), ('e-show', 't1', 'activity', 'Show', NULL), ('e-tour', 't2', 'activity', 'Tour', NULL);
    INSERT INTO activity_element_details VALUES ('e-show', 'ticket'), ('e-tour', 'tour');
    INSERT INTO bookings (id, trip_id, loyalty_program, created_at) VALUES
      ('b-stay', 't1', ' Hilton Honors ', '2027-01-01 00:00:00'),
      ('b-show', 't1', 'hilton honors', '2027-01-02 00:00:00'),
      ('b-tour', 't2', 'Hilton Honors', '2027-01-03 00:00:00'),
      ('b-none', 't1', '  ', '2027-01-04 00:00:00');
    INSERT INTO booking_links VALUES ('b-stay', 'e-stay'), ('b-show', 'e-show'), ('b-tour', 'e-tour');
    INSERT INTO payment_methods (id, family_id, nickname) VALUES ('pm1', 'f1', 'Visa');
    INSERT INTO booking_transactions (id, booking_id, kind, amount_cash, amount_points, transaction_date, notes, payment_method_id) VALUES
      ('x1', 'b-stay', 'payment', 100, 5000, '2027-01-01', 'deposit', 'pm1'),
      ('x2', 'b-stay', 'refund', -20, 0, '2027-01-05', NULL, NULL),
      ('x3', 'b-none', 'payment', 0, 700, '2027-01-06', NULL, NULL);
  `);
  return db;
}

const cols = async (db: Database, table: string) => (await db.all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);
const tableExists = async (db: Database, name: string) => Boolean(await db.get(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, [name]));

describe('20261201_02_trip_transactions migration', () => {
  let db: Database;
  beforeEach(async () => { db = await legacyDb(); });

  it('copies booking transactions into transactions with trip_id and kind, then drops the old table', async () => {
    await migration.up({ db });
    expect(await tableExists(db, 'booking_transactions')).toBe(false);
    const rows = await db.all(`SELECT id, trip_id, booking_id, kind, amount_cash, amount_points, notes, payment_method_id FROM transactions ORDER BY id`);
    expect(rows).toEqual([
      { id: 'x1', trip_id: 't1', booking_id: 'b-stay', kind: 'payment', amount_cash: 100, amount_points: 5000, notes: 'deposit', payment_method_id: 'pm1' },
      { id: 'x2', trip_id: 't1', booking_id: 'b-stay', kind: 'refund', amount_cash: -20, amount_points: 0, notes: null, payment_method_id: null },
      { id: 'x3', trip_id: 't1', booking_id: 'b-none', kind: 'payment', amount_cash: 0, amount_points: 700, notes: null, payment_method_id: null },
    ]);
  });

  it('turns loyalty text into per-family programs, case-insensitively, and drops the text column', async () => {
    await migration.up({ db });
    expect(await cols(db, 'bookings')).not.toContain('loyalty_program');
    const programs = await db.all(`SELECT family_id, name FROM loyalty_programs ORDER BY family_id`);
    expect(programs).toEqual([{ family_id: 'f1', name: 'Hilton Honors' }, { family_id: 'f2', name: 'Hilton Honors' }]);
    const links = await db.all(`SELECT b.id, lp.family_id FROM bookings b LEFT JOIN loyalty_programs lp ON lp.id = b.loyalty_program_id ORDER BY b.id`);
    expect(links).toEqual([
      { id: 'b-none', family_id: null }, { id: 'b-show', family_id: 'f1' }, { id: 'b-stay', family_id: 'f1' }, { id: 'b-tour', family_id: 'f2' },
    ]);
  });

  it('gives points rows their booking program; legacy points without a program stay null', async () => {
    await migration.up({ db });
    const x1 = await db.get(`SELECT t.loyalty_program_id AS lp, b.loyalty_program_id AS blp FROM transactions t JOIN bookings b ON b.id = t.booking_id WHERE t.id = 'x1'`);
    expect(x1.lp).toBe(x1.blp);
    expect((await db.get(`SELECT loyalty_program_id AS lp FROM transactions WHERE id = 'x2'`)).lp).toBeNull();
    expect((await db.get(`SELECT loyalty_program_id AS lp FROM transactions WHERE id = 'x3'`)).lp).toBeNull();
  });

  it('seeds the default categories for every family, idempotently', async () => {
    await migration.up({ db });
    await migration.up({ db });
    const f1 = await db.all(`SELECT name, position, system_key FROM expense_categories WHERE family_id = 'f1' ORDER BY position`);
    expect(f1.map((c: { name: string }) => c.name)).toEqual([
      'Flight', 'Lodging', 'Transit', 'Food', 'Parking', 'Gas', 'Activities / Entertainment', 'Tickets', 'Gifts / Shopping', 'Fees', 'Cash withdrawal', 'Other',
    ]);
    expect(f1.filter((c: { system_key: string | null }) => c.system_key).map((c: { system_key: string }) => c.system_key))
      .toEqual(['flight', 'lodging', 'transit', 'cash_withdrawal']);
    expect((await db.get(`SELECT COUNT(*) AS n FROM expense_categories WHERE family_id = 'f2'`)).n).toBe(12);
  });

  it('sets the default category on activity bookings by kind', async () => {
    await migration.up({ db });
    const cat = async (bookingId: string) => (await db.get(
      `SELECT c.name FROM bookings b LEFT JOIN expense_categories c ON c.id = b.category_id WHERE b.id = ?`, [bookingId],
    ))?.name ?? null;
    expect(await cat('b-show')).toBe('Tickets');
    expect(await cat('b-tour')).toBe('Activities / Entertainment');
    expect(await cat('b-stay')).toBeNull();
  });

  it('adds payment_methods.is_cash', async () => {
    await migration.up({ db });
    expect(await cols(db, 'payment_methods')).toContain('is_cash');
    expect((await db.get(`SELECT is_cash FROM payment_methods WHERE id = 'pm1'`)).is_cash).toBe(0);
  });

  it('works when server/db.ts already created an empty transactions table', async () => {
    await db.exec(`CREATE TABLE transactions (
      id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, booking_id TEXT, kind TEXT NOT NULL, item TEXT, category_id TEXT,
      amount_cash DECIMAL NOT NULL DEFAULT 0, amount_points INTEGER NOT NULL DEFAULT 0, loyalty_program_id TEXT,
      transaction_date TEXT NOT NULL, notes TEXT, payment_method_id TEXT, foreign_currency TEXT, foreign_amount DECIMAL,
      exchange_rate DECIMAL, fx_fee_cash DECIMAL NOT NULL DEFAULT 0, other_fees_cash DECIMAL NOT NULL DEFAULT 0,
      other_fees_label TEXT, withdrawal_mode TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`);
    await migration.up({ db });
    expect((await db.get(`SELECT COUNT(*) AS n FROM transactions`)).n).toBe(3);
  });

  it('skips the activity defaults when there is no activity table', async () => {
    await db.exec(`DROP TABLE activity_element_details`);
    await expect(migration.up({ db })).resolves.toBeUndefined();
  });

  it('down restores booking transactions (booking rows only) and the loyalty text', async () => {
    await migration.up({ db });
    await db.run(`INSERT INTO transactions (id, trip_id, kind, item, amount_cash, transaction_date) VALUES ('m1', 't1', 'expense', 'Lunch', 12, '2027-01-02')`);
    await migration.down({ db });
    expect(await tableExists(db, 'transactions')).toBe(false);
    const rows = await db.all(`SELECT id, kind, amount_cash, payment_method_id FROM booking_transactions ORDER BY id`);
    expect(rows).toEqual([
      { id: 'x1', kind: 'payment', amount_cash: 100, payment_method_id: 'pm1' },
      { id: 'x2', kind: 'refund', amount_cash: -20, payment_method_id: null },
      { id: 'x3', kind: 'payment', amount_cash: 0, payment_method_id: null },
    ]);
    expect((await db.get(`SELECT loyalty_program FROM bookings WHERE id = 'b-stay'`)).loyalty_program).toBe('Hilton Honors');
    expect((await db.get(`SELECT loyalty_program_id, category_id FROM bookings WHERE id = 'b-show'`)))
      .toEqual({ loyalty_program_id: null, category_id: null });
    expect(await cols(db, 'payment_methods')).not.toContain('is_cash');
  });
});
