# Cancel, Rebook and Planned Elements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add booking status (planned / booked / cancelled), one-step Cancel and Rebook with refund and savings tracking, per-person per-journey flight prices, and planned elements that can be marked booked, dismissed, restored and duplicated.

**Architecture:** Status lives on `bookings`; element status is derived on the client (plus `trip_elements.dismissed_at`). A rebook cancels the old booking and creates a new one with `replaces_booking_id`, in one DB transaction in `server/services/bookingLifecycleService.ts`. Flight prices move to `booking_journey_prices` / `booking_traveler_prices`; the server recomputes the booking's dues from them. Refunds are `booking_transactions` rows with `kind = 'refund'`, stored negative. The client derives savings from the chain without extra requests.

**Tech Stack:** Express + SQLite (`sqlite`/`sqlite3`), TypeScript, React + Mantine 8, Vitest + Testing Library + supertest.

**Spec:** `docs/superpowers/specs/2026-11-27-cancel-rebook-and-planned-elements-design.md`

---

## Ground rules (read before every task)

- Run commands from the repo root: `/config/.paseo/worktrees/0zd8zt0o/flawless-peacock`.
- Run one test file: `npx vitest --run <path>`. Server tests use an in-memory DB automatically.
- **New client test files must be added to the `include` list in `vitest.config.ts`.** If they aren't, vitest silently skips them. Server tests (`server/**/*.test.ts`) are already matched.
- Client tests start with `/* @vitest-environment jsdom */`, render with `renderWithMantine` from `client/src/test-utils/renderWithMantine`, and mock `../api/tripApi` and `../api/paymentMethodApi`. jest-dom is **not** installed: use `toBeTruthy()`, `toBeNull()` and `.value`/`.checked`/`.disabled`.
- Type-check baselines before this work:
  - Client: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"` prints **103**. This count must never go up. Client tests are type-checked too.
  - Server: `npx tsc -p tsconfig.build.json --noEmit` prints nothing (0 errors). There is no `server/tsconfig.json`.
- Commit after each task. Every commit message ends with a blank line and then:
  `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`
- Migrations live in `server/migrations/migrations/*.cjs` (repo is ESM). They must be idempotent. `server/db.ts` must contain the same final schema, because a fresh install marks every migration as already run.
- **Never add a `CREATE INDEX` on a new column of an existing table to `server/db.ts`.** `initializeDatabase` runs the index list before migrations, so the index would crash startup on existing databases.
- Errors in the UI are shown inline with `<Alert color="red">`; modals stay open on error.

## File map

**Server: create**
- `server/migrations/migrations/20261128_01_booking_status_and_rebook.cjs`: migration.
- `server/__tests__/booking-status-migration.test.ts`: migration tests.
- `server/utils/journeyPrices.ts` (+ `.test.ts`): validate, normalize, prune and total per-person journey prices.
- `server/utils/cancelInput.ts` (+ `.test.ts`): parse `{ cancelledAt, refund? }`.
- `server/services/bookingLifecycleService.ts` (+ `.test.ts`): cancel, uncancel, rebook and mark booked, each in one DB transaction.
- `server/__tests__/bookingLifecycle.routes.test.ts`: lifecycle, journey-price and transaction-kind route tests.
- `server/__tests__/plannedElements.routes.test.ts`: planned stays, dismiss, restore and duplicate route tests.

**Server: modify**
- `server/db.ts`: fresh schema.
- `server/repositories/bookingTransactionRepository.ts` (+ test): `kind`, negative refunds; drop `confirmationNumber`.
- `server/repositories/bookingRepository.ts` (+ test): status fields, journey prices, refunded totals, conflict check ignores cancelled bookings, active-booking lookup, `setStatus`, `findReplacementId`.
- `server/repositories/tripElementRepository.ts` (+ test): `dismissedAt`, `setDismissedAt`, the hotel `bookingId` prefers the active booking.
- `server/services/stayService.ts`: `duplicateStay`.
- `server/routes/tripRoutes.ts`: booking create/patch, transactions, lifecycle endpoints, element dismiss/restore/duplicate, hotel `booking.status`.
- `docs/ServerAPIUsage.md`.

**Client: create**
- `client/src/utils/elementStatus.ts`, `bookingChain.ts`, `journeyPrices.ts`, `cancelDraft.ts`: pure helpers (each with a test in `client/src/__tests__/`).
- `client/src/components/JourneyPriceGrid.tsx`: per-person, per-journey price inputs with "Adjust per traveler".
- `client/src/components/CancelFields.tsx`: cancellation date and refund inputs, shared by Cancel and Rebook.
- `client/src/components/CancelBookingModal.tsx`, `RebookModal.tsx`, `MarkBookedModal.tsx`: stacked modals.
- `client/src/components/StayBookingFields.tsx`: the stay form's Booking, Price and Cancellation sections, extracted from `LodgingStayForm`.
- `client/src/components/BookingHistory.tsx`: savings line plus "Previous bookings (n)".
- `client/src/utils/newBookingDraft.ts` and `client/src/components/NewBookingFields.tsx`: the "new booking" part shared by Rebook and Mark as booked.

**Client: modify**
- `client/src/types/trip.ts`, `client/src/api/tripApi.ts`.
- `client/src/utils/flightRows.ts`, `lodgingRows.ts`, `bookingCoverage.ts`, `priceEntry.ts`, `stayDraft.ts`.
- Components: `TransactionFormModal`, `BookingTransactionList`, `BookingForm`, `BookingBlock`, `BookingCard`, `LodgingStayForm`, `PriceEntry`, `AddLodgingDialog`, `LodgingDetailsTab`, `LodgingPaymentsTab`, `FlightDetailsTab`, `FlightsSection` and `LodgingSection` (+ their `.module.css`), `pages/TripDetailPage`.
- `vitest.config.ts`, `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md`.

---

## Task 1: Migration and fresh schema

**Files:**
- Create: `server/migrations/migrations/20261128_01_booking_status_and_rebook.cjs`
- Create: `server/__tests__/booking-status-migration.test.ts`
- Modify: `server/db.ts` (`trip_elements` ~288, `bookings` ~355, `booking_transactions` ~407, index list ~519–535)

- [ ] **Step 1: Write the failing migration test**

Create `server/__tests__/booking-status-migration.test.ts`:

```ts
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

  it('is idempotent', async () => {
    await migration.up({ db });
    await migration.up({ db });
    expect((await db.get(`SELECT COUNT(*) AS n FROM booking_journey_prices`)).n).toBe(3);
    expect((await db.get(`SELECT notes FROM bookings WHERE id = 'b1'`)).notes.match(/NEW3/g)).toHaveLength(1);
  });

  it('down restores the previous schema and keeps rows', async () => {
    await migration.up({ db });
    await migration.down({ db });
    expect(await cols(db, 'bookings')).not.toContain('status');
    expect(await cols(db, 'bookings')).not.toContain('replaces_booking_id');
    expect(await cols(db, 'trip_elements')).not.toContain('dismissed_at');
    expect(await cols(db, 'booking_transactions')).toContain('confirmation_number');
    expect(await cols(db, 'booking_transactions')).not.toContain('kind');
    expect(await db.get(`SELECT name FROM sqlite_master WHERE name = 'booking_journey_prices'`)).toBeUndefined();
    expect((await db.get(`SELECT COUNT(*) AS n FROM bookings`)).n).toBe(3);
    expect((await db.get(`SELECT COUNT(*) AS n FROM booking_transactions`)).n).toBe(3);
  });
});
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest --run server/__tests__/booking-status-migration.test.ts`
Expected: FAIL. The migration file cannot be resolved.

- [ ] **Step 3: Write the migration**

Create `server/migrations/migrations/20261128_01_booking_status_and_rebook.cjs`:

```js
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
    SELECT booking_id AS bookingId, TRIM(confirmation_number) AS conf, transaction_date AS date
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
    const latest = list[list.length - 1].conf;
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
```

- [ ] **Step 4: Run the migration test**

Run: `npx vitest --run server/__tests__/booking-status-migration.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Add the final schema to `server/db.ts`**

In `trip_elements`, after `deleted_at TEXT,`, add:

```sql
      dismissed_at TEXT,
```

In `bookings`, after the `pay_at ...` line, add:

```sql
      status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('planned','booked','cancelled')),
      replaces_booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL,
      cancelled_at TEXT,
```

Replace the whole `booking_transactions` table with:

```sql
    CREATE TABLE IF NOT EXISTS booking_transactions (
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
```

Directly after the `booking_travelers` table, add the two price tables (identical to `PRICE_TABLES` in the migration, without the index):

```sql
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
```

In the index list, after `idx_booking_travelers_participant`, add (safe: the table is created just above, by this same script):

```sql
    CREATE INDEX IF NOT EXISTS idx_booking_journey_prices_element ON booking_journey_prices(element_id);
```

- [ ] **Step 6: Add a fresh-schema test to the migration test file**

Append inside the `describe` block in `server/__tests__/booking-status-migration.test.ts`:

```ts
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
```

Run: `npx vitest --run server/__tests__/booking-status-migration.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 7: Commit**

Server tests that touch bookings fail until Task 2 lands, because the repositories still read `booking_transactions.confirmation_number`. That is expected; don't run the full suite yet.

```bash
git add server/migrations/migrations/20261128_01_booking_status_and_rebook.cjs server/__tests__/booking-status-migration.test.ts server/db.ts
git commit -m "feat(db): booking status, rebook link, journey prices, refund transactions

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 2: Transaction repository: payment and refund kinds

**Files:**
- Modify: `server/repositories/bookingTransactionRepository.ts` (whole file)
- Modify: `server/repositories/bookingTransactionRepository.test.ts:56-66`

- [ ] **Step 1: Replace the confirmation-number test with refund tests**

In `server/repositories/bookingTransactionRepository.test.ts`, replace the test `'creates a negative transaction with a new confirmation number for a price drop'` with:

```ts
    it('stores a refund negative and returns it positive with kind refund', async () => {
      const txn = await repo.addTransaction(bookingId, { kind: 'refund', amountCash: 460, amountPoints: 1000, transactionDate: '2026-02-01' });
      expect(txn.kind).toBe('refund');
      expect(txn.amountCash).toBe(460);
      expect(txn.amountPoints).toBe(1000);
      const db = await getDb();
      const raw = await db.get('SELECT amount_cash, amount_points FROM booking_transactions WHERE id = ?', [txn.id]);
      expect(raw).toEqual({ amount_cash: -460, amount_points: -1000 });
    });

    it('defaults kind to payment', async () => {
      const txn = await repo.addTransaction(bookingId, { amountCash: 10 });
      expect(txn.kind).toBe('payment');
    });

    it('rejects negative refund amounts', async () => {
      await expect(repo.addTransaction(bookingId, { kind: 'refund', amountCash: -5 })).rejects.toThrow(/Refund amounts must be 0 or more/);
    });

    it('rejects an unknown kind', async () => {
      await expect(repo.addTransaction(bookingId, { kind: 'gift' as any, amountCash: 5 })).rejects.toThrow(/kind/);
    });
```

And in the `updateTransaction` describe block add:

```ts
    it('keeps a refund negative in storage when its amount is edited', async () => {
      const txn = await repo.addTransaction(bookingId, { kind: 'refund', amountCash: 50, transactionDate: '2026-02-01' });
      const updated = await repo.updateTransaction(txn.id, { amountCash: 40 });
      expect(updated.amountCash).toBe(40);
      expect(updated.kind).toBe('refund');
      const db = await getDb();
      expect((await db.get('SELECT amount_cash FROM booking_transactions WHERE id = ?', [txn.id])).amount_cash).toBe(-40);
    });
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest --run server/repositories/bookingTransactionRepository.test.ts`
Expected: FAIL. `addTransaction` still inserts `confirmation_number`, which no longer exists ("table booking_transactions has no column named confirmation_number").

- [ ] **Step 3: Rewrite the repository**

Replace `server/repositories/bookingTransactionRepository.ts` with:

```ts
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';

export type TransactionKind = 'payment' | 'refund';

// Amounts are as the user sees them: refunds are positive here and stored negative.
export interface BookingTransaction {
  id: string;
  bookingId: string;
  kind: TransactionKind;
  amountCash: number;
  amountPoints: number;
  transactionDate: string;
  notes: string | null;
  paymentMethodId: string | null;
  paymentMethodNickname: string | null;
  createdAt: string;
}

export interface AddTransactionInput {
  kind?: TransactionKind;
  amountCash?: number;
  amountPoints?: number;
  transactionDate?: string;
  notes?: string | null;
  paymentMethodId?: string | null;
}

export interface UpdateTransactionInput {
  amountCash?: number;
  amountPoints?: number;
  transactionDate?: string;
  notes?: string | null;
  paymentMethodId?: string | null;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

const TXN_SELECT = `
  SELECT t.id, t.booking_id as bookingId, t.kind, t.amount_cash as amountCash, t.amount_points as amountPoints,
         t.transaction_date as transactionDate, t.notes,
         t.payment_method_id as paymentMethodId, pm.nickname as paymentMethodNickname, t.created_at as createdAt
  FROM booking_transactions t
  LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id`;

const sign = (kind: TransactionKind) => (kind === 'refund' ? -1 : 1);

// `|| 0` turns -0 into 0.
function fromRow(r: any): BookingTransaction {
  const kind: TransactionKind = r.kind === 'refund' ? 'refund' : 'payment';
  return {
    ...r,
    kind,
    amountCash: sign(kind) * (r.amountCash ?? 0) || 0,
    amountPoints: sign(kind) * (r.amountPoints ?? 0) || 0,
  };
}

function checkAmounts(kind: TransactionKind, cash: number, points: number): void {
  if (cash === 0 && points === 0) {
    throw new Error('Transaction must have a non-zero amountCash or amountPoints');
  }
  if (kind === 'refund' && (cash < 0 || points < 0)) {
    throw new Error('Refund amounts must be 0 or more');
  }
}

export class BookingTransactionRepository {
  private db = getDb();

  async addTransaction(bookingId: string, input: AddTransactionInput): Promise<BookingTransaction> {
    const kind = input.kind ?? 'payment';
    if (kind !== 'payment' && kind !== 'refund') throw new Error("kind must be 'payment' or 'refund'");
    const amountCash = input.amountCash ?? 0;
    const amountPoints = input.amountPoints ?? 0;
    checkAmounts(kind, amountCash, amountPoints);
    const id = uuidv4();
    const db = await this.db;
    await db.run(
      `INSERT INTO booking_transactions (id, booking_id, kind, amount_cash, amount_points, transaction_date, notes, payment_method_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [id, bookingId, kind, sign(kind) * amountCash, sign(kind) * amountPoints, input.transactionDate || todayIsoDate(),
       input.notes || null, input.paymentMethodId || null]
    );
    return this.getTransactionById(id) as Promise<BookingTransaction>;
  }

  async getTransactionsForBooking(bookingId: string): Promise<BookingTransaction[]> {
    const db = await this.db;
    const rows = await db.all(
      `${TXN_SELECT} WHERE t.booking_id = ? ORDER BY t.transaction_date ASC, t.created_at ASC`,
      [bookingId]
    );
    return rows.map(fromRow);
  }

  // `kind` cannot change; amounts are given as the user sees them.
  async updateTransaction(id: string, updates: UpdateTransactionInput): Promise<BookingTransaction> {
    const existing = await this.getTransactionById(id);
    if (!existing) throw new Error('Transaction not found');
    if ('amountCash' in updates || 'amountPoints' in updates) {
      const finalCash = 'amountCash' in updates ? (updates.amountCash ?? 0) : existing.amountCash;
      const finalPoints = 'amountPoints' in updates ? (updates.amountPoints ?? 0) : existing.amountPoints;
      checkAmounts(existing.kind, finalCash, finalPoints);
    }
    const s = sign(existing.kind);
    const dbUpdates: Record<string, unknown> = {};
    if ('amountCash' in updates) dbUpdates.amount_cash = s * (updates.amountCash ?? 0);
    if ('amountPoints' in updates) dbUpdates.amount_points = s * (updates.amountPoints ?? 0);
    if ('transactionDate' in updates) dbUpdates.transaction_date = updates.transactionDate ?? null;
    if ('notes' in updates) dbUpdates.notes = updates.notes ?? null;
    if ('paymentMethodId' in updates) dbUpdates.payment_method_id = updates.paymentMethodId ?? null;
    if (Object.keys(dbUpdates).length > 0) {
      const db = await this.db;
      const fields = Object.keys(dbUpdates).map(k => `${k} = ?`).join(', ');
      await db.run(`UPDATE booking_transactions SET ${fields} WHERE id = ?`, [...Object.values(dbUpdates), id]);
    }
    return this.getTransactionById(id) as Promise<BookingTransaction>;
  }

  async deleteTransaction(id: string): Promise<void> {
    const db = await this.db;
    await db.run(`DELETE FROM booking_transactions WHERE id = ?`, [id]);
  }

  async getTransactionById(id: string): Promise<BookingTransaction | null> {
    const db = await this.db;
    const row = await db.get(`${TXN_SELECT} WHERE t.id = ?`, [id]);
    return row ? fromRow(row) : null;
  }
}
```

- [ ] **Step 3b: Stop reading transaction confirmation numbers in `bookingRepository.ts`**

The column is gone, so every booking read fails until these queries change.

In `server/repositories/bookingRepository.ts`:

1. In `findTravelerConflicts`, replace the whole `COALESCE(...) AS confirmationNumber,` expression with:

```ts
              NULLIF(b.confirmation_number, '') AS confirmationNumber,
```

2. In `hydrate`, delete the `latestTxnConfirmation` query and the `currentConfirmationNumber: ...` line of the returned object.
3. In `interface Booking`, delete `currentConfirmationNumber: string | null;`.

In `server/repositories/bookingRepository.test.ts`:

- In `'createBooking'` (~line 72) delete `expect(booking.currentConfirmationNumber).toBe('ABC123');`.
- Replace the `'computed totals'` test with:

```ts
    it('sums transactions for actualTotalCash/actualTotalPoints', async () => {
      const booking = await repo.createBooking(tripId, {
        confirmationNumber: 'ORIGINAL',
        elementIds: [elementId],
        travelerIds: [participantAId, participantBId],
      });
      const db = await getDb();
      await db.run(
        `INSERT INTO booking_transactions (id, booking_id, amount_cash, transaction_date, created_at)
         VALUES (?, ?, ?, ?, datetime('now', '-2 days'))`,
        [uuidv4(), booking.id, 158, '2026-01-01']
      );
      await db.run(
        `INSERT INTO booking_transactions (id, booking_id, amount_cash, transaction_date, created_at)
         VALUES (?, ?, ?, ?, datetime('now'))`,
        [uuidv4(), booking.id, -20, '2026-02-01']
      );

      const reloaded = await repo.getBookingById(booking.id);
      expect(reloaded!.actualTotalCash).toBe(138);
      expect(reloaded!.confirmationNumber).toBe('ORIGINAL');
    });
```

Run: `npx vitest --run server/repositories/bookingRepository.test.ts`
Expected: PASS.

- [ ] **Step 4: Run the repository test**

Run: `npx vitest --run server/repositories/bookingTransactionRepository.test.ts`
Expected: PASS.

- [ ] **Step 5: Update the transaction routes**

In `server/routes/tripRoutes.ts`:

Replace the `TRANSACTION_UPDATE_KEYS` line (~796) with:

```ts
const TRANSACTION_UPDATE_KEYS = ['amountCash', 'amountPoints', 'transactionDate', 'notes', 'paymentMethodId'] as const;
```

In `POST /:tripId/bookings/:bookingId/transactions`, replace the destructuring and the `addTransaction` call with:

```ts
    const { kind, amountCash, amountPoints, transactionDate, notes, paymentMethodId } = req.body;
    if (kind !== undefined && kind !== 'payment' && kind !== 'refund') {
      return res.status(400).json({ error: "kind must be 'payment' or 'refund'" });
    }
    const methodError = await paymentMethodError(req.trip!.family_id, paymentMethodId);
    if (methodError) return res.status(400).json({ error: methodError });
    const transaction = await bookingTransactionRepository.addTransaction(req.params.bookingId, {
      kind,
      amountCash,
      amountPoints,
      transactionDate,
      notes,
      paymentMethodId,
    });
```

(Remove the old `const methodError` lines that this block replaces; there must be only one.)

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add server/routes/tripRoutes.ts server/repositories/bookingTransactionRepository.ts server/repositories/bookingTransactionRepository.test.ts server/repositories/bookingRepository.ts server/repositories/bookingRepository.test.ts
git commit -m "feat(server): refund transactions stored negative, drop transaction confirmation numbers

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 3: Journey price helpers (pure)

**Files:**
- Create: `server/utils/journeyPrices.ts`
- Test: `server/utils/journeyPrices.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `server/utils/journeyPrices.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { journeyDues, journeyPricesError, normalizeJourneyPrices, pruneJourneyPrices } from './journeyPrices';

describe('journeyPricesError', () => {
  const ok = (v: unknown) => journeyPricesError(v, ['out', 'back'], ['p1', 'p2']);
  it('accepts valid prices', () => {
    expect(ok([{ elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'p2', priceCash: 5.6, pricePoints: 0 }] }])).toBeNull();
    expect(ok([{ elementId: 'out' }])).toBeNull();
  });
  it('rejects bad shapes and references', () => {
    expect(ok('x')).toBe('journeyPrices must be an array');
    expect(ok([null])).toBe('journeyPrices must be an array of objects');
    expect(ok([{ elementId: 'other' }])).toBe('Price is for a flight that is not on this booking');
    expect(ok([{ elementId: 'out' }, { elementId: 'out' }])).toBe('Each flight may have one price');
    expect(ok([{ elementId: 'out', travelerPrices: 'x' }])).toBe('travelerPrices must be an array');
    expect(ok([{ elementId: 'out', travelerPrices: [{ participantId: 'p9' }] }])).toBe('Price is for a traveler who is not on this booking');
    expect(ok([{ elementId: 'out', travelerPrices: [{ participantId: 'p1' }, { participantId: 'p1' }] }])).toBe('Each traveler may have one price per flight');
  });
  it('rejects bad amounts', () => {
    expect(ok([{ elementId: 'out', priceCash: -1 }])).toBe('Amounts must be 0 or more');
    expect(ok([{ elementId: 'out', priceCash: '5' }])).toBe('Amounts must be 0 or more');
    expect(ok([{ elementId: 'out', pricePoints: 1.5 }])).toBe('Points must be a whole number, 0 or more');
    expect(ok([{ elementId: 'out', travelerPrices: [{ participantId: 'p1', pricePoints: -3 }] }])).toBe('Points must be a whole number, 0 or more');
  });
});

describe('normalizeJourneyPrices', () => {
  it('fills nulls and drops overrides equal to the journey default', () => {
    expect(normalizeJourneyPrices([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [
        { participantId: 'p1', priceCash: 5.6, pricePoints: 12000 },
        { participantId: 'p2', priceCash: 5.6, pricePoints: 0 },
      ] },
      { elementId: 'back' },
    ])).toEqual([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'p2', priceCash: 5.6, pricePoints: 0 }] },
      { elementId: 'back', priceCash: null, pricePoints: null, travelerPrices: [] },
    ]);
  });
});

describe('journeyDues', () => {
  it('sums override ?? default over journeys and travelers', () => {
    const prices = normalizeJourneyPrices([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'p3', priceCash: 5.6, pricePoints: 0 }] },
      { elementId: 'back', priceCash: 5.6, pricePoints: 10500, travelerPrices: [{ participantId: 'p3', priceCash: 5.6, pricePoints: 0 }] },
    ]);
    expect(journeyDues(prices, ['p1', 'p2', 'p3'])).toEqual({ dueAtBookingCash: 33.6, dueAtBookingPoints: 45000 });
  });
  it('returns nulls when no price is set', () => {
    expect(journeyDues(normalizeJourneyPrices([{ elementId: 'out' }]), ['p1'])).toEqual({ dueAtBookingCash: null, dueAtBookingPoints: null });
    expect(journeyDues([], ['p1'])).toEqual({ dueAtBookingCash: null, dueAtBookingPoints: null });
  });
});

describe('pruneJourneyPrices', () => {
  it('drops journeys and travelers no longer on the booking', () => {
    const prices = normalizeJourneyPrices([
      { elementId: 'out', priceCash: 10, travelerPrices: [{ participantId: 'p1', priceCash: 1 }, { participantId: 'p2', priceCash: 2 }] },
      { elementId: 'back', priceCash: 10 },
    ]);
    expect(pruneJourneyPrices(prices, ['out'], ['p2'])).toEqual([
      { elementId: 'out', priceCash: 10, pricePoints: null, travelerPrices: [{ participantId: 'p2', priceCash: 2, pricePoints: null }] },
    ]);
  });
});
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `npx vitest --run server/utils/journeyPrices.test.ts`
Expected: FAIL. `./journeyPrices` cannot be resolved.

- [ ] **Step 3: Implement**

Create `server/utils/journeyPrices.ts`:

```ts
// Per-person flight prices: one default per journey (flight element), optional per-traveler overrides.
export interface TravelerPrice { participantId: string; priceCash: number | null; pricePoints: number | null }
export interface JourneyPrice { elementId: string; priceCash: number | null; pricePoints: number | null; travelerPrices: TravelerPrice[] }

export interface TravelerPriceInput { participantId: string; priceCash?: number | null; pricePoints?: number | null }
export interface JourneyPriceInput {
  elementId: string;
  priceCash?: number | null;
  pricePoints?: number | null;
  travelerPrices?: TravelerPriceInput[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);

function amountError(p: any): string | null {
  if (p.priceCash != null && (typeof p.priceCash !== 'number' || !Number.isFinite(p.priceCash) || p.priceCash < 0)) {
    return 'Amounts must be 0 or more';
  }
  if (p.pricePoints != null && (!Number.isInteger(p.pricePoints) || p.pricePoints < 0)) {
    return 'Points must be a whole number, 0 or more';
  }
  return null;
}

// `elementIds` / `travelerIds` are the booking's flights and travelers after the request is applied.
export function journeyPricesError(value: unknown, elementIds: string[], travelerIds: string[]): string | null {
  if (!Array.isArray(value)) return 'journeyPrices must be an array';
  const journeys = new Set<string>();
  for (const j of value) {
    if (!j || typeof j !== 'object' || Array.isArray(j)) return 'journeyPrices must be an array of objects';
    if (!elementIds.includes(j.elementId)) return 'Price is for a flight that is not on this booking';
    if (journeys.has(j.elementId)) return 'Each flight may have one price';
    journeys.add(j.elementId);
    const err = amountError(j);
    if (err) return err;
    if (j.travelerPrices === undefined) continue;
    if (!Array.isArray(j.travelerPrices)) return 'travelerPrices must be an array';
    const travelers = new Set<string>();
    for (const t of j.travelerPrices) {
      if (!t || !travelerIds.includes(t.participantId)) return 'Price is for a traveler who is not on this booking';
      if (travelers.has(t.participantId)) return 'Each traveler may have one price per flight';
      travelers.add(t.participantId);
      const tErr = amountError(t);
      if (tErr) return tErr;
    }
  }
  return null;
}

// Call after `journeyPricesError` returned null. Overrides equal to the journey default are dropped.
export function normalizeJourneyPrices(value: JourneyPriceInput[]): JourneyPrice[] {
  return value.map(j => {
    const priceCash = numOrNull(j.priceCash);
    const pricePoints = numOrNull(j.pricePoints);
    const travelerPrices = (j.travelerPrices ?? [])
      .map(t => ({ participantId: t.participantId, priceCash: numOrNull(t.priceCash), pricePoints: numOrNull(t.pricePoints) }))
      .filter(t => t.priceCash !== priceCash || t.pricePoints !== pricePoints);
    return { elementId: j.elementId, priceCash, pricePoints, travelerPrices };
  });
}

export function pruneJourneyPrices(prices: JourneyPrice[], elementIds: string[], travelerIds: string[]): JourneyPrice[] {
  return prices
    .filter(j => elementIds.includes(j.elementId))
    .map(j => ({ ...j, travelerPrices: j.travelerPrices.filter(t => travelerIds.includes(t.participantId)) }));
}

// What everyone on the booking pays: Σ over journeys and travelers of (override ?? journey default).
export function journeyDues(prices: JourneyPrice[], travelerIds: string[]): { dueAtBookingCash: number | null; dueAtBookingPoints: number | null } {
  let cash = 0;
  let points = 0;
  let anyCash = false;
  let anyPoints = false;
  for (const j of prices) {
    for (const t of travelerIds) {
      const override = j.travelerPrices.find(x => x.participantId === t);
      const c = override ? override.priceCash : j.priceCash;
      const p = override ? override.pricePoints : j.pricePoints;
      if (c != null) { cash += c; anyCash = true; }
      if (p != null) { points += p; anyPoints = true; }
    }
  }
  return { dueAtBookingCash: anyCash ? round2(cash) : null, dueAtBookingPoints: anyPoints ? points : null };
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest --run server/utils/journeyPrices.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/utils/journeyPrices.ts server/utils/journeyPrices.test.ts
git commit -m "feat(server): per-person journey price helpers

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 4: Booking repository: status, journey prices, refunds

**Files:**
- Modify: `server/repositories/bookingRepository.ts`
- Test: `server/repositories/bookingRepository.lifecycle.test.ts` (create)

- [ ] **Step 1: Write the failing tests**

Create `server/repositories/bookingRepository.lifecycle.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { BookingRepository, BookingConflictError } from './bookingRepository';
import { BookingTransactionRepository } from './bookingTransactionRepository';
import { TripParticipantRepository } from './tripParticipantRepository';

describe('BookingRepository: status, journey prices, refunds', () => {
  let repo: BookingRepository;
  let txns: BookingTransactionRepository;
  let tripId: string;
  let out: string;
  let back: string;
  let hotel: string;
  let dad: string;
  let mom: string;

  beforeEach(async () => {
    const db = await getDb();
    repo = new BookingRepository();
    txns = new BookingTransactionRepository();
    const familyId = uuidv4();
    tripId = uuidv4();
    [out, back, hotel] = [uuidv4(), uuidv4(), uuidv4()];
    await db.run(`INSERT INTO families (id, name) VALUES (?, 'Fam')`, [familyId]);
    await db.run(`INSERT INTO trips (id, family_id, name) VALUES (?, ?, 'Trip')`, [tripId, familyId]);
    for (const [id, type, name] of [[out, 'flight', 'Out'], [back, 'flight', 'Back'], [hotel, 'hotel', 'Casa']]) {
      await db.run(`INSERT INTO trip_elements (id, trip_id, element_type, name) VALUES (?, ?, ?, ?)`, [id, tripId, type, name]);
    }
    const participants = new TripParticipantRepository();
    dad = (await participants.createParticipant(tripId, { displayName: 'Dad' })).id;
    mom = (await participants.createParticipant(tripId, { displayName: 'Mom' })).id;
  });

  afterEach(async () => { await closeDb(); });

  it('new bookings are booked, unlinked, with no prices or refunds', async () => {
    const b = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] });
    expect(b).toMatchObject({
      status: 'booked', replacesBookingId: null, cancelledAt: null, journeyPrices: [], refundedCash: 0, refundedPoints: 0,
    });
  });

  it('creates planned bookings and rebook links', async () => {
    const first = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad], status: 'planned' });
    expect(first.status).toBe('planned');
    await repo.setStatus(first.id, 'cancelled', '2027-01-02');
    const second = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad], replacesBookingId: first.id });
    expect(second.replacesBookingId).toBe(first.id);
    expect(await repo.findReplacementId(first.id)).toBe(second.id);
    expect(await repo.findReplacementId(second.id)).toBeNull();
    expect((await repo.getBookingById(first.id))!).toMatchObject({ status: 'cancelled', cancelledAt: '2027-01-02' });
  });

  it('stores journey prices and recomputes dues from them', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out, back], travelerIds: [dad, mom], dueLaterCash: 99, payAt: 'checkin',
      journeyPrices: [
        { elementId: out, priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: mom, priceCash: 5.6, pricePoints: 0 }] },
        { elementId: back, priceCash: 5.6, pricePoints: 10500 },
      ],
    });
    expect(b.journeyPrices).toEqual([
      { elementId: out, priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: mom, priceCash: 5.6, pricePoints: 0 }] },
      { elementId: back, priceCash: 5.6, pricePoints: 10500, travelerPrices: [] },
    ]);
    expect(b).toMatchObject({ dueAtBookingCash: 22.4, dueAtBookingPoints: 33000, dueLaterCash: null, payAt: 'booking' });
  });

  it('drops prices for removed travelers and journeys and recomputes dues', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out, back], travelerIds: [dad, mom],
      journeyPrices: [
        { elementId: out, priceCash: 10, travelerPrices: [{ participantId: mom, priceCash: 1 }] },
        { elementId: back, priceCash: 20 },
      ],
    });
    expect(b.dueAtBookingCash).toBe(10 + 1 + 20 + 20);
    const updated = await repo.updateBooking(b.id, { elementIds: [out], travelerIds: [dad] });
    expect(updated.journeyPrices).toEqual([{ elementId: out, priceCash: 10, pricePoints: null, travelerPrices: [] }]);
    expect(updated.dueAtBookingCash).toBe(10);
  });

  it('removeTraveler drops the traveler\'s prices and recomputes dues', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out], travelerIds: [dad, mom],
      journeyPrices: [{ elementId: out, priceCash: 10, travelerPrices: [{ participantId: mom, priceCash: 1 }] }],
    });
    await repo.removeTraveler(b.id, mom);
    const reloaded = (await repo.getBookingById(b.id))!;
    expect(reloaded.journeyPrices[0].travelerPrices).toEqual([]);
    expect(reloaded.dueAtBookingCash).toBe(10);
  });

  it('replaces journey prices on update', async () => {
    const b = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad], journeyPrices: [{ elementId: out, priceCash: 10 }] });
    const updated = await repo.updateBooking(b.id, { journeyPrices: [{ elementId: out, pricePoints: 5000 }] });
    expect(updated.journeyPrices).toEqual([{ elementId: out, priceCash: null, pricePoints: 5000, travelerPrices: [] }]);
    expect(updated).toMatchObject({ dueAtBookingCash: null, dueAtBookingPoints: 5000 });
  });

  it('keeps dues of bookings without journey prices when travelers change', async () => {
    const b = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad, mom], dueAtBookingCash: 300 });
    const updated = await repo.updateBooking(b.id, { travelerIds: [dad] });
    expect(updated.dueAtBookingCash).toBe(300);
  });

  it('reports net paid and refunded totals', async () => {
    const b = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] });
    await txns.addTransaction(b.id, { amountCash: 480, amountPoints: 15000 });
    await txns.addTransaction(b.id, { kind: 'refund', amountCash: 460.1, amountPoints: 15000 });
    const reloaded = (await repo.getBookingById(b.id))!;
    expect(reloaded).toMatchObject({ actualTotalCash: 19.9, actualTotalPoints: 0, refundedCash: 460.1, refundedPoints: 15000 });
  });

  it('ignores cancelled bookings in the traveler conflict check', async () => {
    const old = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] });
    await expect(repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] })).rejects.toBeInstanceOf(BookingConflictError);
    await repo.setStatus(old.id, 'cancelled', '2027-01-01');
    await expect(repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] })).resolves.toBeTruthy();
  });

  it('getBookingIdForElement returns the non-cancelled booking', async () => {
    const old = await repo.createBooking(tripId, { elementIds: [hotel], travelerIds: [] });
    await repo.setStatus(old.id, 'cancelled', '2027-01-01');
    expect(await repo.getBookingIdForElement(hotel)).toBeNull();
    const next = await repo.createBooking(tripId, { elementIds: [hotel], travelerIds: [] });
    expect(await repo.getBookingIdForElement(hotel)).toBe(next.id);
  });

  it('deleteBooking removes its prices', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out], travelerIds: [dad, mom],
      journeyPrices: [{ elementId: out, priceCash: 10, travelerPrices: [{ participantId: mom, priceCash: 1 }] }],
    });
    await repo.deleteBooking(b.id);
    const db = await getDb();
    expect((await db.get('SELECT COUNT(*) AS n FROM booking_journey_prices')).n).toBe(0);
    expect((await db.get('SELECT COUNT(*) AS n FROM booking_traveler_prices')).n).toBe(0);
  });
});
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `npx vitest --run server/repositories/bookingRepository.lifecycle.test.ts`
Expected: FAIL. `status` is undefined, and `setStatus`/`findReplacementId` are not functions.

- [ ] **Step 3: Implement in `server/repositories/bookingRepository.ts`**

1. Add the import below the existing imports:

```ts
import { JourneyPrice, JourneyPriceInput, journeyDues, normalizeJourneyPrices } from '../utils/journeyPrices';
```

2. Add types near the other exported types:

```ts
export type BookingStatus = 'planned' | 'booked' | 'cancelled';
```

3. In `BOOKING_SELECT`, replace `${p}pay_at as payAt,` with:

```ts
  ${p}pay_at as payAt, ${p}status as status, ${p}replaces_booking_id as replacesBookingId, ${p}cancelled_at as cancelledAt,
```

4. In `interface Booking`, after `payAt: PayAt;`, add:

```ts
  status: BookingStatus;
  replacesBookingId: string | null;
  cancelledAt: string | null;
```

and after `actualTotalPoints: number;`, add:

```ts
  refundedCash: number;
  refundedPoints: number;
  journeyPrices: JourneyPrice[];
```

(`actualTotalCash`/`actualTotalPoints` are now net of refunds: payments − refunds.)

5. In `CreateBookingInput`, after `coupons?: CouponInput[];`, add:

```ts
  status?: 'planned' | 'booked';
  replacesBookingId?: string | null;
  journeyPrices?: JourneyPriceInput[];
```

In `UpdateBookingInput`, after `coupons?: CouponInput[];`, add:

```ts
  journeyPrices?: JourneyPriceInput[];
```

6. Add this module-level helper above `export class BookingRepository`:

```ts
const round2 = (n: number) => Math.round(n * 100) / 100;

async function readJourneyPrices(db: any, bookingId: string): Promise<JourneyPrice[]> {
  const rows = await db.all(
    `SELECT element_id AS elementId, price_cash AS priceCash, price_points AS pricePoints
       FROM booking_journey_prices WHERE booking_id = ? ORDER BY rowid`, [bookingId]);
  const overrides = await db.all(
    `SELECT element_id AS elementId, participant_id AS participantId, price_cash AS priceCash, price_points AS pricePoints
       FROM booking_traveler_prices WHERE booking_id = ? ORDER BY rowid`, [bookingId]);
  return rows.map((r: any) => ({
    elementId: r.elementId,
    priceCash: r.priceCash ?? null,
    pricePoints: r.pricePoints ?? null,
    travelerPrices: overrides
      .filter((o: any) => o.elementId === r.elementId)
      .map((o: any) => ({ participantId: o.participantId, priceCash: o.priceCash ?? null, pricePoints: o.pricePoints ?? null })),
  }));
}
```

7. In `createBooking`, replace the `cols`/`vals` lines with:

```ts
      const cols = ['id', 'trip_id', 'advertised_includes_taxes', 'pay_at', 'status', 'replaces_booking_id', ...SCALAR_FIELDS.map(([, c]) => c)];
      const vals = [id, tripId, input.advertisedIncludesTaxes ? 1 : 0, input.payAt ?? 'booking', input.status ?? 'booked',
        input.replacesBookingId ?? null,
        ...SCALAR_FIELDS.map(([k]) => fieldValue(k, (input as unknown as Record<string, unknown>)[k]))];
```

and after `await this.writeCoupons(db, id, input.coupons);` add:

```ts
      if (input.journeyPrices !== undefined) await this.writeJourneyPrices(db, id, input.journeyPrices);
```

8. Add these private methods right after `writeCoupons`:

```ts
  private async writeJourneyPrices(db: any, bookingId: string, input: JourneyPriceInput[]): Promise<void> {
    await db.run('DELETE FROM booking_traveler_prices WHERE booking_id = ?', [bookingId]);
    await db.run('DELETE FROM booking_journey_prices WHERE booking_id = ?', [bookingId]);
    for (const j of normalizeJourneyPrices(input)) {
      await db.run(
        'INSERT INTO booking_journey_prices (booking_id, element_id, price_cash, price_points) VALUES (?, ?, ?, ?)',
        [bookingId, j.elementId, j.priceCash, j.pricePoints]);
      for (const t of j.travelerPrices) {
        await db.run(
          'INSERT INTO booking_traveler_prices (booking_id, element_id, participant_id, price_cash, price_points) VALUES (?, ?, ?, ?, ?)',
          [bookingId, j.elementId, t.participantId, t.priceCash, t.pricePoints]);
      }
    }
    await this.recomputeDues(db, bookingId);
  }

  // Drops prices for flights/travelers no longer on the booking; recomputes dues if it had prices.
  private async pruneJourneyPrices(db: any, bookingId: string): Promise<void> {
    const { n } = await db.get('SELECT COUNT(*) AS n FROM booking_journey_prices WHERE booking_id = ?', [bookingId]);
    if (n === 0) return;
    await db.run(
      `DELETE FROM booking_traveler_prices WHERE booking_id = ? AND (
         element_id NOT IN (SELECT element_id FROM booking_links WHERE booking_id = ?)
         OR participant_id NOT IN (SELECT participant_id FROM booking_travelers WHERE booking_id = ?))`,
      [bookingId, bookingId, bookingId]);
    await db.run(
      `DELETE FROM booking_journey_prices WHERE booking_id = ?
         AND element_id NOT IN (SELECT element_id FROM booking_links WHERE booking_id = ?)`,
      [bookingId, bookingId]);
    await this.recomputeDues(db, bookingId);
  }

  // Flight dues are derived from the per-person prices.
  private async recomputeDues(db: any, bookingId: string): Promise<void> {
    const prices = await readJourneyPrices(db, bookingId);
    const travelers = (await db.all('SELECT participant_id AS id FROM booking_travelers WHERE booking_id = ?', [bookingId]))
      .map((r: any) => r.id as string);
    const dues = journeyDues(prices, travelers);
    await db.run(
      `UPDATE bookings SET due_at_booking_cash = ?, due_at_booking_points = ?, due_later_cash = NULL, pay_at = 'booking',
              updated_at = datetime('now') WHERE id = ?`,
      [dues.dueAtBookingCash, dues.dueAtBookingPoints, bookingId]);
  }

  async setStatus(id: string, status: BookingStatus, cancelledAt: string | null = null): Promise<void> {
    const db = await this.db;
    await db.run(`UPDATE bookings SET status = ?, cancelled_at = ?, updated_at = datetime('now') WHERE id = ?`, [status, cancelledAt, id]);
  }

  // The booking that rebooked `id`, if any.
  async findReplacementId(id: string): Promise<string | null> {
    const db = await this.db;
    const row = await db.get<{ id: string }>('SELECT id FROM bookings WHERE replaces_booking_id = ? LIMIT 1', [id]);
    return row?.id ?? null;
  }
```

9. In `findTravelerConflicts`, after `AND b.id != ?` add:

```sql
         AND b.status != 'cancelled'
```

10. Replace `getBookingIdForElement` with:

```ts
  // The element's planned or booked booking (a stay has at most one); cancelled bookings are ignored.
  async getBookingIdForElement(elementId: string): Promise<string | null> {
    const db = await this.db;
    const row = await db.get<{ bookingId: string }>(
      `SELECT bl.booking_id as bookingId FROM booking_links bl JOIN bookings b ON b.id = bl.booking_id
       WHERE bl.element_id = ? AND b.status != 'cancelled' ORDER BY b.created_at, b.id LIMIT 1`, [elementId]);
    return row?.bookingId ?? null;
  }
```

11. In `updateBooking`, inside `withTransaction`, after `await this.writeCoupons(db, id, updates.coupons);` add:

```ts
      if (updates.journeyPrices !== undefined) await this.writeJourneyPrices(db, id, updates.journeyPrices);
      else if (elementIds || travelerIds) await this.pruneJourneyPrices(db, id);
```

12. In `deleteBooking`, before `DELETE FROM bookings`, add:

```ts
    await db.run(`DELETE FROM booking_traveler_prices WHERE booking_id = ?`, [id]);
    await db.run(`DELETE FROM booking_journey_prices WHERE booking_id = ?`, [id]);
    await db.run(`UPDATE bookings SET replaces_booking_id = NULL WHERE replaces_booking_id = ?`, [id]);
```

12b. The single-item endpoints change travelers/flights too. Append `await this.pruneJourneyPrices(db, bookingId);` as the last line of `unlinkElement`, `addTraveler` and `removeTraveler` (after their existing `db.run`). That drops orphaned prices and recomputes dues (adding a traveler raises the total).

13. In `hydrate`, replace the `totals` query with:

```ts
    const totals = await db.get(
      `SELECT COALESCE(SUM(amount_cash), 0) AS netCash, COALESCE(SUM(amount_points), 0) AS netPoints,
              COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount_cash ELSE 0 END), 0) AS refundedCash,
              COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount_points ELSE 0 END), 0) AS refundedPoints
         FROM booking_transactions WHERE booking_id = ?`,
      [row.id]
    );
    const elementIds = elementRows.map((r: any) => r.elementId as string);
    const journeyPrices = (await readJourneyPrices(db, row.id)).filter(j => elementIds.includes(j.elementId));
```

and make the returned object:

```ts
    return {
      ...row,
      advertisedIncludesTaxes: Boolean(row.advertisedIncludesTaxes),
      payAt: row.payAt === 'checkin' ? 'checkin' : 'booking',
      status: row.status ?? 'booked',
      replacesBookingId: row.replacesBookingId ?? null,
      cancelledAt: row.cancelledAt ?? null,
      coupons: couponRows.map((c: any) => ({
        id: c.id, code: c.code, savingsCash: c.savings_cash ?? null, savingsPoints: c.savings_points ?? null, notes: c.notes ?? null,
      })),
      elementIds,
      travelerIds: travelerRows.map((r: any) => r.participantId),
      actualTotalCash: round2(totals?.netCash ?? 0),
      actualTotalPoints: totals?.netPoints ?? 0,
      refundedCash: round2(totals?.refundedCash ?? 0),
      refundedPoints: totals?.refundedPoints ?? 0,
      journeyPrices,
    };
```

- [ ] **Step 4: Run the repository tests**

Run: `npx vitest --run server/repositories/bookingRepository.lifecycle.test.ts server/repositories/bookingRepository.test.ts`
Expected: PASS.

- [ ] **Step 5: Type-check the server**

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add server/repositories/bookingRepository.ts server/repositories/bookingRepository.lifecycle.test.ts
git commit -m "feat(server): booking status, journey prices and refunded totals in the booking repository

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 5: Trip element repository: dismissed and the active stay booking

**Files:**
- Modify: `server/repositories/tripElementRepository.ts` (interface ~8; SELECTs ~209 and ~283; hotel `bookingId` ~248)
- Test: `server/repositories/tripElementRepository.status.test.ts` (create)

- [ ] **Step 1: Write the failing tests**

Create `server/repositories/tripElementRepository.status.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { closeDb } from '../db';
import { seedFamilyTrip } from '../test-utils/destinationFixtures';
import { TripElementRepository } from './tripElementRepository';
import { BookingRepository } from './bookingRepository';

describe('TripElementRepository: dismissed and stay booking', () => {
  let tripId: string;
  const elements = new TripElementRepository();
  const bookings = new BookingRepository();

  beforeEach(async () => { ({ tripId } = await seedFamilyTrip()); });
  afterEach(async () => { await closeDb(); });

  const stay = () => elements.createElement(tripId, {
    elementType: 'hotel', name: 'Casa', typeSpecificData: { checkInDate: '2027-03-01', checkOutDate: '2027-03-03' },
  });

  it('sets and clears dismissedAt', async () => {
    const el = await stay();
    expect(el.dismissedAt).toBeNull();
    await elements.setDismissedAt(el.id, '2027-01-05');
    expect((await elements.getElementById(el.id))!.dismissedAt).toBe('2027-01-05');
    expect((await elements.getElementsByTrip(tripId))[0].dismissedAt).toBe('2027-01-05');
    await elements.setDismissedAt(el.id, null);
    expect((await elements.getElementById(el.id))!.dismissedAt).toBeNull();
  });

  it('bookingId prefers the active booking, else the latest cancelled one', async () => {
    const el = await stay();
    const first = await bookings.createBooking(tripId, { elementIds: [el.id], travelerIds: [] });
    await bookings.setStatus(first.id, 'cancelled', '2027-01-01');
    const second = await bookings.createBooking(tripId, { elementIds: [el.id], travelerIds: [] });
    expect((await elements.getElementById(el.id))!.bookingId).toBe(second.id);
    await bookings.setStatus(second.id, 'cancelled', '2027-01-02');
    expect((await elements.getElementById(el.id))!.bookingId).toBe(second.id);
  });
});
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `npx vitest --run server/repositories/tripElementRepository.status.test.ts`
Expected: FAIL. `dismissedAt` is undefined and `setDismissedAt` is not a function.

- [ ] **Step 3: Implement**

In `server/repositories/tripElementRepository.ts`:

1. In `interface TripElement`, after `deletedAt?: string | null;`, add `dismissedAt?: string | null;`.
2. In **both** element SELECTs (`getElementById` and `getElementsByTrip`), replace `deleted_at as deletedAt` with `deleted_at as deletedAt, dismissed_at as dismissedAt`.
3. Replace the hotel `link` query in `getElementById` with:

```ts
      const link = await db.get(
        `SELECT bl.booking_id AS bookingId FROM booking_links bl JOIN bookings b ON b.id = bl.booking_id
          WHERE bl.element_id = ?
          ORDER BY (b.status = 'cancelled'), b.created_at DESC, b.rowid DESC LIMIT 1`, [elementId]);
```

4. Add after `deleteElement`:

```ts
  async setDismissedAt(elementId: string, value: string | null): Promise<void> {
    const db = await this.db;
    await db.run(`UPDATE trip_elements SET dismissed_at = ?, updated_at = datetime('now') WHERE id = ?`, [value, elementId]);
  }
```

- [ ] **Step 4: Run the element tests**

Run: `npx vitest --run server/repositories/tripElementRepository.status.test.ts server/repositories/tripElementRepository.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/repositories/tripElementRepository.ts server/repositories/tripElementRepository.status.test.ts
git commit -m "feat(server): element dismissedAt and active stay booking id

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 6: Cancel input parsing and the booking lifecycle service

**Files:**
- Create: `server/utils/cancelInput.ts`, `server/utils/cancelInput.test.ts`
- Create: `server/services/bookingLifecycleService.ts`, `server/services/bookingLifecycleService.test.ts`

- [ ] **Step 1: Write the failing parser tests**

Create `server/utils/cancelInput.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { parseCancelInput } from './cancelInput';

describe('parseCancelInput', () => {
  it('parses a cancellation without a refund', () => {
    expect(parseCancelInput({ cancelledAt: '2027-01-05' })).toEqual({ value: { cancelledAt: '2027-01-05', refund: null } });
    expect(parseCancelInput({ cancelledAt: '2027-01-05', refund: null })).toEqual({ value: { cancelledAt: '2027-01-05', refund: null } });
  });

  it('parses a refund, defaulting its date to the cancellation date', () => {
    expect(parseCancelInput({ cancelledAt: '2027-01-05', refund: { amountCash: 460, paymentMethodId: 'pm1', notes: 'Fee $20' } })).toEqual({
      value: {
        cancelledAt: '2027-01-05',
        refund: { amountCash: 460, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: 'pm1', notes: 'Fee $20' },
      },
    });
    expect(parseCancelInput({ cancelledAt: '2027-01-05', refund: { amountPoints: 15000, transactionDate: '2027-01-09' } }).value!.refund)
      .toEqual({ amountCash: 0, amountPoints: 15000, transactionDate: '2027-01-09', paymentMethodId: null, notes: null });
  });

  it('rejects bad input', () => {
    const err = (body: unknown) => parseCancelInput(body).error;
    expect(err(undefined)).toBe('Cancellation must be an object');
    expect(err({})).toBe('Cancellation date must be YYYY-MM-DD');
    expect(err({ cancelledAt: '5 Jan' })).toBe('Cancellation date must be YYYY-MM-DD');
    expect(err({ cancelledAt: '2027-01-05', refund: 'x' })).toBe('refund must be an object');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: -1 } })).toBe('Refund amounts must be 0 or more');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountPoints: 1.5 } })).toBe('Refund amounts must be 0 or more');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: 0 } })).toBe('Refund must have a cash or points amount');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: 5, transactionDate: 'x' } })).toBe('Refund date must be YYYY-MM-DD');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: 5, paymentMethodId: 3 } })).toBe('Unknown payment method');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: 5, notes: 3 } })).toBe('notes must be a string');
  });
});
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run server/utils/cancelInput.test.ts`
Expected: FAIL. `./cancelInput` cannot be resolved.

- [ ] **Step 3: Implement the parser**

Create `server/utils/cancelInput.ts`:

```ts
export interface RefundInput {
  amountCash: number;
  amountPoints: number;
  transactionDate: string;
  paymentMethodId: string | null;
  notes: string | null;
}

export interface CancelInput {
  cancelledAt: string;
  refund: RefundInput | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Parses `{ cancelledAt, refund? }`. Refund amounts are positive; the refund date defaults to `cancelledAt`.
export function parseCancelInput(body: unknown): { value: CancelInput | null; error?: string } {
  const fail = (error: string) => ({ value: null, error });
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Cancellation must be an object');
  const { cancelledAt, refund } = body as Record<string, unknown>;
  if (typeof cancelledAt !== 'string' || !DATE_RE.test(cancelledAt)) return fail('Cancellation date must be YYYY-MM-DD');
  if (refund === undefined || refund === null) return { value: { cancelledAt, refund: null } };
  if (typeof refund !== 'object' || Array.isArray(refund)) return fail('refund must be an object');

  const r = refund as Record<string, unknown>;
  const amountCash = r.amountCash ?? 0;
  const amountPoints = r.amountPoints ?? 0;
  if (typeof amountCash !== 'number' || !Number.isFinite(amountCash) || amountCash < 0
    || typeof amountPoints !== 'number' || !Number.isInteger(amountPoints) || amountPoints < 0) {
    return fail('Refund amounts must be 0 or more');
  }
  if (amountCash === 0 && amountPoints === 0) return fail('Refund must have a cash or points amount');
  const transactionDate = r.transactionDate ?? cancelledAt;
  if (typeof transactionDate !== 'string' || !DATE_RE.test(transactionDate)) return fail('Refund date must be YYYY-MM-DD');
  const paymentMethodId = r.paymentMethodId ?? null;
  if (paymentMethodId !== null && typeof paymentMethodId !== 'string') return fail('Unknown payment method');
  const notes = r.notes ?? null;
  if (notes !== null && typeof notes !== 'string') return fail('notes must be a string');

  return { value: { cancelledAt, refund: { amountCash, amountPoints, transactionDate, paymentMethodId, notes } } };
}
```

- [ ] **Step 4: Run the parser tests**

Run: `npx vitest --run server/utils/cancelInput.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing service tests**

Create `server/services/bookingLifecycleService.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { closeDb } from '../db';
import { seedFamilyTrip } from '../test-utils/destinationFixtures';
import { BookingRepository, BookingConflictError } from '../repositories/bookingRepository';
import { BookingTransactionRepository } from '../repositories/bookingTransactionRepository';
import { TripElementRepository } from '../repositories/tripElementRepository';
import { TripParticipantRepository } from '../repositories/tripParticipantRepository';
import { BookingLifecycleService, BookingStateError } from './bookingLifecycleService';

describe('BookingLifecycleService', () => {
  const service = new BookingLifecycleService();
  const bookings = new BookingRepository();
  const txns = new BookingTransactionRepository();
  const elements = new TripElementRepository();
  let tripId: string;
  let out: string;
  let back: string;
  let dad: string;
  let mom: string;

  beforeEach(async () => {
    ({ tripId } = await seedFamilyTrip());
    out = (await elements.createElement(tripId, { elementType: 'flight', name: 'Out' })).id;
    back = (await elements.createElement(tripId, { elementType: 'flight', name: 'Back' })).id;
    const participants = new TripParticipantRepository();
    dad = (await participants.createParticipant(tripId, { displayName: 'Dad' })).id;
    mom = (await participants.createParticipant(tripId, { displayName: 'Mom' })).id;
  });
  afterEach(async () => { await closeDb(); });

  const paidFlight = async () => {
    const b = await bookings.createBooking(tripId, {
      confirmationNumber: 'OLD1', elementIds: [out, back], travelerIds: [dad, mom],
      journeyPrices: [{ elementId: out, priceCash: 120 }, { elementId: back, priceCash: 120 }],
    });
    await txns.addTransaction(b.id, { amountCash: 480, transactionDate: '2027-01-01' });
    return b;
  };
  const stay = async (status: 'planned' | 'booked' = 'booked') => {
    const el = await elements.createElement(tripId, {
      elementType: 'hotel', name: 'Casa', typeSpecificData: { checkInDate: '2027-03-01', checkOutDate: '2027-03-03' },
    });
    const b = await bookings.createBooking(tripId, { elementIds: [el.id], travelerIds: [], status, dueAtBookingCash: 300 });
    return { elementId: el.id, booking: b };
  };

  describe('cancel', () => {
    it('cancels and records the refund', async () => {
      const b = await paidFlight();
      const cancelled = await service.cancel(b.id, {
        cancelledAt: '2027-01-05',
        refund: { amountCash: 460, amountPoints: 0, transactionDate: '2027-01-06', paymentMethodId: null, notes: 'Fee $20' },
      });
      expect(cancelled).toMatchObject({ status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 460 });
      const list = await txns.getTransactionsForBooking(b.id);
      expect(list.find(t => t.kind === 'refund')).toMatchObject({ amountCash: 460, transactionDate: '2027-01-06', notes: 'Fee $20' });
    });

    it('cancels without a refund', async () => {
      const b = await paidFlight();
      expect(await service.cancel(b.id, { cancelledAt: '2027-01-05', refund: null })).toMatchObject({ status: 'cancelled', actualTotalCash: 480 });
    });

    it('rejects non-booked bookings and refunds above net paid, leaving the booking unchanged', async () => {
      const { booking: planned } = await stay('planned');
      await expect(service.cancel(planned.id, { cancelledAt: '2027-01-05', refund: null }))
        .rejects.toMatchObject({ message: 'Only booked bookings can be cancelled', status: 400 });
      const b = await paidFlight();
      await expect(service.cancel(b.id, {
        cancelledAt: '2027-01-05',
        refund: { amountCash: 480.01, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: null, notes: null },
      })).rejects.toBeInstanceOf(BookingStateError);
      expect((await bookings.getBookingById(b.id))!.status).toBe('booked');
      await expect(service.cancel('nope', { cancelledAt: '2027-01-05', refund: null })).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('uncancel', () => {
    it('restores a cancelled booking and keeps the refund', async () => {
      const b = await paidFlight();
      await service.cancel(b.id, {
        cancelledAt: '2027-01-05',
        refund: { amountCash: 100, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: null, notes: null },
      });
      expect(await service.uncancel(b.id)).toMatchObject({ status: 'booked', cancelledAt: null, refundedCash: 100 });
    });

    it('rejects bookings that are not cancelled', async () => {
      const b = await paidFlight();
      await expect(service.uncancel(b.id)).rejects.toMatchObject({ message: 'Only cancelled bookings can be restored', status: 400 });
    });

    it('409 when the booking was rebooked', async () => {
      const b = await paidFlight();
      await service.rebook(b.id, { cancelledAt: '2027-01-05', refund: null }, { journeyPrices: [] }, null);
      await expect(service.uncancel(b.id)).rejects.toMatchObject({ status: 409 });
    });

    it('409 when the stay already has another booking', async () => {
      const { elementId, booking } = await stay();
      await service.cancel(booking.id, { cancelledAt: '2027-01-05', refund: null });
      await bookings.createBooking(tripId, { elementIds: [elementId], travelerIds: [] });
      await expect(service.uncancel(booking.id)).rejects.toMatchObject({ message: 'This stay already has a booking', status: 409 });
    });

    it('rejects when a traveler is now on another booking for the flight', async () => {
      const b = await paidFlight();
      await service.cancel(b.id, { cancelledAt: '2027-01-05', refund: null });
      await bookings.createBooking(tripId, { elementIds: [out], travelerIds: [mom] });
      await expect(service.uncancel(b.id)).rejects.toBeInstanceOf(BookingConflictError);
    });
  });

  describe('rebook', () => {
    it('cancels the old booking and creates a linked replacement', async () => {
      const b = await paidFlight();
      const next = await service.rebook(
        b.id,
        { cancelledAt: '2027-01-05', refund: { amountCash: 480, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: null, notes: null } },
        { confirmationNumber: 'NEW1', journeyPrices: [{ elementId: out, priceCash: 100 }, { elementId: back, priceCash: 110 }] },
        { transactionDate: '2027-01-05', paymentMethodId: null, amountCash: 420, amountPoints: 0 },
      );
      expect(next).toMatchObject({
        status: 'booked', replacesBookingId: b.id, confirmationNumber: 'NEW1',
        elementIds: [out, back], travelerIds: [dad, mom], dueAtBookingCash: 420, actualTotalCash: 420,
      });
      expect((await bookings.getBookingById(b.id))!).toMatchObject({ status: 'cancelled', actualTotalCash: 0 });
    });

    it('can rebook with fewer travelers', async () => {
      const b = await paidFlight();
      const next = await service.rebook(b.id, { cancelledAt: '2027-01-05', refund: null }, { travelerIds: [dad] }, null);
      expect(next.travelerIds).toEqual([dad]);
    });

    it('rebooks a stay on the same element without travelers', async () => {
      const { elementId, booking } = await stay();
      const next = await service.rebook(booking.id, { cancelledAt: '2027-01-05', refund: null }, { dueAtBookingCash: 250 }, null);
      expect(next).toMatchObject({ elementIds: [elementId], travelerIds: [], dueAtBookingCash: 250 });
      expect((await elements.getElementById(elementId))!.bookingId).toBe(next.id);
    });

    it('rolls everything back when creating the new booking fails', async () => {
      const b = await paidFlight();
      await expect(service.rebook(b.id, { cancelledAt: '2027-01-05', refund: null }, {},
        { transactionDate: '2027-01-05', paymentMethodId: null, amountCash: 0, amountPoints: 0 })).rejects.toThrow();
      expect((await bookings.getBookingById(b.id))!.status).toBe('booked');
      expect((await bookings.getBookingsForTrip(tripId))).toHaveLength(1);
    });

    it('409 when already rebooked', async () => {
      const b = await paidFlight();
      await service.rebook(b.id, { cancelledAt: '2027-01-05', refund: null }, {}, null);
      await expect(service.rebook(b.id, { cancelledAt: '2027-01-05', refund: null }, {}, null))
        .rejects.toMatchObject({ message: 'This booking was already rebooked', status: 409 });
    });
  });

  describe('markBooked', () => {
    it('books a planned booking, applies fields, records payment and clears dismissed', async () => {
      const { elementId, booking } = await stay('planned');
      await elements.setDismissedAt(elementId, '2027-01-01');
      const booked = await service.markBooked(booking.id, { confirmationNumber: 'H1', dueAtBookingCash: 280 },
        { transactionDate: '2027-01-05', paymentMethodId: null, amountCash: 280, amountPoints: 0 });
      expect(booked).toMatchObject({ status: 'booked', confirmationNumber: 'H1', dueAtBookingCash: 280, actualTotalCash: 280 });
      expect((await elements.getElementById(elementId))!.dismissedAt).toBeNull();
    });

    it('rejects bookings that are not planned', async () => {
      const b = await paidFlight();
      await expect(service.markBooked(b.id, {}, null))
        .rejects.toMatchObject({ message: 'Only planned bookings can be marked as booked', status: 400 });
    });
  });
});
```

- [ ] **Step 6: Run and confirm failure**

Run: `npx vitest --run server/services/bookingLifecycleService.test.ts`
Expected: FAIL. `./bookingLifecycleService` cannot be resolved.

- [ ] **Step 7: Implement the service**

Create `server/services/bookingLifecycleService.ts`:

```ts
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { Booking, BookingRepository, CreateBookingInput, UpdateBookingInput } from '../repositories/bookingRepository';
import { BookingTransactionRepository } from '../repositories/bookingTransactionRepository';
import { TripElementRepository } from '../repositories/tripElementRepository';
import { BookingService } from './bookingService';
import { CancelInput } from '../utils/cancelInput';
import { FirstTransaction } from '../utils/firstTransaction';

export class BookingStateError extends Error {
  constructor(message: string, public status: 400 | 404 | 409 = 400) {
    super(message);
    this.name = 'BookingStateError';
  }
}

// Fields for the replacement booking; flights and travelers default to the old booking's.
export type RebookBookingInput = Omit<CreateBookingInput, 'elementIds' | 'travelerIds' | 'status' | 'replacesBookingId'> & {
  travelerIds?: string[];
};

// Status changes on bookings. Each operation runs in one DB transaction.
export class BookingLifecycleService {
  private bookings = new BookingRepository();
  private transactions = new BookingTransactionRepository();
  private elements = new TripElementRepository();
  private bookingService = new BookingService();

  private async load(id: string): Promise<Booking> {
    const booking = await this.bookings.getBookingById(id);
    if (!booking) throw new BookingStateError('Booking not found', 404);
    return booking;
  }

  private async cancelInTx(booking: Booking, input: CancelInput): Promise<void> {
    if (booking.status !== 'booked') throw new BookingStateError('Only booked bookings can be cancelled');
    if (input.refund) {
      if (input.refund.amountCash > booking.actualTotalCash + 0.005 || input.refund.amountPoints > booking.actualTotalPoints) {
        throw new BookingStateError('Refund is more than was paid');
      }
      await this.transactions.addTransaction(booking.id, { kind: 'refund', ...input.refund });
    }
    await this.bookings.setStatus(booking.id, 'cancelled', input.cancelledAt);
  }

  async cancel(id: string, input: CancelInput): Promise<Booking> {
    const db = await getDb();
    await withTransaction(db, async () => this.cancelInTx(await this.load(id), input));
    return this.load(id);
  }

  async uncancel(id: string): Promise<Booking> {
    const db = await getDb();
    await withTransaction(db, async () => {
      const booking = await this.load(id);
      if (booking.status !== 'cancelled') throw new BookingStateError('Only cancelled bookings can be restored');
      if (await this.bookings.findReplacementId(id)) {
        throw new BookingStateError('This booking was rebooked, so it cannot be restored', 409);
      }
      for (const elementId of booking.elementIds) {
        const element = await this.elements.getElementById(elementId);
        if (element?.elementType === 'hotel' && (await this.bookings.getBookingIdForElement(elementId))) {
          throw new BookingStateError('This stay already has a booking', 409);
        }
      }
      await this.bookings.assertNoTravelerConflicts(booking.tripId, booking.elementIds, booking.travelerIds, id);
      await this.bookings.setStatus(id, 'booked', null);
    });
    return this.load(id);
  }

  async rebook(id: string, cancel: CancelInput, input: RebookBookingInput, first: FirstTransaction | null): Promise<Booking> {
    const db = await getDb();
    const newId = await withTransaction(db, async () => {
      if (await this.bookings.findReplacementId(id)) throw new BookingStateError('This booking was already rebooked', 409);
      const old = await this.load(id);
      await this.cancelInTx(old, cancel);
      const created = await this.bookingService.createBooking(old.tripId, {
        ...input,
        elementIds: old.elementIds,
        travelerIds: input.travelerIds ?? old.travelerIds,
        status: 'booked',
        replacesBookingId: id,
      }, first);
      return created.id;
    });
    return this.load(newId);
  }

  async markBooked(id: string, updates: UpdateBookingInput, first: FirstTransaction | null): Promise<Booking> {
    const db = await getDb();
    await withTransaction(db, async () => {
      const booking = await this.load(id);
      if (booking.status !== 'planned') throw new BookingStateError('Only planned bookings can be marked as booked');
      if (Object.keys(updates).length > 0) await this.bookings.updateBooking(id, updates);
      await this.bookings.setStatus(id, 'booked', null);
      if (first) {
        await this.transactions.addTransaction(id, {
          amountCash: first.amountCash, amountPoints: first.amountPoints,
          transactionDate: first.transactionDate, paymentMethodId: first.paymentMethodId,
        });
      }
      for (const elementId of booking.elementIds) await this.elements.setDismissedAt(elementId, null);
    });
    return this.load(id);
  }
}
```

Note: the 404 check in `rebook` runs after the 409 check, but `findReplacementId` returns null for an unknown id, so `load` still produces the 404.

- [ ] **Step 8: Run the service tests**

Run: `npx vitest --run server/services/bookingLifecycleService.test.ts server/utils/cancelInput.test.ts`
Expected: PASS.

- [ ] **Step 9: Type-check and commit**

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: no output.

```bash
git add server/utils/cancelInput.ts server/utils/cancelInput.test.ts server/services/bookingLifecycleService.ts server/services/bookingLifecycleService.test.ts
git commit -m "feat(server): cancel, undo cancel, rebook and mark-booked service

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 7: Booking routes: status, journey prices, read-only cancelled bookings

**Files:**
- Create: `server/__tests__/helpers/tripApp.ts` (shared route-test harness; under `__tests__` so the build excludes it, and not `*.test.ts` so vitest doesn't run it)
- Modify: `server/routes/tripRoutes.ts` (imports; bookings section ~566–783)
- Test: `server/__tests__/bookingStatus.routes.test.ts` (create)

- [ ] **Step 1: Create the harness**

Create `server/__tests__/helpers/tripApp.ts`:

```ts
import request from 'supertest';
import express from 'express';

// Builds the API with fresh modules. Call `vi.resetModules()` first, and import repositories
// dynamically inside tests so they share this app's database.
export async function makeTripApp() {
  const { default: routes } = await import('../../routes');
  const { generateToken } = await import('../../auth');
  const { seedFamilyTrip } = await import('../../test-utils/destinationFixtures');
  const { closeDb } = await import('../../db');
  const app = express();
  app.use(express.json());
  app.use('/api', routes);
  const seed = await seedFamilyTrip();
  const dadRow = await seed.db.get(`SELECT * FROM users WHERE id = ?`, [seed.dad]);
  const auth = `Bearer ${generateToken(dadRow)}`;
  const at = (path: string) => `/api/trips/${seed.tripId}${path}`;

  const t = {
    app, seed, auth, closeDb, tripId: seed.tripId,
    get: (path: string) => request(app).get(at(path)).set('Authorization', auth),
    post: (path: string, body: unknown = {}) => request(app).post(at(path)).set('Authorization', auth).send(body as object),
    patch: (path: string, body: unknown = {}) => request(app).patch(at(path)).set('Authorization', auth).send(body as object),
    put: (path: string, body: unknown = {}) => request(app).put(at(path)).set('Authorization', auth).send(body as object),
    del: (path: string) => request(app).delete(at(path)).set('Authorization', auth),
    async flight(name = 'F', day = '2027-01-01'): Promise<string> {
      const res = await t.post('/elements', {
        elementType: 'flight', name,
        typeSpecificData: { legs: [{ departureAirport: 'SEA', arrivalAirport: 'SJD', departureDatetime: `${day}T08:00:00Z`, arrivalDatetime: `${day}T12:00:00Z` }] },
      });
      return res.body.id;
    },
    async traveler(displayName = 'Dad'): Promise<string> {
      return (await t.post('/participants', { displayName })).body.id;
    },
    async stay(booking: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
      const res = await t.post('/elements', {
        elementType: 'hotel', name: 'Casa', typeSpecificData: { checkInDate: '2027-01-01', checkOutDate: '2027-01-04' }, booking, ...extra,
      });
      return res;
    },
    async stayBooking(elementId: string) {
      const all = await t.get('/bookings');
      return all.body.find((b: { elementIds: string[]; status: string }) => b.elementIds.includes(elementId) && b.status !== 'cancelled');
    },
    async paymentMethod(nickname = 'Visa - 1234'): Promise<string> {
      return (await request(app).post('/api/payment-methods').set('Authorization', auth).send({ nickname })).body.id;
    },
  };
  return t;
}

export type TripApp = Awaited<ReturnType<typeof makeTripApp>>;
```

- [ ] **Step 2: Write the failing route tests**

Create `server/__tests__/bookingStatus.routes.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('booking routes: status and journey prices', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  const cancelDirectly = async (id: string) => {
    const { BookingRepository } = await import('../repositories/bookingRepository');
    await new BookingRepository().setStatus(id, 'cancelled', '2027-01-05');
  };

  describe('POST /bookings', () => {
    it('creates planned bookings; defaults to booked', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const planned = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], status: 'planned' });
      expect(planned.status).toBe(201);
      expect(planned.body.status).toBe('planned');
      const other = await t.flight('G', '2027-01-02');
      expect((await t.post('/bookings', { elementIds: [other], travelerIds: [dad] })).body.status).toBe('booked');
    });

    it('rejects bad status and payments on planned bookings', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const bad = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], status: 'cancelled' });
      expect(bad.status).toBe(400);
      expect(bad.body.error).toBe("Status must be 'planned' or 'booked'");
      const paid = await t.post('/bookings', {
        elementIds: [flight], travelerIds: [dad], status: 'planned', dueAtBookingCash: 10, firstTransaction: { transactionDate: '2027-01-01' },
      });
      expect(paid.status).toBe(400);
      expect(paid.body.error).toBe('Planned bookings cannot record a payment');
    });

    it('stores journey prices and pays the first transaction from them', async () => {
      const [out, back] = [await t.flight('Out'), await t.flight('Back', '2027-01-08')];
      const [dad, kid] = [await t.traveler('Dad'), await t.traveler('Kid')];
      const res = await t.post('/bookings', {
        elementIds: [out, back], travelerIds: [dad, kid],
        journeyPrices: [
          { elementId: out, priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: kid, priceCash: 5.6, pricePoints: 0 }] },
          { elementId: back, priceCash: 5.6, pricePoints: 10500 },
        ],
        firstTransaction: { transactionDate: '2027-01-01' },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ dueAtBookingCash: 22.4, dueAtBookingPoints: 33000, actualTotalCash: 22.4, actualTotalPoints: 33000 });
      expect(res.body.journeyPrices).toHaveLength(2);
    });

    it('validates journey prices', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const stranger = await t.traveler('Stranger');
      const res = await t.post('/bookings', {
        elementIds: [flight], travelerIds: [dad],
        journeyPrices: [{ elementId: flight, priceCash: 1, travelerPrices: [{ participantId: stranger, priceCash: 0 }] }],
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Price is for a traveler who is not on this booking');
      const stay = await t.stay();
      const stayBooking = await t.stayBooking(stay.body.id);
      const onStay = await t.patch(`/bookings/${stayBooking.id}`, { journeyPrices: [] });
      expect(onStay.status).toBe(400);
      expect(onStay.body.error).toBe('Prices per person are only for flights');
    });
  });

  describe('PATCH /bookings/:id', () => {
    it('updates journey prices and dues', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], journeyPrices: [{ elementId: flight, priceCash: 100 }] });
      const res = await t.patch(`/bookings/${created.body.id}`, { journeyPrices: [{ elementId: flight, priceCash: 80 }] });
      expect(res.status).toBe(200);
      expect(res.body.dueAtBookingCash).toBe(80);
    });

    it('rejects status changes', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad] });
      const res = await t.patch(`/bookings/${created.body.id}`, { status: 'booked' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Use the booking actions to change status');
    });

    it('only allows notes on cancelled bookings', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad] });
      await cancelDirectly(created.body.id);
      const notes = await t.patch(`/bookings/${created.body.id}`, { notes: 'Fee waived' });
      expect(notes.status).toBe(200);
      expect(notes.body.notes).toBe('Fee waived');
      const other = await t.patch(`/bookings/${created.body.id}`, { confirmationNumber: 'X' });
      expect(other.status).toBe(400);
      expect(other.body.error).toBe('A cancelled booking cannot be edited');
      const mom = await t.traveler('Mom');
      expect((await t.post(`/bookings/${created.body.id}/travelers`, { participantId: mom })).status).toBe(400);
      expect((await t.del(`/bookings/${created.body.id}/travelers/${dad}`)).status).toBe(400);
      const flight2 = await t.flight('G', '2027-01-02');
      expect((await t.post(`/bookings/${created.body.id}/elements`, { elementId: flight2 })).status).toBe(400);
      expect((await t.del(`/bookings/${created.body.id}/elements/${flight}`)).status).toBe(400);
    });
  });
});
```

- [ ] **Step 3: Run and confirm failure**

Run: `npx vitest --run server/__tests__/bookingStatus.routes.test.ts`
Expected: FAIL. Status is ignored, journeyPrices isn't stored, and cancelled bookings are editable.

- [ ] **Step 4: Implement in `server/routes/tripRoutes.ts`**

1. Add imports next to the other utils imports:

```ts
import { JourneyPriceInput, journeyDues, journeyPricesError, normalizeJourneyPrices } from '../utils/journeyPrices';
```

2. Above `tripRouter.get('/:tripId/bookings', ...)`, add:

```ts
const CANCELLED_READ_ONLY = 'A cancelled booking cannot be edited';

// Validates `journeyPrices` against the booking's flights/travelers after the request; returns the dues they imply.
function checkJourneyPrices(
  value: unknown, kind: string, elementIds: string[], travelerIds: string[],
): { error?: string; dues?: { dueAtBookingCash: number | null; dueAtBookingPoints: number | null } } {
  if (value === undefined) return {};
  if (kind !== 'flight') return { error: 'Prices per person are only for flights' };
  const error = journeyPricesError(value, elementIds, travelerIds);
  if (error) return { error };
  return { dues: journeyDues(normalizeJourneyPrices(value as JourneyPriceInput[]), travelerIds) };
}

function parseCreateStatus(body: any): { status?: 'planned' | 'booked'; error?: string } {
  const status = body?.status ?? 'booked';
  if (status !== 'planned' && status !== 'booked') return { error: "Status must be 'planned' or 'booked'" };
  if (status === 'planned' && body?.firstTransaction != null) return { error: 'Planned bookings cannot record a payment' };
  return { status };
}
```

3. In `POST /:tripId/bookings`, replace everything from `const fieldsError = validateBookingFields(req.body);` to the `res.status(201)` line with:

```ts
    const fieldsError = validateBookingFields(req.body);
    if (fieldsError) return res.status(400).json({ error: fieldsError });
    const { status, error: statusError } = parseCreateStatus(req.body);
    if (statusError) return res.status(400).json({ error: statusError });
    const prices = checkJourneyPrices(req.body.journeyPrices, kind, elementIds, travelerIds ?? []);
    if (prices.error) return res.status(400).json({ error: prices.error });
    const first = parseFirstTransaction(req.body.firstTransaction, prices.dues ?? req.body);
    if (first.error) return res.status(400).json({ error: first.error });
    if (first.value) {
      const methodError = await paymentMethodError(req.trip!.family_id, first.value.paymentMethodId);
      if (methodError) return res.status(400).json({ error: methodError });
    }
    const booking = await bookingService.createBooking(req.trip!.id, {
      ...pickBookingInput(req.body), elementIds, travelerIds: travelerIds ?? [], status,
      ...(req.body.journeyPrices !== undefined ? { journeyPrices: req.body.journeyPrices } : {}),
    } as any, first.value);
    res.status(201).json(booking);
```

4. In `PATCH /:tripId/bookings/:id`, right after the 404 check add:

```ts
    if (req.body?.status !== undefined) {
      return res.status(400).json({ error: 'Use the booking actions to change status' });
    }
    if (booking.status === 'cancelled' && Object.keys(req.body ?? {}).some(k => k !== 'notes')) {
      return res.status(400).json({ error: CANCELLED_READ_ONLY });
    }
```

and replace from `const fieldsError = validateBookingFields(req.body ?? {});` to `const updated = ...` with:

```ts
    const fieldsError = validateBookingFields(req.body ?? {});
    if (fieldsError) return res.status(400).json({ error: fieldsError });
    const prices = checkJourneyPrices(req.body?.journeyPrices, kind, elementIds ?? booking.elementIds, travelerIds ?? booking.travelerIds);
    if (prices.error) return res.status(400).json({ error: prices.error });
    const updates: Record<string, unknown> = { ...pickBookingInput(req.body ?? {}) };
    if (elementIds !== undefined) updates.elementIds = elementIds;
    if (travelerIds !== undefined) updates.travelerIds = travelerIds;
    if (req.body?.journeyPrices !== undefined) updates.journeyPrices = req.body.journeyPrices;
    const updated = await bookingRepository.updateBooking(req.params.id, updates);
```

5. In each of `POST /bookings/:id/elements`, `DELETE /bookings/:id/elements/:elementId`, `POST /bookings/:id/travelers` and `DELETE /bookings/:id/travelers/:participantId`, right after the `Booking not found` 404 check add:

```ts
    if (booking.status === 'cancelled') return res.status(400).json({ error: CANCELLED_READ_ONLY });
```

- [ ] **Step 5: Run the route tests**

Run: `npx vitest --run server/__tests__/bookingStatus.routes.test.ts server/__tests__/priceEntry.routes.test.ts server/__tests__/lodging.routes.test.ts`
Expected: PASS.

- [ ] **Step 6: Type-check and commit**

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: no output.

```bash
git add server/__tests__/helpers/tripApp.ts server/__tests__/bookingStatus.routes.test.ts server/routes/tripRoutes.ts
git commit -m "feat(server): planned bookings, journey prices and read-only cancelled bookings in routes

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 8: Booking lifecycle endpoints

**Files:**
- Modify: `server/routes/tripRoutes.ts` (new routes after `DELETE /:tripId/bookings/:id/travelers/:participantId`)
- Test: `server/__tests__/bookingLifecycle.routes.test.ts` (create)

- [ ] **Step 1: Write the failing tests**

Create `server/__tests__/bookingLifecycle.routes.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('booking lifecycle routes', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  async function paidFlight() {
    const [flight, dad] = [await t.flight(), await t.traveler()];
    const res = await t.post('/bookings', {
      confirmationNumber: 'OLD1', elementIds: [flight], travelerIds: [dad],
      journeyPrices: [{ elementId: flight, priceCash: 480 }], firstTransaction: { transactionDate: '2027-01-01' },
    });
    return { flight, dad, booking: res.body };
  }

  describe('POST /bookings/:id/cancel', () => {
    it('cancels with a refund to a payment method', async () => {
      const { booking } = await paidFlight();
      const method = await t.paymentMethod();
      const res = await t.post(`/bookings/${booking.id}/cancel`, {
        cancelledAt: '2027-01-05', refund: { amountCash: 460, paymentMethodId: method, notes: 'Fee $20' },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 460 });
      const txns = await t.get(`/bookings/${booking.id}/transactions`);
      expect(txns.body.find((x: any) => x.kind === 'refund')).toMatchObject({ amountCash: 460, paymentMethodNickname: 'Visa - 1234' });
    });

    it('rejects bad input, unknown methods, over-refunds and non-booked bookings', async () => {
      const { booking } = await paidFlight();
      expect((await t.post(`/bookings/${booking.id}/cancel`, {})).body.error).toBe('Cancellation date must be YYYY-MM-DD');
      const method = await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05', refund: { amountCash: 1, paymentMethodId: 'nope' } });
      expect(method.status).toBe(400);
      expect(method.body.error).toBe('Unknown payment method');
      const over = await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05', refund: { amountCash: 500 } });
      expect(over.status).toBe(400);
      expect(over.body.error).toBe('Refund is more than was paid');
      await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      const again = await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      expect(again.status).toBe(400);
      expect((await t.post('/bookings/nope/cancel', { cancelledAt: '2027-01-05' })).status).toBe(404);
    });
  });

  describe('POST /bookings/:id/uncancel', () => {
    it('restores, and 409s once rebooked', async () => {
      const { booking } = await paidFlight();
      await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      const restored = await t.post(`/bookings/${booking.id}/uncancel`);
      expect(restored.status).toBe(200);
      expect(restored.body.status).toBe('booked');
      await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-06' }, booking: {} });
      expect((await t.post(`/bookings/${booking.id}/uncancel`)).status).toBe(409);
    });

    it('409s on a traveler conflict', async () => {
      const { booking, flight, dad } = await paidFlight();
      await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      await t.post('/bookings', { elementIds: [flight], travelerIds: [dad] });
      expect((await t.post(`/bookings/${booking.id}/uncancel`)).status).toBe(409);
    });
  });

  describe('POST /bookings/:id/rebook', () => {
    it('rebooks a flight with new prices and a first payment', async () => {
      const { booking, flight, dad } = await paidFlight();
      const res = await t.post(`/bookings/${booking.id}/rebook`, {
        cancel: { cancelledAt: '2027-01-05', refund: { amountCash: 480 } },
        booking: {
          confirmationNumber: 'NEW1', journeyPrices: [{ elementId: flight, priceCash: 420 }],
          firstTransaction: { transactionDate: '2027-01-05' },
        },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        status: 'booked', replacesBookingId: booking.id, confirmationNumber: 'NEW1',
        elementIds: [flight], travelerIds: [dad], actualTotalCash: 420,
      });
      expect((await t.get(`/bookings/${booking.id}`)).body).toMatchObject({ status: 'cancelled', actualTotalCash: 0 });
    });

    it('rebooks a stay with stay fields', async () => {
      const stay = await t.stay({ confirmationNumber: 'H1', dueAtBookingCash: 300, refundability: 'free', cancelBy: '2027-01-01' });
      const old = await t.stayBooking(stay.body.id);
      const res = await t.post(`/bookings/${old.id}/rebook`, {
        cancel: { cancelledAt: '2027-01-05' },
        booking: { confirmationNumber: 'H2', dueAtBookingCash: 250 },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ elementIds: [stay.body.id], travelerIds: [], dueAtBookingCash: 250 });
      expect((await t.get(`/elements/${stay.body.id}`)).body.bookingId).toBe(res.body.id);
    });

    it('validates both parts and rolls back', async () => {
      const { booking, flight } = await paidFlight();
      const stranger = await t.traveler('Stranger');
      const badCancel = await t.post(`/bookings/${booking.id}/rebook`, { cancel: {}, booking: {} });
      expect(badCancel.body.error).toBe('Cancellation date must be YYYY-MM-DD');
      const badPrices = await t.post(`/bookings/${booking.id}/rebook`, {
        cancel: { cancelledAt: '2027-01-05' },
        booking: { journeyPrices: [{ elementId: flight, travelerPrices: [{ participantId: stranger, priceCash: 1 }] }] },
      });
      expect(badPrices.status).toBe(400);
      const nothingDue = await t.post(`/bookings/${booking.id}/rebook`, {
        cancel: { cancelledAt: '2027-01-05' }, booking: { firstTransaction: { transactionDate: '2027-01-05' } },
      });
      expect(nothingDue.status).toBe(400);
      expect(nothingDue.body.error).toBe('Nothing is due at booking');
      const noTravelers = await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-05' }, booking: { travelerIds: [] } });
      expect(noTravelers.status).toBe(400);
      expect(noTravelers.body.error).toBe('At least one travelerId is required');
      expect((await t.get(`/bookings/${booking.id}`)).body.status).toBe('booked');
    });

    it('409 when already rebooked', async () => {
      const { booking } = await paidFlight();
      await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-05' }, booking: {} });
      const again = await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-05' }, booking: {} });
      expect(again.status).toBe(409);
    });
  });

  describe('POST /bookings/:id/book', () => {
    it('marks a planned stay booked with a payment', async () => {
      const stay = await t.stay({ status: 'planned', dueAtBookingCash: 300 });
      const planned = await t.stayBooking(stay.body.id);
      expect(planned.status).toBe('planned');
      const res = await t.post(`/bookings/${planned.id}/book`, {
        confirmationNumber: 'H1', dueAtBookingCash: 280, firstTransaction: { transactionDate: '2027-01-05' },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'booked', confirmationNumber: 'H1', actualTotalCash: 280 });
    });

    it('pays from the existing dues when the body has none', async () => {
      const stay = await t.stay({ status: 'planned', dueAtBookingCash: 300 });
      const planned = await t.stayBooking(stay.body.id);
      const res = await t.post(`/bookings/${planned.id}/book`, { firstTransaction: { transactionDate: '2027-01-05' } });
      expect(res.body.actualTotalCash).toBe(300);
    });

    it('marks a planned flight booked with journey prices', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const planned = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], status: 'planned' });
      const res = await t.post(`/bookings/${planned.body.id}/book`, {
        confirmationNumber: 'F1', journeyPrices: [{ elementId: flight, priceCash: 99 }], firstTransaction: { transactionDate: '2027-01-05' },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'booked', dueAtBookingCash: 99, actualTotalCash: 99 });
    });

    it('400 unless planned', async () => {
      const { booking } = await paidFlight();
      const res = await t.post(`/bookings/${booking.id}/book`, {});
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Only planned bookings can be marked as booked');
    });
  });
});
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run server/__tests__/bookingLifecycle.routes.test.ts`
Expected: FAIL with 404s (routes don't exist).

- [ ] **Step 3: Implement**

In `server/routes/tripRoutes.ts`:

1. Add imports:

```ts
import { BookingLifecycleService, BookingStateError } from '../services/bookingLifecycleService';
import { CancelInput, parseCancelInput } from '../utils/cancelInput';
```

and next to the other service singletons:

```ts
const bookingLifecycleService = new BookingLifecycleService();
```

2. After the `DELETE /:tripId/bookings/:id/travelers/:participantId` route, add:

```ts
function sendLifecycleError(res: Response, error: unknown, fallback: string) {
  if (error instanceof BookingStateError) return res.status(error.status).json({ error: error.message });
  return sendBookingError(res, error, fallback);
}

async function findTripBooking(tripId: string, id: string) {
  const booking = await bookingRepository.getBookingById(id);
  return booking && booking.tripId === tripId ? booking : null;
}

// Parses a cancellation and checks its refund's payment method belongs to the family.
async function parseCancel(familyId: string, body: unknown): Promise<{ value?: CancelInput; error?: string }> {
  const parsed = parseCancelInput(body);
  if (parsed.error || !parsed.value) return { error: parsed.error };
  if (parsed.value.refund) {
    const methodError = await paymentMethodError(familyId, parsed.value.refund.paymentMethodId);
    if (methodError) return { error: methodError };
  }
  return { value: parsed.value };
}

tripRouter.post('/:tripId/bookings/:id/cancel', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    if (!(await findTripBooking(req.trip!.id, req.params.id))) return res.status(404).json({ error: 'Booking not found' });
    const cancel = await parseCancel(req.trip!.family_id, req.body);
    if (cancel.error) return res.status(400).json({ error: cancel.error });
    res.json(await bookingLifecycleService.cancel(req.params.id, cancel.value!));
  } catch (error) {
    sendLifecycleError(res, error, 'Failed to cancel booking');
  }
});

tripRouter.post('/:tripId/bookings/:id/uncancel', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    if (!(await findTripBooking(req.trip!.id, req.params.id))) return res.status(404).json({ error: 'Booking not found' });
    res.json(await bookingLifecycleService.uncancel(req.params.id));
  } catch (error) {
    sendLifecycleError(res, error, 'Failed to undo cancellation');
  }
});

// Validates booking fields shared by rebook and mark-as-booked. `travelerIds` is the booking's travelers after the request.
async function lifecycleBookingError(
  tripId: string, familyId: string, kind: string, body: any, elementIds: string[], travelerIds: string[], currentDues: object,
): Promise<{ error?: string; first?: ReturnType<typeof parseFirstTransaction>['value'] }> {
  if (body.status !== undefined) return { error: 'Use the booking actions to change status' };
  if (body.elementIds !== undefined) return { error: 'A rebooked booking keeps the same flights or stay' };
  if (body.travelerIds !== undefined) {
    if (!Array.isArray(body.travelerIds)) return { error: 'travelerIds must be an array' };
    if (kind === 'hotel') return { error: 'Stay travelers are set on rooms' };
    if (body.travelerIds.length === 0) return { error: 'At least one travelerId is required' };
    const foreign = await findForeignBookingRef(tripId, [], body.travelerIds);
    if (foreign) return { error: foreign };
  }
  const fieldsError = validateBookingFields(body);
  if (fieldsError) return { error: fieldsError };
  const prices = checkJourneyPrices(body.journeyPrices, kind, elementIds, travelerIds);
  if (prices.error) return { error: prices.error };
  const dues = prices.dues ?? ('dueAtBookingCash' in body || 'dueAtBookingPoints' in body ? body : currentDues);
  const first = parseFirstTransaction(body.firstTransaction, dues);
  if (first.error) return { error: first.error };
  if (first.value) {
    const methodError = await paymentMethodError(familyId, first.value.paymentMethodId);
    if (methodError) return { error: methodError };
  }
  return { first: first.value };
}

function lifecycleBookingInput(body: any): Record<string, unknown> {
  return {
    ...pickBookingInput(body),
    ...(body.travelerIds !== undefined ? { travelerIds: body.travelerIds } : {}),
    ...(body.journeyPrices !== undefined ? { journeyPrices: body.journeyPrices } : {}),
  };
}

tripRouter.post('/:tripId/bookings/:id/rebook', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const old = await findTripBooking(req.trip!.id, req.params.id);
    if (!old) return res.status(404).json({ error: 'Booking not found' });
    const cancel = await parseCancel(req.trip!.family_id, req.body?.cancel);
    if (cancel.error) return res.status(400).json({ error: cancel.error });
    const body = req.body?.booking;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'booking must be an object' });
    const kind = await bookingKind(old.elementIds);
    const checked = await lifecycleBookingError(
      req.trip!.id, req.trip!.family_id, kind, body, old.elementIds, body.travelerIds ?? old.travelerIds, {},
    );
    if (checked.error) return res.status(400).json({ error: checked.error });
    const created = await bookingLifecycleService.rebook(req.params.id, cancel.value!, lifecycleBookingInput(body) as any, checked.first ?? null);
    res.status(201).json(created);
  } catch (error) {
    sendLifecycleError(res, error, 'Failed to rebook');
  }
});

tripRouter.post('/:tripId/bookings/:id/book', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await findTripBooking(req.trip!.id, req.params.id);
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    const body = req.body ?? {};
    const kind = await bookingKind(booking.elementIds);
    const checked = await lifecycleBookingError(
      req.trip!.id, req.trip!.family_id, kind, body, booking.elementIds, body.travelerIds ?? booking.travelerIds,
      { dueAtBookingCash: booking.dueAtBookingCash, dueAtBookingPoints: booking.dueAtBookingPoints },
    );
    if (checked.error) return res.status(400).json({ error: checked.error });
    const updated = await bookingLifecycleService.markBooked(req.params.id, lifecycleBookingInput(body) as any, checked.first ?? null);
    res.json(updated);
  } catch (error) {
    sendLifecycleError(res, error, 'Failed to mark as booked');
  }
});
```

Rebook passes `{}` as `currentDues`: a rebook's first payment must come from the new booking's dues, not the old one's.

Foreign travelers get a 400 `Participant not found: …` here (booking create returns 404 for the same case).

- [ ] **Step 4: Run the tests**

Run: `npx vitest --run server/__tests__/bookingLifecycle.routes.test.ts server/__tests__/bookingStatus.routes.test.ts`
Expected: PASS.

- [ ] **Step 5: Type-check and commit**

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: no output.

```bash
git add server/routes/tripRoutes.ts server/__tests__/bookingLifecycle.routes.test.ts
git commit -m "feat(server): cancel, undo cancel, rebook and mark-booked endpoints

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 9: Element routes: planned stays, dismiss, restore, duplicate

**Files:**
- Modify: `server/services/stayService.ts`
- Modify: `server/routes/tripRoutes.ts` (hotel POST ~248, hotel PUT ~307, new routes after `DELETE /:tripId/elements/:elementId` ~427)
- Test: `server/__tests__/plannedElements.routes.test.ts` (create)

- [ ] **Step 1: Write the failing tests**

Create `server/__tests__/plannedElements.routes.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('planned elements routes', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  describe('planned stays', () => {
    it('creates a stay with a planned booking', async () => {
      const res = await t.stay({ status: 'planned', dueAtBookingCash: 300 });
      expect(res.status).toBe(201);
      expect(await t.stayBooking(res.body.id)).toMatchObject({ status: 'planned', dueAtBookingCash: 300 });
    });

    it('rejects payments on planned stays and unknown statuses', async () => {
      const paid = await t.stay({ status: 'planned', dueAtBookingCash: 300 }, { firstTransaction: { transactionDate: '2027-01-01' } });
      expect(paid.status).toBe(400);
      expect(paid.body.error).toBe('Planned bookings cannot record a payment');
      const bad = await t.stay({ status: 'cancelled' });
      expect(bad.status).toBe(400);
      expect(bad.body.error).toBe("Status must be 'planned' or 'booked'");
    });

    it('blocks booking edits on a cancelled stay but allows stay edits', async () => {
      const stay = await t.stay({ confirmationNumber: 'H1' });
      const booking = await t.stayBooking(stay.body.id);
      await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      const edit = await t.put(`/elements/${stay.body.id}`, { booking: { confirmationNumber: 'H2' } });
      expect(edit.status).toBe(400);
      expect(edit.body.error).toBe('A cancelled booking cannot be edited');
      expect((await t.put(`/elements/${stay.body.id}`, { name: 'Casa Azul' })).status).toBe(200);
      expect((await t.get('/bookings')).body).toHaveLength(1);
    });
  });

  describe('dismiss and restore', () => {
    it('dismisses planned stays and flights without bookings, and restores them', async () => {
      const stay = await t.stay({ status: 'planned' });
      const dismissed = await t.post(`/elements/${stay.body.id}/dismiss`);
      expect(dismissed.status).toBe(200);
      expect(dismissed.body.dismissedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const restored = await t.post(`/elements/${stay.body.id}/restore`);
      expect(restored.status).toBe(200);
      expect(restored.body.dismissedAt).toBeNull();
      const flight = await t.flight();
      expect((await t.post(`/elements/${flight}/dismiss`)).status).toBe(200);
    });

    it('409 when the element has a booked booking', async () => {
      const stay = await t.stay({ confirmationNumber: 'H1' });
      const res = await t.post(`/elements/${stay.body.id}/dismiss`);
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Cancel the booking before marking this as not booking');
    });

    it('404 for unknown elements', async () => {
      expect((await t.post('/elements/nope/dismiss')).status).toBe(404);
      expect((await t.post('/elements/nope/restore')).status).toBe(404);
    });
  });

  describe('duplicate', () => {
    it('copies the stay, rooms and price fields into a planned booking', async () => {
      const dad = await t.traveler('Dad');
      const stay = await t.post('/elements', {
        elementType: 'hotel', name: 'Casa', notes: 'Near beach',
        typeSpecificData: { checkInDate: '2027-01-01', checkOutDate: '2027-01-04', address: '1 Main', amenities: ['pool'] },
        booking: {
          confirmationNumber: 'H1', siteItineraryNumber: 'IT9', bookingSite: 'Expedia', dueAtBookingCash: 300, dueLaterCash: 40,
          refundability: 'free', cancelBy: '2026-12-30', coupons: [{ code: 'SAVE', savingsCash: 10 }],
        },
        firstTransaction: { transactionDate: '2026-12-01' },
      });
      await t.post(`/elements/${stay.body.id}/rooms`, { roomType: 'suite', beds: [{ type: 'king', count: 1 }], travelerIds: [dad] });

      const res = await t.post(`/elements/${stay.body.id}/duplicate`);
      expect(res.status).toBe(201);
      expect(res.body.id).not.toBe(stay.body.id);
      expect(res.body).toMatchObject({ name: 'Casa', notes: 'Near beach' });
      expect(res.body.hotelDetails).toMatchObject({ checkInDate: '2027-01-01', checkOutDate: '2027-01-04', address: '1 Main', amenities: ['pool'] });
      expect(res.body.rooms).toHaveLength(1);
      expect(res.body.rooms[0]).toMatchObject({ roomType: 'suite', travelerIds: [dad] });

      const copy = await t.stayBooking(res.body.id);
      expect(copy).toMatchObject({
        status: 'planned', bookingSite: 'Expedia', dueAtBookingCash: 300, dueLaterCash: 40, refundability: 'free', cancelBy: '2026-12-30',
        confirmationNumber: null, siteItineraryNumber: null, coupons: [], actualTotalCash: 0,
      });
    });

    it('400 for non-stays', async () => {
      const flight = await t.flight();
      const res = await t.post(`/elements/${flight}/duplicate`);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Only stays can be duplicated');
    });
  });
});
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run server/__tests__/plannedElements.routes.test.ts`
Expected: FAIL. The status is ignored and the new routes 404.

- [ ] **Step 3: Add `duplicateStay` to `server/services/stayService.ts`**

Replace the imports and `StayInput` with:

```ts
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { TripElement, TripElementRepository } from '../repositories/tripElementRepository';
import { Booking, BookingRepository, CreateBookingInput, UpdateBookingInput } from '../repositories/bookingRepository';
import { LodgingRoomRepository } from '../repositories/lodgingRoomRepository';
import { BookingService } from './bookingService';
import { FirstTransaction } from '../utils/firstTransaction';

export interface StayInput {
  name?: string;
  notes?: string | null;
  typeSpecificData?: Record<string, unknown>;
  booking?: UpdateBookingInput & { status?: 'planned' | 'booked' };
  firstTransaction?: FirstTransaction | null;
}

// Booking fields a duplicated stay keeps. Confirmation/itinerary numbers, coupons and payments are not copied.
const DUPLICATED_BOOKING_FIELDS = [
  'advertisedPriceCash', 'advertisedPricePoints', 'loyaltyProgram', 'notes', 'bookingSite', 'advertisedIncludesTaxes', 'payAt',
  'advertisedRateCash', 'advertisedRatePoints', 'dueAtBookingCash', 'dueAtBookingPoints', 'dueLaterCash', 'dueLaterNotes',
  'refundability', 'cancelBy', 'cancellationPolicy',
] as const;

function duplicatedBookingFields(booking: Booking | null): Partial<CreateBookingInput> {
  const out: Record<string, unknown> = {};
  if (booking) for (const key of DUPLICATED_BOOKING_FIELDS) out[key] = (booking as unknown as Record<string, unknown>)[key];
  return out as Partial<CreateBookingInput>;
}
```

Add a `rooms` field to the class, next to the others:

```ts
  private rooms = new LodgingRoomRepository();
```

and this method after `updateStay`:

```ts
  // Copies a stay as a new planned alternative with the same name, hotel details, rooms and prices.
  async duplicateStay(tripId: string, elementId: string): Promise<TripElement> {
    const source = await this.elements.getElementById(elementId);
    if (!source || source.elementType !== 'hotel') throw new Error('Stay not found');
    const h = (source as any).hotelDetails ?? {};
    const booking = source.bookingId ? await this.bookings.getBookingById(source.bookingId) : null;
    const db = await getDb();
    const id = await withTransaction(db, async () => {
      const element = await this.elements.createElement(tripId, {
        elementType: 'hotel', name: source.name, notes: source.notes ?? undefined,
        typeSpecificData: {
          address: h.address, phone: h.phone, website: h.website,
          checkInDate: h.checkInDate, checkInTime: h.checkInTime, checkOutDate: h.checkOutDate, checkOutTime: h.checkOutTime,
          destinationId: h.destinationId, amenities: h.amenities, otherAmenities: h.otherAmenities,
        },
      });
      for (const room of source.rooms ?? []) {
        await this.rooms.createRoom(element.id, {
          roomType: room.roomType, beds: room.beds, description: room.description,
          amenities: room.amenities, otherAmenities: room.otherAmenities, travelerIds: room.travelerIds,
        });
      }
      await this.bookings.createBooking(tripId, {
        ...duplicatedBookingFields(booking), elementIds: [element.id], travelerIds: [], status: 'planned',
      });
      return element.id;
    });
    return (await this.elements.getElementById(id))!;
  }
```

- [ ] **Step 4: Update the element routes in `server/routes/tripRoutes.ts`**

1. In the hotel branch of `POST /:tripId/elements`, after `if (bookingError) return ...;` add:

```ts
      const { status, error: statusError } = parseCreateStatus({ ...(req.body.booking ?? {}), firstTransaction: req.body.firstTransaction });
      if (statusError) return res.status(400).json({ error: statusError });
```

and change the `createStay` call's booking to:

```ts
        name, notes, typeSpecificData, booking: { ...pickBookingInput(req.body.booking ?? {}), status }, firstTransaction: first.value,
```

2. In the hotel branch of `PUT /:tripId/elements/:elementId`, inside `if (booking !== undefined) {`, before `validateBookingFields`, add:

```ts
        const current = element.bookingId ? await bookingRepository.getBookingById(element.bookingId) : null;
        if (current?.status === 'cancelled') return res.status(400).json({ error: CANCELLED_READ_ONLY });
```

3. After the `DELETE /:tripId/elements/:elementId` route, add:

```ts
const today = () => new Date().toISOString().slice(0, 10);

async function findTripElement(tripId: string, elementId: string) {
  const element = await tripElementRepository.getElementById(elementId);
  return element && element.tripId === tripId && !element.deletedAt ? element : null;
}

tripRouter.post('/:tripId/elements/:elementId/dismiss', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await findTripElement(req.trip!.id, req.params.elementId);
    if (!element) return res.status(404).json({ error: 'Element not found' });
    const bookings = await bookingRepository.getBookingsForTrip(req.trip!.id, element.id);
    if (bookings.some(b => b.status === 'booked')) {
      return res.status(409).json({ error: 'Cancel the booking before marking this as not booking' });
    }
    await tripElementRepository.setDismissedAt(element.id, today());
    res.json(await tripElementRepository.getElementById(element.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to dismiss element' });
  }
});

tripRouter.post('/:tripId/elements/:elementId/restore', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await findTripElement(req.trip!.id, req.params.elementId);
    if (!element) return res.status(404).json({ error: 'Element not found' });
    await tripElementRepository.setDismissedAt(element.id, null);
    res.json(await tripElementRepository.getElementById(element.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to restore element' });
  }
});

tripRouter.post('/:tripId/elements/:elementId/duplicate', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await findTripElement(req.trip!.id, req.params.elementId);
    if (!element) return res.status(404).json({ error: 'Element not found' });
    if (element.elementType !== 'hotel') return res.status(400).json({ error: 'Only stays can be duplicated' });
    res.status(201).json(await stayService.duplicateStay(req.trip!.id, element.id));
  } catch (error) {
    sendRoomError(res, error, 'Failed to duplicate stay');
  }
});
```

`CANCELLED_READ_ONLY` and `parseCreateStatus` are declared further down the file; route handlers only run after the module has loaded, so that's fine.

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run server/__tests__/plannedElements.routes.test.ts server/__tests__/lodging.routes.test.ts server/services/stayService.test.ts`
Expected: PASS.

- [ ] **Step 6: Run the whole server suite and type-check**

Run: `npx vitest --run server && npx tsc -p tsconfig.build.json --noEmit`
Expected: all server tests pass; no tsc output.

- [ ] **Step 7: Commit**

```bash
git add server/services/stayService.ts server/routes/tripRoutes.ts server/__tests__/plannedElements.routes.test.ts
git commit -m "feat(server): planned stays, dismiss/restore and duplicate stay

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 10: Server API docs

**Files:**
- Modify: `docs/ServerAPIUsage.md`

- [ ] **Step 1: Document the changes**

Open `docs/ServerAPIUsage.md` and find the bookings and booking transactions sections (`grep -n "bookings" docs/ServerAPIUsage.md`). Add or update entries so they say:

```markdown
- `POST /api/trips/:tripId/bookings` — also accepts `status` (`'planned' | 'booked'`, default `booked`; `firstTransaction` is rejected for `planned`) and `journeyPrices` (flights only): `[{ elementId, priceCash, pricePoints, travelerPrices?: [{ participantId, priceCash, pricePoints }] }]`. When `journeyPrices` is sent, the dues are recomputed from it (Σ journeys × travelers of override ?? default; `dueLaterCash` cleared; `payAt = 'booking'`).
- `PATCH /api/trips/:tripId/bookings/:id` — accepts `journeyPrices`; rejects `status` (use the actions below). Cancelled bookings accept only `notes`. Link/unlink element and add/remove traveler return 400 on cancelled bookings.
- Bookings are returned with `status` (`planned | booked | cancelled`), `replacesBookingId`, `cancelledAt`, `journeyPrices`, `refundedCash`, `refundedPoints`. `actualTotalCash` / `actualTotalPoints` are net (payments − refunds). `currentConfirmationNumber` was removed.
- `POST /api/trips/:tripId/bookings/:id/cancel` — `{ cancelledAt, refund?: { amountCash, amountPoints, transactionDate?, paymentMethodId?, notes? } }`. Booked bookings only; refund ≤ net paid. Returns the booking.
- `POST /api/trips/:tripId/bookings/:id/uncancel` — back to booked. 409 if rebooked, if the stay has another booking, or on a traveler conflict.
- `POST /api/trips/:tripId/bookings/:id/rebook` — `{ cancel: <as cancel>, booking: { …booking fields, travelerIds? (flights), journeyPrices?, firstTransaction? } }`. Cancels the booking and creates its replacement (same flights/stay, `replacesBookingId`) in one transaction. 201 with the new booking; 409 if already rebooked.
- `POST /api/trips/:tripId/bookings/:id/book` — planned → booked; body is booking fields plus optional `journeyPrices` and `firstTransaction` (dues from the body, else the booking's). Clears the element's `dismissedAt`.
- `POST /api/trips/:tripId/elements` (hotel) — `booking.status` may be `'planned'`.
- `PUT /api/trips/:tripId/elements/:id` (hotel) — `booking` is rejected when the stay's booking is cancelled.
- `POST /api/trips/:tripId/elements/:id/dismiss` / `restore` — set/clear `dismissedAt` ("Not booking this"). Dismiss is 409 when a linked booking is booked.
- `POST /api/trips/:tripId/elements/:id/duplicate` — stays only; copies hotel details, rooms and price fields into a new stay with a planned booking. 201.
- Transactions: `POST …/transactions` accepts `kind` (`'payment' | 'refund'`, default payment); refund amounts are sent and returned positive. `confirmationNumber` was removed from transactions.
```

- [ ] **Step 2: Commit**

```bash
git add docs/ServerAPIUsage.md
git commit -m "docs: booking status, lifecycle and planned element endpoints

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 11: Client types, API helpers and fixture cleanup

**Files:**
- Modify: `client/src/types/trip.ts`
- Modify: `client/src/api/tripApi.ts`
- Modify: `client/src/__tests__/tripApi.test.ts`
- Modify (fixtures only): client tests listed in Step 6

- [ ] **Step 1: Write the failing API tests**

Append to `client/src/__tests__/tripApi.test.ts`:

```ts
describe('tripApi booking lifecycle', () => {
  afterEach(() => vi.unstubAllGlobals());

  const lastCall = () => (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];

  it('posts cancel, rebook and book payloads', async () => {
    stubFetch(200, { id: 'b1' });
    await tripApi.cancelBooking('t1', 'b1', { cancelledAt: '2027-01-05', refund: { amountCash: 460 } });
    expect(lastCall()[0]).toBe('/api/trips/t1/bookings/b1/cancel');
    expect(lastCall()[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ cancelledAt: '2027-01-05', refund: { amountCash: 460 } }) });

    stubFetch(201, { id: 'b2' });
    await tripApi.rebookBooking('t1', 'b1', { cancel: { cancelledAt: '2027-01-05' }, booking: { confirmationNumber: 'N' } });
    expect(lastCall()[0]).toBe('/api/trips/t1/bookings/b1/rebook');

    stubFetch(200, { id: 'b1' });
    await tripApi.markBooked('t1', 'b1', { confirmationNumber: 'N' });
    expect(lastCall()[0]).toBe('/api/trips/t1/bookings/b1/book');
  });

  it('throws ApiConflictError when undo cancel conflicts', async () => {
    stubFetch(409, { error: 'This stay already has a booking' });
    await expect(tripApi.uncancelBooking('t1', 'b1')).rejects.toBeInstanceOf(ApiConflictError);
  });

  it('posts element dismiss, restore and duplicate', async () => {
    for (const [fn, path] of [
      [tripApi.dismissElement, 'dismiss'], [tripApi.restoreElement, 'restore'], [tripApi.duplicateElement, 'duplicate'],
    ] as const) {
      stubFetch(200, { id: 'e2' });
      await fn('t1', 'e1');
      expect(lastCall()[0]).toBe(`/api/trips/t1/elements/e1/${path}`);
      expect(lastCall()[1]).toMatchObject({ method: 'POST' });
    }
  });
});
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/tripApi.test.ts`
Expected: FAIL. `tripApi.cancelBooking is not a function`.

- [ ] **Step 3: Update `client/src/types/trip.ts`**

1. In `TripElement`, after `bookingId?: string | null;` add `dismissedAt?: string | null;`.
2. Replace the `Booking` interface and everything from `export interface CreateBookingPayload` through `export interface AddBookingTransactionPayload { … }` with:

```ts
export type BookingStatus = 'planned' | 'booked' | 'cancelled';

export interface TravelerPrice {
  participantId: string;
  priceCash: number | null;
  pricePoints: number | null;
}

// Per-person price for one journey (flight element) on a booking; `travelerPrices` are overrides.
export interface JourneyPrice {
  elementId: string;
  priceCash: number | null;
  pricePoints: number | null;
  travelerPrices: TravelerPrice[];
}

export interface Booking extends BookingMoneyFields {
  id: string;
  tripId: string;
  confirmationNumber: string | null;
  advertisedPriceCash: number | null;
  advertisedPricePoints: number | null;
  loyaltyProgram: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  elementIds: string[];
  travelerIds: string[];
  /** Net of refunds. */
  actualTotalCash: number;
  actualTotalPoints: number;
  coupons?: BookingCoupon[];
  /** Missing means 'booked' (older fixtures). */
  status?: BookingStatus;
  replacesBookingId?: string | null;
  cancelledAt?: string | null;
  journeyPrices?: JourneyPrice[];
  refundedCash?: number;
  refundedPoints?: number;
}

export interface JourneyPricePayload {
  elementId: string;
  priceCash: number | null;
  pricePoints: number | null;
  travelerPrices?: TravelerPrice[];
}

export interface CreateBookingPayload extends BookingMoneyFields {
  confirmationNumber?: string | null;
  advertisedPriceCash?: number | null;
  advertisedPricePoints?: number | null;
  loyaltyProgram?: string | null;
  notes?: string | null;
  elementIds: string[];
  travelerIds: string[];
  coupons?: Omit<BookingCoupon, 'id'>[];
  firstTransaction?: FirstTransactionPayload;
  status?: 'planned' | 'booked';
  journeyPrices?: JourneyPricePayload[];
}

export type StayBookingPayload = Omit<CreateBookingPayload, 'elementIds' | 'travelerIds' | 'firstTransaction' | 'journeyPrices'>;

export type TransactionKind = 'payment' | 'refund';

export interface BookingTransaction {
  id: string;
  bookingId: string;
  /** Missing means 'payment'. Refund amounts are positive. */
  kind?: TransactionKind;
  amountCash: number;
  amountPoints: number;
  transactionDate: string;
  notes: string | null;
  paymentMethodId?: string | null;
  paymentMethodNickname?: string | null;
  createdAt: string;
}

export interface AddBookingTransactionPayload {
  kind?: TransactionKind;
  amountCash?: number;
  amountPoints?: number;
  transactionDate?: string;
  notes?: string | null;
  paymentMethodId?: string | null;
}

export interface RefundPayload {
  amountCash?: number;
  amountPoints?: number;
  transactionDate?: string;
  paymentMethodId?: string | null;
  notes?: string | null;
}

export interface CancelPayload {
  cancelledAt: string;
  refund?: RefundPayload | null;
}

// Fields for a replacement or newly-booked booking. Flights/stay are kept from the old booking.
export type LifecycleBookingPayload = Partial<Omit<CreateBookingPayload, 'elementIds' | 'status'>>;

export interface RebookPayload {
  cancel: CancelPayload;
  booking: LifecycleBookingPayload;
}

export type MarkBookedPayload = Omit<LifecycleBookingPayload, 'travelerIds'>;
```

- [ ] **Step 4: Add API helpers in `client/src/api/tripApi.ts`**

1. Add `CancelPayload, RebookPayload, MarkBookedPayload` to the `../types/trip` import.
2. Below `handleResponse`, add:

```ts
async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body ?? {}),
  });
  return handleResponse(response);
}
```

3. After `deleteElement`, add:

```ts
  // "Not booking this" / undo; duplicate copies a stay as a new planned alternative.
  dismissElement: (tripId: string, elementId: string): Promise<TripElement> =>
    postJson(`${API_BASE}/${tripId}/elements/${elementId}/dismiss`),
  restoreElement: (tripId: string, elementId: string): Promise<TripElement> =>
    postJson(`${API_BASE}/${tripId}/elements/${elementId}/restore`),
  duplicateElement: (tripId: string, elementId: string): Promise<TripElement> =>
    postJson(`${API_BASE}/${tripId}/elements/${elementId}/duplicate`),
```

4. After `deleteBooking`, add:

```ts
  cancelBooking: (tripId: string, bookingId: string, payload: CancelPayload): Promise<Booking> =>
    postJson(`${API_BASE}/${tripId}/bookings/${bookingId}/cancel`, payload),
  uncancelBooking: (tripId: string, bookingId: string): Promise<Booking> =>
    postJson(`${API_BASE}/${tripId}/bookings/${bookingId}/uncancel`),
  // Returns the new booking.
  rebookBooking: (tripId: string, bookingId: string, payload: RebookPayload): Promise<Booking> =>
    postJson(`${API_BASE}/${tripId}/bookings/${bookingId}/rebook`, payload),
  markBooked: (tripId: string, bookingId: string, payload: MarkBookedPayload): Promise<Booking> =>
    postJson(`${API_BASE}/${tripId}/bookings/${bookingId}/book`, payload),
```

- [ ] **Step 5: Run the API tests**

Run: `npx vitest --run client/src/__tests__/tripApi.test.ts`
Expected: PASS.

- [ ] **Step 6: Remove dropped fields from test fixtures**

These only remove fixture keys that no longer exist on the types (behavioural assertions are fixed in the tasks that change each component):

```bash
cd client/src/__tests__
perl -0pi -e "s/\s*currentConfirmationNumber: (?:null|conf|'[^']*'),//g" \
  BookingCard.test.tsx bookingCoverage.test.ts bookingSummary.test.ts flightRows.test.ts LodgingDetailsTab.test.tsx \
  lodgingDrafts.test.ts LodgingPaymentsTab.test.tsx lodgingRows.test.ts lodging.test.ts TripDetailPage.test.tsx
perl -pi -e "s/ confirmationNumber: null,// if /transactionDate/" BookingCard.test.tsx BookingTransactionList.test.tsx TransactionFormModal.test.tsx
cd ../../..
grep -n "currentConfirmationNumber" -r client/src
```

Expected: the final grep prints only matches outside `__tests__` (components/utils are fixed in Step 7), plus `lodgingRows.test.ts` line ~59 which used `{ currentConfirmationNumber: 'H-1' }` as an override; that line is now `booking('h1', {})`-like. Edit it to:

```ts
    expect(buildLodgingRows([stay('h1')], [booking('h1', { confirmationNumber: 'H-1' })], [], now)[0].confirmation).toBe('H-1');
```

and in `lodgingRows.test.ts` ~36, the perl removed `currentConfirmationNumber: 'H-88213',` from the override; add `confirmationNumber: 'H-88213',` in its place so the existing expectation (`'7231004 / H-88213'`) still describes the data.

In `flightRows.test.ts` ~line 110 the round-trip booking had `currentConfirmationNumber: 'XYZ789'` next to `confirmationNumber: 'ABC123'`; with only `confirmationNumber` left, change the two expectations in that test to `expect(rows[0].confirmation).toBe('ABC123, QRS456');` and `expect(rows[1].confirmation).toBe('ABC123');`.

Also open `TransactionFormModal.test.tsx` around line 23 (the fixture whose `confirmationNumber: null,` is on a line without `transactionDate`) and delete `confirmationNumber: null, ` from it.

- [ ] **Step 7: Read `confirmationNumber` instead of `currentConfirmationNumber`**

The booking's own `confirmationNumber` is now always the current one (the migration folded transaction confirmation numbers into it), so the "orig" hints go away too:

1. `client/src/utils/bookingCoverage.ts` `bookingLabel`: `return booking.confirmationNumber || 'no confirmation #';`
2. `client/src/utils/flightRows.ts` (~line 83): `.map(b => b.currentConfirmationNumber ?? b.confirmationNumber)` becomes `.map(b => b.confirmationNumber)`.
3. `client/src/utils/lodgingRows.ts` (~line 56): `b.currentConfirmationNumber` becomes `b.confirmationNumber`.
4. `client/src/components/BookingBlock.tsx`: `const conf = booking.currentConfirmationNumber;` becomes `const conf = booking.confirmationNumber;`, and delete the block that renders `` `orig ${booking.confirmationNumber}` `` (the `{booking.confirmationNumber && booking.confirmationNumber !== conf && (…)}` expression, 3 lines).
5. `client/src/components/LodgingDetailsTab.tsx` `bookingLine`: replace the function with

```ts
function bookingLine(b: Booking): string {
  return [
    [b.bookingSite, b.siteItineraryNumber].filter(Boolean).join(' '),
    b.confirmationNumber ? `Hotel ${b.confirmationNumber}` : '',
  ].filter(Boolean).join(' · ');
}
```

6. `client/src/__tests__/LodgingDetailsTab.test.tsx` ~line 79: the fixture's `confirmationNumber` is `'H-80000'` (its `currentConfirmationNumber` was removed in Step 6), so the expectation becomes

```ts
    expect(screen.getByText('Expedia 7231004 · Hotel H-80000')).toBeTruthy();
```

Then confirm nothing still reads the old field:

Run: `grep -rn "currentConfirmationNumber" client/src`
Expected: no output.

- [ ] **Step 8: Run the affected client tests**

Run: `npx vitest --run client/src/__tests__/tripApi.test.ts client/src/__tests__/BookingCard.test.tsx client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/lodgingRows.test.ts client/src/__tests__/flightRows.test.ts client/src/__tests__/bookingCoverage.test.ts client/src/__tests__/BookingTransactionList.test.tsx client/src/__tests__/TransactionFormModal.test.tsx`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add client/src/types/trip.ts client/src/api/tripApi.ts client/src/utils client/src/components client/src/__tests__
git commit -m "feat(client): booking status types and lifecycle API helpers

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

(Client type-check still reports `confirmationNumber` on `BookingTransaction` in `TransactionFormModal` and `BookingTransactionList` until Task 15. That's expected; don't compare against the baseline yet.)

---

## Task 12: Element status and booking chain helpers

**Files:**
- Create: `client/src/utils/elementStatus.ts`, `client/src/utils/bookingChain.ts`
- Test: `client/src/__tests__/elementStatus.test.ts`, `client/src/__tests__/bookingChain.test.ts`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

Create `client/src/__tests__/elementStatus.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { Booking, TripElement } from '../types/trip';
import { ELEMENT_STATUS_LABEL, bookingStatus, elementStatus, isArchived } from '../utils/elementStatus';

const el = (over: Partial<TripElement> = {}): TripElement => ({
  id: 'e1', tripId: 't', elementType: 'hotel', name: 'Casa', sortPosition: 0, createdAt: '', updatedAt: '', ...over,
});
const b = (status: Booking['status'], id = status ?? 'x'): Booking => ({
  id, tripId: 't', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['e1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, status,
});

describe('elementStatus', () => {
  it('treats a missing booking status as booked', () => {
    expect(bookingStatus(b(undefined))).toBe('booked');
  });

  it('dismissed wins, then booked, then planned, then cancelled', () => {
    expect(elementStatus(el({ dismissedAt: '2027-01-01' }), [b('booked')])).toBe('dismissed');
    expect(elementStatus(el(), [b('cancelled'), b('booked')])).toBe('booked');
    expect(elementStatus(el(), [b('planned')])).toBe('planned');
    expect(elementStatus(el(), [b('cancelled')])).toBe('cancelled');
  });

  it('elements without bookings are planned; other elements\' bookings are ignored', () => {
    expect(elementStatus(el(), [])).toBe('planned');
    expect(elementStatus(el(), [{ ...b('booked'), elementIds: ['other'] }])).toBe('planned');
  });

  it('flights are booked when any booking is booked', () => {
    expect(elementStatus(el({ elementType: 'flight' }), [b('cancelled', 'c'), b('booked', 'k')])).toBe('booked');
  });

  it('archives dismissed and cancelled elements', () => {
    expect(isArchived('dismissed')).toBe(true);
    expect(isArchived('cancelled')).toBe(true);
    expect(isArchived('planned')).toBe(false);
    expect(isArchived('booked')).toBe(false);
    expect(ELEMENT_STATUS_LABEL.dismissed).toBe('Not booking');
  });
});
```

Create `client/src/__tests__/bookingChain.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { Booking } from '../types/trip';
import { bookingTotal, chainFor, chainHeads, chainSavings, isReplaced } from '../utils/bookingChain';

const b = (id: string, over: Partial<Booking> = {}): Booking => ({
  id, tripId: 't', confirmationNumber: id.toUpperCase(), advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['e1'], travelerIds: ['p1'], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', replacesBookingId: null, ...over,
});

const a = b('a', { status: 'cancelled', dueAtBookingCash: 480, actualTotalCash: 20 });
const m = b('m', { status: 'cancelled', replacesBookingId: 'a', dueAtBookingCash: 450, actualTotalCash: 0 });
const z = b('z', { replacesBookingId: 'm', dueAtBookingCash: 420, actualTotalCash: 420 });
const other = b('o', { elementIds: ['e2'] });
const all = [z, other, a, m];

describe('bookingChain', () => {
  it('walks back to the original', () => {
    expect(chainFor(z, all).map(x => x.id)).toEqual(['a', 'm', 'z']);
    expect(chainFor(a, all).map(x => x.id)).toEqual(['a']);
  });

  it('stops on a missing or cyclic link', () => {
    expect(chainFor(b('q', { replacesBookingId: 'gone' }), all).map(x => x.id)).toEqual(['q']);
    const x = b('x', { replacesBookingId: 'y' });
    const y = b('y', { replacesBookingId: 'x' });
    expect(chainFor(x, [x, y]).map(v => v.id)).toEqual(['y', 'x']);
  });

  it('finds replaced bookings and chain heads', () => {
    expect(isReplaced(a, all)).toBe(true);
    expect(isReplaced(z, all)).toBe(false);
    expect(chainHeads(all).map(x => x.id)).toEqual(['z', 'o']);
  });

  it('totals from dues', () => {
    expect(bookingTotal(b('t', { dueAtBookingCash: 400, dueLaterCash: 20, dueAtBookingPoints: 1000 }))).toEqual({ cash: 420, points: 1000 });
    expect(bookingTotal(b('t'))).toEqual({ cash: 0, points: 0 });
  });

  it('savings = drop − fees kept by cancelled bookings', () => {
    expect(chainSavings([a, m, z])).toEqual({
      rebooks: 2, dropCash: 60, dropPoints: 0, feesCash: 20, feesPoints: 0, savedCash: 40, savedPoints: 0,
      label: 'Rebooked 2× · Saved $40.00 (fees $20.00)',
    });
  });

  it('labels higher costs and no change', () => {
    const up = b('u', { replacesBookingId: 'a', dueAtBookingCash: 480, dueAtBookingPoints: 1000 });
    expect(chainSavings([b('a', { status: 'cancelled', dueAtBookingCash: 480 }), up]).label).toBe('Rebooked 1× · Cost 1,000 pts more');
    const same = b('s', { replacesBookingId: 'a', dueAtBookingCash: 480 });
    expect(chainSavings([b('a', { status: 'cancelled', dueAtBookingCash: 480 }), same]).label).toBe('Rebooked 1× · No change');
  });

  it('is null for a single booking', () => {
    expect(chainSavings([z])).toBeNull();
  });
});
```

- [ ] **Step 2: Add both files to `vitest.config.ts`**

After the `'client/src/__tests__/FirstPaymentFields.test.tsx', …` line add:

```ts
      'client/src/__tests__/elementStatus.test.ts', // Planned/booked/cancelled/dismissed element status
      'client/src/__tests__/bookingChain.test.ts', // Rebook chain and savings
```

- [ ] **Step 3: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/elementStatus.test.ts client/src/__tests__/bookingChain.test.ts`
Expected: FAIL. The modules cannot be resolved.

- [ ] **Step 4: Implement**

Create `client/src/utils/elementStatus.ts`:

```ts
import { Booking, BookingStatus, TripElement } from '../types/trip';

export type ElementStatus = 'planned' | 'booked' | 'cancelled' | 'dismissed';

export const ELEMENT_STATUS_LABEL: Record<ElementStatus, string> = {
  planned: 'Planned',
  booked: 'Booked',
  cancelled: 'Cancelled',
  dismissed: 'Not booking',
};

export const ELEMENT_STATUS_COLOR: Record<ElementStatus, string> = {
  planned: 'yellow',
  booked: 'green',
  cancelled: 'gray',
  dismissed: 'gray',
};

export function bookingStatus(booking: Booking): BookingStatus {
  return booking.status ?? 'booked';
}

// Dismissed elements are "Not booking"; otherwise the best status among the element's bookings.
// Elements with no bookings are planned (e.g. a flight added before booking it).
export function elementStatus(element: TripElement, bookings: Booking[]): ElementStatus {
  if (element.dismissedAt) return 'dismissed';
  const statuses = bookings.filter(b => b.elementIds.includes(element.id)).map(bookingStatus);
  if (statuses.includes('booked')) return 'booked';
  if (statuses.includes('planned') || statuses.length === 0) return 'planned';
  return 'cancelled';
}

export function isArchived(status: ElementStatus): boolean {
  return status === 'dismissed' || status === 'cancelled';
}
```

Create `client/src/utils/bookingChain.ts`:

```ts
import { Booking } from '../types/trip';
import { formatPrice } from './flightRows';
import { bookingStatus } from './elementStatus';

const round2 = (n: number) => Math.round(n * 100) / 100;

// [original, …, booking] following replacesBookingId back. Stops on a missing or repeated link.
export function chainFor(booking: Booking, bookings: Booking[]): Booking[] {
  const chain = [booking];
  const seen = new Set([booking.id]);
  let current = booking;
  while (current.replacesBookingId) {
    const previous = bookings.find(b => b.id === current.replacesBookingId);
    if (!previous || seen.has(previous.id)) break;
    chain.unshift(previous);
    seen.add(previous.id);
    current = previous;
  }
  return chain;
}

export function isReplaced(booking: Booking, bookings: Booking[]): boolean {
  return bookings.some(b => b.replacesBookingId === booking.id);
}

// Bookings that nothing replaced (the current booking of each chain), in input order.
export function chainHeads(bookings: Booking[]): Booking[] {
  return bookings.filter(b => !isReplaced(b, bookings));
}

export function bookingTotal(b: Booking): { cash: number; points: number } {
  return { cash: round2((b.dueAtBookingCash ?? 0) + (b.dueLaterCash ?? 0)), points: b.dueAtBookingPoints ?? 0 };
}

export interface ChainSavings {
  rebooks: number;
  dropCash: number;
  dropPoints: number;
  feesCash: number;
  feesPoints: number;
  savedCash: number;
  savedPoints: number;
  label: string;
}

// drop = original total − current total; fees = what cancelled bookings kept (net paid); saved = drop − fees.
export function chainSavings(chain: Booking[]): ChainSavings | null {
  if (chain.length < 2) return null;
  const first = bookingTotal(chain[0]);
  const last = bookingTotal(chain[chain.length - 1]);
  const dropCash = round2(first.cash - last.cash);
  const dropPoints = first.points - last.points;
  let feesCash = 0;
  let feesPoints = 0;
  for (const b of chain) {
    if (bookingStatus(b) !== 'cancelled') continue;
    feesCash += b.actualTotalCash;
    feesPoints += b.actualTotalPoints;
  }
  feesCash = round2(feesCash);
  const savedCash = round2(dropCash - feesCash);
  const savedPoints = dropPoints - feesPoints;

  const saved = formatPrice(Math.max(0, savedCash), Math.max(0, savedPoints));
  const more = formatPrice(Math.max(0, -savedCash), Math.max(0, -savedPoints));
  const fees = formatPrice(feesCash, feesPoints);
  const parts = [`Rebooked ${chain.length - 1}×`];
  if (saved) parts.push(`Saved ${saved}${fees ? ` (fees ${fees})` : ''}`);
  if (more) parts.push(`Cost ${more} more`);
  if (!saved && !more) parts.push('No change');
  return { rebooks: chain.length - 1, dropCash, dropPoints, feesCash, feesPoints, savedCash, savedPoints, label: parts.join(' · ') };
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/elementStatus.test.ts client/src/__tests__/bookingChain.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src/utils/elementStatus.ts client/src/utils/bookingChain.ts client/src/__tests__/elementStatus.test.ts client/src/__tests__/bookingChain.test.ts vitest.config.ts
git commit -m "feat(client): element status and rebook chain helpers

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 13: Journey price grid model (client)

**Files:**
- Create: `client/src/utils/journeyPrices.ts`
- Modify: `client/src/utils/priceEntry.ts` (add `firstTransactionForDues`)
- Test: `client/src/__tests__/journeyPrices.test.ts` (create), `client/src/__tests__/priceEntry.test.ts`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

Create `client/src/__tests__/journeyPrices.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { Booking } from '../types/trip';
import {
  JourneyGridValue, gridDues, gridFromBooking, gridPayload, gridTotals, journeyPriceLabel, setJourneyDefault, syncGrid, validateGrid,
} from '../utils/journeyPrices';

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['out', 'back'], travelerIds: ['dad', 'mom'], actualTotalCash: 0, actualTotalPoints: 0,
  journeyPrices: [
    { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'mom', priceCash: 5.6, pricePoints: 0 }] },
    { elementId: 'back', priceCash: 5.6, pricePoints: 10500, travelerPrices: [] },
  ],
  ...over,
});

describe('gridFromBooking', () => {
  it('fills defaults and overrides; turns on per-traveler when any override exists', () => {
    const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    expect(grid.perTraveler).toBe(true);
    expect(grid.journeys[0]).toEqual({
      elementId: 'out', price: { cash: '5.6', points: '12000' },
      travelers: { dad: { cash: '5.6', points: '12000' }, mom: { cash: '5.6', points: '0' } },
    });
    expect(grid.journeys[1].travelers.mom).toEqual({ cash: '5.6', points: '10500' });
  });

  it('starts empty without a booking', () => {
    expect(gridFromBooking(null, ['out'], ['dad'])).toEqual({
      perTraveler: false, journeys: [{ elementId: 'out', price: { cash: '', points: '' }, travelers: { dad: { cash: '', points: '' } } }],
    });
  });
});

describe('syncGrid', () => {
  it('adds and removes journeys and travelers, keeping entered values', () => {
    const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    const next = syncGrid(grid, ['out', 'new'], ['mom', 'kid']);
    expect(next.journeys.map(j => j.elementId)).toEqual(['out', 'new']);
    expect(next.journeys[0].travelers).toEqual({ mom: { cash: '5.6', points: '0' }, kid: { cash: '5.6', points: '12000' } });
    expect(next.journeys[1].price).toEqual({ cash: '', points: '' });
  });
});

describe('setJourneyDefault', () => {
  it('moves travelers that matched the old default along with it', () => {
    const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    const next = setJourneyDefault(grid, 'out', { cash: '5.6', points: '9000' });
    expect(next.journeys[0].travelers).toEqual({ dad: { cash: '5.6', points: '9000' }, mom: { cash: '5.6', points: '0' } });
  });
});

describe('totals, dues and payload', () => {
  const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);

  it('sums override ?? default per traveler', () => {
    expect(gridTotals(grid, ['dad', 'mom'])).toEqual({ cash: 22.4, points: 33000, label: '33,000 pts + $22.40' });
    expect(gridDues(grid, ['dad', 'mom'])).toEqual({ dueAtBookingCash: 22.4, dueAtBookingPoints: 33000 });
  });

  it('ignores overrides when per-traveler is off', () => {
    const off: JourneyGridValue = { ...grid, perTraveler: false };
    expect(gridTotals(off, ['dad', 'mom']).points).toBe(45000);
    expect(gridPayload(off)).toEqual([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000 },
      { elementId: 'back', priceCash: 5.6, pricePoints: 10500 },
    ]);
  });

  it('sends only overrides that differ from the default', () => {
    expect(gridPayload(grid)).toEqual([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'mom', priceCash: 5.6, pricePoints: 0 }] },
      { elementId: 'back', priceCash: 5.6, pricePoints: 10500 },
    ]);
  });

  it('dues are null when nothing is entered', () => {
    expect(gridDues(gridFromBooking(null, ['out'], ['dad']), ['dad'])).toEqual({ dueAtBookingCash: null, dueAtBookingPoints: null });
  });

  it('validates amounts', () => {
    expect(validateGrid(grid)).toBeNull();
    const bad = setJourneyDefault(grid, 'back', { cash: '-1', points: '' });
    expect(validateGrid(bad)).toBe('Amounts must be 0 or more');
    const badPoints = setJourneyDefault(grid, 'back', { cash: '', points: '1.5' });
    expect(validateGrid(badPoints)).toBe('Points must be a whole number, 0 or more');
  });
});

describe('journeyPriceLabel', () => {
  it('shows the per-person default and flags overrides', () => {
    expect(journeyPriceLabel(booking().journeyPrices![0])).toBe('12,000 pts + $5.60 (varies)');
    expect(journeyPriceLabel(booking().journeyPrices![1])).toBe('10,500 pts + $5.60');
  });
});
```

Append to `client/src/__tests__/priceEntry.test.ts` (and add `firstTransactionForDues` to its import list):

```ts
describe('firstTransactionForDues', () => {
  it('returns a payload only when enabled and something is due', () => {
    const first = { enabled: true, transactionDate: '2027-01-05', paymentMethodId: 'pm1' };
    expect(firstTransactionForDues(first, { dueAtBookingCash: 10, dueAtBookingPoints: null }))
      .toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1' });
    expect(firstTransactionForDues(first, { dueAtBookingCash: null, dueAtBookingPoints: 0 })).toBeUndefined();
    expect(firstTransactionForDues({ ...first, enabled: false }, { dueAtBookingCash: 10, dueAtBookingPoints: null })).toBeUndefined();
  });
});
```

- [ ] **Step 2: Register the new test file in `vitest.config.ts`**

```ts
      'client/src/__tests__/journeyPrices.test.ts', // Per-person journey price grid model
```

- [ ] **Step 3: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/journeyPrices.test.ts client/src/__tests__/priceEntry.test.ts`
Expected: FAIL. The module and `firstTransactionForDues` are missing.

- [ ] **Step 4: Implement**

Create `client/src/utils/journeyPrices.ts`:

```ts
import { Booking, JourneyPrice, JourneyPricePayload } from '../types/trip';
import { formatPrice } from './flightRows';

export interface PriceDraft { cash: string; points: string }

export interface JourneyRow {
  elementId: string;
  price: PriceDraft;
  /** Per-traveler values; only used when `perTraveler` is on. */
  travelers: Record<string, PriceDraft>;
}

export interface JourneyGridValue {
  journeys: JourneyRow[];
  perTraveler: boolean;
}

const EMPTY: PriceDraft = { cash: '', points: '' };
const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const round2 = (n: number) => Math.round(n * 100) / 100;
const same = (a: PriceDraft, b: PriceDraft) => a.cash === b.cash && a.points === b.points;

function parse(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function gridFromBooking(booking: Booking | null | undefined, elementIds: string[], travelerIds: string[]): JourneyGridValue {
  const prices = booking?.journeyPrices ?? [];
  const journeys = elementIds.map(elementId => {
    const p = prices.find(j => j.elementId === elementId);
    const price = p ? { cash: str(p.priceCash), points: str(p.pricePoints) } : { ...EMPTY };
    const travelers: Record<string, PriceDraft> = {};
    for (const t of travelerIds) {
      const o = p?.travelerPrices.find(x => x.participantId === t);
      travelers[t] = o ? { cash: str(o.priceCash), points: str(o.pricePoints) } : { ...price };
    }
    return { elementId, price, travelers };
  });
  return { journeys, perTraveler: prices.some(j => j.travelerPrices.length > 0) };
}

// Re-shapes the grid after flights/travelers are ticked or unticked; keeps what was typed.
export function syncGrid(value: JourneyGridValue, elementIds: string[], travelerIds: string[]): JourneyGridValue {
  const journeys = elementIds.map(elementId => {
    const row = value.journeys.find(j => j.elementId === elementId) ?? { elementId, price: { ...EMPTY }, travelers: {} };
    const travelers: Record<string, PriceDraft> = {};
    for (const t of travelerIds) travelers[t] = row.travelers[t] ?? { ...row.price };
    return { ...row, travelers };
  });
  return { ...value, journeys };
}

// Sets a journey's default; travelers that still matched the old default follow it.
export function setJourneyDefault(value: JourneyGridValue, elementId: string, price: PriceDraft): JourneyGridValue {
  return {
    ...value,
    journeys: value.journeys.map(j => {
      if (j.elementId !== elementId) return j;
      const travelers: Record<string, PriceDraft> = {};
      for (const [t, p] of Object.entries(j.travelers)) travelers[t] = same(p, j.price) ? { ...price } : p;
      return { ...j, price, travelers };
    }),
  };
}

export function setTravelerPrice(value: JourneyGridValue, elementId: string, travelerId: string, price: PriceDraft): JourneyGridValue {
  return {
    ...value,
    journeys: value.journeys.map(j => (j.elementId === elementId ? { ...j, travelers: { ...j.travelers, [travelerId]: price } } : j)),
  };
}

function effective(value: JourneyGridValue, row: JourneyRow, travelerId: string): PriceDraft {
  return value.perTraveler && row.travelers[travelerId] ? row.travelers[travelerId] : row.price;
}

export function validateGrid(value: JourneyGridValue): string | null {
  const drafts = value.journeys.flatMap(j => [j.price, ...(value.perTraveler ? Object.values(j.travelers) : [])]);
  for (const d of drafts) {
    if (d.cash.trim()) {
      const n = Number(d.cash);
      if (!Number.isFinite(n) || n < 0) return 'Amounts must be 0 or more';
    }
  }
  for (const d of drafts) {
    if (d.points.trim()) {
      const n = Number(d.points);
      if (!Number.isInteger(n) || n < 0) return 'Points must be a whole number, 0 or more';
    }
  }
  return null;
}

// Mirrors the server: Σ journeys × travelers; each of cash/points is null when nothing was entered.
export function gridDues(value: JourneyGridValue, travelerIds: string[]): { dueAtBookingCash: number | null; dueAtBookingPoints: number | null } {
  let cash = 0;
  let points = 0;
  let anyCash = false;
  let anyPoints = false;
  for (const row of value.journeys) {
    for (const t of travelerIds) {
      const d = effective(value, row, t);
      const c = parse(d.cash);
      const p = parse(d.points);
      if (c != null) { cash += c; anyCash = true; }
      if (p != null) { points += p; anyPoints = true; }
    }
  }
  return { dueAtBookingCash: anyCash ? round2(cash) : null, dueAtBookingPoints: anyPoints ? points : null };
}

export function gridTotals(value: JourneyGridValue, travelerIds: string[]): { cash: number; points: number; label: string } {
  const dues = gridDues(value, travelerIds);
  const cash = dues.dueAtBookingCash ?? 0;
  const points = dues.dueAtBookingPoints ?? 0;
  return { cash, points, label: formatPrice(cash, points) };
}

export function gridPayload(value: JourneyGridValue): JourneyPricePayload[] {
  return value.journeys.map(row => {
    const payload: JourneyPricePayload = { elementId: row.elementId, priceCash: parse(row.price.cash), pricePoints: parse(row.price.points) };
    if (!value.perTraveler) return payload;
    const travelerPrices = Object.entries(row.travelers)
      .filter(([, d]) => !same(d, row.price))
      .map(([participantId, d]) => ({ participantId, priceCash: parse(d.cash), pricePoints: parse(d.points) }));
    return travelerPrices.length ? { ...payload, travelerPrices } : payload;
  });
}

// "12,000 pts + $5.60 (varies)"; '' when no default price is set.
export function journeyPriceLabel(j: JourneyPrice): string {
  const base = formatPrice(j.priceCash, j.pricePoints);
  if (!base) return '';
  return j.travelerPrices.length ? `${base} (varies)` : base;
}
```

In `client/src/utils/priceEntry.ts`, append:

```ts
// Same as firstTransactionPayload, for dues computed elsewhere (e.g. the flight price grid).
export function firstTransactionForDues(
  first: FirstPaymentDraft,
  dues: { dueAtBookingCash: number | null; dueAtBookingPoints: number | null },
): FirstTransactionPayload | undefined {
  if (!first.enabled || !((dues.dueAtBookingCash ?? 0) > 0 || (dues.dueAtBookingPoints ?? 0) > 0)) return undefined;
  return { transactionDate: first.transactionDate || todayLocal(), paymentMethodId: first.paymentMethodId };
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/journeyPrices.test.ts client/src/__tests__/priceEntry.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src/utils/journeyPrices.ts client/src/utils/priceEntry.ts client/src/__tests__/journeyPrices.test.ts client/src/__tests__/priceEntry.test.ts vitest.config.ts
git commit -m "feat(client): journey price grid model

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 14: Cancel draft model

**Files:**
- Create: `client/src/utils/cancelDraft.ts`
- Test: `client/src/__tests__/cancelDraft.test.ts`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

Create `client/src/__tests__/cancelDraft.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { Booking } from '../types/trip';
import { cancelDraftFor, cancelPayload, feeLine, validateCancelDraft } from '../utils/cancelDraft';

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't', confirmationNumber: 'ABC', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['e'], travelerIds: [], actualTotalCash: 480, actualTotalPoints: 15000, ...over,
});
const now = new Date(2027, 0, 5);

describe('cancelDraftFor', () => {
  it('pre-fills the refund with net paid and today', () => {
    expect(cancelDraftFor(booking(), now)).toEqual({
      cancelledAt: '2027-01-05', noRefund: false, refundCash: '480', refundPoints: '15000', refundDate: '', paymentMethodId: null, notes: '',
    });
  });

  it('defaults to no refund when nothing was paid', () => {
    expect(cancelDraftFor(booking({ actualTotalCash: 0, actualTotalPoints: 0 }), now)).toMatchObject({ noRefund: true, refundCash: '', refundPoints: '' });
  });
});

describe('validateCancelDraft', () => {
  const draft = cancelDraftFor(booking(), now);
  it('accepts the default', () => expect(validateCancelDraft(draft, booking())).toBeNull());
  it('needs a date', () => expect(validateCancelDraft({ ...draft, cancelledAt: '' }, booking())).toBe('Cancellation date is required'));
  it('rejects negative, fractional points and over-refunds', () => {
    expect(validateCancelDraft({ ...draft, refundCash: '-1' }, booking())).toBe('Refund amounts must be 0 or more');
    expect(validateCancelDraft({ ...draft, refundPoints: '1.5' }, booking())).toBe('Refund points must be a whole number');
    expect(validateCancelDraft({ ...draft, refundCash: '480.01' }, booking())).toBe('Refund is more than was paid');
    expect(validateCancelDraft({ ...draft, refundCash: '', refundPoints: '' }, booking())).toBe('Enter a refund amount or tick "No refund yet"');
  });
  it('skips refund checks when there is no refund', () => {
    expect(validateCancelDraft({ ...draft, noRefund: true, refundCash: '-5' }, booking())).toBeNull();
  });
});

describe('cancelPayload', () => {
  it('builds the refund, defaulting its date to the cancellation date', () => {
    const draft = { ...cancelDraftFor(booking(), now), refundCash: '460', refundPoints: '15000', paymentMethodId: 'pm1', notes: ' Fee $20 ' };
    expect(cancelPayload(draft)).toEqual({
      cancelledAt: '2027-01-05',
      refund: { amountCash: 460, amountPoints: 15000, transactionDate: '2027-01-05', paymentMethodId: 'pm1', notes: 'Fee $20' },
    });
  });
  it('omits the refund when ticked off', () => {
    expect(cancelPayload({ ...cancelDraftFor(booking(), now), noRefund: true })).toEqual({ cancelledAt: '2027-01-05', refund: null });
  });
});

describe('feeLine', () => {
  it('shows paid, refund and fee', () => {
    const draft = { ...cancelDraftFor(booking(), now), refundCash: '460', refundPoints: '15000' };
    expect(feeLine(draft, booking())).toBe('Paid 15,000 pts + $480.00 · Refund 15,000 pts + $460.00 · Fee $20.00');
  });
  it('treats no refund as a full fee', () => {
    expect(feeLine({ ...cancelDraftFor(booking({ actualTotalPoints: 0 }), now), noRefund: true }, booking({ actualTotalPoints: 0 })))
      .toBe('Paid $480.00 · Refund $0.00 · Fee $480.00');
  });
});
```

- [ ] **Step 2: Register it in `vitest.config.ts`**

```ts
      'client/src/__tests__/cancelDraft.test.ts', // Cancel booking form model
```

- [ ] **Step 3: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/cancelDraft.test.ts`
Expected: FAIL. The module cannot be resolved.

- [ ] **Step 4: Implement**

Create `client/src/utils/cancelDraft.ts`:

```ts
import { Booking, CancelPayload } from '../types/trip';
import { formatPrice } from './flightRows';
import { formatMoney } from './money';
import { todayLocal } from './priceEntry';

export interface CancelDraft {
  cancelledAt: string;
  noRefund: boolean;
  refundCash: string;
  refundPoints: string;
  /** Blank = the cancellation date. */
  refundDate: string;
  paymentMethodId: string | null;
  notes: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: string) => (v.trim() ? Number(v) : 0);

export function cancelDraftFor(booking: Booking, now: Date = new Date()): CancelDraft {
  const cash = Math.max(0, booking.actualTotalCash);
  const points = Math.max(0, booking.actualTotalPoints);
  return {
    cancelledAt: todayLocal(now),
    noRefund: cash === 0 && points === 0,
    refundCash: cash ? String(cash) : '',
    refundPoints: points ? String(points) : '',
    refundDate: '',
    paymentMethodId: null,
    notes: '',
  };
}

export function validateCancelDraft(draft: CancelDraft, booking: Booking): string | null {
  if (!draft.cancelledAt) return 'Cancellation date is required';
  if (draft.noRefund) return null;
  const cash = num(draft.refundCash);
  const points = num(draft.refundPoints);
  if (!Number.isFinite(cash) || cash < 0 || !Number.isFinite(points) || points < 0) return 'Refund amounts must be 0 or more';
  if (!Number.isInteger(points)) return 'Refund points must be a whole number';
  if (cash === 0 && points === 0) return 'Enter a refund amount or tick "No refund yet"';
  if (cash > booking.actualTotalCash + 0.005 || points > booking.actualTotalPoints) return 'Refund is more than was paid';
  return null;
}

export function cancelPayload(draft: CancelDraft): CancelPayload {
  if (draft.noRefund) return { cancelledAt: draft.cancelledAt, refund: null };
  return {
    cancelledAt: draft.cancelledAt,
    refund: {
      amountCash: num(draft.refundCash),
      amountPoints: num(draft.refundPoints),
      transactionDate: draft.refundDate || draft.cancelledAt,
      paymentMethodId: draft.paymentMethodId,
      notes: draft.notes.trim() || null,
    },
  };
}

// "Paid $480.00 · Refund $460.00 · Fee $20.00"
export function feeLine(draft: CancelDraft, booking: Booking): string {
  const refundCash = draft.noRefund ? 0 : num(draft.refundCash) || 0;
  const refundPoints = draft.noRefund ? 0 : num(draft.refundPoints) || 0;
  const paid = formatPrice(booking.actualTotalCash, booking.actualTotalPoints) || formatMoney(0);
  const refund = formatPrice(refundCash, refundPoints) || formatMoney(0);
  const fee = formatPrice(round2(booking.actualTotalCash - refundCash), booking.actualTotalPoints - refundPoints) || formatMoney(0);
  return `Paid ${paid} · Refund ${refund} · Fee ${fee}`;
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/cancelDraft.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src/utils/cancelDraft.ts client/src/__tests__/cancelDraft.test.ts vitest.config.ts
git commit -m "feat(client): cancel booking draft model

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 15: Transactions UI: refunds, no confirmation number

**Files:**
- Modify: `client/src/components/TransactionFormModal.tsx`
- Modify: `client/src/components/BookingTransactionList.tsx`
- Test: `client/src/__tests__/TransactionFormModal.test.tsx`, `client/src/__tests__/BookingTransactionList.test.tsx`

- [ ] **Step 1: Update the tests first**

In `client/src/__tests__/TransactionFormModal.test.tsx`:

1. Replace the `'adds a transaction'` test with:

```ts
  it('adds a transaction', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    const { onSaved } = renderModal();
    expect(await screen.findByText('Add transaction', { selector: 'h2' })).toBeTruthy();
    expect(screen.queryByLabelText(/confirmation number/i)).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', {
      kind: 'payment', amountCash: -10, amountPoints: undefined, transactionDate: undefined, notes: undefined, paymentMethodId: null,
    }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('adds a refund with positive amounts', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    renderModal({ kind: 'refund' });
    expect(await screen.findByText('Add refund', { selector: 'h2' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Refund (cash)'), { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add refund' }));
    expect(await screen.findByText('Refund amounts must be 0 or more')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Refund (cash)'), { target: { value: '460' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add refund' }));
    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      kind: 'refund', amountCash: 460,
    })));
  });

  it('edits a refund in refund mode', async () => {
    renderModal({ transaction: { ...txn, kind: 'refund', amountPoints: 0 } });
    expect(await screen.findByText('Edit refund', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Refund · Nov 27, 2026 · -$5.00 · Southwest CC 1234')).toBeTruthy();
    expect((screen.getByLabelText('Refund (cash)') as HTMLInputElement).value).toBe('5');
  });
```

2. In `'edits a transaction with the form prefilled and shows the summary'`, change the expected update payload to:

```ts
      amountCash: 8, amountPoints: 2000, transactionDate: '2026-11-27', notes: null, paymentMethodId: 'pm1',
```

3. In `describe('transactionSummary')` add:

```ts
  it('marks refunds and shows them negative', () => {
    expect(transactionSummary({ ...txn, kind: 'refund' })).toBe('Refund · Nov 27, 2026 · -$5.00 + -2,000 pts · Southwest CC 1234');
  });
```

In `client/src/__tests__/BookingTransactionList.test.tsx`:

1. Replace the test `'shows points, negative amounts, and only a transaction’s own new confirmation number'` with:

```ts
  it('shows points, negative amounts and refunds with a badge', async () => {
    (tripApi.listBookingTransactions as any).mockResolvedValue([
      { id: 't1', bookingId: 'b1', kind: 'payment', amountCash: -20, amountPoints: 5000, transactionDate: '2026-10-24', notes: null, createdAt: '' },
      { id: 't2', bookingId: 'b1', kind: 'refund', amountCash: 460, amountPoints: 1000, transactionDate: '2026-10-26', notes: null, createdAt: '' },
    ]);
    renderList();
    expect(await screen.findByText('-$20.00')).toBeTruthy();
    expect(screen.getByText('5000 pts')).toBeTruthy();
    expect(screen.getByText('-$460.00')).toBeTruthy();
    expect(screen.getByText('-1000 pts')).toBeTruthy();
    expect(screen.getAllByText('Refund')).toHaveLength(1);
    expect(screen.queryByText(/New conf #/)).toBeNull();
  });

  it('offers "+ Refund" when addKind is refund', async () => {
    renderList({ addKind: 'refund' });
    await screen.findByText('$78.98');
    expect(screen.queryByRole('button', { name: /\+ transaction/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ Refund' }));
    expect(await screen.findByRole('dialog', { name: 'Add refund' })).toBeTruthy();
  });
```

2. In `'adds a transaction through the dialog, then closes it and reloads'`:
   - In the `mockResolvedValue` object, delete `confirmationNumber: 'REBOOKED', `.
   - Delete the line `fireEvent.change(screen.getByLabelText(/new confirmation number/i), { target: { value: 'REBOOKED' } });`.
   - Delete the line `confirmationNumber: 'REBOOKED',` from the expectation.

3. In `'edits a transaction in an "Edit transaction" dialog'`, change the expected payload to:

```ts
      amountCash: 80, amountPoints: 0, transactionDate: '2026-01-15', notes: null, paymentMethodId: 'pm1',
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/TransactionFormModal.test.tsx client/src/__tests__/BookingTransactionList.test.tsx`
Expected: FAIL. There is no refund mode, there is no `addKind` prop, and the confirmation field is still sent.

- [ ] **Step 3: Rewrite `client/src/components/TransactionFormModal.tsx`**

Replace the whole file with:

```tsx
import { useEffect, useId, useState } from 'react';
import { Alert, Button, Group, Modal, SimpleGrid, Text, TextInput, Textarea } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { BookingTransaction, TransactionKind } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { formatMoney } from '../utils/money';
import { PaymentMethodSelect } from './PaymentMethodSelect';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface TransactionFormModalProps {
  opened: boolean;
  tripId: string;
  bookingId: string;
  /** null = add a new transaction */
  transaction: BookingTransaction | null;
  /** Kind for a new transaction; an edited one keeps its own. */
  kind?: TransactionKind;
  onClose: () => void;
  onSaved: () => void;
}

interface TransactionForm {
  amountCash: string;
  amountPoints: string;
  transactionDate: string;
  notes: string;
  paymentMethodId: string | null;
}

const EMPTY_FORM: TransactionForm = { amountCash: '', amountPoints: '', transactionDate: '', notes: '', paymentMethodId: null };

function formFromTransaction(t: BookingTransaction | null): TransactionForm {
  if (!t) return EMPTY_FORM;
  return {
    amountCash: t.amountCash !== 0 ? String(t.amountCash) : '',
    amountPoints: t.amountPoints !== 0 ? String(t.amountPoints) : '',
    transactionDate: t.transactionDate,
    notes: t.notes ?? '',
    paymentMethodId: t.paymentMethodId ?? null,
  };
}

function parseAmount(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatTransactionDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Refund amounts come back positive; they are shown negative.
export function transactionSummary(t: BookingTransaction): string {
  const sign = t.kind === 'refund' ? -1 : 1;
  const amounts: string[] = [];
  if (t.amountCash !== 0) amounts.push(formatMoney(sign * t.amountCash));
  if (t.amountPoints !== 0) amounts.push(`${(sign * t.amountPoints).toLocaleString('en-US')} pts`);
  const parts = [formatTransactionDate(t.transactionDate)];
  if (t.kind === 'refund') parts.unshift('Refund');
  if (amounts.length) parts.push(amounts.join(' + '));
  if (t.paymentMethodNickname) parts.push(t.paymentMethodNickname);
  return parts.join(' · ');
}

export function TransactionFormModal({ opened, tripId, bookingId, transaction, kind = 'payment', onClose, onSaved }: TransactionFormModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [form, setForm] = useState<TransactionForm>(() => formFromTransaction(transaction));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = useId();
  useReportNestedModal(opened);

  const isRefund = (transaction ? transaction.kind : kind) === 'refund';
  const noun = isRefund ? 'refund' : 'transaction';
  const amountLabel = isRefund ? 'Refund' : 'Amount';

  useEffect(() => {
    if (opened) {
      setForm(formFromTransaction(transaction));
      setError(null);
    }
  }, [opened, transaction]);

  const set = <K extends keyof TransactionForm>(key: K, value: TransactionForm[K]) => setForm(prev => ({ ...prev, [key]: value }));

  const submit = async () => {
    const cash = parseAmount(form.amountCash);
    const points = parseAmount(form.amountPoints);
    if ((cash === undefined || cash === 0) && (points === undefined || points === 0)) {
      setError('Please enter a cash or points amount');
      return;
    }
    if (isRefund && ((cash ?? 0) < 0 || (points ?? 0) < 0)) {
      setError('Refund amounts must be 0 or more');
      return;
    }
    try {
      setSaving(true);
      setError(null);
      if (transaction) {
        await tripApi.updateBookingTransaction(tripId, bookingId, transaction.id, {
          amountCash: cash ?? 0,
          amountPoints: points ?? 0,
          ...(form.transactionDate ? { transactionDate: form.transactionDate } : {}),
          notes: form.notes.trim() || null,
          paymentMethodId: form.paymentMethodId,
        });
      } else {
        await tripApi.addBookingTransaction(tripId, bookingId, {
          kind,
          amountCash: cash,
          amountPoints: points,
          transactionDate: form.transactionDate || undefined,
          notes: form.notes.trim() || undefined,
          paymentMethodId: form.paymentMethodId,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${noun}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={transaction ? `Edit ${noun}` : `Add ${noun}`}
      size="md"
      zIndex={300}
      fullScreen={isMobile}
      centered={!isMobile}
    >
      {transaction && <Text size="sm" c="dimmed" mb="sm">{transactionSummary(transaction)}</Text>}
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        <TextInput id={`${uid}-cash`} label={`${amountLabel} (cash)`} type="number" step="0.01" value={form.amountCash} onChange={e => set('amountCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-points`} label={`${amountLabel} (points)`} type="number" step="1" value={form.amountPoints} onChange={e => set('amountPoints', e.currentTarget.value)} />
        <TextInput id={`${uid}-date`} label="Date" type="date" value={form.transactionDate} onChange={e => set('transactionDate', e.currentTarget.value)} />
        <PaymentMethodSelect value={form.paymentMethodId} onChange={id => set('paymentMethodId', id)} label={isRefund ? 'Refund to' : undefined} />
      </SimpleGrid>
      <Textarea id={`${uid}-notes`} mt="xs" label="Notes" rows={3} placeholder="Optional, e.g. paste the fee/tax breakdown" value={form.notes} onChange={e => set('notes', e.currentTarget.value)} />
      <Group mt="md" justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} loading={saving}>{transaction ? 'Save' : `Add ${noun}`}</Button>
      </Group>
    </Modal>
  );
}
```

(`PaymentMethodSelect`'s `label` defaults to `'Payment method'` when `undefined`.)

- [ ] **Step 4: Update `client/src/components/BookingTransactionList.tsx`**

1. Imports: add `Badge` to the `@mantine/core` import, and change the types import to `import { BookingTransaction, TransactionKind } from '../types/trip';`.
2. In `BookingTransactionListProps` add:

```ts
  /** What "+" adds: payments normally, refunds on a cancelled booking. */
  addKind?: TransactionKind;
```

3. Destructure it with a default: `{ tripId, bookingId, addKind = 'payment', refreshKey = 0, onChanged, onCountChange, onEditingChange }`.
4. Replace the header `<Button …>+ Transaction</Button>` with:

```tsx
        <Button size="compact-xs" variant="subtle" onClick={openAdd}>{addKind === 'refund' ? '+ Refund' : '+ Transaction'}</Button>
```

5. Replace the first three `<Table.Td>` cells of each row (date, amounts, method) with:

```tsx
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <span>{t.transactionDate}</span>
                    {t.kind === 'refund' && <Badge size="xs" color="teal" variant="light">Refund</Badge>}
                  </Group>
                  {t.notes && <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-wrap' }}>{t.notes}</Text>}
                </Table.Td>
                <Table.Td>
                  {t.amountCash !== 0 && <span>{formatMoney(t.kind === 'refund' ? -t.amountCash : t.amountCash)}</span>}{' '}
                  {t.amountPoints !== 0 && <span>{`${t.kind === 'refund' ? -t.amountPoints : t.amountPoints} pts`}</span>}
                </Table.Td>
                <Table.Td c="dimmed">
                  {t.paymentMethodNickname && <div>{t.paymentMethodNickname}</div>}
                </Table.Td>
```

6. Pass the kind to the modal: add `kind={addKind}` to `<TransactionFormModal … />`.

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/TransactionFormModal.test.tsx client/src/__tests__/BookingTransactionList.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src/components/TransactionFormModal.tsx client/src/components/BookingTransactionList.tsx client/src/__tests__/TransactionFormModal.test.tsx client/src/__tests__/BookingTransactionList.test.tsx
git commit -m "feat(client): refund transactions; drop per-transaction confirmation number

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 16: `JourneyPriceGrid` component

**Files:**
- Create: `client/src/components/JourneyPriceGrid.tsx`
- Modify: `client/src/utils/journeyPrices.ts` (add `setPerTraveler`)
- Test: `client/src/__tests__/JourneyPriceGrid.test.tsx` (create), `client/src/__tests__/journeyPrices.test.ts`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

Append to `client/src/__tests__/journeyPrices.test.ts` (and add `setPerTraveler` to its import):

```ts
describe('setPerTraveler', () => {
  it('turning on copies each journey default to every traveler; turning off keeps values but ignores them', () => {
    const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    const off = setPerTraveler(grid, false);
    expect(off.perTraveler).toBe(false);
    const on = setPerTraveler(off, true);
    expect(on.journeys[0].travelers).toEqual({ dad: { cash: '5.6', points: '12000' }, mom: { cash: '5.6', points: '12000' } });
  });
});
```

Create `client/src/__tests__/JourneyPriceGrid.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { JourneyPrice, TripElement, TripParticipant } from '../types/trip';
import { JourneyPriceGrid } from '../components/JourneyPriceGrid';
import { JourneyGridValue, gridFromBooking } from '../utils/journeyPrices';

const flight = (id: string, name: string): TripElement => ({
  id, tripId: 't', elementType: 'flight', name, sortPosition: 0, createdAt: '', updatedAt: '',
});
const flights = [flight('out', 'MCI → SAN'), flight('back', 'SAN → MCI')];
const people: TripParticipant[] = [
  { id: 'dad', tripId: 't', displayName: 'Dad', createdAt: '' },
  { id: 'mom', tripId: 't', displayName: 'Mom', createdAt: '' },
];

function Harness({ previous, extraTravelers }: { previous?: JourneyPrice[]; extraTravelers?: number }) {
  const [value, setValue] = useState<JourneyGridValue>(() => gridFromBooking(null, ['out', 'back'], ['dad', 'mom']));
  return <JourneyPriceGrid value={value} onChange={setValue} flights={flights} travelers={people} previous={previous} extraTravelers={extraTravelers} />;
}

describe('JourneyPriceGrid', () => {
  afterEach(() => cleanup());

  it('enters one price per journey and totals it for every traveler', () => {
    renderWithMantine(<Harness />);
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '12000' } });
    fireEvent.change(screen.getByLabelText('MCI → SAN cash'), { target: { value: '5.60' } });
    fireEvent.change(screen.getByLabelText('SAN → MCI cash'), { target: { value: '5.60' } });
    expect(screen.getByText('Total (2 travelers): 24,000 pts + $22.40')).toBeTruthy();
  });

  it('adjusts one traveler without changing the others', () => {
    renderWithMantine(<Harness />);
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '12000' } });
    expect(screen.queryByLabelText('Mom MCI → SAN points')).toBeNull();
    fireEvent.click(screen.getByLabelText('Adjust per traveler'));
    const mom = screen.getByLabelText('Mom MCI → SAN points') as HTMLInputElement;
    expect(mom.value).toBe('12000');
    fireEvent.change(mom, { target: { value: '0' } });
    expect(screen.getByText('Total (2 travelers): 12,000 pts')).toBeTruthy();
  });

  it('shows what was paid per person before', () => {
    renderWithMantine(<Harness previous={[{ elementId: 'out', priceCash: 5.6, pricePoints: 15000, travelerPrices: [] }]} />);
    expect(screen.getByText('Was 15,000 pts + $5.60/person')).toBeTruthy();
  });

  it('counts travelers who are not created yet', () => {
    renderWithMantine(<Harness extraTravelers={1} />);
    fireEvent.change(screen.getByLabelText('MCI → SAN cash'), { target: { value: '10' } });
    expect(screen.getByText('Total (3 travelers): $30.00')).toBeTruthy();
  });

  it('prompts to tick a flight when there are none', () => {
    renderWithMantine(<JourneyPriceGrid value={{ journeys: [], perTraveler: false }} onChange={() => {}} flights={flights} travelers={people} />);
    expect(screen.getByText('Tick a flight to enter its price')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Register the component test in `vitest.config.ts`**

```ts
      'client/src/__tests__/JourneyPriceGrid.test.tsx', // Per-person flight price entry
```

- [ ] **Step 3: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/JourneyPriceGrid.test.tsx client/src/__tests__/journeyPrices.test.ts`
Expected: FAIL. `setPerTraveler` and the component are missing.

- [ ] **Step 4: Implement**

Append to `client/src/utils/journeyPrices.ts`:

```ts
// On: every traveler starts at the journey default. Off: overrides are ignored (and not sent).
export function setPerTraveler(value: JourneyGridValue, on: boolean): JourneyGridValue {
  if (!on) return { ...value, perTraveler: false };
  return {
    perTraveler: true,
    journeys: value.journeys.map(j => ({
      ...j,
      travelers: Object.fromEntries(Object.keys(j.travelers).map(t => [t, { ...j.price }])),
    })),
  };
}
```

Create `client/src/components/JourneyPriceGrid.tsx`:

```tsx
import { Box, Checkbox, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { JourneyPrice, TripElement, TripParticipant } from '../types/trip';
import { flightOptionLabel } from '../utils/bookingCoverage';
import {
  JourneyGridValue, PriceDraft, gridTotals, journeyPriceLabel, setJourneyDefault, setPerTraveler, setTravelerPrice,
} from '../utils/journeyPrices';

interface JourneyPriceGridProps {
  value: JourneyGridValue;
  onChange: (value: JourneyGridValue) => void;
  /** Used for row labels. */
  flights: TripElement[];
  /** Selected travelers, in display order. */
  travelers: TripParticipant[];
  /** Travelers typed in but not created yet; they pay the journey default. */
  extraTravelers?: number;
  /** Prices on the booking being replaced ("Was …/person"). */
  previous?: JourneyPrice[];
}

function PriceInputs({ label, value, onChange }: { label: string; value: PriceDraft; onChange: (v: PriceDraft) => void }) {
  return (
    <SimpleGrid cols={2} spacing="xs">
      <TextInput
        label="Points" aria-label={`${label} points`} type="number" step="1" size="xs"
        value={value.points} onChange={e => onChange({ ...value, points: e.currentTarget.value })}
      />
      <TextInput
        label="Cash" aria-label={`${label} cash`} type="number" step="0.01" size="xs"
        value={value.cash} onChange={e => onChange({ ...value, cash: e.currentTarget.value })}
      />
    </SimpleGrid>
  );
}

// "Price per person": one row per ticked flight; optionally one row per traveler under each.
export function JourneyPriceGrid({ value, onChange, flights, travelers, extraTravelers = 0, previous }: JourneyPriceGridProps) {
  const ids = travelers.map(t => t.id);
  const countIds = [...ids, ...Array.from({ length: extraTravelers }, (_, i) => `__new${i}`)];
  const total = gridTotals(value, countIds);
  const n = countIds.length;

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>Price per person</Text>
      {value.journeys.length === 0 && <Text size="sm" c="dimmed">Tick a flight to enter its price</Text>}
      {value.journeys.map(row => {
        const flight = flights.find(f => f.id === row.elementId);
        const label = flight ? flightOptionLabel(flight) : 'Flight';
        const was = previous?.find(p => p.elementId === row.elementId);
        const wasLabel = was ? journeyPriceLabel(was) : '';
        return (
          <Box key={row.elementId}>
            <Text size="sm">{label}</Text>
            {wasLabel && <Text size="xs" c="dimmed">{`Was ${wasLabel}/person`}</Text>}
            <PriceInputs label={label} value={row.price} onChange={p => onChange(setJourneyDefault(value, row.elementId, p))} />
            {value.perTraveler && travelers.map(t => (
              <Box key={t.id} pl="md" mt={4}>
                <Text size="xs" c="dimmed">{t.displayName}</Text>
                <PriceInputs
                  label={`${t.displayName} ${label}`}
                  value={row.travelers[t.id] ?? row.price}
                  onChange={p => onChange(setTravelerPrice(value, row.elementId, t.id, p))}
                />
              </Box>
            ))}
          </Box>
        );
      })}
      <Checkbox
        label="Adjust per traveler"
        checked={value.perTraveler}
        disabled={travelers.length === 0}
        onChange={e => onChange(setPerTraveler(value, e.currentTarget.checked))}
      />
      <Text size="sm">{`Total (${n} traveler${n === 1 ? '' : 's'}): ${total.label || '$0.00'}`}</Text>
    </Stack>
  );
}
```

The visible labels sit above the inputs, so on a phone each journey takes two short columns instead of a wide row.

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/JourneyPriceGrid.test.tsx client/src/__tests__/journeyPrices.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src/components/JourneyPriceGrid.tsx client/src/utils/journeyPrices.ts client/src/__tests__/JourneyPriceGrid.test.tsx client/src/__tests__/journeyPrices.test.ts vitest.config.ts
git commit -m "feat(client): per-person journey price grid

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 17: `CancelFields` and `CancelBookingModal`

**Files:**
- Create: `client/src/components/CancelFields.tsx`
- Create: `client/src/components/CancelBookingModal.tsx`
- Test: `client/src/__tests__/CancelBookingModal.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/CancelBookingModal.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { Booking } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { cancelBooking: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { tripApi } from '../api/tripApi';
import { CancelBookingModal } from '../components/CancelBookingModal';
import { todayLocal } from '../utils/priceEntry';

const booking: Booking = {
  id: 'b1', tripId: 'trip-1', confirmationNumber: 'ABC123', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['e1'], travelerIds: [], actualTotalCash: 480, actualTotalPoints: 0, status: 'booked',
};

function renderModal(extra: Partial<React.ComponentProps<typeof CancelBookingModal>> = {}) {
  const onClose = vi.fn();
  const onCancelled = vi.fn();
  renderWithMantine(<CancelBookingModal opened tripId="trip-1" booking={booking} onClose={onClose} onCancelled={onCancelled} {...extra} />);
  return { onClose, onCancelled };
}

describe('CancelBookingModal', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('pre-fills a full refund and shows the fee line', async () => {
    renderModal();
    expect(await screen.findByText('Cancel booking ABC123', { selector: 'h2' })).toBeTruthy();
    expect((screen.getByLabelText('Cancellation date') as HTMLInputElement).value).toBe(todayLocal());
    expect((screen.getByLabelText('Refund (cash)') as HTMLInputElement).value).toBe('480');
    expect(screen.getByText('Paid $480.00 · Refund $480.00 · Fee $0.00')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Refund (cash)'), { target: { value: '460' } });
    expect(screen.getByText('Paid $480.00 · Refund $460.00 · Fee $20.00')).toBeTruthy();
  });

  it('cancels with the refund', async () => {
    (tripApi.cancelBooking as any).mockResolvedValue({ ...booking, status: 'cancelled' });
    const { onCancelled } = renderModal();
    fireEvent.change(await screen.findByLabelText('Cancellation date'), { target: { value: '2027-01-05' } });
    fireEvent.change(screen.getByLabelText('Refund (cash)'), { target: { value: '460' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Fee $20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(tripApi.cancelBooking).toHaveBeenCalledWith('trip-1', 'b1', {
      cancelledAt: '2027-01-05',
      refund: { amountCash: 460, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: null, notes: 'Fee $20' },
    }));
    await waitFor(() => expect(onCancelled).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' })));
  });

  it('"No refund yet" hides the refund fields and sends no refund', async () => {
    (tripApi.cancelBooking as any).mockResolvedValue({ ...booking, status: 'cancelled' });
    renderModal();
    fireEvent.click(await screen.findByLabelText('No refund yet'));
    expect(screen.queryByLabelText('Refund (cash)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(tripApi.cancelBooking).toHaveBeenCalledWith('trip-1', 'b1', { cancelledAt: todayLocal(), refund: null }));
  });

  it('blocks a refund larger than what was paid', async () => {
    renderModal();
    fireEvent.change(await screen.findByLabelText('Refund (cash)'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByText('Refund is more than was paid')).toBeTruthy();
    expect(tripApi.cancelBooking).not.toHaveBeenCalled();
  });

  it('shows API errors and Back closes', async () => {
    (tripApi.cancelBooking as any).mockRejectedValue(new Error('Only booked bookings can be cancelled'));
    const { onClose } = renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByText('Only booked bookings can be cancelled')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onClose).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Register it in `vitest.config.ts`**

```ts
      'client/src/__tests__/CancelBookingModal.test.tsx', // Cancel with refund
```

- [ ] **Step 3: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/CancelBookingModal.test.tsx`
Expected: FAIL. The component cannot be resolved.

- [ ] **Step 4: Implement**

Create `client/src/components/CancelFields.tsx`:

```tsx
import { useId } from 'react';
import { Checkbox, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { Booking } from '../types/trip';
import { CancelDraft, feeLine } from '../utils/cancelDraft';
import { PaymentMethodSelect } from './PaymentMethodSelect';

interface CancelFieldsProps {
  booking: Booking;
  value: CancelDraft;
  onChange: (value: CancelDraft) => void;
}

// Cancellation date + refund; shared by the cancel and rebook dialogs.
export function CancelFields({ booking, value, onChange }: CancelFieldsProps) {
  const uid = useId();
  const set = <K extends keyof CancelDraft>(key: K, v: CancelDraft[K]) => onChange({ ...value, [key]: v });
  return (
    <Stack gap="xs">
      <TextInput id={`${uid}-date`} label="Cancellation date" type="date" value={value.cancelledAt} onChange={e => set('cancelledAt', e.currentTarget.value)} />
      <Checkbox id={`${uid}-none`} label="No refund yet" checked={value.noRefund} onChange={e => set('noRefund', e.currentTarget.checked)} />
      {!value.noRefund && (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-cash`} label="Refund (cash)" type="number" step="0.01" value={value.refundCash} onChange={e => set('refundCash', e.currentTarget.value)} />
          <TextInput id={`${uid}-points`} label="Refund (points)" type="number" step="1" value={value.refundPoints} onChange={e => set('refundPoints', e.currentTarget.value)} />
          <TextInput
            id={`${uid}-rdate`} label="Refund date" type="date" placeholder="Same as cancellation"
            value={value.refundDate || value.cancelledAt} onChange={e => set('refundDate', e.currentTarget.value)}
          />
          <PaymentMethodSelect value={value.paymentMethodId} onChange={id => set('paymentMethodId', id)} label="Refund to" />
        </SimpleGrid>
      )}
      {!value.noRefund && (
        <Textarea id={`${uid}-notes`} label="Notes" autosize minRows={1} placeholder="Optional, e.g. cancellation fee" value={value.notes} onChange={e => set('notes', e.currentTarget.value)} />
      )}
      <Text size="sm" c="dimmed">{feeLine(value, booking)}</Text>
    </Stack>
  );
}
```

Create `client/src/components/CancelBookingModal.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { Alert, Button, Group, Modal } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Booking } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CancelDraft, cancelDraftFor, cancelPayload, validateCancelDraft } from '../utils/cancelDraft';
import { CancelFields } from './CancelFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface CancelBookingModalProps {
  opened: boolean;
  tripId: string;
  booking: Booking;
  onClose: () => void;
  onCancelled: (booking: Booking) => void;
}

export function CancelBookingModal({ opened, tripId, booking, onClose, onCancelled }: CancelBookingModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState<CancelDraft>(() => cancelDraftFor(booking));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useReportNestedModal(opened);

  useEffect(() => {
    if (opened) {
      setDraft(cancelDraftFor(booking));
      setError(null);
    }
  }, [opened, booking]);

  const submit = async () => {
    const problem = validateCancelDraft(draft, booking);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      onCancelled(await tripApi.cancelBooking(tripId, booking.id, cancelPayload(draft)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel booking');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={booking.confirmationNumber ? `Cancel booking ${booking.confirmationNumber}` : 'Cancel booking'}
      size="md"
      zIndex={300}
      fullScreen={isMobile}
      centered={!isMobile}
    >
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <CancelFields booking={booking} value={draft} onChange={setDraft} />
      <Group mt="md" justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>Back</Button>
        <Button color="red" onClick={submit} loading={saving}>Cancel booking</Button>
      </Group>
    </Modal>
  );
}
```

- [ ] **Step 5: Run the test**

Run: `npx vitest --run client/src/__tests__/CancelBookingModal.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src/components/CancelFields.tsx client/src/components/CancelBookingModal.tsx client/src/__tests__/CancelBookingModal.test.tsx vitest.config.ts
git commit -m "feat(client): cancel booking dialog with refund and fee line

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 18: Reusable stay booking sections; planned stay form

**Files:**
- Create: `client/src/components/StayBookingFields.tsx`
- Modify: `client/src/components/LodgingStayForm.tsx`
- Modify: `client/src/components/PriceEntry.tsx` (`title` prop)
- Test: `client/src/__tests__/LodgingStayForm.test.tsx` (create), `client/src/__tests__/PriceEntry.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

Append to `client/src/__tests__/PriceEntry.test.tsx` (inside the `describe`):

```tsx
  it('can be titled differently', () => {
    renderWithMantine(<PriceEntry value={emptyPriceEntry()} onChange={() => {}} title="Estimated price" />);
    expect(screen.getByText('Estimated price')).toBeTruthy();
    expect(screen.queryByText("What you'll pay")).toBeNull();
  });
```

Create `client/src/__tests__/LodgingStayForm.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { LodgingStayForm } from '../components/LodgingStayForm';
import { emptyStayDraft } from '../utils/stayDraft';

describe('LodgingStayForm', () => {
  afterEach(() => cleanup());

  it('shows booking and cancellation fields for a booked stay', () => {
    renderWithMantine(<LodgingStayForm draft={emptyStayDraft()} onChange={() => {}} destinations={[]} />);
    expect(screen.getByLabelText('Hotel confirmation #')).toBeTruthy();
    expect(screen.getByLabelText('Site itinerary #')).toBeTruthy();
    expect(screen.getByLabelText('Cancel by date')).toBeTruthy();
    expect(screen.getByText("What you'll pay")).toBeTruthy();
  });

  it('hides booking-only fields for a planned stay and titles the price "Estimated price"', () => {
    renderWithMantine(<LodgingStayForm draft={emptyStayDraft()} onChange={() => {}} destinations={[]} planned />);
    expect(screen.getByLabelText('Hotel name')).toBeTruthy();
    expect(screen.getByLabelText('Check-in date')).toBeTruthy();
    expect(screen.queryByLabelText('Hotel confirmation #')).toBeNull();
    expect(screen.queryByLabelText('Site itinerary #')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Booking site' })).toBeNull();
    expect(screen.queryByLabelText('Cancel by date')).toBeNull();
    expect(screen.getByText('Estimated price')).toBeTruthy();
    expect(screen.getByLabelText('Total price (cash)')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Register it in `vitest.config.ts`**

```ts
      'client/src/__tests__/LodgingStayForm.test.tsx', // Stay form, booked vs planned
```

- [ ] **Step 3: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/LodgingStayForm.test.tsx client/src/__tests__/PriceEntry.test.tsx`
Expected: FAIL. There is no `title` prop, and the form doesn't hide anything when `planned` is set.

- [ ] **Step 4: Add `title` to `PriceEntry`**

In `client/src/components/PriceEntry.tsx`:

```tsx
interface PriceEntryProps {
  value: PriceEntryValue;
  onChange: (value: PriceEntryValue) => void;
  title?: string;
}
```

Change the signature to `export function PriceEntry({ value, onChange, title = "What you'll pay" }: PriceEntryProps) {` and the heading to `<Text size="sm" fw={600}>{title}</Text>`.

- [ ] **Step 5: Create `client/src/components/StayBookingFields.tsx`**

The Booking, Price and Cancellation sections move out of `LodgingStayForm` unchanged, so the rebook and mark-booked dialogs can reuse them:

```tsx
import { ReactNode, useId } from 'react';
import { Autocomplete, Checkbox, Group, SegmentedControl, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { Refundability } from '../types/trip';
import { StayDraft } from '../utils/stayDraft';
import { BOOKING_SITES, REFUNDABILITY_OPTIONS } from '../utils/lodging';
import { HourPicker } from './HourPicker';
import { CouponsEditor } from './CouponsEditor';
import { PriceEntry } from './PriceEntry';

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <Text size="sm" fw={600} mt="sm" mb={4}>{title}</Text>
      <Stack gap="xs">{children}</Stack>
    </div>
  );
}

interface StaySectionProps {
  draft: StayDraft;
  onChange: (draft: StayDraft) => void;
}

function useSetter({ draft, onChange }: StaySectionProps) {
  return <K extends keyof StayDraft>(key: K, value: StayDraft[K]) => onChange({ ...draft, [key]: value });
}

export function StayBookingSection(props: StaySectionProps) {
  const { draft } = props;
  const uid = useId();
  const set = useSetter(props);
  return (
    <FormSection title="Booking">
      <Autocomplete id={`${uid}-site`} label="Booking site" data={BOOKING_SITES} value={draft.bookingSite} onChange={value => set('bookingSite', value)} />
      <TextInput id={`${uid}-itin`} label="Site itinerary #" value={draft.siteItineraryNumber} onChange={e => set('siteItineraryNumber', e.currentTarget.value)} />
      <TextInput id={`${uid}-conf`} label="Hotel confirmation #" value={draft.confirmationNumber} onChange={e => set('confirmationNumber', e.currentTarget.value)} />
      <TextInput id={`${uid}-loyalty`} label="Loyalty program" value={draft.loyaltyProgram} onChange={e => set('loyaltyProgram', e.currentTarget.value)} />
    </FormSection>
  );
}

export function StayPriceSection(props: StaySectionProps & { priceTitle?: string }) {
  const { draft, priceTitle } = props;
  const uid = useId();
  const set = useSetter(props);
  return (
    <FormSection title="Price">
      <Group grow gap="xs">
        <TextInput id={`${uid}-rate-cash`} label="Advertised nightly (cash)" type="number" step="0.01" value={draft.rateCash} onChange={e => set('rateCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-rate-points`} label="Advertised nightly (points)" type="number" step="1" value={draft.ratePoints} onChange={e => set('ratePoints', e.currentTarget.value)} />
      </Group>
      <Group grow gap="xs">
        <TextInput id={`${uid}-cash`} label="Advertised total (cash)" type="number" step="0.01" value={draft.priceCash} onChange={e => set('priceCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-points`} label="Advertised total (points)" type="number" step="1" value={draft.pricePoints} onChange={e => set('pricePoints', e.currentTarget.value)} />
      </Group>
      <Checkbox id={`${uid}-taxes`} label="Includes taxes & fees" checked={draft.includesTaxes} onChange={e => set('includesTaxes', e.currentTarget.checked)} />
      <Text size="sm" fw={600} mt={4}>Coupons</Text>
      <CouponsEditor coupons={draft.coupons} onChange={coupons => set('coupons', coupons)} />
      <PriceEntry value={draft.price} onChange={price => set('price', price)} title={priceTitle} />
    </FormSection>
  );
}

export function StayCancellationSection(props: StaySectionProps) {
  const { draft } = props;
  const uid = useId();
  const set = useSetter(props);
  return (
    <FormSection title="Cancellation">
      <SegmentedControl
        aria-label="Refundability"
        fullWidth
        size="xs"
        data={[...REFUNDABILITY_OPTIONS, { value: '', label: 'Unset' }]}
        value={draft.refundability ?? ''}
        onChange={value => set('refundability', (value || null) as Refundability | null)}
      />
      <TextInput id={`${uid}-cancel-date`} label="Cancel by date" type="date" value={draft.cancelDate} onChange={e => set('cancelDate', e.currentTarget.value)} />
      <HourPicker label="Cancel by time" value={draft.cancelTime || null} onChange={v => set('cancelTime', v ?? '')} quick={[]} />
      <Textarea id={`${uid}-policy`} label="Policy" autosize minRows={1} value={draft.cancellationPolicy} onChange={e => set('cancellationPolicy', e.currentTarget.value)} />
    </FormSection>
  );
}
```

`PriceEntry`'s `title` default only applies when `priceTitle` is `undefined`, so booked stays still say "What you'll pay".

- [ ] **Step 6: Slim down `client/src/components/LodgingStayForm.tsx`**

1. Replace the imports and the local `Section` with:

```tsx
import { useId } from 'react';
import { Chip, Group, Select, SimpleGrid, TextInput, Textarea } from '@mantine/core';
import { PropertyAmenity, TripDestination } from '../types/trip';
import { StayDraft, addDays } from '../utils/stayDraft';
import { CHECK_IN_QUICK, CHECK_OUT_QUICK, PROPERTY_AMENITY_OPTIONS } from '../utils/lodging';
import { HourPicker } from './HourPicker';
import { FormSection as Section, StayBookingSection, StayCancellationSection, StayPriceSection } from './StayBookingFields';

interface LodgingStayFormProps {
  draft: StayDraft;
  onChange: (draft: StayDraft) => void;
  destinations: TripDestination[];
  /** A stay being considered: no booking or cancellation fields; the price is an estimate. */
  planned?: boolean;
}
```

2. Change the signature to `export function LodgingStayForm({ draft, onChange, destinations, planned = false }: LodgingStayFormProps) {`.
3. Replace the whole `<Section title="Booking">…</Section>` block with:

```tsx
          {!planned && <StayBookingSection draft={draft} onChange={onChange} />}
```

4. Replace the second column's `<div>…</div>` (the Price and Cancellation sections) with:

```tsx
        <div>
          <StayPriceSection draft={draft} onChange={onChange} priceTitle={planned ? 'Estimated price' : undefined} />
          {!planned && <StayCancellationSection draft={draft} onChange={onChange} />}
        </div>
```

The Hotel section, Property amenities and Notes stay as they are.

- [ ] **Step 7: Run the tests**

Run: `npx vitest --run client/src/__tests__/LodgingStayForm.test.tsx client/src/__tests__/PriceEntry.test.tsx client/src/__tests__/AddLodgingDialog.test.tsx`
Expected: PASS. `AddLodgingDialog` shows the extraction didn't change the booked form.

- [ ] **Step 8: Commit**

```bash
git add client/src/components/StayBookingFields.tsx client/src/components/LodgingStayForm.tsx client/src/components/PriceEntry.tsx client/src/__tests__/LodgingStayForm.test.tsx client/src/__tests__/PriceEntry.test.tsx vitest.config.ts
git commit -m "refactor(client): reusable stay booking sections; planned stay form

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 19: `BookingForm`: Planned/Booked and per-person prices

**Files:**
- Modify: `client/src/components/BookingForm.tsx` (full rewrite below)
- Test: `client/src/__tests__/BookingCard.test.tsx`

- [ ] **Step 1: Update the BookingCard tests**

In `client/src/__tests__/BookingCard.test.tsx`:

1. In `'creates a booking with smart defaults and blocks already-booked travelers'`, replace the expected `createBooking` payload with:

```ts
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', {
      confirmationNumber: 'NEW1', loyaltyProgram: null, notes: null, status: 'booked',
      journeyPrices: [{ elementId: 'el-1', priceCash: null, pricePoints: null }],
      elementIds: ['el-1'], travelerIds: ['p2', 'p3'],
    }));
```

2. In `'edits a booking in place and saves flights and travelers in one call'`, change the expectation to:

```ts
    await waitFor(() => expect(api.updateBooking).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      confirmationNumber: 'ABC123', elementIds: ['el-1'], travelerIds: ['p1'],
    })));
```

3. Replace the four tests `'saves the total price and pay-at with the booking'`, `'prefills the total when editing and shows what is still owed'`, `'records the first payment with a new flight booking'` and `'does not offer to record a payment when editing'` with:

```ts
  it('saves one per-person price per ticked flight', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    expect(screen.queryByLabelText('Total price (cash)')).toBeNull();
    expect(screen.queryByLabelText(/Advertised price per person/)).toBeNull();
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points'), '12000');
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '5.60');
    expect(screen.getByText('Total (2 travelers): 24,000 pts + $11.20')).toBeTruthy();
    await user.click(screen.getByLabelText('Also record payment'));
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      journeyPrices: [{ elementId: 'el-1', priceCash: 5.6, pricePoints: 12000 }],
    })));
    expect(api.createBooking.mock.calls[0][1]).not.toHaveProperty('firstTransaction');
  }, 15000);

  it('records the first payment with a new flight booking', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '206.10');
    expect(screen.getByText('Records a payment of $412.20')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      firstTransaction: expect.objectContaining({ paymentMethodId: null }),
    })));
  }, 15000);

  it('creates a planned booking without a confirmation number or payment', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.click(screen.getByRole('radio', { name: 'Planned' }));
    expect(screen.queryByLabelText('Confirmation number')).toBeNull();
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '150');
    expect(screen.queryByLabelText('Also record payment')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      status: 'planned', confirmationNumber: null, journeyPrices: [{ elementId: 'el-1', priceCash: 150, pricePoints: null }],
    })));
    expect(api.createBooking.mock.calls[0][1]).not.toHaveProperty('firstTransaction');
  }, 15000);

  it('prefills per-person prices when editing and still shows what is owed', async () => {
    const user = userEvent.setup();
    const priced = makeBooking({
      dueAtBookingCash: 754.4, dueLaterCash: 70,
      journeyPrices: [{ elementId: 'el-1', priceCash: 5.6, pricePoints: 12000, travelerPrices: [] }],
    });
    renderCard({ bookings: [priced, b2] });
    expect(screen.getByText('Remaining $824.40 (incl. $754.40 due at booking)')).toBeTruthy();
    await user.click(screen.getAllByRole('button', { name: /edit booking/i })[0]);
    expect((screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points') as HTMLInputElement).value).toBe('12000');
    expect(screen.queryByLabelText('Also record payment')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.updateBooking).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      journeyPrices: [
        { elementId: 'el-1', priceCash: 5.6, pricePoints: 12000 },
        { elementId: 'el-2', priceCash: null, pricePoints: null },
      ],
    })));
  }, 15000);

  it('keeps an older booking\'s totals when no per-person prices are entered', async () => {
    const user = userEvent.setup();
    renderCard({ bookings: [makeBooking({ dueAtBookingCash: 754.4 }), b2] });
    await user.click(screen.getAllByRole('button', { name: /edit booking/i })[0]);
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.updateBooking).toHaveBeenCalled());
    expect(api.updateBooking.mock.calls[0][2]).not.toHaveProperty('journeyPrices');
  }, 15000);
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/BookingCard.test.tsx`
Expected: FAIL. The form still has the advertised and `PriceEntry` fields, and has no status control.

- [ ] **Step 3: Rewrite `client/src/components/BookingForm.tsx`**

```tsx
import { useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, Group, Paper, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { FirstPaymentFields } from './FirstPaymentFields';
import { JourneyPriceGrid } from './JourneyPriceGrid';
import { emptyFirstPayment, firstTransactionForDues } from '../utils/priceEntry';
import { formatPrice } from '../utils/flightRows';
import { JourneyGridValue, gridDues, gridFromBooking, gridPayload, syncGrid, validateGrid } from '../utils/journeyPrices';
import { bookedTravelers, bookingLabel, flightOptionLabel, sortFlightsByDate } from '../utils/bookingCoverage';

interface BookingFormProps {
  tripId: string;
  elements: TripElement[];
  participants: TripParticipant[];
  bookings: Booking[];
  booking?: Booking;
  defaultElementId?: string;
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}

type CreateStatus = 'planned' | 'booked';

const STATUS_OPTIONS = [
  { label: 'Planned', value: 'planned' },
  { label: 'Booked', value: 'booked' },
];

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter(x => x !== id) : [...list, id];
}

// Edit mode when `booking` is given; otherwise creates a booking pre-checked for `defaultElementId`.
export function BookingForm({
  tripId, elements, participants, bookings, booking, defaultElementId, onParticipantsChanged, onSaved, onCancel,
}: BookingFormProps) {
  const flights = useMemo(() => sortFlightsByDate(elements), [elements]);
  const [status, setStatus] = useState<CreateStatus>('booked');
  const planned = booking ? booking.status === 'planned' : status === 'planned';
  const [confirmationNumber, setConfirmationNumber] = useState(booking?.confirmationNumber ?? '');
  const [loyaltyProgram, setLoyaltyProgram] = useState(booking?.loyaltyProgram ?? '');
  const [grid, setGrid] = useState<JourneyGridValue>(() => gridFromBooking(booking, booking?.elementIds ?? [], booking?.travelerIds ?? []));
  const [firstPayment, setFirstPayment] = useState(() => emptyFirstPayment());
  const [notes, setNotes] = useState(booking?.notes ?? '');
  const [elementIds, setElementIds] = useState<string[]>(() => {
    const initial = booking ? booking.elementIds : defaultElementId ? [defaultElementId] : [];
    // Defensive: drop ids for flights that no longer exist (e.g. soft-deleted) so a stale
    // id with no checkbox can't silently be resubmitted on save.
    return initial.filter(id => flights.some(f => f.id === id));
  });
  const [travelerIds, setTravelerIds] = useState<string[]>(() => {
    if (booking) return booking.travelerIds;
    const taken = bookedTravelers(bookings, defaultElementId ? [defaultElementId] : []);
    return participants.filter(p => !taken.has(p.id)).map(p => p.id);
  });
  const [newTravelerName, setNewTravelerName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const taken = bookedTravelers(bookings, elementIds, booking?.id);
  // The grid follows the ticked flights (in date order) and travelers; typed values survive unticking.
  const journeyIds = flights.filter(f => elementIds.includes(f.id)).map(f => f.id);
  const priced = syncGrid(grid, journeyIds, travelerIds);
  const extraTravelers = newTravelerName.trim() ? 1 : 0;
  const dues = gridDues(priced, [...travelerIds, ...(extraTravelers ? ['__new'] : [])]);
  const dueLabel = formatPrice(dues.dueAtBookingCash, dues.dueAtBookingPoints);
  const offerPayment = !booking && !planned && Boolean(dueLabel);

  const save = async () => {
    if (elementIds.length === 0) {
      setError('Select at least one flight');
      return;
    }
    if (travelerIds.length === 0 && !newTravelerName.trim()) {
      setError('Select or add at least one traveler');
      return;
    }
    const priceProblem = validateGrid(priced);
    if (priceProblem) {
      setError(priceProblem);
      return;
    }
    // Older bookings may have totals but no per-person prices; don't wipe them by saving an empty grid.
    const pricesEntered = dues.dueAtBookingCash != null || dues.dueAtBookingPoints != null;
    const sendPrices = !booking || pricesEntered || (booking.journeyPrices?.length ?? 0) > 0;
    try {
      setSaving(true);
      setError(null);
      const ids = [...travelerIds];
      if (newTravelerName.trim()) {
        const created = await tripApi.createParticipant(tripId, { displayName: newTravelerName.trim() });
        onParticipantsChanged([...participants, created]);
        // Keep the new traveler selected and clear the name so a retry doesn't create them twice.
        setTravelerIds(prev => [...prev, created.id]);
        setNewTravelerName('');
        ids.push(created.id);
      }
      const payload = {
        confirmationNumber: planned && !booking ? null : confirmationNumber.trim() || null,
        loyaltyProgram: loyaltyProgram.trim() || null,
        notes: notes.trim() || null,
        ...(sendPrices ? { journeyPrices: gridPayload(priced) } : {}),
        elementIds,
        travelerIds: ids,
      };
      if (booking) {
        await tripApi.updateBooking(tripId, booking.id, payload);
      } else {
        const firstTransaction = offerPayment ? firstTransactionForDues(firstPayment, dues) : undefined;
        await tripApi.createBooking(tripId, { ...payload, status, ...(firstTransaction ? { firstTransaction } : {}) });
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save booking');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper withBorder p="sm" mt="xs">
      {error && <Alert color="red" mb="xs">{error}</Alert>}
      {!booking && (
        <SegmentedControl
          aria-label="Booking status" fullWidth size="xs" mb="xs" data={STATUS_OPTIONS}
          value={status} onChange={v => setStatus(v as CreateStatus)}
        />
      )}
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        {!planned && <TextInput label="Confirmation number" value={confirmationNumber} onChange={e => setConfirmationNumber(e.currentTarget.value)} />}
        <TextInput label="Loyalty program" value={loyaltyProgram} onChange={e => setLoyaltyProgram(e.currentTarget.value)} />
      </SimpleGrid>
      <Textarea mt="xs" label="Notes" autosize minRows={1} value={notes} onChange={e => setNotes(e.currentTarget.value)} />

      <Text size="sm" fw={600} mt="sm">Flights</Text>
      <Stack gap={6} mt={4}>
        {flights.map(flight => (
          <Checkbox
            key={flight.id}
            label={flightOptionLabel(flight)}
            checked={elementIds.includes(flight.id)}
            onChange={() => setElementIds(prev => toggle(prev, flight.id))}
          />
        ))}
      </Stack>

      <Text size="sm" fw={600} mt="sm">Travelers</Text>
      <Group gap="sm" mt={4}>
        {participants.map(p => {
          const other = taken.get(p.id);
          const checked = travelerIds.includes(p.id);
          return (
            <Checkbox
              key={p.id}
              label={other ? `${p.displayName} (on ${bookingLabel(other)})` : p.displayName}
              checked={checked}
              disabled={Boolean(other) && !checked}
              onChange={() => setTravelerIds(prev => toggle(prev, p.id))}
            />
          );
        })}
      </Group>
      <TextInput
        mt="xs"
        label="+ New traveler"
        placeholder="Name of traveler not yet on the trip"
        value={newTravelerName}
        onChange={e => setNewTravelerName(e.currentTarget.value)}
      />

      <Box mt="sm">
        <JourneyPriceGrid
          value={priced}
          onChange={setGrid}
          flights={flights}
          travelers={participants.filter(p => travelerIds.includes(p.id))}
          extraTravelers={extraTravelers}
        />
      </Box>
      {offerPayment && (
        <Box mt="xs">
          <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} amountLabel={dueLabel} />
        </Box>
      )}

      <Group mt="sm" justify="flex-end">
        <Button variant="default" size="xs" onClick={onCancel}>Cancel</Button>
        <Button size="xs" onClick={save} loading={saving}>Save booking</Button>
      </Group>
    </Paper>
  );
}
```

Notes:
- `bookedTravelers` must ignore cancelled bookings (Task 22). Until then, a cancelled booking's travelers still show "(on …)"; no test here depends on that.
- `gridDues` counts the not-yet-created traveler (`'__new'`) at the journey default, which matches what the server computes once the traveler exists.

- [ ] **Step 4: Run the tests**

Run: `npx vitest --run client/src/__tests__/BookingCard.test.tsx client/src/__tests__/JourneyPriceGrid.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/BookingForm.tsx client/src/__tests__/BookingCard.test.tsx
git commit -m "feat(client): per-person flight prices and planned bookings in BookingForm

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 20: `RebookModal` and `MarkBookedModal`

Both dialogs collect "new booking" fields: per-person prices for flights, the stay booking sections for stays, plus **Also record payment**. That shared part lives in `utils/newBookingDraft.ts` and `components/NewBookingFields.tsx`.

**Files:**
- Create: `client/src/utils/newBookingDraft.ts`
- Create: `client/src/components/NewBookingFields.tsx`
- Create: `client/src/components/RebookModal.tsx`
- Create: `client/src/components/MarkBookedModal.tsx`
- Test: `client/src/__tests__/RebookModal.test.tsx`, `client/src/__tests__/MarkBookedModal.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

Create `client/src/__tests__/RebookModal.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { Booking, TripElement, TripParticipant } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { rebookBooking: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { tripApi } from '../api/tripApi';
import { RebookModal } from '../components/RebookModal';
import { todayLocal } from '../utils/priceEntry';

const today = todayLocal();
const people: TripParticipant[] = [
  { id: 'dad', tripId: 'trip-1', displayName: 'Dad', createdAt: '' },
  { id: 'mom', tripId: 'trip-1', displayName: 'Mom', createdAt: '' },
];
const base = {
  tripId: 'trip-1', advertisedPriceCash: null, advertisedPricePoints: null, notes: null, createdAt: '', updatedAt: '', status: 'booked' as const,
};
const flight: TripElement = { id: 'out', tripId: 'trip-1', elementType: 'flight', name: 'MCI → SAN', sortPosition: 0, createdAt: '', updatedAt: '' };
const flightBooking: Booking = {
  ...base, id: 'b1', confirmationNumber: 'ABC123', loyaltyProgram: 'Rapid Rewards', elementIds: ['out'], travelerIds: ['dad', 'mom'],
  actualTotalCash: 11.2, actualTotalPoints: 30000,
  journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 15000, travelerPrices: [] }],
};
const stay = {
  id: 'h1', tripId: 'trip-1', elementType: 'hotel', name: 'Casa', sortPosition: 0, createdAt: '', updatedAt: '',
  hotelDetails: { address: null, phone: null, website: null, checkInDate: '2027-03-01', checkInTime: null, checkOutDate: '2027-03-03', checkOutTime: null, destinationId: null },
} as TripElement;
const stayBooking: Booking = {
  ...base, id: 'b2', confirmationNumber: 'H-1', loyaltyProgram: null, elementIds: ['h1'], travelerIds: [],
  bookingSite: 'Expedia', siteItineraryNumber: 'IT-1', dueAtBookingCash: 500, payAt: 'booking', actualTotalCash: 500, actualTotalPoints: 0,
};

function renderModal(booking: Booking, elements: TripElement[]) {
  const onRebooked = vi.fn();
  const onClose = vi.fn();
  renderWithMantine(
    <RebookModal opened tripId="trip-1" booking={booking} elements={elements} participants={people} onClose={onClose} onRebooked={onRebooked} />,
  );
  return { onRebooked, onClose };
}

describe('RebookModal', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('rebooks a flight: cancels with a refund and books the same flights at the new price', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    const { onRebooked } = renderModal(flightBooking, [flight]);
    expect(await screen.findByText('Rebook ABC123', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Was 15,000 pts + $5.60/person')).toBeTruthy();
    expect((screen.getByLabelText('Confirmation number') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('MCI → SAN points') as HTMLInputElement).value).toBe('15000');
    fireEvent.change(screen.getByLabelText('Confirmation number'), { target: { value: 'NEW1' } });
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '12000' } });
    expect(screen.getByText('Total (2 travelers): 24,000 pts + $11.20')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalledWith('trip-1', 'b1', {
      cancel: { cancelledAt: today, refund: { amountCash: 11.2, amountPoints: 30000, transactionDate: today, paymentMethodId: null, notes: null } },
      booking: {
        confirmationNumber: 'NEW1', loyaltyProgram: 'Rapid Rewards',
        journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 12000 }],
        firstTransaction: { transactionDate: today, paymentMethodId: null },
      },
    }));
    await waitFor(() => expect(onRebooked).toHaveBeenCalledWith({ id: 'b9' }));
  });

  it('rebooks a stay with blank confirmation and itinerary numbers and the copied price', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal(stayBooking, [stay]);
    expect((await screen.findByLabelText('Hotel confirmation #') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Site itinerary #') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Total price (cash)') as HTMLInputElement).value).toBe('500');
    fireEvent.change(screen.getByLabelText('Hotel confirmation #'), { target: { value: 'H-2' } });
    fireEvent.change(screen.getByLabelText('Total price (cash)'), { target: { value: '450' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalledWith('trip-1', 'b2', {
      cancel: expect.objectContaining({ cancelledAt: today }),
      booking: expect.objectContaining({
        bookingSite: 'Expedia', siteItineraryNumber: null, confirmationNumber: 'H-2', dueAtBookingCash: 450,
        firstTransaction: { transactionDate: today, paymentMethodId: null },
      }),
    }));
  });

  it('checks the refund before calling the server', async () => {
    renderModal(flightBooking, [flight]);
    fireEvent.change(await screen.findByLabelText('Refund (cash)'), { target: { value: '99' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    expect(await screen.findByText('Refund is more than was paid')).toBeTruthy();
    expect(tripApi.rebookBooking).not.toHaveBeenCalled();
  });

  it('shows server errors', async () => {
    (tripApi.rebookBooking as any).mockRejectedValue(new Error('This booking was already rebooked'));
    renderModal(flightBooking, [flight]);
    fireEvent.click(await screen.findByRole('button', { name: 'Rebook' }));
    expect(await screen.findByText('This booking was already rebooked')).toBeTruthy();
  });
});
```

Create `client/src/__tests__/MarkBookedModal.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { Booking, TripElement, TripParticipant } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { markBooked: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { tripApi } from '../api/tripApi';
import { MarkBookedModal } from '../components/MarkBookedModal';
import { todayLocal } from '../utils/priceEntry';

const people: TripParticipant[] = [{ id: 'dad', tripId: 'trip-1', displayName: 'Dad', createdAt: '' }];
const base = {
  tripId: 'trip-1', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null, notes: null, createdAt: '', updatedAt: '',
  status: 'planned' as const, actualTotalCash: 0, actualTotalPoints: 0,
};
const flight: TripElement = { id: 'out', tripId: 'trip-1', elementType: 'flight', name: 'MCI → SAN', sortPosition: 0, createdAt: '', updatedAt: '' };
const stay = {
  id: 'h1', tripId: 'trip-1', elementType: 'hotel', name: 'Casa', sortPosition: 0, createdAt: '', updatedAt: '',
  hotelDetails: { address: null, phone: null, website: null, checkInDate: '2027-03-01', checkInTime: null, checkOutDate: '2027-03-03', checkOutTime: null, destinationId: null },
} as TripElement;

function renderModal(booking: Booking, elements: TripElement[]) {
  const onBooked = vi.fn();
  renderWithMantine(<MarkBookedModal opened tripId="trip-1" booking={booking} elements={elements} participants={people} onClose={() => {}} onBooked={onBooked} />);
  return { onBooked };
}

describe('MarkBookedModal', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('books a planned flight with its estimated prices and records the payment', async () => {
    (tripApi.markBooked as any).mockResolvedValue({ id: 'b1', status: 'booked' });
    const { onBooked } = renderModal({
      ...base, id: 'b1', confirmationNumber: null, elementIds: ['out'], travelerIds: ['dad'],
      journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [] }],
    }, [flight]);
    expect(await screen.findByText('Mark as booked', { selector: 'h2' })).toBeTruthy();
    expect((screen.getByLabelText('MCI → SAN points') as HTMLInputElement).value).toBe('12000');
    fireEvent.change(screen.getByLabelText('Confirmation number'), { target: { value: 'NEW1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    await waitFor(() => expect(tripApi.markBooked).toHaveBeenCalledWith('trip-1', 'b1', {
      confirmationNumber: 'NEW1', loyaltyProgram: null,
      journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 12000 }],
      firstTransaction: { transactionDate: todayLocal(), paymentMethodId: null },
    }));
    await waitFor(() => expect(onBooked).toHaveBeenCalled());
  });

  it('books a planned stay with the booking fields shown and no payment when unticked', async () => {
    (tripApi.markBooked as any).mockResolvedValue({ id: 'b2', status: 'booked' });
    renderModal({ ...base, id: 'b2', confirmationNumber: null, elementIds: ['h1'], travelerIds: [], dueAtBookingCash: 500, payAt: 'booking' }, [stay]);
    expect((await screen.findByLabelText('Total price (cash)') as HTMLInputElement).value).toBe('500');
    expect(screen.getByLabelText('Cancel by date')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Hotel confirmation #'), { target: { value: 'H-9' } });
    fireEvent.click(screen.getByLabelText('Also record payment'));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    await waitFor(() => expect(tripApi.markBooked).toHaveBeenCalled());
    const payload = (tripApi.markBooked as any).mock.calls[0][2];
    expect(payload).toMatchObject({ confirmationNumber: 'H-9', dueAtBookingCash: 500 });
    expect(payload).not.toHaveProperty('firstTransaction');
  });
});
```

- [ ] **Step 2: Register both in `vitest.config.ts`**

```ts
      'client/src/__tests__/RebookModal.test.tsx', // Cancel + new booking in one step
      'client/src/__tests__/MarkBookedModal.test.tsx', // Planned -> booked
```

- [ ] **Step 3: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx`
Expected: FAIL. The components cannot be resolved.

- [ ] **Step 4: Create `client/src/utils/newBookingDraft.ts`**

```ts
import { Booking, LifecycleBookingPayload, TripElement } from '../types/trip';
import { FirstPaymentDraft, dueAtBookingLabel, emptyFirstPayment, firstTransactionForDues, firstTransactionPayload, hasDueAtBooking } from './priceEntry';
import { JourneyGridValue, gridDues, gridFromBooking, gridPayload, validateGrid } from './journeyPrices';
import { StayDraft, stayDraftFromElement, stayPayload, validateStayDraft } from './stayDraft';
import { formatPrice } from './flightRows';
import { sortFlightsByDate } from './bookingCoverage';

export interface FlightBookingDraft {
  kind: 'flight';
  confirmationNumber: string;
  loyaltyProgram: string;
  grid: JourneyGridValue;
  travelerIds: string[];
  first: FirstPaymentDraft;
}

export interface StayBookingDraft {
  kind: 'stay';
  stay: StayDraft;
  first: FirstPaymentDraft;
}

export type NewBookingDraft = FlightBookingDraft | StayBookingDraft;

// `fresh` (rebook): confirmation and itinerary numbers start blank. Otherwise (mark as booked) they're kept.
export function newBookingDraft(booking: Booking, elements: TripElement[], { fresh }: { fresh: boolean }): NewBookingDraft {
  const stay = elements.find(e => e.elementType === 'hotel' && booking.elementIds.includes(e.id));
  if (stay) {
    const draft = stayDraftFromElement(stay, booking);
    return { kind: 'stay', stay: fresh ? { ...draft, confirmationNumber: '', siteItineraryNumber: '' } : draft, first: emptyFirstPayment() };
  }
  const journeyIds = sortFlightsByDate(elements).filter(f => booking.elementIds.includes(f.id)).map(f => f.id);
  return {
    kind: 'flight',
    confirmationNumber: fresh ? '' : booking.confirmationNumber ?? '',
    loyaltyProgram: booking.loyaltyProgram ?? '',
    grid: gridFromBooking(booking, journeyIds, booking.travelerIds),
    travelerIds: booking.travelerIds,
    first: emptyFirstPayment(),
  };
}

// What "Also record payment" would record; '' when nothing is due at booking.
export function newBookingDueLabel(d: NewBookingDraft): string {
  if (d.kind === 'stay') return hasDueAtBooking(d.stay.price) ? dueAtBookingLabel(d.stay.price) : '';
  const dues = gridDues(d.grid, d.travelerIds);
  return formatPrice(dues.dueAtBookingCash, dues.dueAtBookingPoints);
}

export function validateNewBooking(d: NewBookingDraft): string | null {
  return d.kind === 'stay' ? validateStayDraft(d.stay) : validateGrid(d.grid);
}

export function newBookingPayload(d: NewBookingDraft): LifecycleBookingPayload {
  if (d.kind === 'stay') {
    const firstTransaction = firstTransactionPayload(d.first, d.stay.price);
    return { ...stayPayload(d.stay).booking, ...(firstTransaction ? { firstTransaction } : {}) };
  }
  const firstTransaction = firstTransactionForDues(d.first, gridDues(d.grid, d.travelerIds));
  return {
    confirmationNumber: d.confirmationNumber.trim() || null,
    loyaltyProgram: d.loyaltyProgram.trim() || null,
    journeyPrices: gridPayload(d.grid),
    ...(firstTransaction ? { firstTransaction } : {}),
  };
}
```

- [ ] **Step 5: Create `client/src/components/NewBookingFields.tsx`**

```tsx
import { Box, SimpleGrid, Stack, TextInput } from '@mantine/core';
import { JourneyPrice, TripElement, TripParticipant } from '../types/trip';
import { NewBookingDraft, newBookingDueLabel } from '../utils/newBookingDraft';
import { StayDraft } from '../utils/stayDraft';
import { sortFlightsByDate } from '../utils/bookingCoverage';
import { FirstPaymentFields } from './FirstPaymentFields';
import { JourneyPriceGrid } from './JourneyPriceGrid';
import { StayBookingSection, StayCancellationSection, StayPriceSection } from './StayBookingFields';

interface NewBookingFieldsProps {
  value: NewBookingDraft;
  onChange: (value: NewBookingDraft) => void;
  elements: TripElement[];
  participants: TripParticipant[];
  /** Per-person prices on the booking being replaced. */
  previous?: JourneyPrice[];
}

export function NewBookingFields({ value, onChange, elements, participants, previous }: NewBookingFieldsProps) {
  const dueLabel = newBookingDueLabel(value);
  const payment = dueLabel
    ? <FirstPaymentFields value={value.first} onChange={first => onChange({ ...value, first })} amountLabel={dueLabel} />
    : null;

  if (value.kind === 'stay') {
    const current = value;
    const setStay = (stay: StayDraft) => onChange({ ...current, stay });
    return (
      <Stack gap={0}>
        <StayBookingSection draft={current.stay} onChange={setStay} />
        <StayPriceSection draft={current.stay} onChange={setStay} />
        <StayCancellationSection draft={current.stay} onChange={setStay} />
        {payment && <Box mt="sm">{payment}</Box>}
      </Stack>
    );
  }

  const current = value;
  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        <TextInput label="Confirmation number" value={current.confirmationNumber}
          onChange={e => onChange({ ...current, confirmationNumber: e.currentTarget.value })} />
        <TextInput label="Loyalty program" value={current.loyaltyProgram}
          onChange={e => onChange({ ...current, loyaltyProgram: e.currentTarget.value })} />
      </SimpleGrid>
      <JourneyPriceGrid
        value={current.grid}
        onChange={grid => onChange({ ...current, grid })}
        flights={sortFlightsByDate(elements)}
        travelers={participants.filter(p => current.travelerIds.includes(p.id))}
        previous={previous}
      />
      {payment}
    </Stack>
  );
}
```

- [ ] **Step 6: Create `client/src/components/RebookModal.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { Alert, Button, Divider, Group, Modal, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CancelDraft, cancelDraftFor, cancelPayload, validateCancelDraft } from '../utils/cancelDraft';
import { NewBookingDraft, newBookingDraft, newBookingPayload, validateNewBooking } from '../utils/newBookingDraft';
import { CancelFields } from './CancelFields';
import { NewBookingFields } from './NewBookingFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface RebookModalProps {
  opened: boolean;
  tripId: string;
  booking: Booking;
  /** The booking's flights (or its stay); extra elements are ignored. */
  elements: TripElement[];
  participants: TripParticipant[];
  onClose: () => void;
  onRebooked: (created: Booking) => void;
}

// Cancel the current booking (with refund) and book the same flights/stay again, in one step.
export function RebookModal({ opened, tripId, booking, elements, participants, onClose, onRebooked }: RebookModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [cancel, setCancel] = useState<CancelDraft>(() => cancelDraftFor(booking));
  const [draft, setDraft] = useState<NewBookingDraft>(() => newBookingDraft(booking, elements, { fresh: true }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useReportNestedModal(opened);

  useEffect(() => {
    if (!opened) return;
    setCancel(cancelDraftFor(booking));
    setDraft(newBookingDraft(booking, elements, { fresh: true }));
    setError(null);
    // Only reset when (re)opened for a booking; `elements` changes identity on every parent render.
  }, [opened, booking.id]);

  const submit = async () => {
    const problem = validateCancelDraft(cancel, booking) ?? validateNewBooking(draft);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      onRebooked(await tripApi.rebookBooking(tripId, booking.id, { cancel: cancelPayload(cancel), booking: newBookingPayload(draft) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rebook');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={booking.confirmationNumber ? `Rebook ${booking.confirmationNumber}` : 'Rebook'}
      size="lg"
      zIndex={300}
      fullScreen={isMobile}
      centered={!isMobile}
    >
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <Text size="sm" fw={700} mb={4}>Cancel current booking</Text>
      <CancelFields booking={booking} value={cancel} onChange={setCancel} />
      <Divider my="md" />
      <Text size="sm" fw={700} mb={4}>New booking</Text>
      <NewBookingFields value={draft} onChange={setDraft} elements={elements} participants={participants} previous={booking.journeyPrices} />
      <Group mt="md" justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>Back</Button>
        <Button onClick={submit} loading={saving}>Rebook</Button>
      </Group>
    </Modal>
  );
}
```

- [ ] **Step 7: Create `client/src/components/MarkBookedModal.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { Alert, Button, Group, Modal } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { NewBookingDraft, newBookingDraft, newBookingPayload, validateNewBooking } from '../utils/newBookingDraft';
import { NewBookingFields } from './NewBookingFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface MarkBookedModalProps {
  opened: boolean;
  tripId: string;
  booking: Booking;
  elements: TripElement[];
  participants: TripParticipant[];
  onClose: () => void;
  onBooked: (booking: Booking) => void;
}

// Turns a planned booking into a real one, pre-filled with the estimate.
export function MarkBookedModal({ opened, tripId, booking, elements, participants, onClose, onBooked }: MarkBookedModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState<NewBookingDraft>(() => newBookingDraft(booking, elements, { fresh: false }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useReportNestedModal(opened);

  useEffect(() => {
    if (!opened) return;
    setDraft(newBookingDraft(booking, elements, { fresh: false }));
    setError(null);
  }, [opened, booking.id]);

  const submit = async () => {
    const problem = validateNewBooking(draft);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      onBooked(await tripApi.markBooked(tripId, booking.id, newBookingPayload(draft)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark as booked');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Mark as booked" size="lg" zIndex={300} fullScreen={isMobile} centered={!isMobile}>
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <NewBookingFields value={draft} onChange={setDraft} elements={elements} participants={participants} />
      <Group mt="md" justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>Back</Button>
        <Button onClick={submit} loading={saving}>Mark as booked</Button>
      </Group>
    </Modal>
  );
}
```

`MarkBookedPayload` omits only `travelerIds`, which `newBookingPayload` never sets, so the `LifecycleBookingPayload` it returns is accepted.

- [ ] **Step 8: Run the tests**

Run: `npx vitest --run client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add client/src/utils/newBookingDraft.ts client/src/components/NewBookingFields.tsx client/src/components/RebookModal.tsx client/src/components/MarkBookedModal.tsx client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx vitest.config.ts
git commit -m "feat(client): rebook and mark-as-booked dialogs

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 21: Booking history, lifecycle actions in `BookingBlock`, chains in `BookingCard`

**Files:**
- Modify: `client/src/utils/bookingChain.ts` (add `formatYmd`, `previousBookingLine`)
- Modify: `client/src/utils/journeyPrices.ts` (add `journeyPriceLines`)
- Create: `client/src/components/BookingHistory.tsx`
- Modify: `client/src/components/BookingBlock.tsx` (full rewrite below)
- Modify: `client/src/components/BookingCard.tsx`
- Test: `client/src/__tests__/bookingChain.test.ts`, `client/src/__tests__/journeyPrices.test.ts`, `client/src/__tests__/BookingCard.test.tsx`

- [ ] **Step 1: Write the failing helper tests**

Append to `client/src/__tests__/bookingChain.test.ts` (add `formatYmd, previousBookingLine` to the import):

```ts
describe('previousBookingLine', () => {
  it('shows gross paid, refunded and the cancellation date', () => {
    expect(formatYmd('2027-01-05')).toBe('Jan 5, 2027');
    expect(previousBookingLine(b('x', { status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 460 })))
      .toBe('Paid $480.00 · Refunded $460.00 · Cancelled Jan 5, 2027');
    expect(previousBookingLine(b('y', { status: 'cancelled', cancelledAt: '2027-01-05' }))).toBe('Paid $0.00 · Cancelled Jan 5, 2027');
  });
});
```

Append to `client/src/__tests__/journeyPrices.test.ts` (add `journeyPriceLines` to the import, and `TripElement` to the types import):

```ts
describe('journeyPriceLines', () => {
  it('names each flight and skips journeys without a price', () => {
    const elements = [{ id: 'out', name: 'MCI → SAN' }, { id: 'back', name: 'SAN → MCI' }] as TripElement[];
    const priced = booking({ journeyPrices: [
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [] },
      { elementId: 'back', priceCash: null, pricePoints: null, travelerPrices: [] },
    ] });
    expect(journeyPriceLines(priced, elements)).toEqual(['MCI → SAN 12,000 pts + $5.60/person']);
  });
});
```

- [ ] **Step 2: Write the failing component tests**

In `client/src/__tests__/BookingCard.test.tsx`:

1. Add to the mocked `tripApi` object: `cancelBooking: vi.fn(), uncancelBooking: vi.fn(), rebookBooking: vi.fn(), markBooked: vi.fn(),`.
2. Append inside `describe('BookingCard', …)`:

```ts
  it('shows per-person prices, and Rebook / Cancel booking on a booked booking', async () => {
    const user = userEvent.setup();
    renderCard({ bookings: [makeBooking({ journeyPrices: [{ elementId: 'el-1', priceCash: 5.6, pricePoints: 12000, travelerPrices: [] }] })] });
    expect(screen.getByText('DEN → MCO 12,000 pts + $5.60/person')).toBeTruthy();
    expect(screen.queryByText('Planned')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByRole('dialog', { name: 'Cancel booking ABC123' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(screen.getByRole('button', { name: 'Rebook' }));
    expect(await screen.findByRole('dialog', { name: 'Rebook ABC123' })).toBeTruthy();
  }, 15000);

  it('offers Mark as booked on a planned booking and hides Remaining', async () => {
    const user = userEvent.setup();
    renderCard({ bookings: [makeBooking({ status: 'planned', confirmationNumber: null, dueAtBookingCash: 100 })] });
    expect(screen.getByText('Planned')).toBeTruthy();
    expect(screen.queryByText(/Remaining/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rebook' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Mark as booked' }));
    expect(await screen.findByRole('dialog', { name: 'Mark as booked' })).toBeTruthy();
  }, 15000);

  it('a cancelled booking: status line, undo, late refunds and notes-only edit', async () => {
    const user = userEvent.setup();
    api.uncancelBooking.mockResolvedValue({});
    const { onBookingsChanged } = renderCard({ bookings: [makeBooking({ status: 'cancelled', cancelledAt: '2027-01-05' })] });
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(screen.getByText('Paid $0.00 · Cancelled Jan 5, 2027')).toBeTruthy();
    expect(await screen.findByRole('button', { name: '+ Refund' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Edit booking' }));
    expect(screen.queryByLabelText('Confirmation number')).toBeNull();
    await user.type(screen.getByLabelText('Booking notes'), 'Fee $20');
    await user.click(screen.getByRole('button', { name: 'Save notes' }));
    await waitFor(() => expect(api.updateBooking).toHaveBeenCalledWith('trip-1', 'b1', { notes: 'Fee $20' }));

    await user.click(screen.getByRole('button', { name: 'Undo cancel' }));
    await waitFor(() => expect(api.uncancelBooking).toHaveBeenCalledWith('trip-1', 'b1'));
    expect(onBookingsChanged).toHaveBeenCalled();
  }, 15000);

  it('shows why undo cancel failed', async () => {
    const user = userEvent.setup();
    api.uncancelBooking.mockRejectedValue(new Error('This booking was rebooked'));
    renderCard({ bookings: [makeBooking({ status: 'cancelled', cancelledAt: '2027-01-05' })] });
    await user.click(screen.getByRole('button', { name: 'Undo cancel' }));
    expect(await screen.findByText('This booking was rebooked')).toBeTruthy();
  });

  it('shows only the current booking of a rebook chain, with savings and previous bookings', async () => {
    const user = userEvent.setup();
    const old = makeBooking({
      id: 'b-old', confirmationNumber: 'OLD111', status: 'cancelled', cancelledAt: '2027-01-05', elementIds: ['el-1'],
      dueAtBookingCash: 480, actualTotalCash: 20, refundedCash: 460,
    });
    const current = makeBooking({
      id: 'b-new', confirmationNumber: 'NEW222', replacesBookingId: 'b-old', elementIds: ['el-1'],
      dueAtBookingCash: 420, actualTotalCash: 420,
    });
    renderCard({ bookings: [old, current] });
    expect(screen.getByText('NEW222')).toBeTruthy();
    expect(screen.queryByText('OLD111')).toBeNull();
    expect(screen.getByText('Rebooked 1× · Saved $40.00 (fees $20.00)')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Previous bookings (1)' }));
    expect(screen.getByText('OLD111')).toBeTruthy();
    expect(screen.getByText('Paid $480.00 · Refunded $460.00 · Cancelled Jan 5, 2027')).toBeTruthy();
  }, 15000);

  it('lists active bookings before cancelled ones', () => {
    const cancelled = makeBooking({ id: 'b-c', confirmationNumber: 'CCC', status: 'cancelled', cancelledAt: '2027-01-05' });
    const booked = makeBooking({ id: 'b-b', confirmationNumber: 'BBB', travelerIds: ['p2'] });
    renderCard({ bookings: [cancelled, booked] });
    const names = screen.getAllByText(/^(BBB|CCC)$/).map(n => n.textContent);
    expect(names).toEqual(['BBB', 'CCC']);
  });
```

- [ ] **Step 3: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/bookingChain.test.ts client/src/__tests__/journeyPrices.test.ts client/src/__tests__/BookingCard.test.tsx`
Expected: FAIL. The helpers are missing and `BookingBlock` has no lifecycle actions.

- [ ] **Step 4: Add the helpers**

Append to `client/src/utils/bookingChain.ts`:

```ts
// "2027-01-05" -> "Jan 5, 2027"
export function formatYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// "Paid $480.00 · Refunded $460.00 · Cancelled Jan 5, 2027". Paid is before refunds.
export function previousBookingLine(b: Booking): string {
  const refundedCash = b.refundedCash ?? 0;
  const refundedPoints = b.refundedPoints ?? 0;
  const parts = [`Paid ${formatPrice(round2(b.actualTotalCash + refundedCash), b.actualTotalPoints + refundedPoints) || '$0.00'}`];
  const refunded = formatPrice(refundedCash, refundedPoints);
  if (refunded) parts.push(`Refunded ${refunded}`);
  if (b.cancelledAt) parts.push(`Cancelled ${formatYmd(b.cancelledAt)}`);
  return parts.join(' · ');
}
```

Append to `client/src/utils/journeyPrices.ts` (and add `TripElement` to its `../types/trip` import):

```ts
// "MCI → SAN 12,000 pts + $5.60/person" for each priced journey.
export function journeyPriceLines(booking: Booking, elements: TripElement[]): string[] {
  return (booking.journeyPrices ?? []).flatMap(j => {
    const label = journeyPriceLabel(j);
    if (!label) return [];
    const name = elements.find(e => e.id === j.elementId)?.name ?? 'Flight';
    return [`${name} ${label}/person`];
  });
}
```

- [ ] **Step 5: Create `client/src/components/BookingHistory.tsx`**

```tsx
import { useState } from 'react';
import { Box, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { Booking, TripElement } from '../types/trip';
import { bookingTotal, chainFor, chainSavings, previousBookingLine } from '../utils/bookingChain';
import { journeyPriceLines } from '../utils/journeyPrices';
import { formatPrice } from '../utils/flightRows';
import { BookingTransactionList } from './BookingTransactionList';

interface BookingHistoryProps {
  tripId: string;
  booking: Booking;
  /** The whole trip's bookings (the chain is found through them). */
  bookings: Booking[];
  elements: TripElement[];
  refreshKey?: number;
  onChanged: () => Promise<void> | void;
}

// Savings line plus a collapsed list of the bookings this one replaced. Renders nothing for a booking that was never rebooked.
export function BookingHistory({ tripId, booking, bookings, elements, refreshKey = 0, onChanged }: BookingHistoryProps) {
  const [open, setOpen] = useState(false);
  const [transactionsFor, setTransactionsFor] = useState<string | null>(null);
  const chain = chainFor(booking, bookings);
  const savings = chainSavings(chain);
  if (!savings) return null;
  const previous = chain.slice(0, -1).reverse();

  return (
    <Box mt={4}>
      <Text size="sm" fw={600} c="teal">{savings.label}</Text>
      <Button variant="subtle" size="compact-xs" px={0} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {`Previous bookings (${previous.length})`}
      </Button>
      {open && (
        <Stack gap={4} mt={4}>
          {previous.map(b => {
            const prices = journeyPriceLines(b, elements);
            const total = bookingTotal(b);
            const totalLabel = formatPrice(total.cash, total.points);
            return (
              <Paper key={b.id} withBorder p={6}>
                <Group justify="space-between" wrap="nowrap">
                  <Text size="sm" fw={600}>{b.confirmationNumber || 'No confirmation number'}</Text>
                  <Button size="compact-xs" variant="subtle" onClick={() => setTransactionsFor(id => (id === b.id ? null : b.id))}>
                    Transactions
                  </Button>
                </Group>
                {prices.length > 0
                  ? prices.map(line => <Text key={line} size="xs" c="dimmed">{line}</Text>)
                  : totalLabel && <Text size="xs" c="dimmed">{`Total ${totalLabel}`}</Text>}
                <Text size="xs">{previousBookingLine(b)}</Text>
                {transactionsFor === b.id && (
                  <BookingTransactionList tripId={tripId} bookingId={b.id} addKind="refund" refreshKey={refreshKey} onChanged={onChanged} />
                )}
              </Paper>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}
```

- [ ] **Step 6: Rewrite `client/src/components/BookingBlock.tsx`**

```tsx
import { useEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Group, Paper, Stack, Text, Textarea } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { BookingForm } from './BookingForm';
import { BookingHistory } from './BookingHistory';
import { BookingTransactionList } from './BookingTransactionList';
import { CancelBookingModal } from './CancelBookingModal';
import { MarkBookedModal } from './MarkBookedModal';
import { RebookModal } from './RebookModal';
import { bookingMoneyLine } from '../utils/bookingSummary';
import { paymentSummary } from '../utils/lodging';
import { flightDateLabel, sortFlightsByDate } from '../utils/bookingCoverage';
import { formatLegLine } from '../utils/flightLegs';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, bookingStatus } from '../utils/elementStatus';
import { previousBookingLine } from '../utils/bookingChain';
import { journeyPriceLines } from '../utils/journeyPrices';

interface BookingBlockProps {
  tripId: string;
  booking: Booking;
  bookings: Booking[];
  elements: TripElement[];
  participants: TripParticipant[];
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  refreshKey: number;
  onChanged: () => Promise<void> | void;
  onEditingChange: (editing: boolean) => void;
  actionsDisabled?: boolean;
}

type Dialog = 'cancel' | 'rebook' | 'book' | null;

export function BookingBlock({
  tripId, booking, bookings, elements, participants, onParticipantsChanged, refreshKey, onChanged, onEditingChange, actionsDisabled,
}: BookingBlockProps) {
  const [editing, setEditing] = useState(false);
  // Cancelled bookings only allow editing notes.
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [transactionFormOpen, setTransactionFormOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [transactionCount, setTransactionCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;

  const status = bookingStatus(booking);
  const anyEditing = editing || transactionFormOpen || dialog !== null || notesDraft !== null;
  useEffect(() => {
    onEditingChangeRef.current(anyEditing);
  }, [anyEditing]);
  useEffect(() => () => onEditingChangeRef.current(false), []);

  const remove = async () => {
    try {
      setDeleting(true);
      setError(null);
      await tripApi.deleteBooking(tripId, booking.id);
      await onChanged();
    } catch (err) {
      setConfirmingDelete(false);
      setError(err instanceof Error ? err.message : 'Failed to delete booking');
    } finally {
      setDeleting(false);
    }
  };

  const undoCancel = async () => {
    try {
      setError(null);
      await tripApi.uncancelBooking(tripId, booking.id);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to undo cancel');
    }
  };

  const saveNotes = async () => {
    if (notesDraft === null) return;
    try {
      setSavingNotes(true);
      setError(null);
      await tripApi.updateBooking(tripId, booking.id, { notes: notesDraft.trim() || null });
      setNotesDraft(null);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save notes');
    } finally {
      setSavingNotes(false);
    }
  };

  const dialogDone = async () => {
    setDialog(null);
    await onChanged();
  };

  if (editing) {
    return (
      <BookingForm
        tripId={tripId}
        elements={elements}
        participants={participants}
        bookings={bookings}
        booking={booking}
        onParticipantsChanged={onParticipantsChanged}
        onSaved={async () => {
          setEditing(false);
          await onChanged();
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  const conf = booking.confirmationNumber;
  const covered = sortFlightsByDate(elements.filter(e => booking.elementIds.includes(e.id)));
  const travelerNames = booking.travelerIds.map(id => participants.find(p => p.id === id)?.displayName ?? 'Unknown traveler');
  const deletePrompt = `Delete ${conf ? `booking ${conf}` : 'this booking'}${
    transactionCount > 0 ? ` and its ${transactionCount} transaction${transactionCount === 1 ? '' : 's'}` : ''
  }?`;
  const summary = status === 'booked' ? paymentSummary(booking) : null;

  return (
    <Paper withBorder p="xs" mt="xs">
      {error && <Alert color="red" mb="xs">{error}</Alert>}
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
        <Group gap="xs">
          <Text fw={700}>{conf || 'No confirmation number'}</Text>
          {status !== 'booked' && (
            <Badge color={ELEMENT_STATUS_COLOR[status]} variant="light" size="sm">{ELEMENT_STATUS_LABEL[status]}</Badge>
          )}
          {travelerNames.map((name, index) => (
            <Badge key={`${name}-${index}`} variant="outline" tt="none" size="sm">{name}</Badge>
          ))}
        </Group>
        <Group gap={2} wrap="nowrap">
          <ActionIcon
            variant="subtle"
            size="lg"
            aria-label="Edit booking"
            disabled={actionsDisabled}
            onClick={() => {
              setConfirmingDelete(false);
              setError(null);
              if (status === 'cancelled') setNotesDraft(booking.notes ?? '');
              else setEditing(true);
            }}
          >
            <IconPencil size={16} />
          </ActionIcon>
          <ActionIcon variant="subtle" color="red" size="lg" aria-label="Delete booking" disabled={actionsDisabled} onClick={() => setConfirmingDelete(true)}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      </Group>

      <Group gap={4} mt={4}>
        {status === 'booked' && (
          <>
            <Button size="compact-xs" variant="light" disabled={actionsDisabled} onClick={() => setDialog('rebook')}>Rebook</Button>
            <Button size="compact-xs" variant="light" color="red" disabled={actionsDisabled} onClick={() => setDialog('cancel')}>Cancel booking</Button>
          </>
        )}
        {status === 'planned' && (
          <Button size="compact-xs" variant="light" disabled={actionsDisabled} onClick={() => setDialog('book')}>Mark as booked</Button>
        )}
        {status === 'cancelled' && (
          <Button size="compact-xs" variant="light" disabled={actionsDisabled} onClick={undoCancel}>Undo cancel</Button>
        )}
      </Group>

      {confirmingDelete && (
        <Group gap="xs" mt={4}>
          <Text size="sm">{deletePrompt}</Text>
          <Button size="compact-xs" color="red" onClick={remove} loading={deleting}>Confirm</Button>
          <Button size="compact-xs" variant="default" onClick={() => setConfirmingDelete(false)}>Cancel</Button>
        </Group>
      )}

      {notesDraft !== null && (
        <Stack gap={4} mt={4}>
          <Textarea label="Booking notes" autosize minRows={2} value={notesDraft} onChange={e => setNotesDraft(e.currentTarget.value)} />
          <Group gap="xs" justify="flex-end">
            <Button size="compact-xs" variant="default" onClick={() => setNotesDraft(null)}>Cancel</Button>
            <Button size="compact-xs" onClick={saveNotes} loading={savingNotes}>Save notes</Button>
          </Group>
        </Stack>
      )}

      {journeyPriceLines(booking, elements).map(line => <Text key={line} size="sm">{line}</Text>)}
      <Text size="sm" c="dimmed">{status === 'cancelled' ? previousBookingLine(booking) : bookingMoneyLine(booking)}</Text>
      {summary && (summary.remainingCash > 0 || summary.remainingPoints > 0) && <Text size="sm" fw={600}>{summary.label}</Text>}
      <BookingHistory tripId={tripId} booking={booking} bookings={bookings} elements={elements} refreshKey={refreshKey} onChanged={onChanged} />

      {covered.length > 0 && (
        <>
          <Text size="xs" c="dimmed" mt={2}>
            {`Covers: ${covered.map(f => (flightDateLabel(f) ? `${f.name} (${flightDateLabel(f)})` : f.name)).join(' · ')}`}
          </Text>
          <Stack gap={0} pl="sm" mt={2}>
            {covered.flatMap(f => f.legs ?? []).map(leg => (
              <Text key={leg.id} size="xs">{formatLegLine(leg)}</Text>
            ))}
          </Stack>
        </>
      )}

      <BookingTransactionList
        tripId={tripId}
        bookingId={booking.id}
        addKind={status === 'cancelled' ? 'refund' : 'payment'}
        refreshKey={refreshKey}
        onChanged={onChanged}
        onCountChange={setTransactionCount}
        onEditingChange={setTransactionFormOpen}
      />

      {dialog === 'cancel' && (
        <CancelBookingModal opened tripId={tripId} booking={booking} onClose={() => setDialog(null)} onCancelled={dialogDone} />
      )}
      {dialog === 'rebook' && (
        <RebookModal
          opened tripId={tripId} booking={booking} elements={elements} participants={participants}
          onClose={() => setDialog(null)} onRebooked={dialogDone}
        />
      )}
      {dialog === 'book' && (
        <MarkBookedModal
          opened tripId={tripId} booking={booking} elements={elements} participants={participants}
          onClose={() => setDialog(null)} onBooked={dialogDone}
        />
      )}
    </Paper>
  );
}
```

The notes textarea is labelled "Booking notes" so it can't be confused with a refund's "Notes" field.

- [ ] **Step 7: Show chain heads, active first, in `client/src/components/BookingCard.tsx`**

1. Add imports:

```ts
import { chainHeads } from '../utils/bookingChain';
import { bookingStatus } from '../utils/elementStatus';
```

2. Below the imports add:

```ts
const STATUS_ORDER = { booked: 0, planned: 1, cancelled: 2 } as const;
```

3. Replace `const mine = bookings.filter(b => b.elementIds.includes(elementId));` with:

```ts
  const mine = bookings.filter(b => b.elementIds.includes(elementId));
  // Replaced bookings appear under their replacement's "Previous bookings".
  const shown = chainHeads(mine).sort((a, b) => STATUS_ORDER[bookingStatus(a)] - STATUS_ORDER[bookingStatus(b)]);
```

4. Change `{mine.map(booking => (` to `{shown.map(booking => (`.

- [ ] **Step 8: Run the tests**

Run: `npx vitest --run client/src/__tests__/bookingChain.test.ts client/src/__tests__/journeyPrices.test.ts client/src/__tests__/BookingCard.test.tsx`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add client/src/utils/bookingChain.ts client/src/utils/journeyPrices.ts client/src/components/BookingHistory.tsx client/src/components/BookingBlock.tsx client/src/components/BookingCard.tsx client/src/__tests__/bookingChain.test.ts client/src/__tests__/journeyPrices.test.ts client/src/__tests__/BookingCard.test.tsx
git commit -m "feat(client): cancel, rebook, mark booked and booking history on flight bookings

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 22: Row models and totals respect booking status

**Files:**
- Modify: `client/src/utils/bookingCoverage.ts` (`bookedTravelers`)
- Modify: `client/src/utils/flightRows.ts` (`FlightRow`, `buildFlightRows`, `flightTotals`)
- Modify: `client/src/utils/lodgingRows.ts` (`LodgingRow`, `stayBooking`, `buildLodgingRows`, `lodgingTotals`)
- Modify: `client/src/components/FlightsSection.tsx` (drop the "(shared)" hint)
- Test: `client/src/__tests__/bookingCoverage.test.ts`, `client/src/__tests__/flightRows.test.ts`, `client/src/__tests__/lodgingRows.test.ts`, `client/src/__tests__/FlightsSection.test.tsx`, `client/src/__tests__/LodgingSection.test.tsx`

Status rules (spec §1.7, §1.8, §2.3, §4.6):
- Cancelled bookings no longer "hold" a traveler on a flight.
- A flight row's price is the per-person journey price from each non-cancelled booking. The "(shared)" hint goes away because prices are now per journey.
- Every row carries the element's derived `status`. Task 23 uses it to split the lists.
- Band totals, Remaining and cancel-by highlights count **booked** bookings only.

- [ ] **Step 1: Write the failing tests**

`client/src/__tests__/bookingCoverage.test.ts`: append inside `describe('bookingCoverage', …)`:

```ts
  it('ignores cancelled bookings when checking who is already booked', () => {
    const cancelled = { ...booking('b-c', ['f1'], ['p1'], 'OLD'), status: 'cancelled' as const };
    const planned = { ...booking('b-p', ['f1'], ['p2']), status: 'planned' as const };
    expect([...bookedTravelers([cancelled, planned], ['f1']).keys()]).toEqual(['p2']);
    expect(unbookedTravelers([cancelled, planned], 'f1', people).map(p => p.id)).toEqual(['p1']);
  });
```

`client/src/__tests__/flightRows.test.ts`:

1. Replace the whole `it('uses linked bookings for price, confirmation, count and shared flag', …)` test with:

```ts
  it('uses non-cancelled bookings for per-person price, confirmation and count', () => {
    const roundTrip = booking('b1', ['el-1', 'el-2'], {
      confirmationNumber: 'ABC123',
      journeyPrices: [
        { elementId: 'el-1', priceCash: 5.6, pricePoints: 14000, travelerPrices: [] },
        { elementId: 'el-2', priceCash: 5.6, pricePoints: 9000, travelerPrices: [] },
      ],
    });
    const solo = booking('b2', ['el-1'], {
      confirmationNumber: 'QRS456', journeyPrices: [{ elementId: 'el-1', priceCash: 5.6, pricePoints: null, travelerPrices: [] }],
    });
    const cancelled = booking('b3', ['el-1'], {
      confirmationNumber: 'OLD999', status: 'cancelled', journeyPrices: [{ elementId: 'el-1', priceCash: 900, pricePoints: null, travelerPrices: [] }],
    });
    const rows = buildFlightRows([outbound, inbound], [roundTrip, solo, cancelled]);
    expect(rows[0]).toMatchObject({ confirmation: 'ABC123, QRS456', priceLabel: '14,000 pts + $5.60 · $5.60', bookingCount: 2, status: 'booked' });
    expect(rows[1]).toMatchObject({ confirmation: 'ABC123', priceLabel: '9,000 pts + $5.60', bookingCount: 1 });
  });

  it('gives each row its element status; cancelled-only flights still show their bookings', () => {
    const planned = booking('b1', ['el-1'], { status: 'planned', journeyPrices: [{ elementId: 'el-1', priceCash: 120, pricePoints: null, travelerPrices: [] }] });
    const cancelled = booking('b2', ['el-2'], { status: 'cancelled', confirmationNumber: 'OLD1' });
    const dismissed = flight('el-5', 'Maybe', [], { dismissedAt: '2027-01-05' });
    const rows = buildFlightRows([outbound, inbound, dismissed], [planned, cancelled]);
    expect(rows.map(r => [r.id, r.status])).toEqual([['el-1', 'planned'], ['el-2', 'cancelled'], ['el-5', 'dismissed']]);
    expect(rows[0].priceLabel).toBe('$120.00');
    expect(rows[1]).toMatchObject({ confirmation: 'OLD1', bookingCount: 1 });
  });
```

2. Replace the whole `describe('flightTotals', …)` block with:

```ts
describe('flightTotals', () => {
  const a = flight('el-1', 'A', []);
  const b = flight('el-2', 'B', []);

  it('sums booked bookings once each, from their dues', () => {
    const shared = booking('b1', ['el-1', 'el-2'], { dueAtBookingCash: 11.2, dueAtBookingPoints: 14000 });
    const other = booking('b2', ['el-2'], { dueAtBookingCash: 100, dueLaterCash: 20 });
    const unrelated = booking('b3', ['hotel-1'], { dueAtBookingCash: 999 });
    expect(flightTotals([a, b], [shared, other, unrelated])).toEqual({ cash: 131.2, points: 14000, label: '14,000 pts + $131.20' });
  });

  it('leaves out planned and cancelled bookings', () => {
    const planned = booking('b1', ['el-1'], { status: 'planned', dueAtBookingCash: 500 });
    const cancelled = booking('b2', ['el-1'], { status: 'cancelled', dueAtBookingCash: 480, actualTotalCash: 20 });
    const booked = booking('b3', ['el-1'], { status: 'booked', dueAtBookingCash: 420 });
    expect(flightTotals([a], [planned, cancelled, booked])).toMatchObject({ cash: 420, points: 0 });
  });

  it('returns an empty label when nothing is priced', () => {
    expect(flightTotals([a], []).label).toBe('');
    expect(flightTotals([a], [booking('b1', ['el-1'], { advertisedPriceCash: 100, travelerIds: ['p1'] })]).label).toBe('');
  });
});
```

`client/src/__tests__/lodgingRows.test.ts`:

1. Replace the `describe('stayBooking', …)` block with:

```ts
describe('stayBooking', () => {
  it('finds by bookingId, else the non-cancelled link, else the last cancelled one', () => {
    const b = booking('h1');
    expect(stayBooking(stay('h1'), [b])).toBe(b);
    expect(stayBooking(stay('h1', { bookingId: undefined }), [b])).toBe(b);
    expect(stayBooking(stay('h2'), [b])).toBeNull();

    const old = booking('h1', { id: 'b-old', status: 'cancelled' });
    const current = booking('h1', { id: 'b-new', replacesBookingId: 'b-old' });
    expect(stayBooking(stay('h1', { bookingId: undefined }), [old, current])).toBe(current);
    expect(stayBooking(stay('h1', { bookingId: undefined }), [old])).toBe(old);
  });
});
```

2. Append inside `describe('buildLodgingRows', …)`:

```ts
  it('adds the status; only booked stays get a deadline or remaining amount', () => {
    const due = { dueAtBookingCash: 100, dueLaterCash: 50, actualTotalCash: 100, refundability: 'free' as const, cancelBy: '2027-02-27T18:00' };
    const rows = buildLodgingRows(
      [stay('h1'), stay('h2'), stay('h3'), stay('h4', { dismissedAt: '2027-01-05' })],
      [booking('h1', due), booking('h2', { ...due, status: 'planned' }), booking('h3', { ...due, status: 'cancelled' }), booking('h4', { status: 'planned' })],
      [], now,
    );
    const byId = Object.fromEntries(rows.map(r => [r.id, r]));
    expect(byId.h1).toMatchObject({ status: 'booked', remaining: 'Remaining $50.00 at check-in', deadline: { state: 'soon' } });
    expect(byId.h2).toMatchObject({ status: 'planned', remaining: null, deadline: null });
    expect(byId.h3).toMatchObject({ status: 'cancelled', remaining: null, deadline: null });
    expect(byId.h4.status).toBe('dismissed');
  });
```

3. Append inside `describe('lodgingTotals', …)`:

```ts
  it('counts booked stays only', () => {
    const els = [stay('h1'), stay('h2'), stay('h3')];
    const bs = [
      booking('h1', { dueAtBookingCash: 100 }),
      booking('h2', { dueAtBookingCash: 200, status: 'planned' }),
      booking('h3', { dueAtBookingCash: 300, status: 'cancelled', actualTotalCash: 20 }),
    ];
    expect(lodgingTotals(els, bs)).toEqual({ cash: 100, points: 0, label: '$100.00' });
  });
```

`client/src/__tests__/FlightsSection.test.tsx`:
- In both fixture rows, replace the `priceShared: …,` line with `status: 'booked',` for `el-1` and `status: 'planned',` for `el-2`.
- Delete `expect(screen.getByText(/shared/i)).toBeTruthy();`.

`client/src/__tests__/LodgingSection.test.tsx`: in both fixture rows add `status: 'booked',` after `roomCount: …,`.

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/bookingCoverage.test.ts client/src/__tests__/flightRows.test.ts client/src/__tests__/lodgingRows.test.ts`
Expected: FAIL. Cancelled bookings still count, there is no `status` on rows, and the price still comes from advertised.

- [ ] **Step 3: `bookedTravelers` ignores cancelled bookings**

In `client/src/utils/bookingCoverage.ts`, add `import { bookingStatus } from './elementStatus';` and change the first line inside the loop of `bookedTravelers`:

```ts
    if (booking.id === excludeBookingId || bookingStatus(booking) === 'cancelled') continue;
```

- [ ] **Step 4: Flight rows and totals**

In `client/src/utils/flightRows.ts`:

1. Add the import:

```ts
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
```

2. In `interface FlightRow` replace `priceShared: boolean;` with `status: ElementStatus;`.

3. In `buildFlightRows`, replace everything from `const linked = …` down to the `bookingCount: linked.length,` line of the returned object with:

```ts
      const linked = bookings.filter(b => b.elementIds.includes(element.id));
      const active = linked.filter(b => bookingStatus(b) !== 'cancelled');
      // Archived (cancelled-only) flights still show what was booked.
      const shown = active.length > 0 ? active : linked;
      const legs = [...(element.legs ?? [])].sort((a, b) => a.legOrder - b.legOrder);
      const first = legs[0];
      const prices = shown
        .map(b => {
          const journey = b.journeyPrices?.find(j => j.elementId === element.id);
          return journey ? formatPrice(journey.priceCash, journey.pricePoints) : '';
        })
        .filter(Boolean);
      const confirmations = shown
        .map(b => b.confirmationNumber)
        .filter((c): c is string => Boolean(c));

      return {
        id: element.id,
        name: element.name,
        dateLabel: formatRowDate(first?.departureDatetime),
        priceLabel: prices.join(' · '),
        status: elementStatus(element, bookings),
        confirmation: confirmations.join(', '),
        bookingCount: shown.length,
```

(The `legs: legs.map(…)` and `sortKey` lines that follow stay as they are.)

4. Replace `flightTotals` (and its comment) with:

```ts
// Booked bookings only, each counted once, from their dues (set from the per-person prices).
export function flightTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  const flightIds = new Set(elements.filter(e => e.elementType === 'flight').map(e => e.id));
  let cash = 0;
  let points = 0;
  for (const booking of bookings) {
    if (bookingStatus(booking) !== 'booked') continue;
    if (!booking.elementIds.some(id => flightIds.has(id))) continue;
    const totals = dueTotals(booking);
    if (!totals) continue;
    cash += totals.cash;
    points += totals.points;
  }
  cash = Math.round(cash * 100) / 100;
  return { cash, points, label: formatPrice(cash, points) };
}
```

`elementStatus.ts` only imports types, so `flightRows` → `elementStatus` creates no import cycle.

- [ ] **Step 5: Drop "(shared)" in `client/src/components/FlightsSection.tsx`**

Replace

```tsx
          <span className={classes.price}>
            {row.priceLabel}
            {row.priceLabel && row.priceShared && <span className={classes.muted}> (shared)</span>}
          </span>
```

with

```tsx
          <span className={classes.price}>{row.priceLabel}</span>
```

- [ ] **Step 6: Lodging rows and totals**

In `client/src/utils/lodgingRows.ts`:

1. Add the import:

```ts
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
```

2. In `interface LodgingRow`, after `roomCount: number;`, add `status: ElementStatus;`.

3. Replace `stayBooking` (and its comment) with:

```ts
// The stay's booking: by bookingId (the server's active booking), else the non-cancelled one linking only this stay,
// else the last cancelled one (an archived stay).
export function stayBooking(element: TripElement, bookings: Booking[]): Booking | null {
  if (element.bookingId) {
    const byId = bookings.find(b => b.id === element.bookingId);
    if (byId) return byId;
  }
  const linked = bookings.filter(b => b.elementIds.length === 1 && b.elementIds[0] === element.id);
  return linked.find(b => bookingStatus(b) !== 'cancelled') ?? linked[linked.length - 1] ?? null;
}
```

4. In `buildLodgingRows`, after `const b = stayBooking(element, bookings);` add:

```ts
      const status = elementStatus(element, bookings);
      const booked = b !== null && bookingStatus(b) === 'booked';
```

5. Replace

```ts
      const state = cancelDeadlineState(b?.cancelBy ?? null, now);
      const summary = paymentSummary(b);
```

with

```ts
      const state = booked ? cancelDeadlineState(b.cancelBy ?? null, now) : 'none';
      const summary = booked ? paymentSummary(b) : null;
```

6. In the returned object add `status,` after `roomCount: element.rooms?.length ?? 0,`.

7. In `lodgingTotals`, replace `if (!b) continue;` with:

```ts
    if (!b || bookingStatus(b) !== 'booked') continue;
```

- [ ] **Step 7: Run the tests**

Run: `npx vitest --run client/src/__tests__/bookingCoverage.test.ts client/src/__tests__/flightRows.test.ts client/src/__tests__/lodgingRows.test.ts client/src/__tests__/FlightsSection.test.tsx client/src/__tests__/LodgingSection.test.tsx client/src/__tests__/BookingCard.test.tsx`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add client/src/utils/bookingCoverage.ts client/src/utils/flightRows.ts client/src/utils/lodgingRows.ts client/src/components/FlightsSection.tsx client/src/__tests__/bookingCoverage.test.ts client/src/__tests__/flightRows.test.ts client/src/__tests__/lodgingRows.test.ts client/src/__tests__/FlightsSection.test.tsx client/src/__tests__/LodgingSection.test.tsx
git commit -m "feat(client): row models and totals follow booking status

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 23: Planned badges and the Archived list in the Flights and Lodging sections

**Files:**
- Modify: `client/src/components/FlightsSection.tsx`, `client/src/components/FlightsSection.module.css`
- Modify: `client/src/components/LodgingSection.tsx`, `client/src/components/LodgingSection.module.css`
- Test: `client/src/__tests__/FlightsSection.test.tsx`, `client/src/__tests__/LodgingSection.test.tsx`

Spec §4.6:
- The main list holds `planned` and `booked` rows.
- Planned rows get a **Planned** badge and a dimmed price.
- `dismissed` and `cancelled` rows sit behind a collapsed **Archived (n)** toggle at the bottom of the section, each with its status badge.
- The band count is the main list only.
- `TripDetailPage` needs no change: it already passes every row, and each row carries `status` since Task 22.

- [ ] **Step 1: Write the failing tests**

`client/src/__tests__/FlightsSection.test.tsx`: add `within` to the `@testing-library/react` import, then append inside `describe('FlightsSection', …)`:

```ts
  it('badges planned rows and keeps archived rows behind a toggle', () => {
    const archived: FlightRow[] = [
      { ...rows[0], id: 'el-3', name: 'Old flight', status: 'cancelled' },
      { ...rows[0], id: 'el-4', name: 'Maybe flight', status: 'dismissed' },
    ];
    renderWithMantine(<FlightsSection rows={[...rows, ...archived]} totalLabel="" onOpen={() => {}} />);
    expect(screen.getByText(/flights \(2\)/i)).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Open Home' })).getByText('Planned')).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Open DEN → SJD' })).queryByText('Booked')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open Old flight' })).toBeNull();

    const toggle = screen.getByRole('button', { name: 'Archived (2)' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(within(screen.getByRole('button', { name: 'Open Old flight' })).getByText('Cancelled')).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Open Maybe flight' })).getByText('Not booking')).toBeTruthy();
  });

  it('shows no Archived toggle when nothing is archived', () => {
    renderWithMantine(<FlightsSection rows={rows} totalLabel="" onOpen={() => {}} />);
    expect(screen.queryByRole('button', { name: /Archived/ })).toBeNull();
  });
```

`client/src/__tests__/LodgingSection.test.tsx`: append inside `describe('LodgingSection', …)`:

```ts
  it('badges planned stays and moves cancelled stays under Archived', () => {
    const more: LodgingRow[] = [
      { ...rows[1], id: 'h3', name: 'Maybe Inn', status: 'planned', deadline: null },
      { ...rows[1], id: 'h4', name: 'Old Inn', status: 'cancelled', deadline: null },
    ];
    renderWithMantine(<LodgingSection rows={[...rows, ...more]} totalLabel="" onOpen={() => {}} />);
    expect(screen.getByText(/Lodging \(3\)/)).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Open Maybe Inn' })).getByText('Planned')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open Old Inn' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }));
    expect(within(screen.getByRole('button', { name: 'Open Old Inn' })).getByText('Cancelled')).toBeTruthy();
  });
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/FlightsSection.test.tsx client/src/__tests__/LodgingSection.test.tsx`
Expected: FAIL. No Planned badge and no Archived toggle.

- [ ] **Step 3: Rewrite `client/src/components/FlightsSection.tsx`**

```tsx
import { KeyboardEvent, useState } from 'react';
import { Badge, Button, Text } from '@mantine/core';
import { IconPlane } from '@tabler/icons-react';
import { FlightRow } from '../utils/flightRows';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, isArchived } from '../utils/elementStatus';
import classes from './FlightsSection.module.css';

interface FlightsSectionProps {
  rows: FlightRow[];
  totalLabel: string;
  onOpen: (elementId: string) => void;
}

export function FlightsSection({ rows, totalLabel, onOpen }: FlightsSectionProps) {
  const [showArchived, setShowArchived] = useState(false);
  const active = rows.filter(row => !isArchived(row.status));
  const archived = rows.filter(row => isArchived(row.status));

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(id);
    }
  };

  const renderRow = (row: FlightRow, index: number) => (
    <div
      key={row.id}
      className={`${classes.grid} ${classes.row}`}
      data-tone={index % 2 === 0 ? 'a' : 'b'}
      role="button"
      tabIndex={0}
      aria-label={`Open ${row.name}`}
      onClick={() => onOpen(row.id)}
      onKeyDown={event => handleKeyDown(event, row.id)}
    >
      <span className={`${classes.name} ${classes.strong}`}>{row.name}</span>
      <span className={classes.date}>{row.dateLabel}</span>
      <span className={`${classes.price} ${row.status === 'booked' ? '' : classes.muted}`}>{row.priceLabel}</span>
      <span className={classes.confirm}>{row.confirmation}</span>
      <span className={`${classes.badges} ${classes.badgeList}`}>
        {row.status !== 'booked' && (
          <Badge size="sm" variant="light" tt="none" color={ELEMENT_STATUS_COLOR[row.status]}>{ELEMENT_STATUS_LABEL[row.status]}</Badge>
        )}
        {row.bookingCount > 0 && (
          <Badge size="sm" variant="light" tt="none">
            {row.bookingCount} {row.bookingCount === 1 ? 'booking' : 'bookings'}
          </Badge>
        )}
      </span>

      {row.legs.length === 0 && <span className={`${classes.note} ${classes.muted}`}>No legs yet</span>}

      {row.legs.map(leg => (
        <LegLines key={leg.id} leg={leg} />
      ))}
    </div>
  );

  return (
    <section aria-label="Flights" className={classes.section}>
      <div className={classes.band}>
        <Text fw={700} className={classes.bandTitle}>
          <IconPlane size={16} aria-hidden /> Flights ({active.length})
        </Text>
        {totalLabel && (
          <Text size="sm" c="dimmed">
            Total {totalLabel}
          </Text>
        )}
      </div>

      <div className={`${classes.grid} ${classes.columns}`} aria-hidden>
        <span className={classes.name}>Flight</span>
        <span className={classes.date}>Date</span>
        <span className={classes.times}>Depart → Arrive</span>
        <span className={classes.price}>Price</span>
        <span className={classes.confirm}>Confirm #</span>
      </div>

      {active.map(renderRow)}

      {archived.length > 0 && (
        <div className={classes.archived}>
          <Button variant="subtle" size="compact-xs" aria-expanded={showArchived} onClick={() => setShowArchived(open => !open)}>
            {`Archived (${archived.length})`}
          </Button>
        </div>
      )}
      {showArchived && archived.map(renderRow)}
    </section>
  );
}

function LegLines({ leg }: { leg: FlightRow['legs'][number] }) {
  return (
    <>
      <span className={classes.legLabel}>{`${leg.label} ${leg.route}`.trim()}</span>
      <span className={classes.legTimes}>{leg.times}</span>
      {leg.layoverAfter && <span className={`${classes.note} ${classes.muted}`}>⏱ {leg.layoverAfter} layover</span>}
    </>
  );
}
```

Append to `client/src/components/FlightsSection.module.css`, above the `@media` block:

```css
.badgeList {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
}

.archived {
  padding: 2px 10px;
  border-top: 1px solid var(--mantine-color-default-border);
}
```

- [ ] **Step 4: Rewrite `client/src/components/LodgingSection.tsx`**

```tsx
import { KeyboardEvent, useState } from 'react';
import { Badge, Button, Text } from '@mantine/core';
import { IconBed } from '@tabler/icons-react';
import { LodgingRow } from '../utils/lodgingRows';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, isArchived } from '../utils/elementStatus';
import classes from './LodgingSection.module.css';

interface LodgingSectionProps {
  rows: LodgingRow[];
  totalLabel: string;
  onOpen: (elementId: string) => void;
}

export function LodgingSection({ rows, totalLabel, onOpen }: LodgingSectionProps) {
  const [showArchived, setShowArchived] = useState(false);
  const active = rows.filter(row => !isArchived(row.status));
  const archived = rows.filter(row => isArchived(row.status));

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(id);
    }
  };

  const renderRow = (row: LodgingRow, index: number) => (
    <div
      key={row.id}
      className={`${classes.grid} ${classes.row}`}
      data-tone={index % 2 === 0 ? 'a' : 'b'}
      role="button"
      tabIndex={0}
      aria-label={`Open ${row.name}`}
      onClick={() => onOpen(row.id)}
      onKeyDown={event => handleKeyDown(event, row.id)}
    >
      <span className={`${classes.name} ${classes.strong}`}>{row.name}</span>
      <span className={classes.date}>{row.dateLabel}</span>
      <span className={`${classes.price} ${row.status === 'booked' ? '' : classes.muted}`}>{row.priceLabel}</span>
      <span className={classes.confirm}>{row.confirmation}</span>
      <span className={`${classes.badges} ${classes.badgeList}`}>
        {row.status !== 'booked' && (
          <Badge size="sm" variant="light" tt="none" color={ELEMENT_STATUS_COLOR[row.status]}>{ELEMENT_STATUS_LABEL[row.status]}</Badge>
        )}
        {row.roomCount > 0 && (
          <Badge size="sm" variant="light" tt="none">
            {row.roomCount} {row.roomCount === 1 ? 'room' : 'rooms'}
          </Badge>
        )}
      </span>
      {(row.destination || row.deadline || row.remaining) && (
        <span className={classes.sub}>
          {row.destination && (
            <Badge size="sm" variant="light" tt="none" color={row.destination.color ?? 'gray'}>{row.destination.name}</Badge>
          )}
          {row.deadline && (
            <span className={classes.deadline} data-state={row.deadline.state}>{row.deadline.label}</span>
          )}
          {row.remaining && <span className={classes.remaining}>{row.remaining}</span>}
        </span>
      )}
    </div>
  );

  return (
    <section aria-label="Lodging" className={classes.section}>
      <div className={classes.band}>
        <Text fw={700} className={classes.bandTitle}>
          <IconBed size={16} aria-hidden /> Lodging ({active.length})
        </Text>
        {totalLabel && <Text size="sm" c="dimmed">Total {totalLabel}</Text>}
      </div>

      <div className={`${classes.grid} ${classes.columns}`} aria-hidden>
        <span className={classes.name}>Hotel</span>
        <span className={classes.date}>Dates</span>
        <span className={classes.price}>Price</span>
        <span className={classes.confirm}>Confirm #</span>
      </div>

      {active.map(renderRow)}

      {archived.length > 0 && (
        <div className={classes.archived}>
          <Button variant="subtle" size="compact-xs" aria-expanded={showArchived} onClick={() => setShowArchived(open => !open)}>
            {`Archived (${archived.length})`}
          </Button>
        </div>
      )}
      {showArchived && archived.map(renderRow)}
    </section>
  );
}
```

Append to `client/src/components/LodgingSection.module.css`, above the `@media` block:

```css
.muted {
  color: var(--mantine-color-dimmed);
}

.badgeList {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
}

.archived {
  padding: 2px 10px;
  border-top: 1px solid var(--mantine-color-default-border);
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/FlightsSection.test.tsx client/src/__tests__/LodgingSection.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src/components/FlightsSection.tsx client/src/components/FlightsSection.module.css client/src/components/LodgingSection.tsx client/src/components/LodgingSection.module.css client/src/__tests__/FlightsSection.test.tsx client/src/__tests__/LodgingSection.test.tsx
git commit -m "feat(client): planned badges and archived lists in trip sections

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 24: Stay and flight dialogs: lifecycle actions, history, page wiring

**Files:**
- Modify: `client/src/components/LodgingDetailsTab.tsx` (full rewrite below)
- Modify: `client/src/components/LodgingPaymentsTab.tsx` (full rewrite below)
- Modify: `client/src/components/FlightDetailsTab.tsx`
- Modify: `client/src/pages/TripDetailPage.tsx`
- Test: `client/src/__tests__/LodgingDetailsTab.test.tsx`, `client/src/__tests__/LodgingPaymentsTab.test.tsx`, `client/src/__tests__/TripDetailPage.test.tsx`

Behaviour (spec §3, §4.3–4.6):

**Stay Details tab.** It works out its own status with `elementStatus(element, [booking])`. The booking passed in is the stay's active booking, or its last cancelled one, so this matches the page-level status.

| Status | Badge / line | Actions | Edit |
|---|---|---|---|
| booked | none | Rebook, Cancel stay, Duplicate | full form |
| planned | Planned | Mark as booked, Not booking this, Duplicate | `LodgingStayForm planned` |
| cancelled | Cancelled + `previousBookingLine` | Undo cancel, Duplicate | hidden |
| dismissed | Not booking | Restore, Duplicate | hidden |

**Payments tab.**
- Cancelled: shows `previousBookingLine`, and new transactions default to refunds.
- Planned: says it is not booked yet.
- Booked: shows the existing dues summary.
- All statuses show `BookingHistory`.

**Flight Details tab.**
- Gets `status` from the page.
- Planned: Planned badge and **Not booking this**.
- Dismissed: Not booking badge and **Restore**.
- Cancelled: badge only.

**Page.**
- Lifecycle actions change elements and bookings together, so they call `reloadAll`, which reloads everything and bumps `bookingsVersion`.
- Duplicate opens the new stay.

- [ ] **Step 1: Write the failing tests**

`client/src/__tests__/LodgingDetailsTab.test.tsx`:

1. Replace the `vi.mock('../api/tripApi', …)` line with:

```ts
vi.mock('../api/tripApi', () => ({
  tripApi: {
    updateElement: vi.fn(), deleteElement: vi.fn(), dismissElement: vi.fn(), restoreElement: vi.fn(), duplicateElement: vi.fn(),
    uncancelBooking: vi.fn(), cancelBooking: vi.fn(), rebookBooking: vi.fn(), markBooked: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
```

2. Add `import { paymentMethodApi } from '../api/paymentMethodApi';` below the `tripApi` import.
3. Replace the `beforeEach(…)` line with:

```ts
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(paymentMethodApi.list).mockResolvedValue([]);
  });
```

4. Append inside `describe('LodgingDetailsTab', …)`:

```ts
  it('booked stay: Rebook, Cancel stay and Duplicate; no planned actions', async () => {
    renderTab();
    expect(screen.queryByText('Planned')).toBeNull();
    expect(screen.getByRole('button', { name: 'Rebook' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Not booking this' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel stay' }));
    expect(await screen.findByRole('dialog', { name: 'Cancel booking H-80000' })).toBeTruthy();
  });

  it('planned stay: Mark as booked, Not booking this and the planned edit form', async () => {
    vi.mocked(tripApi.dismissElement).mockResolvedValue({} as any);
    const onChanged = vi.fn();
    renderTab({ booking: { ...booking, status: 'planned', confirmationNumber: null }, onChanged });
    expect(screen.getByText('Planned')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark as booked' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rebook' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel stay' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Edit stay' }));
    expect(screen.queryByLabelText('Hotel confirmation #')).toBeNull();
    expect(screen.getByText('Estimated price')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await userEvent.click(screen.getByRole('button', { name: 'Not booking this' }));
    await waitFor(() => expect(tripApi.dismissElement).toHaveBeenCalledWith('t1', 'h1'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('cancelled stay: status line, Undo cancel, no edit', async () => {
    vi.mocked(tripApi.uncancelBooking).mockResolvedValue({} as any);
    const onChanged = vi.fn();
    renderTab({ booking: { ...booking, status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 1410 }, onChanged });
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(screen.getByText('Paid $1,430.00 · Refunded $1,410.00 · Cancelled Jan 5, 2027')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit stay' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rebook' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Undo cancel' }));
    await waitFor(() => expect(tripApi.uncancelBooking).toHaveBeenCalledWith('t1', 'b1'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('dismissed stay: Restore and Duplicate, no edit', async () => {
    vi.mocked(tripApi.restoreElement).mockResolvedValue({} as any);
    const copy = { ...element, id: 'h2' };
    vi.mocked(tripApi.duplicateElement).mockResolvedValue(copy);
    const onChanged = vi.fn();
    const onDuplicated = vi.fn();
    renderTab({ element: { ...element, dismissedAt: '2027-01-05' }, booking: { ...booking, status: 'planned' }, onChanged, onDuplicated });
    expect(screen.getByText('Not booking')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit stay' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(onDuplicated).toHaveBeenCalledWith(copy));
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(tripApi.restoreElement).toHaveBeenCalledWith('t1', 'h1'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('shows why an action failed', async () => {
    vi.mocked(tripApi.dismissElement).mockRejectedValue(new Error('A booked stay cannot be dismissed'));
    renderTab({ booking: { ...booking, status: 'planned' } });
    await userEvent.click(screen.getByRole('button', { name: 'Not booking this' }));
    expect(await screen.findByText('A booked stay cannot be dismissed')).toBeTruthy();
  });
```

`client/src/__tests__/LodgingPaymentsTab.test.tsx`:

1. Replace the `BookingTransactionList` mock with:

```tsx
vi.mock('../components/BookingTransactionList', () => ({
  BookingTransactionList: (props: { bookingId: string; addKind?: string }) => (
    <div>{`transactions for ${props.bookingId}${props.addKind === 'refund' ? ' (refund)' : ''}`}</div>
  ),
}));
```

2. Replace `renderTab` with:

```tsx
function renderTab(b: Booking | null, extra: Partial<React.ComponentProps<typeof LodgingPaymentsTab>> = {}) {
  return renderWithMantine(
    <LodgingPaymentsTab tripId="t1" booking={b} refreshKey={0} onChanged={() => {}} onCountChange={() => {}} onEditingChange={() => {}} {...extra} />,
  );
}
```

3. Append inside `describe('LodgingPaymentsTab', …)`:

```ts
  it('cancelled booking: paid / refunded line and refunds by default', () => {
    renderTab(booking({ status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 1410, dueAtBookingCash: 1430 }));
    expect(screen.getByText('Paid $1,430.00 · Refunded $1,410.00 · Cancelled Jan 5, 2027')).toBeTruthy();
    expect(screen.queryByText(/Remaining/)).toBeNull();
    expect(screen.getByText('transactions for b1 (refund)')).toBeTruthy();
  });

  it('planned booking: no remaining amount', () => {
    renderTab(booking({ status: 'planned', dueAtBookingCash: 2000, actualTotalCash: 0 }));
    expect(screen.getByText('Planned · not booked yet')).toBeTruthy();
    expect(screen.queryByText(/Remaining/)).toBeNull();
  });

  it('shows the savings of a rebooked stay', () => {
    const old = booking({ id: 'b0', status: 'cancelled', cancelledAt: '2027-01-05', dueAtBookingCash: 500, actualTotalCash: 20, refundedCash: 480 });
    const current = booking({ id: 'b1', replacesBookingId: 'b0', dueAtBookingCash: 450, actualTotalCash: 450 });
    renderTab(current, { bookings: [old, current], elements: [] });
    expect(screen.getByText('Rebooked 1× · Saved $30.00 (fees $20.00)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Previous bookings (1)' })).toBeTruthy();
  });
```

`client/src/__tests__/TripDetailPage.test.tsx`:

1. Add to the mocked `tripApi` object: `dismissElement: vi.fn(), restoreElement: vi.fn(), duplicateElement: vi.fn(), uncancelBooking: vi.fn(),`.
2. Append inside the top-level `describe(…)`:

```ts
  it('dismisses a planned flight and offers Restore', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([flightEl()]);
    api.dismissElement.mockResolvedValue({});
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Delta 45' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delta 45' });
    expect(within(dialog).getByText('Planned')).toBeTruthy();
    api.listElements.mockResolvedValue([flightEl({ dismissedAt: '2027-01-05' })]);
    await user.click(within(dialog).getByRole('button', { name: 'Not booking this' }));
    await waitFor(() => expect(api.dismissElement).toHaveBeenCalledWith('trip-1', 'el-1'));
    expect(await within(dialog).findByRole('button', { name: 'Restore' })).toBeTruthy();
    expect(within(dialog).getByText('Not booking')).toBeTruthy();
  });

  it('duplicates a stay and opens the copy', async () => {
    const user = userEvent.setup();
    const hotel = { id: 'h-1', tripId: 'trip-1', elementType: 'hotel', name: 'Resort', sortPosition: 2, createdAt: '', updatedAt: '', bookingId: 'b-1', rooms: [],
      hotelDetails: { address: null, phone: null, website: null, checkInDate: '2026-09-01', checkInTime: null, checkOutDate: '2026-09-03', checkOutTime: null, destinationId: null } };
    const hotelBooking = { id: 'b-1', tripId: 'trip-1', elementIds: ['h-1'], travelerIds: [], confirmationNumber: 'H-1', advertisedPriceCash: null,
      advertisedPricePoints: null, loyaltyProgram: null, notes: null, createdAt: '', updatedAt: '', actualTotalCash: 0, actualTotalPoints: 0 };
    const copy = { ...hotel, id: 'h-2', bookingId: 'b-2' };
    api.listElements.mockResolvedValue([hotel]);
    api.listBookings.mockResolvedValue([hotelBooking]);
    api.duplicateElement.mockResolvedValue(copy);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Resort' }));
    const dialog = await screen.findByRole('dialog', { name: 'Resort' });
    api.listElements.mockResolvedValue([hotel, copy]);
    api.listBookings.mockResolvedValue([hotelBooking, { ...hotelBooking, id: 'b-2', elementIds: ['h-2'], status: 'planned', confirmationNumber: null }]);
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(api.duplicateElement).toHaveBeenCalledWith('trip-1', 'h-1'));
    expect(await screen.findByText('payments tab b-2')).toBeTruthy();
  }, 15000);
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/LodgingPaymentsTab.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: FAIL. There are no lifecycle buttons, no status display and no history.

- [ ] **Step 3: Rewrite `client/src/components/LodgingDetailsTab.tsx`**

```tsx
import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Anchor, Badge, Button, Group, Stack, Text } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { Booking, TripDestination, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { LodgingStayForm } from './LodgingStayForm';
import { CancelBookingModal } from './CancelBookingModal';
import { MarkBookedModal } from './MarkBookedModal';
import { RebookModal } from './RebookModal';
import { StayDraft, isStayDraftDirty, stayDraftFromElement, stayPayload, validateStayDraft } from '../utils/stayDraft';
import { amenitiesLabel, cancelDeadlineState, cancelLabel, couponsLabel, formatTime } from '../utils/lodging';
import { formatPrice } from '../utils/flightRows';
import { duesLine } from '../utils/priceEntry';
import { formatNights, nightsBetween } from '../utils/tripDates';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, elementStatus, isArchived } from '../utils/elementStatus';
import { previousBookingLine } from '../utils/bookingChain';

interface LodgingDetailsTabProps {
  tripId: string;
  element: TripElement;
  /** The stay's active booking, or its last cancelled one (see `stayBooking`). */
  booking: Booking | null;
  destinations: TripDestination[];
  participants?: TripParticipant[];
  onChanged: () => Promise<void> | void;
  onDeleted: () => Promise<void> | void;
  onDuplicated?: (created: TripElement) => Promise<void> | void;
  onEditingChange: (editing: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
}

type Dialog = 'cancel' | 'rebook' | 'book' | null;

const DEADLINE_COLOR = { ok: 'green', soon: 'orange', passed: 'dimmed', none: undefined } as const;

function dayLabel(ymd: string | null | undefined, time: string | null | undefined): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const t = formatTime(time);
  return t ? `${date}, ${t}` : date;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase">{title}</Text>
      {children}
    </div>
  );
}

function bookingLine(b: Booking): string {
  return [
    [b.bookingSite, b.siteItineraryNumber].filter(Boolean).join(' '),
    b.confirmationNumber ? `Hotel ${b.confirmationNumber}` : '',
  ].filter(Boolean).join(' · ');
}

function priceLine(b: Booking): string {
  const nightly = formatPrice(b.advertisedRateCash, b.advertisedRatePoints);
  const total = formatPrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const parts = [
    nightly ? `${nightly}/nt` : '',
    total ? `${total} total${b.advertisedIncludesTaxes ? ' incl. taxes' : ''}` : '',
  ].filter(Boolean);
  return parts.length ? `Adv ${parts.join(' · ')}` : '';
}

export function LodgingDetailsTab({
  tripId, element, booking, destinations, participants = [], onChanged, onDeleted, onDuplicated, onEditingChange, onDirtyChange,
}: LodgingDetailsTabProps) {
  const [draft, setDraft] = useState<StayDraft | null>(null);
  const [initialDraft, setInitialDraft] = useState<StayDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const status = elementStatus(element, booking ? [booking] : []);
  const archived = isArchived(status);
  const editing = draft !== null || dialog !== null;
  const dirty = Boolean(draft && initialDraft && isStayDraftDirty(initialDraft, draft));
  useEffect(() => {
    onEditingChangeRef.current(editing);
  }, [editing]);
  useEffect(() => {
    onDirtyChangeRef.current(dirty);
  }, [dirty]);
  useEffect(() => () => {
    onEditingChangeRef.current(false);
    onDirtyChangeRef.current(false);
  }, []);

  const h = element.hotelDetails;

  const startEdit = () => {
    const start = stayDraftFromElement(element, booking);
    setConfirmingDelete(false);
    setError(null);
    setInitialDraft(start);
    setDraft(start);
  };

  const stopEdit = () => {
    setDraft(null);
    setInitialDraft(null);
    setError(null);
  };

  const save = async () => {
    if (!draft) return;
    const problem = validateStayDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const { elementType: _type, ...payload } = stayPayload(draft);
      await tripApi.updateElement(tripId, element.id, payload);
      stopEdit();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save stay');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      setDeleting(true);
      setError(null);
      await tripApi.deleteElement(tripId, element.id);
      await onDeleted();
    } catch (err) {
      setConfirmingDelete(false);
      setError(err instanceof Error ? err.message : 'Failed to delete stay');
    } finally {
      setDeleting(false);
    }
  };

  // Runs one lifecycle action, showing its error inline.
  const run = async (name: string, action: () => Promise<unknown>, fallback: string) => {
    try {
      setBusy(name);
      setError(null);
      setConfirmingDelete(false);
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(null);
    }
  };

  const dismiss = () => run('dismiss', async () => {
    await tripApi.dismissElement(tripId, element.id);
    await onChanged();
  }, 'Failed to update stay');

  const restore = () => run('restore', async () => {
    await tripApi.restoreElement(tripId, element.id);
    await onChanged();
  }, 'Failed to restore stay');

  const undoCancel = () => run('uncancel', async () => {
    if (!booking) return;
    await tripApi.uncancelBooking(tripId, booking.id);
    await onChanged();
  }, 'Failed to undo cancel');

  const duplicate = () => run('duplicate', async () => {
    const created = await tripApi.duplicateElement(tripId, element.id);
    await onDuplicated?.(created);
  }, 'Failed to duplicate stay');

  const dialogDone = async () => {
    setDialog(null);
    await onChanged();
  };

  if (draft) {
    return (
      <Stack gap={0}>
        {error && <Alert color="red" mb="xs">{error}</Alert>}
        <LodgingStayForm draft={draft} onChange={setDraft} destinations={destinations} planned={status === 'planned'} />
        <Group mt="sm" justify="flex-end">
          <Button variant="default" size="xs" onClick={stopEdit}>Cancel</Button>
          <Button size="xs" onClick={save} loading={saving}>Save</Button>
        </Group>
      </Stack>
    );
  }

  const nights = nightsBetween(h?.checkInDate, h?.checkOutDate);
  const range = [dayLabel(h?.checkInDate, h?.checkInTime), dayLabel(h?.checkOutDate, h?.checkOutTime)].filter(Boolean).join(' → ');
  const destinationName = h?.destinationName ?? destinations.find(d => d.id === h?.destinationId)?.name ?? null;
  const refs = booking ? bookingLine(booking) : '';
  const price = booking ? priceLine(booking) : '';
  const payment = booking ? duesLine(booking, { withTotal: true }) : '';
  const cancel = cancelLabel(booking);
  const deadline = status === 'booked' ? cancelDeadlineState(booking?.cancelBy ?? null) : 'none';
  const amenities = amenitiesLabel(h?.amenities, h?.otherAmenities);
  const coupons = couponsLabel(booking?.coupons);

  return (
    <Stack gap="sm">
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Text fw={600}>{range}{nights ? ` · ${formatNights(nights)}` : ''}</Text>
        <Group gap={2} wrap="nowrap">
          {!archived && (
            <ActionIcon variant="subtle" size="lg" aria-label="Edit stay" onClick={startEdit}>
              <IconPencil size={16} />
            </ActionIcon>
          )}
          <ActionIcon variant="subtle" color="red" size="lg" aria-label="Delete stay" onClick={() => setConfirmingDelete(true)}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      </Group>

      {status !== 'booked' && (
        <Group gap="xs">
          <Badge color={ELEMENT_STATUS_COLOR[status]} variant="light" tt="none">{ELEMENT_STATUS_LABEL[status]}</Badge>
          {status === 'cancelled' && booking && <Text size="sm" c="dimmed">{previousBookingLine(booking)}</Text>}
        </Group>
      )}

      <Group gap={4}>
        {status === 'planned' && booking && (
          <Button size="compact-xs" variant="light" onClick={() => setDialog('book')}>Mark as booked</Button>
        )}
        {status === 'planned' && (
          <Button size="compact-xs" variant="light" color="gray" onClick={dismiss} loading={busy === 'dismiss'}>Not booking this</Button>
        )}
        {status === 'booked' && booking && (
          <>
            <Button size="compact-xs" variant="light" onClick={() => setDialog('rebook')}>Rebook</Button>
            <Button size="compact-xs" variant="light" color="red" onClick={() => setDialog('cancel')}>Cancel stay</Button>
          </>
        )}
        {status === 'cancelled' && booking && (
          <Button size="compact-xs" variant="light" onClick={undoCancel} loading={busy === 'uncancel'}>Undo cancel</Button>
        )}
        {status === 'dismissed' && (
          <Button size="compact-xs" variant="light" onClick={restore} loading={busy === 'restore'}>Restore</Button>
        )}
        <Button size="compact-xs" variant="subtle" onClick={duplicate} loading={busy === 'duplicate'}>Duplicate</Button>
      </Group>

      {confirmingDelete && (
        <Group gap="xs">
          <Text size="sm">Delete this stay?</Text>
          <Button size="compact-xs" color="red" onClick={remove} loading={deleting}>Confirm</Button>
          <Button size="compact-xs" variant="default" onClick={() => setConfirmingDelete(false)}>Cancel</Button>
        </Group>
      )}

      <Stack gap={4}>
        {h?.address && (
          <div>
            <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{h.address}</Text>
            <Anchor size="sm" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.address)}`} target="_blank" rel="noopener noreferrer">
              Open in Maps
            </Anchor>
          </div>
        )}
        {h?.phone && <Anchor size="sm" href={`tel:${h.phone}`}>{h.phone}</Anchor>}
        {h?.website && (
          <Anchor size="sm" href={h.website} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>{h.website}</Anchor>
        )}
        {destinationName && <Text size="sm"><Text span c="dimmed">Destination: </Text>{destinationName}</Text>}
      </Stack>

      {(refs || booking?.loyaltyProgram) && (
        <Section title="Booking">
          {refs && <Text size="sm">{refs}</Text>}
          {booking?.loyaltyProgram && <Text size="sm">{`Loyalty: ${booking.loyaltyProgram}`}</Text>}
        </Section>
      )}
      {price && <Section title="Price"><Text size="sm">{price}</Text></Section>}
      {payment && <Section title={status === 'planned' ? 'Estimated price' : "What you'll pay"}><Text size="sm">{payment}</Text></Section>}
      {(cancel || booking?.cancellationPolicy) && (
        <Section title="Cancellation">
          {cancel && (
            <Text size="sm" c={DEADLINE_COLOR[deadline]} td={deadline === 'passed' ? 'line-through' : undefined}>{cancel}</Text>
          )}
          {booking?.cancellationPolicy && <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-line' }}>{booking.cancellationPolicy}</Text>}
        </Section>
      )}
      {amenities && <Section title="Property amenities"><Text size="sm">{amenities}</Text></Section>}
      {coupons && <Text size="sm">{coupons}</Text>}
      {element.notes && <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{element.notes}</Text>}

      {booking && dialog === 'cancel' && (
        <CancelBookingModal opened tripId={tripId} booking={booking} onClose={() => setDialog(null)} onCancelled={dialogDone} />
      )}
      {booking && dialog === 'rebook' && (
        <RebookModal
          opened tripId={tripId} booking={booking} elements={[element]} participants={participants}
          onClose={() => setDialog(null)} onRebooked={dialogDone}
        />
      )}
      {booking && dialog === 'book' && (
        <MarkBookedModal
          opened tripId={tripId} booking={booking} elements={[element]} participants={participants}
          onClose={() => setDialog(null)} onBooked={dialogDone}
        />
      )}
    </Stack>
  );
}
```

- [ ] **Step 4: Rewrite `client/src/components/LodgingPaymentsTab.tsx`**

```tsx
import { ReactNode } from 'react';
import { Stack, Text } from '@mantine/core';
import { Booking, TripElement } from '../types/trip';
import { BookingTransactionList } from './BookingTransactionList';
import { BookingHistory } from './BookingHistory';
import { paymentSummary } from '../utils/lodging';
import { formatPrice } from '../utils/flightRows';
import { bookingStatus } from '../utils/elementStatus';
import { previousBookingLine } from '../utils/bookingChain';

interface LodgingPaymentsTabProps {
  tripId: string;
  booking: Booking | null;
  /** The whole trip's bookings, for the rebook history. */
  bookings?: Booking[];
  elements?: TripElement[];
  refreshKey: number;
  onChanged: () => void;
  onCountChange: (count: number) => void;
  onEditingChange: (editing: boolean) => void;
}

export function LodgingPaymentsTab({
  tripId, booking, bookings = [], elements = [], refreshKey, onChanged, onCountChange, onEditingChange,
}: LodgingPaymentsTabProps) {
  if (!booking) {
    return <Text size="sm" c="dimmed">Save the stay details to start recording payments.</Text>;
  }

  const status = bookingStatus(booking);
  const summary = status === 'booked' ? paymentSummary(booking) : null;

  let header: ReactNode;
  if (status === 'cancelled') {
    header = <Text size="sm" c="dimmed">{previousBookingLine(booking)}</Text>;
  } else if (status === 'planned') {
    header = <Text size="sm" c="dimmed">Planned · not booked yet</Text>;
  } else if (summary) {
    header = (
      <div>
        <Text size="sm" c="dimmed">
          {`Due ${formatPrice(summary.dueCash, summary.duePoints) || '$0.00'} · Paid ${formatPrice(summary.paidCash, summary.paidPoints) || '$0.00'}`}
        </Text>
        <Text fw={700}>{summary.label}</Text>
        {booking.dueLaterNotes && <Text size="sm" c="dimmed">{booking.dueLaterNotes}</Text>}
      </div>
    );
  } else {
    header = <Text size="sm" c="dimmed">Add amounts due on the Details tab to track what's remaining.</Text>;
  }

  return (
    <Stack gap="xs">
      {header}
      <BookingHistory tripId={tripId} booking={booking} bookings={bookings} elements={elements} refreshKey={refreshKey} onChanged={onChanged} />
      <BookingTransactionList
        tripId={tripId}
        bookingId={booking.id}
        addKind={status === 'cancelled' ? 'refund' : 'payment'}
        refreshKey={refreshKey}
        onChanged={onChanged}
        onCountChange={onCountChange}
        onEditingChange={onEditingChange}
      />
    </Stack>
  );
}
```

- [ ] **Step 5: Status and Dismiss / Restore in `client/src/components/FlightDetailsTab.tsx`**

1. Change the Mantine import to add `Badge`:

```ts
import { Alert, Badge, Button, Group, Text, Textarea, UnstyledButton, VisuallyHidden } from '@mantine/core';
```

2. Add below the other imports:

```ts
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, ElementStatus } from '../utils/elementStatus';
```

3. In `FlightDetailsTabProps` add `status?: ElementStatus;` and add `status` to the destructured props.

4. Add `const [statusBusy, setStatusBusy] = useState(false);` after the `deleting` state, and add after `remove`:

```ts
  const setDismissed = async (dismissed: boolean) => {
    try {
      setStatusBusy(true);
      setError(null);
      if (dismissed) await tripApi.dismissElement(tripId, element.id);
      else await tripApi.restoreElement(tripId, element.id);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update flight');
    } finally {
      setStatusBusy(false);
    }
  };
```

5. Directly after `{error && <Alert color="red" mb="sm">{error}</Alert>}` insert:

```tsx
      {status && status !== 'booked' && (
        <Group gap="xs" mb="sm">
          <Badge color={ELEMENT_STATUS_COLOR[status]} variant="light" tt="none">{ELEMENT_STATUS_LABEL[status]}</Badge>
          {status === 'planned' && (
            <Button size="compact-xs" variant="light" color="gray" onClick={() => setDismissed(true)} loading={statusBusy} disabled={editing}>
              Not booking this
            </Button>
          )}
          {status === 'dismissed' && (
            <Button size="compact-xs" variant="light" onClick={() => setDismissed(false)} loading={statusBusy} disabled={editing}>
              Restore
            </Button>
          )}
        </Group>
      )}
```

- [ ] **Step 6: Wire the page in `client/src/pages/TripDetailPage.tsx`**

1. Add the import:

```ts
import { elementStatus } from '../utils/elementStatus';
```

2. Directly after the `reloadBookings` `useCallback` add:

```ts
  // Cancel, rebook, mark booked, dismiss and duplicate change elements and bookings together.
  const reloadAll = useCallback(async () => {
    await reload();
    setBookingsVersion(v => v + 1);
  }, [reload]);
```

3. In `flightTabs`, on `<FlightDetailsTab …>` add `status={elementStatus(el, bookings)}`, and on `<BookingCard …>` change `onBookingsChanged={reloadBookings}` to `onBookingsChanged={reloadAll}`.

4. In `hotelTabs`, replace the `<LodgingDetailsTab …/>` element with:

```tsx
          <LodgingDetailsTab
            key={el.id}
            tripId={tripId}
            element={el}
            booking={booking}
            destinations={destinations}
            participants={participants}
            onChanged={reloadAll}
            onDeleted={async () => {
              openElement(null);
              await reload();
            }}
            onDuplicated={async created => {
              await reload();
              openElement(created.id);
            }}
            onEditingChange={setEditingDetails}
            onDirtyChange={setDetailsDirty}
          />
```

5. On `<LodgingPaymentsTab …>` add `bookings={bookings}` and `elements={elements}`.

`reloadBookings` stays in use for the Payments tab, where only transactions change.

- [ ] **Step 7: Run the tests**

Run: `npx vitest --run client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/LodgingPaymentsTab.test.tsx client/src/__tests__/TripDetailPage.test.tsx client/src/__tests__/BookingCard.test.tsx`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add client/src/components/LodgingDetailsTab.tsx client/src/components/LodgingPaymentsTab.tsx client/src/components/FlightDetailsTab.tsx client/src/pages/TripDetailPage.tsx client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/LodgingPaymentsTab.test.tsx client/src/__tests__/TripDetailPage.test.tsx
git commit -m "feat(client): stay and flight dialogs get cancel, rebook, dismiss, restore and duplicate

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 25: Planned stays from the Add lodging dialog

**Files:**
- Modify: `client/src/utils/stayDraft.ts` (`stayPayload`)
- Modify: `client/src/components/AddLodgingDialog.tsx`
- Test: `client/src/__tests__/lodgingDrafts.test.ts`, `client/src/__tests__/AddLodgingDialog.test.tsx`

Spec §4.1:
- A **Planned | Booked** `SegmentedControl` sits at the top of the dialog (aria-label "Booking status"), defaulting to Booked.
- Planned stays use `LodgingStayForm planned`. Booking site, itinerary, confirmation, loyalty and cancellation are hidden, and the price is titled "Estimated price".
- Planned stays hide "Also record payment".
- The payload sends `booking.status = 'planned'`, nulls the hidden fields and sends no `firstTransaction`.
- Booked stays send exactly what they send today, with no `status`, so the server default applies.

- [ ] **Step 1: Write the failing tests**

Append inside `describe('stay draft', …)` in `client/src/__tests__/lodgingDrafts.test.ts`:

```ts
  it('builds a planned payload without the booking-only fields', () => {
    const draft = stayDraftFromElement(element, booking);
    expect(stayPayload(draft, 'planned').booking).toMatchObject({
      status: 'planned', bookingSite: null, siteItineraryNumber: null, confirmationNumber: null, loyaltyProgram: null,
      refundability: null, cancelBy: null, cancellationPolicy: null, advertisedPriceCash: 1612, dueAtBookingCash: 1430, dueLaterCash: 182.4,
    });
    expect(stayPayload(draft).booking).not.toHaveProperty('status');
    expect(stayPayload(draft, 'booked').booking).toMatchObject({ status: 'booked', confirmationNumber: 'H-1' });
  });
```

Append inside `describe('AddLodgingDialog', …)` in `client/src/__tests__/AddLodgingDialog.test.tsx`:

```ts
  it('creates a planned stay without booking-only fields or a payment', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    expect((screen.getByRole('radio', { name: 'Booked' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByLabelText('Hotel confirmation #')).toBeTruthy();

    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    expect(screen.queryByLabelText('Hotel confirmation #')).toBeNull();
    expect(screen.getByText('Estimated price')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Maybe Inn');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Total price (cash)'), { target: { value: '500' } });
    expect(screen.queryByLabelText('Also record payment')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.firstTransaction).toBeUndefined();
    expect(payload.booking).toMatchObject({
      status: 'planned', confirmationNumber: null, bookingSite: null, siteItineraryNumber: null, refundability: null, cancelBy: null,
      dueAtBookingCash: 500,
    });
  }, 30000);

  it('starts as Booked again after saving a planned stay', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Maybe Inn');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    await waitFor(() => expect((screen.getByRole('radio', { name: 'Booked' }) as HTMLInputElement).checked).toBe(true));
  }, 30000);
```

Also extend the existing `'sends the booking fields with the stay'` test: after its final `expect(payload.booking).toMatchObject(…)`, add

```ts
    expect(payload.booking).not.toHaveProperty('status');
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest --run client/src/__tests__/lodgingDrafts.test.ts client/src/__tests__/AddLodgingDialog.test.tsx`
Expected: FAIL. `stayPayload` ignores the status and there is no Planned/Booked control.

- [ ] **Step 3: `stayPayload(draft, status?)`**

In `client/src/utils/stayDraft.ts`:

1. Change the signature to:

```ts
// `status` is only sent when given; a planned stay drops the fields its form hides.
export function stayPayload(draft: StayDraft, status?: 'planned' | 'booked') {
```

2. Directly after the `const booking: StayBookingPayload = { … };` statement add:

```ts
  if (status === 'planned') {
    Object.assign(booking, {
      bookingSite: null, siteItineraryNumber: null, confirmationNumber: null, loyaltyProgram: null,
      refundability: null, cancelBy: null, cancellationPolicy: null,
    });
  }
  if (status) booking.status = status;
```

- [ ] **Step 4: Planned | Booked in `client/src/components/AddLodgingDialog.tsx`**

1. Change the Mantine import to:

```ts
import { Alert, Button, Group, Modal, SegmentedControl, Stack } from '@mantine/core';
```

2. Below the imports add:

```ts
type NewStayStatus = 'planned' | 'booked';

const STATUS_OPTIONS = [
  { label: 'Planned', value: 'planned' },
  { label: 'Booked', value: 'booked' },
];
```

3. After `const [draft, setDraft] = useState(emptyStayDraft);` add:

```ts
  const [status, setStatus] = useState<NewStayStatus>('booked');
  const planned = status === 'planned';
```

4. In `reset`, add `setStatus('booked');` as its first line.

5. In `save`, replace

```ts
      const firstTransaction = firstTransactionPayload(firstPayment, draft.price);
      const created = await tripApi.createElement(tripId, {
        ...stayPayload(draft),
        ...(firstTransaction ? { firstTransaction } : {}),
      });
```

with

```ts
      const firstTransaction = planned ? null : firstTransactionPayload(firstPayment, draft.price);
      const created = await tripApi.createElement(tripId, {
        ...(planned ? stayPayload(draft, 'planned') : stayPayload(draft)),
        ...(firstTransaction ? { firstTransaction } : {}),
      });
```

6. Replace the modal body from `{error && …}` through the `FirstPaymentFields` block with:

```tsx
        {error && <Alert color="red" mb="sm">{error}</Alert>}
        <SegmentedControl
          aria-label="Booking status" fullWidth size="xs" mb="sm" data={STATUS_OPTIONS}
          value={status} onChange={value => setStatus(value as NewStayStatus)}
        />
        <LodgingStayForm draft={draft} onChange={setDraft} destinations={destinations} planned={planned} />
        {!planned && hasDueAtBooking(draft.price) && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} amountLabel={dueAtBookingLabel(draft.price)} />
          </Stack>
        )}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/lodgingDrafts.test.ts client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src/utils/stayDraft.ts client/src/components/AddLodgingDialog.tsx client/src/__tests__/lodgingDrafts.test.ts client/src/__tests__/AddLodgingDialog.test.tsx
git commit -m "feat(client): add planned stays from the Add lodging dialog

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 26: Usage docs and final verification

**Files:**
- Modify: `client/src/APIUsage.md` (Trip tracking section)
- Modify: `client/src/components/ComponentUsage.md`

- [ ] **Step 1: Update `client/src/APIUsage.md`**

In the `### Trip tracking` section:

1. Replace

```md
- `updateElement` (flight notes, `null` clears; hotel stay fields plus `booking`), `deleteElement`:
  - client/src/components/FlightDetailsTab.tsx
  - client/src/components/LodgingDetailsTab.tsx
```

with

```md
- `updateElement` (flight notes, `null` clears; hotel stay fields plus `booking`), `deleteElement`:
  - client/src/components/FlightDetailsTab.tsx
  - client/src/components/LodgingDetailsTab.tsx
- `dismissElement`, `restoreElement` ("Not booking this" / Restore; dismiss is 409 when a booking is booked):
  - client/src/components/FlightDetailsTab.tsx
  - client/src/components/LodgingDetailsTab.tsx
- `duplicateElement` (copies a stay with a planned booking; the page opens the copy):
  - client/src/components/LodgingDetailsTab.tsx
```

2. Replace

```md
- `createBooking`, `updateBooking` (scalars + full `elementIds`/`travelerIds` replacement; 409 on traveler conflicts):
  - client/src/components/BookingForm.tsx
- `deleteBooking`:
  - client/src/components/BookingBlock.tsx
```

with

```md
- `createBooking` (optional `status: 'planned'`), `updateBooking` (scalars, `journeyPrices`, full `elementIds`/`travelerIds` replacement; 409 on traveler conflicts):
  - client/src/components/BookingForm.tsx
  - client/src/components/BookingBlock.tsx (`updateBooking` with `notes` only, for cancelled bookings)
- `deleteBooking`:
  - client/src/components/BookingBlock.tsx
- `cancelBooking` (cancellation date plus optional refund):
  - client/src/components/CancelBookingModal.tsx (opened from `BookingBlock.tsx` and `LodgingDetailsTab.tsx`)
- `uncancelBooking` ("Undo cancel"; 409 once the booking was rebooked):
  - client/src/components/BookingBlock.tsx
  - client/src/components/LodgingDetailsTab.tsx
- `rebookBooking` (cancel + new linked booking in one request):
  - client/src/components/RebookModal.tsx (opened from `BookingBlock.tsx` and `LodgingDetailsTab.tsx`)
- `markBooked` (planned → booked with the booking fields and optional `firstTransaction`):
  - client/src/components/MarkBookedModal.tsx (opened from `BookingBlock.tsx` and `LodgingDetailsTab.tsx`)
```

3. Replace

```md
  - client/src/components/BookingTransactionList.tsx (rendered inside `BookingBlock.tsx` and `LodgingPaymentsTab.tsx`; add/edit send `paymentMethodId`)
```

with

```md
  - client/src/components/BookingTransactionList.tsx (rendered inside `BookingBlock.tsx`, `BookingHistory.tsx` and `LodgingPaymentsTab.tsx`; add/edit send `paymentMethodId` and `kind` — `payment` or `refund`)
```

- [ ] **Step 2: Update `client/src/components/ComponentUsage.md`**

1. Replace the `LodgingSection` description line `Lodging rows and total on the trip page.` with:

```md
Lodging rows and total on the trip page. Planned stays show a Planned badge and a dimmed price; cancelled and dismissed stays sit under a collapsed "Archived (n)" toggle.
```

2. Replace the `LodgingStayForm` description with:

```md
Stay fields shared by add and edit: hotel, check-in/out hours (`HourPicker`), booking references, advertised nightly and total price, coupons, `PriceEntry` (what you'll pay), cancellation, property amenities and notes. With `planned` the booking and cancellation sections are hidden and the price is titled "Estimated price". The booking, price and cancellation sections come from `StayBookingFields`.
```

3. Replace the `FirstPaymentFields` "Used in" list with:

```md
**Used in:**
  - `AddLodgingDialog` (booked stays)
  - `BookingForm` (create, booked only)
  - `NewBookingFields` (rebook and mark as booked)
```

4. Replace the `AddLodgingDialog` description with:

```md
Creates a stay with its booking: a Planned | Booked toggle (Planned hides booking-only fields and the first payment), optionally its first payment, and asks before discarding typed values. The page then opens it on the Rooms tab.
```

5. Replace the `LodgingDetailsTab` description with:

```md
Stay read view (maps, phone, website, booking references, price, payment schedule, cancellation, amenities, coupons) with edit and delete; reports dirty state. Shows the stay's status and its actions: Mark as booked / Not booking this (planned), Rebook / Cancel stay (booked), Undo cancel (cancelled), Restore (dismissed), and Duplicate. Edit is hidden for archived stays.
```

6. Replace the `LodgingPaymentsTab` description with:

```md
Due / paid / remaining summary for a booked stay (paid / refunded / cancelled line for a cancelled one), `BookingHistory`, and `BookingTransactionList` (refunds by default once cancelled).
```

7. Replace the `BookingCard` description with:

```md
Thin container for one flight's bookings. Receives the trip-wide `bookings` list, shows a "Not booked: …" hint, a "+ Booking" button that opens `BookingForm`, and one `BookingBlock` per current booking (bookings replaced by a rebook appear in that block's history), booked first, then planned, then cancelled. Reports editing state (any form open) so tab swipe is disabled.
```

8. Replace the `BookingForm` description with:

```md
Create/edit form: Planned | Booked (create only; Planned hides the confirmation number and first payment), confirmation, loyalty program, flight checkboxes (whole flights, date-sorted), traveler checkboxes with conflict hints "(on ABC123)" and inline "+ New traveler", per-person prices per flight (`JourneyPriceGrid`), optional first payment (create only) and notes. Server errors (e.g. 409 conflicts) show inline.
```

9. Replace the `BookingBlock` description with:

```md
Read-mode booking: confirmation, status badge (when not booked), traveler chips, per-person flight prices, money line (or the paid / refunded / cancelled line), `BookingHistory`, "Covers:" flights and every covered leg. Actions: Rebook / Cancel booking (booked), Mark as booked (planned), Undo cancel (cancelled); edit (swaps to `BookingForm`, or a notes-only box when cancelled) and delete with a confirm naming the transaction count. Renders `BookingTransactionList` and disables its own actions via `actionsDisabled` while a sibling booking's form is open.
```

10. Replace the `BookingTransactionList` "Used in" list and description with:

```md
**Used in:**
  - `BookingBlock`
  - `BookingHistory` (previous bookings)
  - `LodgingPaymentsTab`

Lists/removes transactions (date, amount, payment method; refunds get a Refund badge and show negative) for a single booking; "+ Transaction" or "+ Refund" (`addKind`) and edit open `TransactionFormModal`. Reports its transaction count via `onCountChange` and whether the modal is open via `onEditingChange`.
```

11. Replace the `TransactionFormModal` description with:

```md
Stacked "Add transaction" / "Edit transaction" (or "Add refund" / "Edit refund") modal (full screen on mobile; edit shows a date · amount · method summary). Refund amounts are entered as positive numbers. Reports itself open through `NestedModalContext` so `ElementDialog` doesn't also close on Escape.
```

12. Append at the end of the file:

```md
### JourneyPriceGrid
**Used in:**
  - `BookingForm`
  - `NewBookingFields` (flights)

Per-person price (points + cash) for each ticked flight, "Adjust per traveler" overrides, a "Was …/person" hint when rebooking, and a live "Total (n travelers)" line.

### StayBookingFields
**Used in:**
  - `LodgingStayForm`
  - `NewBookingFields` (stays)

Exports `FormSection`, `StayBookingSection` (site, itinerary, confirmation, loyalty), `StayPriceSection` (advertised prices + `PriceEntry`) and `StayCancellationSection`.

### CancelFields
**Used in:**
  - `CancelBookingModal`
  - `RebookModal`

Cancellation date, "No refund yet", refund cash/points, refund date, refund-to payment method, notes and the cancellation-fee line.

### CancelBookingModal
**Used in:**
  - `BookingBlock`
  - `LodgingDetailsTab`

"Cancel booking X": `CancelFields` and a red "Cancel booking" button (`cancelBooking`).

### NewBookingFields
**Used in:**
  - `RebookModal`
  - `MarkBookedModal`

New-booking inputs: confirmation number plus `JourneyPriceGrid` for flights, or the stay booking sections for stays, plus "Also record payment".

### RebookModal
**Used in:**
  - `BookingBlock`
  - `LodgingDetailsTab`

"Rebook X": cancel the current booking (`CancelFields`) and enter the new one (`NewBookingFields`, prices pre-filled), sent as one `rebookBooking` request.

### MarkBookedModal
**Used in:**
  - `BookingBlock`
  - `LodgingDetailsTab`

Turns a planned booking into a booked one, pre-filled from the estimate, with optional first payment (`markBooked`).

### BookingHistory
**Used in:**
  - `BookingBlock`
  - `LodgingPaymentsTab`

Savings line for a rebooked booking ("Rebooked 1× · Saved $40.00 (fees $20.00)") and a collapsed "Previous bookings (n)" list, each with its prices, paid / refunded / cancelled line and transactions.
```

- [ ] **Step 3: Commit the docs**

```bash
git add client/src/APIUsage.md client/src/components/ComponentUsage.md
git commit -m "docs: usage maps for cancel, rebook and planned elements

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

- [ ] **Step 4: Type checks**

```bash
npx tsc -p tsconfig.build.json --noEmit
npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"
```

Expected: the server prints nothing. The client prints `103` or less, the baseline before this work. If it is higher, run `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep "error TS" | grep -v "__tests__"` and fix every new error in a file this plan touched.

- [ ] **Step 5: Full test suite**

Run: `npx vitest --run`
Expected: every test file passes; the count is above the 1019 baseline. If a test times out only in the full run, give it an explicit timeout (15000–30000) instead of changing behaviour.

- [ ] **Step 6: Migration on a copy of the real database**

```bash
rm -rf /tmp/cr-smoke && mkdir -p /tmp/cr-smoke
cp /config/localData/travel-list/data/travel-list.sqlite /tmp/cr-smoke/
DB_FILE=/tmp/cr-smoke/travel-list.sqlite node server/migrations/run-migrations.cjs up
node -e "
const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('/tmp/cr-smoke/travel-list.sqlite');
db.all(\"SELECT status, COUNT(*) n FROM bookings GROUP BY status\", (e, r) => { console.log('bookings', e || r);
  db.all(\"SELECT COUNT(*) n FROM booking_journey_prices\", (e2, r2) => { console.log('journey prices', e2 || r2);
    db.all(\"PRAGMA table_info(booking_transactions)\", (e3, r3) => { console.log('txn columns', e3 || r3.map(c => c.name)); db.close(); }); }); });
"
DB_FILE=/tmp/cr-smoke/travel-list.sqlite node server/migrations/run-migrations.cjs down 1
git checkout server/migrations/migrations.json
```

Expected:
- `up` applies `20261128_01_booking_status_and_rebook`, and every existing booking has status `booked`.
- Each flight booking that had an advertised price has journey price rows.
- `booking_transactions` has `kind` and no `confirmation_number`.
- `down 1` rolls back without errors.
- `migrations.json` is restored afterwards.

- [ ] **Step 7: UI smoke with screenshots**

Adapt `/config/workspace/shots/rework-smoke.cjs` into `/config/workspace/shots/cr-smoke.cjs`:

- Build the client: `npm --prefix client run build`.
- Start the server on port 3101 against a fresh copy of the real DB in `/tmp/cr-smoke2/`. Copy `travel-list.sqlite`, and put a copy of `server/migrations/migrations.json` next to it, as the rework smoke did. Log in as `uitester` / `UiTest123!`.
- Capture each step at **1440×900 and 390×844** into `/config/workspace/shots/cr-*.png`, and check there is no horizontal overflow on mobile:
  1. **Southwest.**
     - Set up a trip with flights MCI → SAN and SAN → MCI and three travelers.
     - Create three bookings:
       - A: Mom, cash $120/person per flight.
       - B: Dad as companion, $5.60/person.
       - C: Kid, 12,000 pts + $5.60 out and 10,500 pts + $5.60 back.
     - Add a seat for the kid.
     - Rebook C at 9,000 pts + $5.60 out and the same price back, refunding the whole reservation (22,500 pts + $11.20) to the original card. Record each booking's payment with "Also record payment" when creating it.
     - Expect C's block to show "Rebooked 1× · Saved 3,000 pts" and the new confirmation number.
     - Expect "Previous bookings (1)" to list the old confirmation with "Paid … · Refunded … · Cancelled …".
     - Expect the kid's seat to be unchanged on the Seats tab.
  2. **Expedia.**
     - Create a booked stay with total $1,000, paid at booking ("Also record payment" on).
     - Rebook it at $900 with a $20 fee (refund $980).
     - Expect the Payments tab to show "Rebooked 1× · Saved $80.00 (fees $20.00)".
     - Expect the Lodging total to count only $900.
  3. **Planned hotel.**
     - Add lodging as Planned, estimated $700.
     - Expect a Planned badge in the row and $700 left out of the Lodging total.
     - Open it and choose Mark as booked with a confirmation number and "Also record payment".
     - Expect the badge to disappear, the total to include it, and a transaction to exist.
  4. **Alternatives.**
     - Add two planned stays for the same nights and choose "Not booking this" on one.
     - Expect it under "Archived (1)" with a "Not booking" badge.
     - Open it and choose Restore; it returns to the main list.
  5. **Cancel with a partial refund.**
     - Cancel a booked flight booking that has a $120 payment: refund $100.
     - Expect the flight under "Archived" when it has no other booking.
     - Expect the block to show "Paid $120.00 · Refunded $100.00 · Cancelled …" and "+ Refund".
     - Then choose Undo cancel.
- Stop the smoke server by PID afterwards. Do not leave anything running on 3101.

- [ ] **Step 8: Final commit (only if the checks found fixes)**

Commit any fixes with a descriptive message and the Co-authored-by trailer. Do **not** commit screenshots or smoke scripts.
