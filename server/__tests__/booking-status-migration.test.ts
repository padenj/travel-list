import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261128_01_booking_status_and_rebook.cjs';

// The schema as it was before this migration (columns that matter here).
async function legacyDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE families (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE trips (id TEXT PRIMARY KEY, family_id TEXT);
    CREATE TABLE trip_participants (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, display_name TEXT NOT NULL);
    CREATE TABLE trip_elements (
      id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, element_type TEXT NOT NULL, name TEXT NOT NULL,
      notes TEXT, sort_position INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), deleted_at TEXT
    );
    CREATE TABLE flight_legs (id TEXT PRIMARY KEY, element_id TEXT NOT NULL, departure_datetime TEXT NOT NULL);
    CREATE TABLE bookings (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      confirmation_number TEXT,
      advertised_price_cash DECIMAL,
      advertised_price_points INTEGER,
      loyalty_program TEXT,
      notes TEXT,
      booking_site TEXT,
      site_itinerary_number TEXT,
      advertised_includes_taxes INTEGER NOT NULL DEFAULT 0,
      advertised_rate_cash DECIMAL,
      advertised_rate_points INTEGER,
      due_at_booking_cash DECIMAL,
      due_at_booking_points INTEGER,
      due_later_cash DECIMAL,
      due_later_notes TEXT,
      refundability TEXT,
      cancel_by TEXT,
      cancellation_policy TEXT,
      pay_at TEXT NOT NULL DEFAULT 'booking' CHECK (pay_at IN ('booking','checkin')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
    );
    CREATE INDEX idx_bookings_trip ON bookings(trip_id);
    CREATE TABLE booking_links (booking_id TEXT NOT NULL, element_id TEXT NOT NULL, PRIMARY KEY (booking_id, element_id),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE);
    CREATE TABLE booking_travelers (booking_id TEXT NOT NULL, participant_id TEXT NOT NULL, PRIMARY KEY (booking_id, participant_id),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE);
    CREATE TABLE payment_methods (id TEXT PRIMARY KEY, family_id TEXT NOT NULL, nickname TEXT NOT NULL);
    CREATE TABLE booking_transactions (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      amount_cash DECIMAL NOT NULL DEFAULT 0,
      amount_points INTEGER NOT NULL DEFAULT 0,
      transaction_date TEXT NOT NULL,
      confirmation_number TEXT,
      notes TEXT,
      payment_method_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id)
    );

    INSERT INTO families VALUES ('f1', 'Fam');
    INSERT INTO trips VALUES ('t1', 'f1');
    INSERT INTO trip_participants VALUES ('p1', 't1', 'Dad'), ('p2', 't1', 'Mom');
    INSERT INTO trip_elements (id, trip_id, element_type, name) VALUES
      ('out', 't1', 'flight', 'MCI → SAN'), ('back', 't1', 'flight', 'SAN → MCI'), ('h1', 't1', 'hotel', 'Casa');
    INSERT INTO flight_legs VALUES ('l1', 'out', '2027-03-04T08:00'), ('l2', 'back', '2027-03-09T08:00');
    INSERT INTO payment_methods VALUES ('pm1', 'f1', 'Visa');

    -- b1: one journey, no dues -> dues backfilled from advertised x travelers
    INSERT INTO bookings (id, trip_id, confirmation_number, advertised_price_cash, advertised_price_points, notes)
      VALUES ('b1', 't1', 'ORIG1', 5.6, 12000, 'Window seats');
    INSERT INTO booking_links VALUES ('b1', 'out');
    INSERT INTO booking_travelers VALUES ('b1', 'p1'), ('b1', 'p2');

    -- b2: round trip, split across journeys (first by departure gets the remainder); dues already set
    INSERT INTO bookings (id, trip_id, advertised_price_cash, advertised_price_points, due_at_booking_cash)
      VALUES ('b2', 't1', 11.25, 15001, 99);
    INSERT INTO booking_links VALUES ('b2', 'back'), ('b2', 'out');
    INSERT INTO booking_travelers VALUES ('b2', 'p1');

    -- h: hotel booking, never gets journey prices
    INSERT INTO bookings (id, trip_id, advertised_price_cash) VALUES ('h', 't1', 600);
    INSERT INTO booking_links VALUES ('h', 'h1');

    INSERT INTO booking_transactions (id, booking_id, amount_cash, transaction_date, confirmation_number, payment_method_id, created_at)
      VALUES ('x1', 'b1', 100, '2027-01-01', NULL, 'pm1', '2027-01-01 10:00:00'),
             ('x2', 'b1', -10, '2027-01-05', 'NEW2', NULL, '2027-01-05 10:00:00'),
             ('x3', 'b1', -5, '2027-01-09', 'NEW3', NULL, '2027-01-09 10:00:00');
  `);
  return db;
}

const cols = async (db: Database, table: string) =>
  (await db.all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);

describe('20261128_01_booking_status_and_rebook migration', () => {
  let db: Database;
  beforeEach(async () => { db = await legacyDb(); });

  it('adds status columns with defaults and the dismissed_at column', async () => {
    await migration.up({ db });
    expect(await cols(db, 'bookings')).toEqual(expect.arrayContaining(['status', 'replaces_booking_id', 'cancelled_at']));
    expect(await cols(db, 'trip_elements')).toContain('dismissed_at');
    const b = await db.get(`SELECT status, replaces_booking_id, cancelled_at FROM bookings WHERE id = 'b1'`);
    expect(b).toEqual({ status: 'booked', replaces_booking_id: null, cancelled_at: null });
    await expect(db.run(`UPDATE bookings SET status = 'nope' WHERE id = 'b1'`)).rejects.toThrow(/CHECK/);
  });

  it('backfills one journey price and dues from advertised x travelers', async () => {
    await migration.up({ db });
    expect(await db.all(`SELECT element_id, price_cash, price_points FROM booking_journey_prices WHERE booking_id = 'b1'`))
      .toEqual([{ element_id: 'out', price_cash: 5.6, price_points: 12000 }]);
    expect(await db.get(`SELECT due_at_booking_cash AS c, due_at_booking_points AS p FROM bookings WHERE id = 'b1'`))
      .toEqual({ c: 11.2, p: 24000 });
  });

  it('splits a round-trip price with the remainder on the first journey and keeps existing dues', async () => {
    await migration.up({ db });
    const rows = await db.all(`SELECT element_id, price_cash, price_points FROM booking_journey_prices WHERE booking_id = 'b2' ORDER BY price_points DESC`);
    expect(rows).toEqual([
      { element_id: 'out', price_cash: 5.63, price_points: 7501 },
      { element_id: 'back', price_cash: 5.62, price_points: 7500 },
    ]);
    expect((await db.get(`SELECT due_at_booking_cash AS c FROM bookings WHERE id = 'b2'`)).c).toBe(99);
    expect(await db.all(`SELECT * FROM booking_journey_prices WHERE booking_id = 'h'`)).toEqual([]);
  });

  it('folds transaction confirmation numbers into booking notes and drops the column', async () => {
    await migration.up({ db });
    const b = await db.get(`SELECT confirmation_number AS conf, notes FROM bookings WHERE id = 'b1'`);
    expect(b.conf).toBe('NEW3');
    expect(b.notes).toBe([
      'Window seats',
      'Original confirmation ORIG1',
      'Confirmation changed to NEW2 on 2027-01-05',
      'Confirmation changed to NEW3 on 2027-01-09',
    ].join('\n'));
    expect(await cols(db, 'booking_transactions')).not.toContain('confirmation_number');
    expect(await cols(db, 'booking_transactions')).toContain('kind');
    const x1 = await db.get(`SELECT kind, amount_cash, payment_method_id FROM booking_transactions WHERE id = 'x1'`);
    expect(x1).toEqual({ kind: 'payment', amount_cash: 100, payment_method_id: 'pm1' });
    await expect(db.run(`UPDATE booking_transactions SET kind = 'gift' WHERE id = 'x1'`)).rejects.toThrow(/CHECK/);
  });

  it('keeps the latest-created confirmation number even when its transaction_date is earlier', async () => {
    await db.exec(`
      INSERT INTO bookings (id, trip_id, confirmation_number) VALUES ('b3', 't1', 'ORIG3');
      INSERT INTO booking_transactions (id, booking_id, amount_cash, transaction_date, confirmation_number, created_at)
        VALUES ('y1', 'b3', 1, '2027-02-10', 'DATE_LATER', '2027-02-01 10:00:00'),
               ('y2', 'b3', 1, '2027-02-05', 'CREATED_LATER', '2027-02-02 10:00:00');
    `);
    await migration.up({ db });
    expect((await db.get(`SELECT confirmation_number AS conf FROM bookings WHERE id = 'b3'`)).conf).toBe('CREATED_LATER');
  });

  it('is idempotent', async () => {
    await migration.up({ db });
    await migration.up({ db });
    expect((await db.get(`SELECT COUNT(*) AS n FROM booking_journey_prices`)).n).toBe(3);
    expect((await db.get(`SELECT notes FROM bookings WHERE id = 'b1'`)).notes.match(/NEW3/g)).toHaveLength(1);
  });

  it('down restores the previous schema and keeps rows', async () => {
    const count = async (table: string) => (await db.get(`SELECT COUNT(*) AS n FROM ${table}`)).n;
    const links = await count('booking_links');
    const travelers = await count('booking_travelers');
    await migration.up({ db });
    expect(await count('booking_links')).toBe(links);
    expect(await count('booking_travelers')).toBe(travelers);
    await migration.down({ db });
    expect(await count('booking_links')).toBe(links);
    expect(await count('booking_travelers')).toBe(travelers);
    expect(await cols(db, 'bookings')).not.toContain('status');
    expect(await cols(db, 'bookings')).not.toContain('replaces_booking_id');
    expect(await cols(db, 'trip_elements')).not.toContain('dismissed_at');
    expect(await cols(db, 'booking_transactions')).toContain('confirmation_number');
    expect(await cols(db, 'booking_transactions')).not.toContain('kind');
    expect(await db.get(`SELECT name FROM sqlite_master WHERE name = 'booking_journey_prices'`)).toBeUndefined();
    expect((await db.get(`SELECT COUNT(*) AS n FROM bookings`)).n).toBe(3);
    expect((await db.get(`SELECT COUNT(*) AS n FROM booking_transactions`)).n).toBe(3);
  });

  it('server/db.ts creates the same end state on a fresh database', async () => {
    const { getDb, closeDb } = await import('../db');
    const fresh = await getDb();
    try {
      expect(await cols(fresh as unknown as Database, 'bookings')).toEqual(expect.arrayContaining(['status', 'replaces_booking_id', 'cancelled_at']));
      expect(await cols(fresh as unknown as Database, 'trip_elements')).toContain('dismissed_at');
      expect(await cols(fresh as unknown as Database, 'booking_transactions')).toContain('kind');
      expect(await cols(fresh as unknown as Database, 'booking_transactions')).not.toContain('confirmation_number');
      expect(await cols(fresh as unknown as Database, 'booking_journey_prices')).toEqual(
        ['booking_id', 'element_id', 'price_cash', 'price_points', 'created_at', 'updated_at']);
      expect(await cols(fresh as unknown as Database, 'booking_traveler_prices')).toEqual(
        ['booking_id', 'element_id', 'participant_id', 'price_cash', 'price_points']);
    } finally {
      await closeDb();
    }
  });
});
