/*
  Migration: booking status, rebook chains, per-journey flight prices, refund transactions.
  See docs/superpowers/specs/2026-11-27-cancel-rebook-and-planned-elements-design.md.
  Idempotent: fresh databases already get this schema from server/db.ts.
*/
'use strict';

const columns = async (db, table) => (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);
const round2 = n => Math.round(n * 100) / 100;

// Splits a total across `count` journeys; leftover cents/points go on the first journey.
function splitCash(total, count) {
  const cents = Math.round(total * 100);
  const each = Math.floor(cents / count);
  return Array.from({ length: count }, (_, i) => (each + (i === 0 ? cents - each * count : 0)) / 100);
}
function splitPoints(total, count) {
  const each = Math.floor(total / count);
  return Array.from({ length: count }, (_, i) => each + (i === 0 ? total - each * count : 0));
}

const PRICE_TABLES = `
  CREATE TABLE IF NOT EXISTS booking_journey_prices (
    booking_id TEXT NOT NULL,
    element_id TEXT NOT NULL,
    price_cash DECIMAL,
    price_points INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (booking_id, element_id),
    FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
    FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS booking_traveler_prices (
    booking_id TEXT NOT NULL,
    element_id TEXT NOT NULL,
    participant_id TEXT NOT NULL,
    price_cash DECIMAL,
    price_points INTEGER,
    PRIMARY KEY (booking_id, element_id, participant_id),
    FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
    FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE,
    FOREIGN KEY (participant_id) REFERENCES trip_participants(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_booking_journey_prices_element ON booking_journey_prices(element_id);
`;

async function backfillJourneyPrices(db) {
  const bookings = await db.all(`
    SELECT b.id, b.advertised_price_cash AS cash, b.advertised_price_points AS points,
           b.due_at_booking_cash AS dueCash, b.due_at_booking_points AS duePoints, b.due_later_cash AS dueLater
      FROM bookings b
     WHERE (b.advertised_price_cash IS NOT NULL OR b.advertised_price_points IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM booking_journey_prices p WHERE p.booking_id = b.id)`);
  for (const b of bookings) {
    const journeys = await db.all(`
      SELECT e.id FROM booking_links bl JOIN trip_elements e ON e.id = bl.element_id
       WHERE bl.booking_id = ? AND e.element_type = 'flight' AND e.deleted_at IS NULL
       ORDER BY (SELECT MIN(l.departure_datetime) FROM flight_legs l WHERE l.element_id = e.id), e.id`, [b.id]);
    if (journeys.length === 0) continue;
    const cash = b.cash == null ? null : splitCash(b.cash, journeys.length);
    const points = b.points == null ? null : splitPoints(b.points, journeys.length);
    for (const [i, j] of journeys.entries()) {
      await db.run(
        'INSERT INTO booking_journey_prices (booking_id, element_id, price_cash, price_points) VALUES (?, ?, ?, ?)',
        [b.id, j.id, cash ? cash[i] : null, points ? points[i] : null]);
    }
    if (b.dueCash == null && b.duePoints == null && b.dueLater == null) {
      const { n } = await db.get('SELECT COUNT(*) AS n FROM booking_travelers WHERE booking_id = ?', [b.id]);
      const travelers = Math.max(1, n);
      await db.run('UPDATE bookings SET due_at_booking_cash = ?, due_at_booking_points = ? WHERE id = ?',
        [b.cash == null ? null : round2(b.cash * travelers), b.points == null ? null : b.points * travelers, b.id]);
    }
  }
}

async function foldConfirmationNumbers(db) {
  const rows = await db.all(`
    SELECT booking_id AS bookingId, TRIM(confirmation_number) AS conf, transaction_date AS date,
           created_at AS createdAt, rowid AS rid
      FROM booking_transactions
     WHERE confirmation_number IS NOT NULL AND TRIM(confirmation_number) != ''
     ORDER BY booking_id, transaction_date, created_at, rowid`);
  const byBooking = new Map();
  for (const r of rows) {
    if (!byBooking.has(r.bookingId)) byBooking.set(r.bookingId, []);
    byBooking.get(r.bookingId).push(r);
  }
  for (const [bookingId, list] of byBooking) {
    const booking = await db.get('SELECT notes, confirmation_number AS conf FROM bookings WHERE id = ?', [bookingId]);
    if (!booking) continue;
    // Matches the app's currentConfirmationNumber: newest created_at wins, ties broken by insertion order.
    const latest = list.reduce((a, r) => (r.createdAt > a.createdAt || (r.createdAt === a.createdAt && r.rid > a.rid) ? r : a)).conf;
    const lines = [];
    if (booking.notes && booking.notes.trim()) lines.push(booking.notes);
    if (booking.conf && booking.conf.trim() && booking.conf.trim() !== latest) lines.push(`Original confirmation ${booking.conf.trim()}`);
    for (const r of list) lines.push(`Confirmation changed to ${r.conf} on ${r.date}`);
    await db.run('UPDATE bookings SET notes = ?, confirmation_number = ? WHERE id = ?', [lines.join('\n'), latest, bookingId]);
  }
}

async function rebuildTransactionsWithKind(db) {
  const cols = await columns(db, 'booking_transactions');
  if (cols.includes('kind') && !cols.includes('confirmation_number')) return;
  if (cols.includes('confirmation_number')) await foldConfirmationNumbers(db);
  const method = cols.includes('payment_method_id') ? 'payment_method_id' : 'NULL';
  const kind = cols.includes('kind') ? 'kind' : `'payment'`;
  await db.exec(`
    CREATE TABLE booking_transactions_new (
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
    INSERT INTO booking_transactions_new (id, booking_id, kind, amount_cash, amount_points, transaction_date, notes, payment_method_id, created_at)
      SELECT id, booking_id, ${kind}, amount_cash, amount_points, transaction_date, notes, ${method}, created_at FROM booking_transactions;
    DROP TABLE booking_transactions;
    ALTER TABLE booking_transactions_new RENAME TO booking_transactions;
    CREATE INDEX IF NOT EXISTS idx_booking_transactions_booking ON booking_transactions(booking_id);
  `);
}

async function up({ db }) {
  await db.exec('PRAGMA foreign_keys = OFF');
  await db.exec('BEGIN');
  try {
    const bookingCols = await columns(db, 'bookings');
    if (!bookingCols.includes('status')) {
      await db.exec(`ALTER TABLE bookings ADD COLUMN status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('planned','booked','cancelled'))`);
    }
    if (!bookingCols.includes('replaces_booking_id')) {
      await db.exec('ALTER TABLE bookings ADD COLUMN replaces_booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL');
    }
    if (!bookingCols.includes('cancelled_at')) await db.exec('ALTER TABLE bookings ADD COLUMN cancelled_at TEXT');
    if (!(await columns(db, 'trip_elements')).includes('dismissed_at')) {
      await db.exec('ALTER TABLE trip_elements ADD COLUMN dismissed_at TEXT');
    }
    await db.exec(PRICE_TABLES);
    await backfillJourneyPrices(db);
    await rebuildTransactionsWithKind(db);
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
}

// replaces_booking_id has a foreign key, so SQLite cannot DROP it: rebuild bookings.
async function down({ db }) {
  await db.exec('PRAGMA foreign_keys = OFF');
  await db.exec('BEGIN');
  try {
    if ((await columns(db, 'booking_transactions')).includes('kind')) {
      await db.exec(`
        CREATE TABLE booking_transactions_old (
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
        INSERT INTO booking_transactions_old (id, booking_id, amount_cash, amount_points, transaction_date, notes, payment_method_id, created_at)
          SELECT id, booking_id, amount_cash, amount_points, transaction_date, notes, payment_method_id, created_at FROM booking_transactions;
        DROP TABLE booking_transactions;
        ALTER TABLE booking_transactions_old RENAME TO booking_transactions;
        CREATE INDEX IF NOT EXISTS idx_booking_transactions_booking ON booking_transactions(booking_id);
      `);
    }
    await db.exec(`
      DROP TABLE IF EXISTS booking_traveler_prices;
      DROP INDEX IF EXISTS idx_booking_journey_prices_element;
      DROP TABLE IF EXISTS booking_journey_prices;
    `);
    if ((await columns(db, 'trip_elements')).includes('dismissed_at')) {
      await db.exec('ALTER TABLE trip_elements DROP COLUMN dismissed_at');
    }
    if ((await columns(db, 'bookings')).includes('status')) {
      const keep = [
        'id', 'trip_id', 'confirmation_number', 'advertised_price_cash', 'advertised_price_points', 'loyalty_program', 'notes',
        'booking_site', 'site_itinerary_number', 'advertised_includes_taxes', 'advertised_rate_cash', 'advertised_rate_points',
        'due_at_booking_cash', 'due_at_booking_points', 'due_later_cash', 'due_later_notes', 'refundability', 'cancel_by',
        'cancellation_policy', 'pay_at', 'created_at', 'updated_at',
      ].join(', ');
      await db.exec(`
        CREATE TABLE bookings_old (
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
        INSERT INTO bookings_old (${keep}) SELECT ${keep} FROM bookings;
        DROP TABLE bookings;
        ALTER TABLE bookings_old RENAME TO bookings;
        CREATE INDEX IF NOT EXISTS idx_bookings_trip ON bookings(trip_id);
      `);
    }
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
}

module.exports = { up, down };
