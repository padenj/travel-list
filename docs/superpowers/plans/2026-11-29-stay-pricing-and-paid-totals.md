# Stay Pricing, Payment Override and Paid Totals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user enter a stay's price the way booking sites and hotels charge it: a separate **quote** (total, nightly, rate options) and **what you'll pay** (due at booking + due at check-in, total = their sum, no subtraction). Let "Also record payment" default to the due at booking but accept another amount. Show the dues, the total and what was actually **paid** on lodging rows, and a Paid total in the Lodging and Flights section headers.

**Architecture:** No data conversion. The quote reuses `advertised_price_*` / `advertised_rate_*` and gains one new column, `bookings.rate_notes` (`rateNotes`). The dues reuse `due_at_booking_*` / `due_later_*`. `pay_at` and `advertised_includes_taxes` stay in the DB and API, but the client stops sending and showing them. The server's `parseFirstTransaction` accepts optional `amountCash` / `amountPoints`. Because every route that takes `firstTransaction` (stay create, booking create, `/book`, `/rebook`) already goes through that one function, the override works on all of them. On the client, `PriceEntryValue` becomes four direct fields. `FirstPaymentDraft` gains amount fields that follow the due at booking until the user edits them. A single `firstTransactionFor(first, dues)` builds the payload. Lodging rows get a new price label and a Paid sub-line. `flightTotals` / `lodgingTotals` gain paid sums that the section headers render.

**Tech Stack:** Express + SQLite (`sqlite`/`sqlite3` 3.44.2), TypeScript, React + Mantine 8, Vitest + Testing Library + supertest.

**Spec:** `docs/superpowers/specs/2026-11-29-stay-pricing-and-paid-totals-design.md`

---

## Ground rules (read before every task)

- Run all commands from the repo root: `/config/.paseo/worktrees/0zd8zt0o/flawless-peacock`.
- To run one test file: `npx vitest --run <path>`. Several paths can go in one call. Server tests use an in-memory DB automatically.
- **Add every new client test file to the `include` list in `vitest.config.ts`.** Vitest silently skips client test files that aren't listed. Server tests (`server/**/*.test.ts`) are already matched.
- How client tests are written:
  - Start the file with `/* @vitest-environment jsdom */`.
  - Render with `renderWithMantine` from `client/src/test-utils/renderWithMantine`.
  - Mock `../api/tripApi` and `../api/paymentMethodApi`.
  - jest-dom is **not** installed. Use `toBeTruthy()`, `toBeNull()`, and `.value` / `.checked` / `.disabled`.
- Type-check baselines before this work:
  - Client: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"` prints **93**. This count must never go up.
    - Client tests are type-checked too.
    - `noUnusedLocals` and `noUnusedParameters` are on, so remove imports that become unused.
    - Object literals typed as `Booking` fail on unknown properties (for example a leftover `payAt`).
  - Server: `npx tsc -p tsconfig.build.json --noEmit` prints nothing (0 errors). There is no `server/tsconfig.json`.
- Commit after each task. Every commit message ends with a blank line and then:
  `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`
- Migrations:
  - They live in `server/migrations/migrations/*.cjs`; the repo is ESM, so they use `.cjs`.
  - They must be idempotent.
  - `server/db.ts` must contain the same final schema, because a fresh install marks every migration as already run.
- **Never add a `CREATE INDEX` on a new column of an existing table to `server/db.ts`.** `initializeDatabase` runs the index list before migrations, so such an index would crash startup on existing databases. This plan adds no index.
- Errors in the UI are shown inline with `<Alert color="red">` (or a red `Text` next to the field). Modals stay open on error.
- **The real database must not be touched by hand.** It lives at `/config/localData/travel-list/data/travel-list.sqlite`, and `./data/` in this worktree symlinks to it.
  - A dev server is running from this worktree on ports 3000/3001 (`tsx watch server/index.ts`, `vite`).
  - Once Task 1 adds the migration and edits `server/db.ts`, `tsx watch` restarts and the server applies `20261129_01_booking_rate_notes.cjs` to the real DB on startup. This is the normal dev flow: the migration only adds a nullable column.
  - Do **not** stop or restart that dev server.
  - Do **not** run `run-migrations.cjs` against `./data`.
  - All manual migration and smoke runs use copies in `/tmp` (Task 11).
- Never commit screenshots, smoke scripts or scratch files.

## File map

**Server: create**
- `server/migrations/migrations/20261129_01_booking_rate_notes.cjs`: adds and drops `bookings.rate_notes`.
- `server/__tests__/booking-rate-notes-migration.test.ts`: migration up/down tests.
- `server/__tests__/rateNotes.routes.test.ts`: `rateNotes` saved, returned, cleared, duplicated and validated.
- `server/utils/firstTransaction.test.ts`: unit tests for `parseFirstTransaction`, including the override.
- `server/__tests__/firstTransactionOverride.routes.test.ts`: the override on stay create, booking create, `/book` and `/rebook`.

**Server: modify**
- `server/db.ts`: add `rate_notes TEXT` to the `bookings` table.
- `server/repositories/bookingRepository.ts`: select, store (trimmed) and return `rateNotes`; add it to the input keys.
- `server/services/stayService.ts`: copy `rateNotes` when a stay is duplicated.
- `server/utils/lodgingValidation.ts` (+ `.test.ts`): `rateNotes` must be a string or null.
- `server/utils/firstTransaction.ts`: the optional `amountCash` / `amountPoints` override.
- `docs/ServerAPIUsage.md`.

**Client: create**
- `client/src/__tests__/StayBookingFields.test.tsx`: tests for `StayPriceSection` (quote plus what you'll pay; quote only when planned).

**Client: modify**
- `client/src/types/trip.ts`:
  - Drop `PayAt` and `payAt`.
  - Add `rateNotes`.
  - Drop `advertisedIncludesTaxes`.
  - Add `amountCash` / `amountPoints` to `FirstTransactionPayload`.
- `client/src/utils/priceEntry.ts`:
  - New `PriceEntryValue` model.
  - First payment amounts: `DueAtBooking`, `firstPaymentAmounts`, `validateFirstPayment`, `firstTransactionFor`.
  - Remove `OTHER_AMOUNT_LABEL`, `hasDueAtBooking`, `dueAtBookingLabel`, `firstTransactionPayload` and `firstTransactionForDues`.
- `client/src/utils/stayDraft.ts`: `rateNotes` replaces `includesTaxes`; a planned payload omits the dues; planned drafts skip price-entry validation.
- `client/src/utils/newBookingDraft.ts`: `newBookingDues` replaces `newBookingDueLabel`; the first payment is validated and built with `firstTransactionFor`.
- `client/src/utils/lodging.ts`: `formatQuoteMoney`, `formatQuotePrice`.
- `client/src/utils/lodgingRows.ts`: `stayPriceLabel`, `LodgingRow.paid`, paid totals in `lodgingTotals`.
- `client/src/utils/flightRows.ts`: paid totals in `flightTotals` (`FlightTotals.paidCash/paidPoints/paidLabel`) and `formatPaid`.
- `client/src/utils/dues.ts`: `paidTotals`.
- Components:
  - `PriceEntry`
  - `StayBookingFields` (`StayPriceSection`)
  - `LodgingStayForm`
  - `FirstPaymentFields`
  - `AddLodgingDialog`
  - `BookingForm`
  - `NewBookingFields`
  - `LodgingSection` (+ `.module.css`)
  - `FlightsSection`
  - `LodgingDetailsTab`
  - `pages/TripDetailPage.tsx`
- Tests to update:
  - `priceEntry.test.ts`, `PriceEntry.test.tsx`, `FirstPaymentFields.test.tsx`
  - `lodgingDrafts.test.ts`, `AddLodgingDialog.test.tsx`, `LodgingStayForm.test.tsx`
  - `RebookModal.test.tsx`, `MarkBookedModal.test.tsx`, `LodgingDetailsTab.test.tsx`, `BookingCard.test.tsx`
  - `lodging.test.ts`, `lodgingRows.test.ts`, `LodgingSection.test.tsx`
  - `flightRows.test.ts`, `FlightsSection.test.tsx`, `TripDetailPage.test.tsx`
- `vitest.config.ts`, `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md`.

---

### Task 1: `bookings.rate_notes` (migration, schema, repository, validation)

**Files:**
- Create: `server/migrations/migrations/20261129_01_booking_rate_notes.cjs`
- Create: `server/__tests__/booking-rate-notes-migration.test.ts`
- Create: `server/__tests__/rateNotes.routes.test.ts`
- Modify: `server/db.ts`, `server/repositories/bookingRepository.ts`, `server/services/stayService.ts`, `server/utils/lodgingValidation.ts`
- Test: `server/utils/lodgingValidation.test.ts`

- [ ] **Step 1: Write the failing migration test**

Create `server/__tests__/booking-rate-notes-migration.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261129_01_booking_rate_notes.cjs';

async function baseDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE bookings (id TEXT PRIMARY KEY, trip_id TEXT, cancellation_policy TEXT);
    INSERT INTO bookings VALUES ('b1', 't1', 'No refunds');
  `);
  return db;
}

const cols = async (db: Database, table: string) =>
  (await db.all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);

describe('20261129_01_booking_rate_notes migration', () => {
  let db: Database;
  beforeEach(async () => { db = await baseDb(); });

  it('adds a nullable rate_notes column and keeps existing rows', async () => {
    await migration.up({ db });
    expect(await cols(db, 'bookings')).toContain('rate_notes');
    expect(await db.get('SELECT id, rate_notes AS rateNotes FROM bookings')).toEqual({ id: 'b1', rateNotes: null });
  });

  it('is idempotent', async () => {
    await migration.up({ db });
    await migration.up({ db });
    expect((await cols(db, 'bookings')).filter(c => c === 'rate_notes')).toHaveLength(1);
  });

  it('down drops the column and keeps the rows', async () => {
    await migration.up({ db });
    await db.run(`UPDATE bookings SET rate_notes = 'Pay now'`);
    await migration.down({ db });
    expect(await cols(db, 'bookings')).not.toContain('rate_notes');
    expect(await db.get('SELECT id, cancellation_policy AS policy FROM bookings')).toEqual({ id: 'b1', policy: 'No refunds' });
    await migration.down({ db });
    expect(await cols(db, 'bookings')).not.toContain('rate_notes');
  });
});
```

- [ ] **Step 2: Run it; expect FAIL**

Run: `npx vitest --run server/__tests__/booking-rate-notes-migration.test.ts`
Expected: FAIL, because the migration file can't be resolved.

- [ ] **Step 3: Write the migration**

Create `server/migrations/migrations/20261129_01_booking_rate_notes.cjs`:

```js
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
```

- [ ] **Step 4: Run the migration test; expect PASS**

Run: `npx vitest --run server/__tests__/booking-rate-notes-migration.test.ts`
Expected: 3 passed.

- [ ] **Step 5: Write the failing validation and route tests**

In `server/utils/lodgingValidation.test.ts`, replace:

```ts
  it('delegates coupon validation', () => {
    expect(validateBookingFields({ coupons: [{ code: '' }] })).toBe('Coupon code is required');
  });
```

with:

```ts
  it('delegates coupon validation', () => {
    expect(validateBookingFields({ coupons: [{ code: '' }] })).toBe('Coupon code is required');
  });
  it('accepts text or null rate options and rejects anything else', () => {
    expect(validateBookingFields({ rateNotes: 'Breakfast buffet +$18/nt · Pay now' })).toBeNull();
    expect(validateBookingFields({ rateNotes: null })).toBeNull();
    expect(validateBookingFields({ rateNotes: 5 })).toBe('Rate options must be text');
    expect(validateBookingFields({ rateNotes: ['Pay now'] })).toBe('Rate options must be text');
  });
```

Create `server/__tests__/rateNotes.routes.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('booking rateNotes', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  it('saves trimmed rate options on stay create and returns them', async () => {
    const stay = await t.stay({ rateNotes: '  Breakfast buffet +$18/nt · Pay now  ' });
    expect(stay.status).toBe(201);
    const b = await t.stayBooking(stay.body.id);
    expect(b.rateNotes).toBe('Breakfast buffet +$18/nt · Pay now');
    expect((await t.get(`/bookings/${b.id}`)).body.rateNotes).toBe('Breakfast buffet +$18/nt · Pay now');
  });

  it('defaults to null, updates through the stay and clears blank values', async () => {
    const stay = await t.stay({});
    expect((await t.stayBooking(stay.body.id)).rateNotes).toBeNull();
    expect((await t.put(`/elements/${stay.body.id}`, { booking: { rateNotes: 'Fully refundable' } })).status).toBe(200);
    expect((await t.stayBooking(stay.body.id)).rateNotes).toBe('Fully refundable');
    await t.put(`/elements/${stay.body.id}`, { booking: { rateNotes: '   ' } });
    expect((await t.stayBooking(stay.body.id)).rateNotes).toBeNull();
  });

  it('is a booking field on POST and PATCH /bookings', async () => {
    const [flight, dad] = [await t.flight(), await t.traveler()];
    const res = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], rateNotes: ' Basic economy ' });
    expect(res.status).toBe(201);
    expect(res.body.rateNotes).toBe('Basic economy');
    const patched = await t.patch(`/bookings/${res.body.id}`, { rateNotes: null });
    expect(patched.status).toBe(200);
    expect(patched.body.rateNotes).toBeNull();
  });

  it('keeps the rate options when a stay is duplicated', async () => {
    const stay = await t.stay({ rateNotes: 'Pay now' });
    const copy = await t.post(`/elements/${stay.body.id}/duplicate`);
    expect(copy.status).toBe(201);
    expect((await t.stayBooking(copy.body.id)).rateNotes).toBe('Pay now');
  });

  it('rejects non-text rate options', async () => {
    const res = await t.stay({ rateNotes: 5 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Rate options must be text');
    expect((await t.get('/bookings')).body).toHaveLength(0);
  });
});
```

- [ ] **Step 6: Run them; expect FAIL**

Run: `npx vitest --run server/utils/lodgingValidation.test.ts server/__tests__/rateNotes.routes.test.ts`
Expected: FAIL.
- The validation test fails: `null` is returned instead of `'Rate options must be text'`.
- Route tests fail because `rateNotes` is `undefined`, and the 400 test gets 201.

- [ ] **Step 7: Add the column to the fresh schema**

In `server/db.ts` (the `bookings` table), replace:

```sql
      cancellation_policy TEXT,
      pay_at TEXT NOT NULL DEFAULT 'booking' CHECK (pay_at IN ('booking','checkin')),
```

with:

```sql
      cancellation_policy TEXT,
      rate_notes TEXT,
      pay_at TEXT NOT NULL DEFAULT 'booking' CHECK (pay_at IN ('booking','checkin')),
```

Do not add any index.

- [ ] **Step 8: Validation**

In `server/utils/lodgingValidation.ts` (`validateBookingFields`), replace:

```ts
  if (d.refundability != null && !(REFUNDABILITY as readonly string[]).includes(d.refundability)) return 'Unknown refundability';
```

with:

```ts
  if (d.refundability != null && !(REFUNDABILITY as readonly string[]).includes(d.refundability)) return 'Unknown refundability';
  if (d.rateNotes != null && typeof d.rateNotes !== 'string') return 'Rate options must be text';
```

- [ ] **Step 9: Repository**

In `server/repositories/bookingRepository.ts`:

a) In `BOOKING_SELECT`, replace:

```ts
  ${p}refundability as refundability, ${p}cancel_by as cancelBy, ${p}cancellation_policy as cancellationPolicy,
```

with:

```ts
  ${p}refundability as refundability, ${p}cancel_by as cancelBy, ${p}cancellation_policy as cancellationPolicy,
  ${p}rate_notes as rateNotes,
```

b) In `SCALAR_FIELDS`, replace:

```ts
  ['cancellationPolicy', 'cancellation_policy'],
];
```

with:

```ts
  ['cancellationPolicy', 'cancellation_policy'],
  ['rateNotes', 'rate_notes'],
];
```

c) Replace the `fieldValue` line:

```ts
const fieldValue = (key: string, v: unknown) => (v === undefined ? null : TEXT_FIELDS.has(key) ? blankToNull(v as string | null) : v);
```

with:

```ts
// Stored trimmed; blank → null.
const TRIMMED_FIELDS = new Set(['rateNotes']);
const trimToNull = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const fieldValue = (key: string, v: unknown) => (
  v === undefined ? null
    : TRIMMED_FIELDS.has(key) ? trimToNull(v)
      : TEXT_FIELDS.has(key) ? blankToNull(v as string | null) : v
);
```

d) In `interface Booking`, replace:

```ts
  cancellationPolicy: string | null;
  payAt: PayAt;
```

with:

```ts
  cancellationPolicy: string | null;
  rateNotes: string | null;
  payAt: PayAt;
```

e) In **both** `interface CreateBookingInput` and `interface UpdateBookingInput`, replace:

```ts
  cancellationPolicy?: string | null;
  payAt?: PayAt;
```

with:

```ts
  cancellationPolicy?: string | null;
  rateNotes?: string | null;
  payAt?: PayAt;
```

f) In `hydrate`, replace:

```ts
      payAt: row.payAt === 'checkin' ? 'checkin' : 'booking',
```

with:

```ts
      payAt: row.payAt === 'checkin' ? 'checkin' : 'booking',
      rateNotes: row.rateNotes ?? null,
```

g) In `BOOKING_INPUT_KEYS`, replace:

```ts
  'dueLaterCash', 'dueLaterNotes', 'refundability', 'cancelBy', 'cancellationPolicy', 'coupons',
] as const;
```

with:

```ts
  'dueLaterCash', 'dueLaterNotes', 'refundability', 'cancelBy', 'cancellationPolicy', 'rateNotes', 'coupons',
] as const;
```

- [ ] **Step 10: Duplicated stays keep the rate options**

In `server/services/stayService.ts`, replace:

```ts
  'refundability', 'cancelBy', 'cancellationPolicy',
] as const;
```

with:

```ts
  'refundability', 'cancelBy', 'cancellationPolicy', 'rateNotes',
] as const;
```

- [ ] **Step 11: Run the tests; expect PASS**

Run: `npx vitest --run server/__tests__/booking-rate-notes-migration.test.ts server/utils/lodgingValidation.test.ts server/__tests__/rateNotes.routes.test.ts`
Expected: all pass.

Then run the whole server suite, because a new field appears on every booking: `npx vitest --run server`
Expected: all pass. If a test fails because it `toEqual`s a whole booking, add `rateNotes: null` to its expected object.

- [ ] **Step 12: Type-check**

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: no output.

- [ ] **Step 13: Commit**

```bash
git add server/migrations/migrations/20261129_01_booking_rate_notes.cjs server/__tests__/booking-rate-notes-migration.test.ts \
  server/__tests__/rateNotes.routes.test.ts server/db.ts server/repositories/bookingRepository.ts server/services/stayService.ts \
  server/utils/lodgingValidation.ts server/utils/lodgingValidation.test.ts
git commit -m "feat(server): booking rate notes (rate options) column

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 2: First payment amount override (`firstTransaction.amountCash/amountPoints`)

**Files:**
- Modify: `server/utils/firstTransaction.ts`
- Create: `server/utils/firstTransaction.test.ts`
- Create: `server/__tests__/firstTransactionOverride.routes.test.ts`

No route changes are needed. Stay create (`POST /elements`), `POST /bookings`, `POST /bookings/:id/book` and `POST /bookings/:id/rebook` all call `parseFirstTransaction(body, dues)`, and the services record `first.amountCash` / `first.amountPoints` as given.

- [ ] **Step 1: Write the failing unit test**

Create `server/utils/firstTransaction.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { parseFirstTransaction } from './firstTransaction';

const date = '2027-01-05';

describe('parseFirstTransaction', () => {
  it('returns null when no first transaction was sent', () => {
    expect(parseFirstTransaction(undefined, { dueAtBookingCash: 10 })).toEqual({ value: null });
    expect(parseFirstTransaction(null, {})).toEqual({ value: null });
  });

  it('pays the due at booking when no amount is sent', () => {
    expect(parseFirstTransaction({ transactionDate: date, paymentMethodId: 'pm1' }, { dueAtBookingCash: 746.58, dueAtBookingPoints: 9000 }))
      .toEqual({ value: { transactionDate: date, paymentMethodId: 'pm1', amountCash: 746.58, amountPoints: 9000 } });
    expect(parseFirstTransaction({ transactionDate: date }, {})).toEqual({ value: null, error: 'Nothing is due at booking' });
  });

  it('uses the override when either amount is sent, more or less than the due at booking', () => {
    expect(parseFirstTransaction({ transactionDate: date, amountCash: 500 }, { dueAtBookingCash: 746.58 }))
      .toEqual({ value: { transactionDate: date, paymentMethodId: null, amountCash: 500, amountPoints: 0 } });
    expect(parseFirstTransaction({ transactionDate: date, amountCash: 900 }, { dueAtBookingCash: 746.58 }).value?.amountCash).toBe(900);
    expect(parseFirstTransaction({ transactionDate: date, amountCash: null, amountPoints: 40000 }, {}))
      .toEqual({ value: { transactionDate: date, paymentMethodId: null, amountCash: 0, amountPoints: 40000 } });
    expect(parseFirstTransaction({ transactionDate: date, amountCash: 100 }, {}).value?.amountCash).toBe(100);
  });

  it('validates override amounts', () => {
    const err = (extra: Record<string, unknown>) => parseFirstTransaction({ transactionDate: date, ...extra }, { dueAtBookingCash: 10 }).error;
    expect(err({ amountCash: -1 })).toBe('Payment amount must be 0 or more');
    expect(err({ amountCash: '500' })).toBe('Payment amount must be 0 or more');
    expect(err({ amountCash: Infinity })).toBe('Payment amount must be 0 or more');
    expect(err({ amountPoints: 1.5 })).toBe('Payment points must be a whole number, 0 or more');
    expect(err({ amountPoints: -3 })).toBe('Payment points must be a whole number, 0 or more');
    expect(err({ amountCash: 0, amountPoints: 0 })).toBe('Enter a payment amount');
    expect(err({ amountCash: null })).toBe('Enter a payment amount');
  });

  it('still checks the date and the method first', () => {
    expect(parseFirstTransaction({ transactionDate: '01/05/2027', amountCash: 5 }, {}).error).toBe('Payment date must be YYYY-MM-DD');
    expect(parseFirstTransaction({ transactionDate: date, paymentMethodId: 5, amountCash: 5 }, {}).error).toBe('Unknown payment method');
  });
});
```

- [ ] **Step 2: Write the failing route test**

Create `server/__tests__/firstTransactionOverride.routes.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('first payment amount override', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  const date = '2027-01-05';
  const txns = async (bookingId: string) => (await t.get(`/bookings/${bookingId}/transactions`)).body;

  it('stay create records the override instead of the due at booking', async () => {
    const res = await t.stay({ dueAtBookingCash: 746.58, dueLaterCash: 100 }, { firstTransaction: { transactionDate: date, amountCash: 500 } });
    expect(res.status).toBe(201);
    const b = await t.stayBooking(res.body.id);
    expect(b).toMatchObject({ dueAtBookingCash: 746.58, dueLaterCash: 100, actualTotalCash: 500 });
    expect(await txns(b.id)).toEqual([expect.objectContaining({ amountCash: 500, amountPoints: 0, transactionDate: date })]);
  });

  it('stay create can record a payment when nothing is due at booking', async () => {
    const res = await t.stay({ dueLaterCash: 820.49 }, { firstTransaction: { transactionDate: date, amountCash: 100 } });
    expect(res.status).toBe(201);
    expect((await t.stayBooking(res.body.id)).actualTotalCash).toBe(100);
  });

  it('flight booking create records the override', async () => {
    const [flight, dad] = [await t.flight(), await t.traveler()];
    const res = await t.post('/bookings', {
      elementIds: [flight], travelerIds: [dad], journeyPrices: [{ elementId: flight, priceCash: 420 }],
      firstTransaction: { transactionDate: date, amountCash: 400, amountPoints: 5000 },
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ dueAtBookingCash: 420, actualTotalCash: 400, actualTotalPoints: 5000 });
  });

  it('mark booked records the override', async () => {
    const stay = await t.stay({ status: 'planned', dueAtBookingCash: 300 });
    const planned = await t.stayBooking(stay.body.id);
    const res = await t.post(`/bookings/${planned.id}/book`, { firstTransaction: { transactionDate: date, amountCash: 150 } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'booked', dueAtBookingCash: 300, actualTotalCash: 150 });
  });

  it('rebook records the override on the new booking', async () => {
    const stay = await t.stay({ confirmationNumber: 'H1', dueAtBookingCash: 300 });
    const old = await t.stayBooking(stay.body.id);
    const res = await t.post(`/bookings/${old.id}/rebook`, {
      cancel: { cancelledAt: date },
      booking: { confirmationNumber: 'H2', dueAtBookingCash: 250, firstTransaction: { transactionDate: date, amountCash: 260 } },
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ dueAtBookingCash: 250, actualTotalCash: 260 });
  });

  it('400s on bad override amounts and creates nothing', async () => {
    const bad = async (extra: Record<string, unknown>) =>
      (await t.stay({ dueAtBookingCash: 10 }, { firstTransaction: { transactionDate: date, ...extra } })).body.error;
    expect(await bad({ amountCash: -5 })).toBe('Payment amount must be 0 or more');
    expect(await bad({ amountPoints: 2.5 })).toBe('Payment points must be a whole number, 0 or more');
    expect(await bad({ amountCash: 0, amountPoints: 0 })).toBe('Enter a payment amount');
    expect((await t.get('/bookings')).body).toHaveLength(0);
  });

  it('planned bookings still reject a first transaction', async () => {
    const res = await t.stay({ status: 'planned' }, { firstTransaction: { transactionDate: date, amountCash: 50 } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Planned bookings cannot record a payment');
  });
});
```

- [ ] **Step 3: Run them; expect FAIL**

Run: `npx vitest --run server/utils/firstTransaction.test.ts server/__tests__/firstTransactionOverride.routes.test.ts`
Expected: FAIL.
- The override tests record the due at booking (e.g. 746.58 instead of 500), or return `Nothing is due at booking`.
- The validation tests get `undefined`.
- "returns null", "pays the due at booking", "still checks the date" and "planned bookings still reject" already pass.

- [ ] **Step 4: Implement the override**

Replace the whole content of `server/utils/firstTransaction.ts` with:

```ts
export interface FirstTransaction {
  transactionDate: string;
  paymentMethodId: string | null;
  amountCash: number;
  amountPoints: number;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// `body` is the request's `firstTransaction`; `dues` is the booking body it belongs to.
// Returns { value: null } when no first transaction was requested.
// When `amountCash` or `amountPoints` is present the payment uses those amounts (missing/null parts are 0);
// otherwise it pays the booking's due at booking.
export function parseFirstTransaction(
  body: unknown,
  dues: { dueAtBookingCash?: unknown; dueAtBookingPoints?: unknown },
): { value: FirstTransaction | null; error?: string } {
  if (body === undefined || body === null) return { value: null };
  if (typeof body !== 'object') return { value: null, error: 'firstTransaction must be an object' };
  const { transactionDate, paymentMethodId, amountCash: rawCash, amountPoints: rawPoints } = body as Record<string, unknown>;
  if (typeof transactionDate !== 'string' || !DATE_RE.test(transactionDate)) {
    return { value: null, error: 'Payment date must be YYYY-MM-DD' };
  }
  if (paymentMethodId !== undefined && paymentMethodId !== null && typeof paymentMethodId !== 'string') {
    return { value: null, error: 'Unknown payment method' };
  }
  const method = (paymentMethodId as string | null | undefined) ?? null;

  if (rawCash !== undefined || rawPoints !== undefined) {
    const amountCash = rawCash ?? 0;
    const amountPoints = rawPoints ?? 0;
    if (typeof amountCash !== 'number' || !Number.isFinite(amountCash) || amountCash < 0) {
      return { value: null, error: 'Payment amount must be 0 or more' };
    }
    if (typeof amountPoints !== 'number' || !Number.isInteger(amountPoints) || amountPoints < 0) {
      return { value: null, error: 'Payment points must be a whole number, 0 or more' };
    }
    if (amountCash === 0 && amountPoints === 0) return { value: null, error: 'Enter a payment amount' };
    return { value: { transactionDate, paymentMethodId: method, amountCash, amountPoints } };
  }

  const amountCash = typeof dues.dueAtBookingCash === 'number' ? dues.dueAtBookingCash : 0;
  const amountPoints = typeof dues.dueAtBookingPoints === 'number' ? dues.dueAtBookingPoints : 0;
  if (amountCash === 0 && amountPoints === 0) return { value: null, error: 'Nothing is due at booking' };
  return { value: { transactionDate, paymentMethodId: method, amountCash, amountPoints } };
}
```

- [ ] **Step 5: Run; expect PASS**

Run: `npx vitest --run server/utils/firstTransaction.test.ts server/__tests__/firstTransactionOverride.routes.test.ts server/__tests__/priceEntry.routes.test.ts server/__tests__/bookingLifecycle.routes.test.ts`
Expected: all pass. The existing `priceEntry` and `bookingLifecycle` route tests confirm the default behaviour is unchanged.

- [ ] **Step 6: Type-check**

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: no output.

- [ ] **Step 7: Commit**

```bash
git add server/utils/firstTransaction.ts server/utils/firstTransaction.test.ts server/__tests__/firstTransactionOverride.routes.test.ts
git commit -m "feat(server): optional amount override on firstTransaction

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 3: Client price entry model: due at booking + due at check-in (no Pay at)

**Files:**
- Modify: `client/src/utils/priceEntry.ts`, `client/src/components/PriceEntry.tsx`, `client/src/types/trip.ts`, `vitest.config.ts`
- Test (rewrite): `client/src/__tests__/priceEntry.test.ts`, `client/src/__tests__/PriceEntry.test.tsx`
- Test (update for the new labels and the removed `payAt`): `client/src/__tests__/lodgingDrafts.test.ts`, `AddLodgingDialog.test.tsx`, `RebookModal.test.tsx`, `MarkBookedModal.test.tsx`, `LodgingStayForm.test.tsx`, `LodgingDetailsTab.test.tsx`, `BookingCard.test.tsx`

This task changes only "What you'll pay". The quote fields and the "Also record payment" helpers are left alone. `hasDueAtBooking`, `dueAtBookingLabel`, `firstTransactionPayload` and `firstTransactionForDues` keep working on the new model until Task 6 removes them.

- [ ] **Step 1: Rewrite the unit test**

Replace the whole content of `client/src/__tests__/priceEntry.test.ts` with:

```ts
import { describe, it, expect } from 'vitest';
import {
  emptyPriceEntry, toDues, fromDues, validatePriceEntry, duesLine, hasDueAtBooking, dueAtBookingLabel,
  todayLocal, emptyFirstPayment, firstTransactionPayload, firstTransactionForDues, PriceEntryValue,
} from '../utils/priceEntry';
import { dueTotals } from '../utils/dues';

const entry = (extra: Partial<PriceEntryValue>): PriceEntryValue => ({ ...emptyPriceEntry(), ...extra });

describe('toDues', () => {
  it('copies due at booking and at check-in as typed; nothing is subtracted', () => {
    expect(toDues(entry({ atBookingCash: '746.58', atCheckInCash: '100', checkInNotes: ' Resort fee $10/nt ' }))).toEqual({
      dueAtBookingCash: 746.58, dueAtBookingPoints: null, dueLaterCash: 100, dueLaterNotes: 'Resort fee $10/nt',
    });
  });

  it('pay at property: only check-in is set', () => {
    expect(toDues(entry({ atCheckInCash: '820.49', checkInNotes: 'PHP 52,275.00' }))).toEqual({
      dueAtBookingCash: null, dueAtBookingPoints: null, dueLaterCash: 820.49, dueLaterNotes: 'PHP 52,275.00',
    });
  });

  it('points with cash taxes at booking', () => {
    expect(toDues(entry({ atBookingPoints: '40000', atBookingCash: '79.96' }))).toMatchObject({ dueAtBookingCash: 79.96, dueAtBookingPoints: 40000 });
  });

  it('rounds cash to cents and keeps an explicit 0', () => {
    expect(toDues(entry({ atBookingCash: '10.126', atCheckInCash: '0' }))).toMatchObject({ dueAtBookingCash: 10.13, dueLaterCash: 0 });
  });

  it('has no pay-at field', () => {
    expect(toDues(emptyPriceEntry())).not.toHaveProperty('payAt');
  });
});

describe('fromDues', () => {
  it('copies the stored dues into the fields', () => {
    expect(fromDues({ dueAtBookingCash: 1430, dueLaterCash: 182.4, dueLaterNotes: 'Resort fee' })).toEqual({
      atBookingCash: '1430', atBookingPoints: '', atCheckInCash: '182.4', checkInNotes: 'Resort fee',
    });
    expect(fromDues({})).toEqual(emptyPriceEntry());
  });

  it('round-trips', () => {
    const v = entry({ atBookingCash: '1250', atBookingPoints: '9000', atCheckInCash: '39.6', checkInNotes: 'Resort fee' });
    expect(fromDues(toDues(v))).toEqual(v);
  });
});

describe('validatePriceEntry', () => {
  it('accepts blank and valid values, in any proportion', () => {
    expect(validatePriceEntry(emptyPriceEntry())).toBeNull();
    expect(validatePriceEntry(entry({ atBookingCash: '10', atCheckInCash: '820.49' }))).toBeNull();
    expect(validatePriceEntry(entry({ atCheckInCash: '5' }))).toBeNull();
  });
  it('rejects bad values', () => {
    expect(validatePriceEntry(entry({ atBookingCash: '-1' }))).toBe('Amounts must be 0 or more');
    expect(validatePriceEntry(entry({ atCheckInCash: 'abc' }))).toBe('Amounts must be 0 or more');
    expect(validatePriceEntry(entry({ atBookingPoints: '1.5' }))).toBe('Points must be a whole number, 0 or more');
    expect(validatePriceEntry(entry({ atBookingPoints: '-2' }))).toBe('Points must be a whole number, 0 or more');
  });
});

describe('summaries', () => {
  it('dueTotals is null until a due field is set', () => {
    expect(dueTotals({})).toBeNull();
    expect(dueTotals({ dueAtBookingCash: 0.1, dueLaterCash: 0.2, dueAtBookingPoints: 5 })).toEqual({ cash: 0.3, points: 5 });
  });

  it('duesLine', () => {
    const d = { dueAtBookingCash: 1250, dueAtBookingPoints: 9000, dueLaterCash: 39.6, dueLaterNotes: 'Resort fee' };
    expect(duesLine(d)).toBe('At booking 9,000 pts + $1,250.00 · At check-in $39.60 (Resort fee)');
    expect(duesLine(d, { withTotal: true })).toBe('Total 9,000 pts + $1,289.60 · At booking 9,000 pts + $1,250.00 · At check-in $39.60 (Resort fee)');
    expect(duesLine({})).toBe('');
  });

  it('hasDueAtBooking / dueAtBookingLabel', () => {
    expect(hasDueAtBooking(entry({ atCheckInCash: '500' }))).toBe(false);
    expect(hasDueAtBooking(entry({ atBookingPoints: '9000' }))).toBe(true);
    expect(hasDueAtBooking(entry({ atBookingCash: '-5' }))).toBe(false);
    expect(dueAtBookingLabel(entry({ atBookingCash: '1250', atBookingPoints: '9000', atCheckInCash: '39.60' }))).toBe('9,000 pts + $1,250.00');
  });
});

describe('first payment', () => {
  it('todayLocal formats the local date', () => {
    expect(todayLocal(new Date(2027, 0, 5, 23, 30))).toBe('2027-01-05');
  });

  it('builds the payload only when enabled and something is due at booking', () => {
    const first = { ...emptyFirstPayment(new Date(2027, 0, 5)), paymentMethodId: 'pm1' };
    expect(first).toMatchObject({ enabled: true, transactionDate: '2027-01-05' });
    const due = entry({ atBookingCash: '100' });
    expect(firstTransactionPayload(first, due)).toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1' });
    expect(firstTransactionPayload({ ...first, enabled: false }, due)).toBeUndefined();
    expect(firstTransactionPayload(first, entry({ atCheckInCash: '100' }))).toBeUndefined();
  });
});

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

- [ ] **Step 2: Rewrite the component test**

Replace the whole content of `client/src/__tests__/PriceEntry.test.tsx` with:

```tsx
/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { PriceEntry } from '../components/PriceEntry';
import { PriceEntryValue, emptyPriceEntry } from '../utils/priceEntry';

function Harness({ initial = emptyPriceEntry(), onValue }: { initial?: PriceEntryValue; onValue?: (v: PriceEntryValue) => void }) {
  const [value, setValue] = useState(initial);
  return <PriceEntry value={value} onChange={next => { setValue(next); onValue?.(next); }} />;
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('PriceEntry', () => {
  afterEach(() => cleanup());

  it('enters due at booking and at check-in as the site shows them', () => {
    renderWithMantine(<Harness />);
    expect(screen.getByText("What you'll pay")).toBeTruthy();
    type('Due at booking (cash)', '746.58');
    type('Due at check-in (cash)', '100');
    type('Check-in note', 'Resort fee $10/nt');
    expect(screen.getByText('Total $846.58 · At booking $746.58 · At check-in $100.00 (Resort fee $10/nt)')).toBeTruthy();
  });

  it('pay at property: nothing at booking', () => {
    const onValue = vi.fn();
    renderWithMantine(<Harness onValue={onValue} />);
    type('Due at check-in (cash)', '820.49');
    type('Check-in note', 'PHP 52,275.00');
    expect(onValue).toHaveBeenLastCalledWith({ atBookingCash: '', atBookingPoints: '', atCheckInCash: '820.49', checkInNotes: 'PHP 52,275.00' });
    expect(screen.getByText('Total $820.49 · At check-in $820.49 (PHP 52,275.00)')).toBeTruthy();
  });

  it('shows points with cash taxes', () => {
    renderWithMantine(<Harness />);
    type('Due at booking (points)', '9000');
    type('Due at booking (cash)', '1250');
    type('Due at check-in (cash)', '39.60');
    expect(screen.getByText('Total 9,000 pts + $1,289.60 · At booking 9,000 pts + $1,250.00 · At check-in $39.60')).toBeTruthy();
  });

  it('has no Pay at toggle', () => {
    renderWithMantine(<Harness />);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText('Pay at')).toBeNull();
  });

  it('shows a problem instead of the preview', () => {
    renderWithMantine(<Harness />);
    type('Due at booking (points)', '1.5');
    expect(screen.getByText('Points must be a whole number, 0 or more')).toBeTruthy();
  });

  it('can be titled differently', () => {
    renderWithMantine(<PriceEntry value={emptyPriceEntry()} onChange={() => {}} title="Estimated price" />);
    expect(screen.getByText('Estimated price')).toBeTruthy();
    expect(screen.queryByText("What you'll pay")).toBeNull();
  });
});
```

- [ ] **Step 3: Run them; expect FAIL**

Run: `npx vitest --run client/src/__tests__/priceEntry.test.ts client/src/__tests__/PriceEntry.test.tsx`
Expected: FAIL.
- `toDues` still returns `payAt` and subtracts.
- `fromDues` returns `totalCash`.
- The labels `Due at booking (cash)` / `Due at check-in (cash)` are not found.

- [ ] **Step 4: Drop `PayAt` from the client types**

In `client/src/types/trip.ts`, delete the line:

```ts
export type PayAt = 'booking' | 'checkin';
```

and, in `interface BookingMoneyFields`, delete the line:

```ts
  payAt?: PayAt;
```

(The server keeps `pay_at`; the client no longer reads or sends it.)

- [ ] **Step 5: New price entry model**

In `client/src/utils/priceEntry.ts`, replace everything from the first line through the end of `validatePriceEntry` (the lines that end with `return null;\n}` right before `type DueLineFields`) with:

```ts
import { BookingMoneyFields, FirstTransactionPayload } from '../types/trip';
import { dueTotals } from './dues';
import { formatPrice } from './flightRows';
import { formatMoney } from './money';

// "What you'll pay", typed the way the site or hotel states it. The total is due at booking + due at check-in.
export interface PriceEntryValue {
  atBookingCash: string;
  atBookingPoints: string;
  atCheckInCash: string;
  checkInNotes: string;
}

export interface Dues {
  dueAtBookingCash: number | null;
  dueAtBookingPoints: number | null;
  dueLaterCash: number | null;
  dueLaterNotes: string | null;
}

export function emptyPriceEntry(): PriceEntryValue {
  return { atBookingCash: '', atBookingPoints: '', atCheckInCash: '', checkInNotes: '' };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const str = (n: number | null | undefined) => (n == null ? '' : String(n));

function parse(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const cash = (v: string) => {
  const n = parse(v);
  return n == null ? null : round2(n);
};

// Blank → null; no amount is derived from another.
export function toDues(v: PriceEntryValue): Dues {
  return {
    dueAtBookingCash: cash(v.atBookingCash),
    dueAtBookingPoints: parse(v.atBookingPoints),
    dueLaterCash: cash(v.atCheckInCash),
    dueLaterNotes: v.checkInNotes.trim() || null,
  };
}

export function fromDues(b: BookingMoneyFields): PriceEntryValue {
  return {
    atBookingCash: str(b.dueAtBookingCash),
    atBookingPoints: str(b.dueAtBookingPoints),
    atCheckInCash: str(b.dueLaterCash),
    checkInNotes: b.dueLaterNotes ?? '',
  };
}

export function validatePriceEntry(v: PriceEntryValue): string | null {
  for (const s of [v.atBookingCash, v.atCheckInCash]) {
    if (s.trim()) {
      const n = Number(s);
      if (!Number.isFinite(n) || n < 0) return 'Amounts must be 0 or more';
    }
  }
  if (v.atBookingPoints.trim()) {
    const n = Number(v.atBookingPoints);
    if (!Number.isInteger(n) || n < 0) return 'Points must be a whole number, 0 or more';
  }
  return null;
}
```

Leave the rest of the file (`DueLineFields`, `duesLine`, `hasDueAtBooking`, `dueAtBookingLabel`, `todayLocal`, `FirstPaymentDraft`, `emptyFirstPayment`, `firstTransactionPayload`, `firstTransactionForDues`) unchanged.

- [ ] **Step 6: New `PriceEntry` fields**

Replace the whole content of `client/src/components/PriceEntry.tsx` with:

```tsx
import { useId } from 'react';
import { Group, Stack, Text, TextInput } from '@mantine/core';
import { PriceEntryValue, duesLine, toDues, validatePriceEntry } from '../utils/priceEntry';

interface PriceEntryProps {
  value: PriceEntryValue;
  onChange: (value: PriceEntryValue) => void;
  title?: string;
}

// "What you'll pay", as the site or hotel states it: due at booking and due at check-in. The total is their sum.
export function PriceEntry({ value, onChange, title = "What you'll pay" }: PriceEntryProps) {
  const uid = useId();
  const set = <K extends keyof PriceEntryValue>(key: K, next: PriceEntryValue[K]) => onChange({ ...value, [key]: next });
  const problem = validatePriceEntry(value);
  const preview = problem ? '' : duesLine(toDues(value), { withTotal: true });

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>{title}</Text>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-booking-cash`} label="Due at booking (cash)" type="number" step="0.01"
          value={value.atBookingCash} onChange={e => set('atBookingCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-booking-points`} label="Due at booking (points)" type="number" step="1"
          value={value.atBookingPoints} onChange={e => set('atBookingPoints', e.currentTarget.value)} />
      </Group>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-checkin-cash`} label="Due at check-in (cash)" type="number" step="0.01"
          value={value.atCheckInCash} onChange={e => set('atCheckInCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-checkin-notes`} label="Check-in note" placeholder="e.g. Resort fee $10/nt or PHP 52,275.00"
          value={value.checkInNotes} onChange={e => set('checkInNotes', e.currentTarget.value)} />
      </Group>
      {problem
        ? <Text size="xs" c="red">{problem}</Text>
        : preview && <Text size="xs" c="dimmed">{preview}</Text>}
    </Stack>
  );
}
```

- [ ] **Step 7: Run the two tests; expect PASS**

Run: `npx vitest --run client/src/__tests__/priceEntry.test.ts client/src/__tests__/PriceEntry.test.tsx`
Expected: all pass.

- [ ] **Step 8: Update the other tests for the new labels and the removed `payAt`**

`client/src/__tests__/lodgingDrafts.test.ts`:

a) Replace:
```ts
      price: { totalCash: '1612.4', totalPoints: '', payAt: 'booking', otherCash: '182.4', notes: 'Resort fee' },
```
with:
```ts
      price: { atBookingCash: '1430', atBookingPoints: '', atCheckInCash: '182.4', checkInNotes: 'Resort fee' },
```

b) Replace:
```ts
        dueLaterNotes: 'Resort fee', payAt: 'booking', refundability: 'free', cancelBy: '2027-02-27T18:00', cancellationPolicy: 'Free until 2 days',
```
with:
```ts
        dueLaterNotes: 'Resort fee', refundability: 'free', cancelBy: '2027-02-27T18:00', cancellationPolicy: 'Free until 2 days',
```

c) Replace the whole test:
```ts
  it('keeps pay at check-in from the booking', () => {
    const draft = stayDraftFromElement(element, { ...booking, payAt: 'checkin', dueAtBookingCash: 100, dueLaterCash: 400 });
    expect(draft.price).toMatchObject({ totalCash: '500', payAt: 'checkin', otherCash: '100' });
    expect(stayPayload(draft).booking).toMatchObject({ dueAtBookingCash: 100, dueLaterCash: 400, payAt: 'checkin' });
  });
```
with:
```ts
  it('keeps a deposit at booking and the rest at check-in as entered', () => {
    const draft = stayDraftFromElement(element, { ...booking, dueAtBookingCash: 100, dueLaterCash: 400 });
    expect(draft.price).toMatchObject({ atBookingCash: '100', atCheckInCash: '400' });
    expect(stayPayload(draft).booking).toMatchObject({ dueAtBookingCash: 100, dueLaterCash: 400 });
    expect(stayPayload(draft).booking).not.toHaveProperty('payAt');
  });
```

d) In the `validates` test, replace:
```ts
    expect(validateStayDraft({ ...ok, price: { ...ok.price, otherCash: '-1' } })).toBe('Amounts must be 0 or more');
```
with:
```ts
    expect(validateStayDraft({ ...ok, price: { ...ok.price, atCheckInCash: '-1' } })).toBe('Amounts must be 0 or more');
```
and replace:
```ts
    expect(validateStayDraft({ ...ok, price: { ...ok.price, totalPoints: '1.5' } })).toBe('Points must be a whole number, 0 or more');
    expect(validateStayDraft({ ...ok, price: { ...ok.price, totalCash: '5', otherCash: '6' } }))
      .toBe("Due at check-in can't be more than the total price");
```
with:
```ts
    expect(validateStayDraft({ ...ok, price: { ...ok.price, atBookingPoints: '1.5' } })).toBe('Points must be a whole number, 0 or more');
    expect(validateStayDraft({ ...ok, price: { ...ok.price, atBookingCash: '5', atCheckInCash: '6' } })).toBeNull();
```

`client/src/__tests__/AddLodgingDialog.test.tsx`:
- In 'sends the booking fields with the stay':
  - Replace `await userEvent.type(screen.getByLabelText('Total price (cash)'), '1612.40');` with `await userEvent.type(screen.getByLabelText('Due at booking (cash)'), '1430');`.
  - Replace `await userEvent.type(screen.getByLabelText('Due at check-in'), '182.40');` with `await userEvent.type(screen.getByLabelText('Due at check-in (cash)'), '182.40');`.
  - Replace the line
    ```ts
          advertisedRateCash: 403, advertisedPriceCash: 1612, dueAtBookingCash: 1430, dueLaterCash: 182.4, dueLaterNotes: 'Resort fee', payAt: 'booking',
    ```
    with
    ```ts
          advertisedRateCash: 403, advertisedPriceCash: 1612, dueAtBookingCash: 1430, dueLaterCash: 182.4, dueLaterNotes: 'Resort fee',
    ```
  - After `expect(payload.booking).not.toHaveProperty('status');` add `expect(payload.booking).not.toHaveProperty('payAt');`.
- In 'creates a planned stay…', 'records the first payment by default…' and 'skips the first payment…', replace every `screen.getByLabelText('Total price (cash)')` with `screen.getByLabelText('Due at booking (cash)')`. There are 3 occurrences; the values stay `'500'`.

`client/src/__tests__/RebookModal.test.tsx`:
- In `stayBooking`, replace `dueAtBookingCash: 500, payAt: 'booking', actualTotalCash: 500,` with `dueAtBookingCash: 500, actualTotalCash: 500,`.
- Replace both `screen.getByLabelText('Total price (cash)')` with `screen.getByLabelText('Due at booking (cash)')`. The values `'500'` and `'450'` stay.

`client/src/__tests__/MarkBookedModal.test.tsx`:
- Replace `dueAtBookingCash: 500, payAt: 'booking' }, [stay]);` with `dueAtBookingCash: 500 }, [stay]);`.
- Replace `screen.findByLabelText('Total price (cash)')` with `screen.findByLabelText('Due at booking (cash)')`.

`client/src/__tests__/LodgingStayForm.test.tsx`: replace `expect(screen.getByLabelText('Total price (cash)')).toBeTruthy();` with `expect(screen.getByLabelText('Due at booking (cash)')).toBeTruthy();`.

`client/src/__tests__/LodgingDetailsTab.test.tsx`, in 'saves the booking with the stay':
- Replace `const due = screen.getByLabelText('Due at check-in');` with `const due = screen.getByLabelText('Due at check-in (cash)');`.
- Replace
  ```ts
      expect(payload.booking).toMatchObject({ dueAtBookingCash: 1412.4, dueLaterCash: 200, payAt: 'booking', siteItineraryNumber: '7231004' });
  ```
  with
  ```ts
      expect(payload.booking).toMatchObject({ dueAtBookingCash: 1430, dueLaterCash: 200, siteItineraryNumber: '7231004' });
      expect(payload.booking).not.toHaveProperty('payAt');
  ```

`client/src/__tests__/BookingCard.test.tsx`: replace `expect(screen.queryByLabelText('Total price (cash)')).toBeNull();` with `expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();`.

`vitest.config.ts`: replace the comments of the two price-entry entries:
```ts
      'client/src/__tests__/priceEntry.test.ts', // Total price + pay-at helpers
```
→
```ts
      'client/src/__tests__/priceEntry.test.ts', // Due at booking / at check-in + first payment helpers
```
and
```ts
      'client/src/__tests__/PriceEntry.test.tsx', // Total price + pay-at fields
```
→
```ts
      'client/src/__tests__/PriceEntry.test.tsx', // "What you'll pay" fields
```

- [ ] **Step 9: Run the affected tests; expect PASS**

Run: `npx vitest --run client/src/__tests__/priceEntry.test.ts client/src/__tests__/PriceEntry.test.tsx client/src/__tests__/lodgingDrafts.test.ts client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx client/src/__tests__/LodgingStayForm.test.tsx client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/BookingCard.test.tsx`
Expected: all pass.

- [ ] **Step 10: Type-check**

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: ≤ 93.

Run `npx tsc -p client/tsconfig.json --noEmit | grep -E "priceEntry|PriceEntry|PayAt|payAt"`.
Expected: no output.

- [ ] **Step 11: Commit**

```bash
git add client/src/utils/priceEntry.ts client/src/components/PriceEntry.tsx client/src/types/trip.ts vitest.config.ts \
  client/src/__tests__/priceEntry.test.ts client/src/__tests__/PriceEntry.test.tsx client/src/__tests__/lodgingDrafts.test.ts \
  client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx \
  client/src/__tests__/LodgingStayForm.test.tsx client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/BookingCard.test.tsx
git commit -m "feat(client): enter due at booking and at check-in directly; drop Pay at

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 4: Stay quote section (`rateNotes`, no "Includes taxes", planned = quote only)

**Files:**
- Modify: `client/src/types/trip.ts`, `client/src/utils/stayDraft.ts`, `client/src/components/StayBookingFields.tsx`, `client/src/components/PriceEntry.tsx`, `client/src/components/LodgingStayForm.tsx`, `vitest.config.ts`
- Create: `client/src/__tests__/StayBookingFields.test.tsx`
- Test (update): `client/src/__tests__/lodgingDrafts.test.ts`, `PriceEntry.test.tsx`, `LodgingStayForm.test.tsx`, `AddLodgingDialog.test.tsx`, `LodgingDetailsTab.test.tsx`

- [ ] **Step 1: Write the failing component test**

Create `client/src/__tests__/StayBookingFields.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { StayPriceSection } from '../components/StayBookingFields';
import { StayDraft, emptyStayDraft } from '../utils/stayDraft';

function Harness({ planned, onValue }: { planned?: boolean; onValue?: (d: StayDraft) => void }) {
  const [draft, setDraft] = useState(emptyStayDraft);
  return <StayPriceSection draft={draft} planned={planned} onChange={next => { setDraft(next); onValue?.(next); }} />;
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('StayPriceSection', () => {
  afterEach(() => cleanup());

  it('shows the quote and what you will pay, without the old toggles', () => {
    renderWithMantine(<Harness />);
    expect(screen.getByText('Quote')).toBeTruthy();
    for (const label of ['Total (cash)', 'Total (points)', 'Nightly (cash)', 'Nightly (points)', 'Rate options',
      'Due at booking (cash)', 'Due at booking (points)', 'Due at check-in (cash)', 'Check-in note']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.getByText("What you'll pay")).toBeTruthy();
    expect(screen.getByText('Nightly is optional; shown as total ÷ nights when blank.')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Includes taxes & fees' })).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('enters an Expedia "Pay now" stay', () => {
    const onValue = vi.fn();
    renderWithMantine(<Harness onValue={onValue} />);
    type('Total (cash)', '747');
    type('Nightly (cash)', '111');
    type('Rate options', 'Breakfast buffet +$18/nt · Fully refundable · Pay now');
    type('Due at booking (cash)', '746.58');
    type('Due at check-in (cash)', '100');
    type('Check-in note', 'Resort fee $10/nt');
    expect(screen.getByText('Total $846.58 · At booking $746.58 · At check-in $100.00 (Resort fee $10/nt)')).toBeTruthy();
    expect(onValue).toHaveBeenLastCalledWith(expect.objectContaining({
      priceCash: '747', rateCash: '111', rateNotes: 'Breakfast buffet +$18/nt · Fully refundable · Pay now',
      price: { atBookingCash: '746.58', atBookingPoints: '', atCheckInCash: '100', checkInNotes: 'Resort fee $10/nt' },
    }));
  });

  it('planned stays show only the quote', () => {
    renderWithMantine(<Harness planned />);
    expect(screen.getByText('Quote')).toBeTruthy();
    expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Rate options')).toBeTruthy();
    expect(screen.queryByText("What you'll pay")).toBeNull();
    expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();
  });
});
```

Add it to `vitest.config.ts`: replace

```ts
      'client/src/__tests__/LodgingStayForm.test.tsx', // Stay form, booked vs planned
```

with

```ts
      'client/src/__tests__/LodgingStayForm.test.tsx', // Stay form, booked vs planned
      'client/src/__tests__/StayBookingFields.test.tsx', // Stay price section: quote + what you'll pay
```

- [ ] **Step 2: Write the failing draft tests**

In `client/src/__tests__/lodgingDrafts.test.ts`:

a) In the `booking` fixture, replace
```ts
  bookingSite: 'Expedia', siteItineraryNumber: '7231', advertisedIncludesTaxes: true,
```
with
```ts
  bookingSite: 'Expedia', siteItineraryNumber: '7231', advertisedIncludesTaxes: true, rateNotes: 'Pay now',
```

b) Replace
```ts
      rateCash: '403', priceCash: '1612', includesTaxes: true,
```
with
```ts
      rateCash: '403', priceCash: '1612', rateNotes: 'Pay now',
```

c) In the expected payload, replace
```ts
        advertisedIncludesTaxes: true, dueAtBookingCash: 1430, dueAtBookingPoints: null, dueLaterCash: 182.4,
```
with
```ts
        rateNotes: 'Pay now', dueAtBookingCash: 1430, dueAtBookingPoints: null, dueLaterCash: 182.4,
```

d) After the test `'keeps a deposit at booking and the rest at check-in as entered'`, add:
```ts
  it('a planned payload keeps the quote and leaves the dues out', () => {
    const planned = stayPayload(stayDraftFromElement(element, booking), 'planned').booking;
    expect(planned).toMatchObject({
      status: 'planned', advertisedPriceCash: 1612, advertisedRateCash: 403, rateNotes: 'Pay now', confirmationNumber: null,
    });
    for (const key of ['dueAtBookingCash', 'dueAtBookingPoints', 'dueLaterCash', 'dueLaterNotes']) {
      expect(planned).not.toHaveProperty(key);
    }
    expect(planned).not.toHaveProperty('advertisedIncludesTaxes');
  });

  it('sends blank rate options as null', () => {
    expect(stayPayload({ ...emptyStayDraft(), rateNotes: '   ' }).booking.rateNotes).toBeNull();
  });
```

e) In the `validates` test, after `expect(validateStayDraft({ ...ok, cancelTime: '18:00' }, 'planned')).toBeNull();` add:
```ts
    expect(validateStayDraft({ ...ok, price: { ...ok.price, atBookingCash: '-1' } }, 'planned')).toBeNull();
```

- [ ] **Step 3: Run them; expect FAIL**

Run: `npx vitest --run client/src/__tests__/StayBookingFields.test.tsx client/src/__tests__/lodgingDrafts.test.ts`
Expected: FAIL.
- 'Quote', 'Total (cash)' and 'Rate options' are not found.
- `rateNotes` is `undefined`.
- The planned payload still has the dues.
- tsc would also flag `rateNotes`, which does not exist yet.

- [ ] **Step 4: Types**

In `client/src/types/trip.ts`, in `interface BookingMoneyFields`, replace:

```ts
  cancellationPolicy?: string | null;
}
```

with:

```ts
  cancellationPolicy?: string | null;
  /** Rate options chosen on the booking site, e.g. "Breakfast buffet +$18/nt · Pay now". */
  rateNotes?: string | null;
}
```

(`advertisedIncludesTaxes` is removed in Task 9, together with its last reader.)

- [ ] **Step 5: `stayDraft.ts`**

In `client/src/utils/stayDraft.ts`:

a) In `interface StayDraft`, replace `  includesTaxes: boolean;` with `  rateNotes: string;`.

b) In `emptyStayDraft`, replace `rateCash: '', ratePoints: '', priceCash: '', pricePoints: '', includesTaxes: false,` with `rateCash: '', ratePoints: '', priceCash: '', pricePoints: '', rateNotes: '',`.

c) In `stayDraftFromElement`, replace `    includesTaxes: Boolean(b?.advertisedIncludesTaxes),` with `    rateNotes: b?.rateNotes ?? '',`.

d) In `validateStayDraft`, replace:
```ts
  const priceProblem = validatePriceEntry(draft.price);
  if (priceProblem) return priceProblem;
```
with:
```ts
  // A planned stay hides "What you'll pay" (and its payload leaves the dues out).
  if (status !== 'planned') {
    const priceProblem = validatePriceEntry(draft.price);
    if (priceProblem) return priceProblem;
  }
```
and update the comment above the function to:
```ts
// A planned stay hides the cancellation fields and "What you'll pay", so they aren't validated.
```

e) In `stayPayload`, replace `    advertisedIncludesTaxes: draft.includesTaxes,` with `    rateNotes: blank(draft.rateNotes),`.

Then replace:
```ts
  if (status === 'planned') {
    Object.assign(booking, {
      bookingSite: null, siteItineraryNumber: null, confirmationNumber: null, loyaltyProgram: null,
      refundability: null, cancelBy: null, cancellationPolicy: null,
    });
  }
```
with:
```ts
  if (status === 'planned') {
    Object.assign(booking, {
      bookingSite: null, siteItineraryNumber: null, confirmationNumber: null, loyaltyProgram: null,
      refundability: null, cancelBy: null, cancellationPolicy: null,
    });
    // "What you'll pay" is not shown for a planned stay; leave any stored dues untouched.
    delete booking.dueAtBookingCash;
    delete booking.dueAtBookingPoints;
    delete booking.dueLaterCash;
    delete booking.dueLaterNotes;
  }
```

`stayPayload(draft)` without a status (used when editing a stay in `LodgingDetailsTab`, including a planned one) still sends the dues unchanged from `fromDues`, so nothing is lost.

- [ ] **Step 6: `PriceEntry` loses its `title` prop**

In `client/src/components/PriceEntry.tsx`:
- Delete the line `  title?: string;` from `PriceEntryProps`.
- Replace `export function PriceEntry({ value, onChange, title = "What you'll pay" }: PriceEntryProps) {` with `export function PriceEntry({ value, onChange }: PriceEntryProps) {`.
- Replace `      <Text size="sm" fw={600}>{title}</Text>` with `      <Text size="sm" fw={600}>What you'll pay</Text>`.

In `client/src/__tests__/PriceEntry.test.tsx`, delete the whole test `it('can be titled differently', …)`.

- [ ] **Step 7: `StayPriceSection` = Quote + What you'll pay**

In `client/src/components/StayBookingFields.tsx`:

a) Replace the Mantine import line:
```tsx
import { Autocomplete, Checkbox, Group, SegmentedControl, Stack, Text, TextInput, Textarea } from '@mantine/core';
```
with:
```tsx
import { Autocomplete, Group, SegmentedControl, Stack, Text, TextInput, Textarea } from '@mantine/core';
```

b) Replace the whole `StayPriceSection` function (from `export function StayPriceSection(` through its closing `}`) with:
```tsx
// The quote as the booking site shows it, then what is actually paid. A planned stay shows only the quote.
export function StayPriceSection(props: StaySectionProps & { planned?: boolean }) {
  const { draft, planned = false } = props;
  const uid = useId();
  const set = useSetter(props);
  return (
    <FormSection title="Price">
      <Text size="sm" fw={600}>Quote</Text>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-cash`} label="Total (cash)" type="number" step="0.01" value={draft.priceCash} onChange={e => set('priceCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-points`} label="Total (points)" type="number" step="1" value={draft.pricePoints} onChange={e => set('pricePoints', e.currentTarget.value)} />
      </Group>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-rate-cash`} label="Nightly (cash)" type="number" step="0.01" value={draft.rateCash} onChange={e => set('rateCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-rate-points`} label="Nightly (points)" type="number" step="1" value={draft.ratePoints} onChange={e => set('ratePoints', e.currentTarget.value)} />
      </Group>
      <Text size="xs" c="dimmed">Nightly is optional; shown as total ÷ nights when blank.</Text>
      <TextInput id={`${uid}-rate-notes`} label="Rate options" placeholder="e.g. Breakfast buffet +$18/nt · Fully refundable · Pay now"
        value={draft.rateNotes} onChange={e => set('rateNotes', e.currentTarget.value)} />
      <Text size="sm" fw={600} mt={4}>Coupons</Text>
      <CouponsEditor coupons={draft.coupons} onChange={coupons => set('coupons', coupons)} />
      {!planned && <PriceEntry value={draft.price} onChange={price => set('price', price)} />}
    </FormSection>
  );
}
```

- [ ] **Step 8: `LodgingStayForm` passes `planned`**

In `client/src/components/LodgingStayForm.tsx`:
- Replace
  ```tsx
            <StayPriceSection draft={draft} onChange={onChange} priceTitle={planned ? 'Estimated price' : undefined} />
  ```
  with
  ```tsx
            <StayPriceSection draft={draft} onChange={onChange} planned={planned} />
  ```
- Replace the prop comment `  /** A stay being considered: no booking or cancellation fields; the price is an estimate. */` with `  /** A stay being considered: no booking or cancellation fields, and only the quote part of the price. */`.

- [ ] **Step 9: Update the other UI tests**

`client/src/__tests__/LodgingStayForm.test.tsx`:
- In the first test, after `expect(screen.getByText("What you'll pay")).toBeTruthy();` add `expect(screen.getByText('Quote')).toBeTruthy();`.
- Replace the second test's title and its last two expectations. Replace
  ```tsx
    it('hides booking-only fields for a planned stay and titles the price "Estimated price"', () => {
  ```
  with
  ```tsx
    it('hides booking-only fields and "What you\'ll pay" for a planned stay', () => {
  ```
  and replace
  ```tsx
      expect(screen.getByText('Estimated price')).toBeTruthy();
      expect(screen.getByLabelText('Due at booking (cash)')).toBeTruthy();
  ```
  with
  ```tsx
      expect(screen.getByText('Quote')).toBeTruthy();
      expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
      expect(screen.queryByText("What you'll pay")).toBeNull();
      expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();
  ```

`client/src/__tests__/AddLodgingDialog.test.tsx`:
- In 'sends the booking fields with the stay':
  - Replace `await userEvent.type(screen.getByLabelText('Advertised nightly (cash)'), '403');` with `await userEvent.type(screen.getByLabelText('Nightly (cash)'), '403');`.
  - Replace `await userEvent.type(screen.getByLabelText('Advertised total (cash)'), '1612');` with
    ```tsx
        await userEvent.type(screen.getByLabelText('Total (cash)'), '1612');
        await userEvent.type(screen.getByLabelText('Rate options'), 'Pay now');
    ```
  - Replace `      advertisedRateCash: 403, advertisedPriceCash: 1612, dueAtBookingCash: 1430, dueLaterCash: 182.4, dueLaterNotes: 'Resort fee',` with `      advertisedRateCash: 403, advertisedPriceCash: 1612, rateNotes: 'Pay now', dueAtBookingCash: 1430, dueLaterCash: 182.4, dueLaterNotes: 'Resort fee',`.
  - After `expect(payload.booking).not.toHaveProperty('payAt');` add `expect(payload.booking).not.toHaveProperty('advertisedIncludesTaxes');`.
- In 'creates a planned stay without booking-only fields or a payment':
  - Replace `expect(screen.getByText('Estimated price')).toBeTruthy();` with
    ```tsx
        expect(screen.getByText('Quote')).toBeTruthy();
        expect(screen.queryByText("What you'll pay")).toBeNull();
    ```
  - Replace `fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '500' } });` with `fireEvent.change(screen.getByLabelText('Total (cash)'), { target: { value: '747' } });`.
  - Replace
    ```tsx
          dueAtBookingCash: 500,
        });
    ```
    with
    ```tsx
          advertisedPriceCash: 747,
        });
        expect(payload.booking).not.toHaveProperty('dueAtBookingCash');
    ```

`client/src/__tests__/LodgingDetailsTab.test.tsx`: in 'planned stay: Mark as booked, Not booking this and the planned edit form', replace `expect(screen.getByText('Estimated price')).toBeTruthy();` with `expect(screen.getByText('Quote')).toBeTruthy();`.

- [ ] **Step 10: Run; expect PASS**

Run: `npx vitest --run client/src/__tests__/StayBookingFields.test.tsx client/src/__tests__/lodgingDrafts.test.ts client/src/__tests__/PriceEntry.test.tsx client/src/__tests__/LodgingStayForm.test.tsx client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx`
Expected: all pass.

- [ ] **Step 11: Type-check**

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: ≤ 93.

Run `npx tsc -p client/tsconfig.json --noEmit | grep -E "stayDraft|StayBookingFields|PriceEntry|includesTaxes|priceTitle"`.
Expected: no output.

- [ ] **Step 12: Commit**

```bash
git add client/src/types/trip.ts client/src/utils/stayDraft.ts client/src/components/StayBookingFields.tsx client/src/components/PriceEntry.tsx \
  client/src/components/LodgingStayForm.tsx vitest.config.ts client/src/__tests__/StayBookingFields.test.tsx \
  client/src/__tests__/lodgingDrafts.test.ts client/src/__tests__/PriceEntry.test.tsx client/src/__tests__/LodgingStayForm.test.tsx \
  client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/LodgingDetailsTab.test.tsx
git commit -m "feat(client): stay quote section with rate options; planned stays show the quote only

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 5: First payment model (amounts that follow the due at booking)

**Files:**
- Modify: `client/src/utils/priceEntry.ts`, `client/src/types/trip.ts`
- Test: `client/src/__tests__/priceEntry.test.ts`, `client/src/__tests__/FirstPaymentFields.test.tsx`

This task only adds the model. Task 6 switches the UI to it and deletes `firstTransactionPayload` / `firstTransactionForDues` / `hasDueAtBooking` / `dueAtBookingLabel`.

- [ ] **Step 1: Write the failing tests**

In `client/src/__tests__/priceEntry.test.ts`:

a) Replace the import block:
```ts
import {
  emptyPriceEntry, toDues, fromDues, validatePriceEntry, duesLine, hasDueAtBooking, dueAtBookingLabel,
  todayLocal, emptyFirstPayment, firstTransactionPayload, firstTransactionForDues, PriceEntryValue,
} from '../utils/priceEntry';
```
with:
```ts
import {
  emptyPriceEntry, toDues, fromDues, validatePriceEntry, duesLine, hasDueAtBooking, dueAtBookingLabel,
  todayLocal, emptyFirstPayment, firstPaymentAmounts, validateFirstPayment, firstTransactionFor, DueAtBooking, PriceEntryValue,
} from '../utils/priceEntry';
```

b) Replace everything from `describe('first payment', () => {` to the end of the file (the `first payment` and `firstTransactionForDues` describes) with:
```ts
describe('first payment', () => {
  const first = { ...emptyFirstPayment(new Date(2027, 0, 5)), paymentMethodId: 'pm1' };
  const due = (cash: number | null, points: number | null = null): DueAtBooking => ({ dueAtBookingCash: cash, dueAtBookingPoints: points });
  const typed = (amountCash: string, amountPoints = '') => ({ ...first, amountEdited: true, amountCash, amountPoints });

  it('todayLocal formats the local date', () => {
    expect(todayLocal(new Date(2027, 0, 5, 23, 30))).toBe('2027-01-05');
  });

  it('starts enabled, dated today, following the due at booking', () => {
    expect(first).toEqual({
      enabled: true, transactionDate: '2027-01-05', paymentMethodId: 'pm1', amountCash: '', amountPoints: '', amountEdited: false,
    });
  });

  it('firstPaymentAmounts follows the due at booking until edited', () => {
    expect(firstPaymentAmounts(first, due(1250, 9000))).toEqual({ cash: '1250', points: '9000' });
    expect(firstPaymentAmounts(first, due(null, 0))).toEqual({ cash: '', points: '' });
    expect(firstPaymentAmounts(typed('500'), due(746.58))).toEqual({ cash: '500', points: '' });
  });

  it('validateFirstPayment checks typed amounts only, with the server messages', () => {
    expect(validateFirstPayment(first)).toBeNull();
    expect(validateFirstPayment(typed('500'))).toBeNull();
    expect(validateFirstPayment(typed('', '40000'))).toBeNull();
    expect(validateFirstPayment(typed('-1'))).toBe('Payment amount must be 0 or more');
    expect(validateFirstPayment(typed('', '1.5'))).toBe('Payment points must be a whole number, 0 or more');
    expect(validateFirstPayment(typed('0', '0'))).toBe('Enter a payment amount');
    expect(validateFirstPayment(typed(''))).toBe('Enter a payment amount');
    expect(validateFirstPayment({ ...typed('-1'), enabled: false })).toBeNull();
  });

  it('firstTransactionFor sends no amounts while following the due at booking', () => {
    expect(firstTransactionFor(first, due(746.58))).toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1' });
    expect(firstTransactionFor(first, due(null, 9000))).toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1' });
    expect(firstTransactionFor(first, due(null))).toBeUndefined();
    expect(firstTransactionFor(first, due(0, 0))).toBeUndefined();
    expect(firstTransactionFor({ ...first, enabled: false }, due(746.58))).toBeUndefined();
  });

  it('firstTransactionFor sends typed amounts, even when nothing is due at booking', () => {
    expect(firstTransactionFor(typed('500'), due(746.58)))
      .toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1', amountCash: 500, amountPoints: 0 });
    expect(firstTransactionFor(typed('10.126'), due(null))).toMatchObject({ amountCash: 10.13, amountPoints: 0 });
    expect(firstTransactionFor(typed('', '40000'), due(null))).toMatchObject({ amountCash: 0, amountPoints: 40000 });
    expect(firstTransactionFor(typed('0'), due(746.58))).toBeUndefined();
  });

  it('falls back to today when the date is blank', () => {
    expect(firstTransactionFor({ ...first, transactionDate: '' }, due(10))?.transactionDate).toBe(todayLocal());
  });
});
```

In `client/src/__tests__/FirstPaymentFields.test.tsx`, replace:
```ts
const draft = { enabled: true, transactionDate: '2027-01-05', paymentMethodId: null };
```
with:
```ts
const draft = { enabled: true, transactionDate: '2027-01-05', paymentMethodId: null, amountCash: '', amountPoints: '', amountEdited: false };
```

- [ ] **Step 2: Run; expect FAIL**

Run: `npx vitest --run client/src/__tests__/priceEntry.test.ts`
Expected: FAIL: `firstPaymentAmounts`, `validateFirstPayment` and `firstTransactionFor` are not functions, and `emptyFirstPayment` has no amount fields.

- [ ] **Step 3: Payload type**

In `client/src/types/trip.ts`, replace:
```ts
export interface FirstTransactionPayload {
  transactionDate: string;
  paymentMethodId?: string | null;
}
```
with:
```ts
export interface FirstTransactionPayload {
  transactionDate: string;
  paymentMethodId?: string | null;
  /** Only sent when the user typed an amount; otherwise the server records the due at booking. */
  amountCash?: number | null;
  amountPoints?: number | null;
}
```

- [ ] **Step 4: Model**

In `client/src/utils/priceEntry.ts`, replace:
```ts
// "Also record payment" state used while creating a booking.
export interface FirstPaymentDraft {
  enabled: boolean;
  transactionDate: string;
  paymentMethodId: string | null;
}

export function emptyFirstPayment(now: Date = new Date()): FirstPaymentDraft {
  return { enabled: true, transactionDate: todayLocal(now), paymentMethodId: null };
}
```
with:
```ts
// "Also record payment" state used while creating a booked booking.
export interface FirstPaymentDraft {
  enabled: boolean;
  transactionDate: string;
  paymentMethodId: string | null;
  amountCash: string;
  amountPoints: string;
  /** False → the amounts follow the due at booking. */
  amountEdited: boolean;
}

// The part of a booking's dues that "Also record payment" follows.
export interface DueAtBooking {
  dueAtBookingCash: number | null;
  dueAtBookingPoints: number | null;
}

export function emptyFirstPayment(now: Date = new Date()): FirstPaymentDraft {
  return { enabled: true, transactionDate: todayLocal(now), paymentMethodId: null, amountCash: '', amountPoints: '', amountEdited: false };
}
```

Then append at the end of the file:
```ts
const shownDue = (n: number | null) => (n != null && n > 0 ? String(n) : '');

// What the amount fields show: the typed amounts, or the due at booking while not edited.
export function firstPaymentAmounts(first: FirstPaymentDraft, dues: DueAtBooking): { cash: string; points: string } {
  if (first.amountEdited) return { cash: first.amountCash, points: first.amountPoints };
  return { cash: shownDue(dues.dueAtBookingCash), points: shownDue(dues.dueAtBookingPoints) };
}

// Same rules and messages as the server's parseFirstTransaction; blank amounts count as 0.
export function validateFirstPayment(first: FirstPaymentDraft): string | null {
  if (!first.enabled || !first.amountEdited) return null;
  const cashText = first.amountCash.trim();
  const pointsText = first.amountPoints.trim();
  const amountCash = cashText ? Number(cashText) : 0;
  const amountPoints = pointsText ? Number(pointsText) : 0;
  if (!Number.isFinite(amountCash) || amountCash < 0) return 'Payment amount must be 0 or more';
  if (!Number.isInteger(amountPoints) || amountPoints < 0) return 'Payment points must be a whole number, 0 or more';
  if (amountCash === 0 && amountPoints === 0) return 'Enter a payment amount';
  return null;
}

// The `firstTransaction` to send, or undefined. Typed amounts are sent as given; otherwise the amounts are left out
// (the server records the due at booking) and nothing is sent when nothing is due at booking.
export function firstTransactionFor(first: FirstPaymentDraft, dues: DueAtBooking): FirstTransactionPayload | undefined {
  if (!first.enabled) return undefined;
  const base = { transactionDate: first.transactionDate || todayLocal(), paymentMethodId: first.paymentMethodId };
  if (first.amountEdited) {
    if (validateFirstPayment(first)) return undefined;
    const amountCash = first.amountCash.trim() ? round2(Number(first.amountCash)) : 0;
    const amountPoints = first.amountPoints.trim() ? Number(first.amountPoints) : 0;
    return { ...base, amountCash, amountPoints };
  }
  return (dues.dueAtBookingCash ?? 0) > 0 || (dues.dueAtBookingPoints ?? 0) > 0 ? base : undefined;
}
```

- [ ] **Step 5: Run; expect PASS**

Run: `npx vitest --run client/src/__tests__/priceEntry.test.ts client/src/__tests__/FirstPaymentFields.test.tsx`
Expected: all pass.

- [ ] **Step 6: Type-check**

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: ≤ 93.

- [ ] **Step 7: Commit**

```bash
git add client/src/utils/priceEntry.ts client/src/types/trip.ts client/src/__tests__/priceEntry.test.ts client/src/__tests__/FirstPaymentFields.test.tsx
git commit -m "feat(client): first payment amounts that follow the due at booking until edited

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 6: "Also record payment" amount fields on every booked create

**Files:**
- Modify: `client/src/components/FirstPaymentFields.tsx`, `client/src/components/AddLodgingDialog.tsx`, `client/src/components/BookingForm.tsx`, `client/src/utils/newBookingDraft.ts`, `client/src/components/NewBookingFields.tsx`, `client/src/utils/priceEntry.ts`
- Test: `client/src/__tests__/FirstPaymentFields.test.tsx` (rewrite), `AddLodgingDialog.test.tsx`, `BookingCard.test.tsx`, `RebookModal.test.tsx`, `MarkBookedModal.test.tsx`, `priceEntry.test.ts`

- [ ] **Step 1: Rewrite the component test**

Replace the whole content of `client/src/__tests__/FirstPaymentFields.test.tsx` with:

```tsx
/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { DueAtBooking, FirstPaymentDraft } from '../utils/priceEntry';

vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { FirstPaymentFields } from '../components/FirstPaymentFields';

const draft: FirstPaymentDraft = {
  enabled: true, transactionDate: '2027-01-05', paymentMethodId: null, amountCash: '', amountPoints: '', amountEdited: false,
};

function Harness({ dues, onValue }: { dues: DueAtBooking; onValue?: (v: FirstPaymentDraft) => void }) {
  const [value, setValue] = useState(draft);
  return <FirstPaymentFields value={value} dues={dues} onChange={next => { setValue(next); onValue?.(next); }} />;
}

const valueOf = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

describe('FirstPaymentFields', () => {
  afterEach(() => cleanup());

  it('shows the due at booking as the amount, plus date and method', () => {
    renderWithMantine(<Harness dues={{ dueAtBookingCash: 1250, dueAtBookingPoints: 9000 }} />);
    expect((screen.getByLabelText('Also record payment') as HTMLInputElement).checked).toBe(true);
    expect(valueOf('Amount (cash)')).toBe('1250');
    expect(valueOf('Amount (points)')).toBe('9000');
    expect(valueOf('Payment date')).toBe('2027-01-05');
    expect(screen.getByRole('textbox', { name: 'Payment method' })).toBeTruthy();
    expect(screen.queryByText(/Records a payment of/)).toBeNull();
  });

  it('keeps following the due at booking until an amount is typed', () => {
    const onValue = vi.fn();
    const { rerender } = renderWithMantine(<Harness dues={{ dueAtBookingCash: 100, dueAtBookingPoints: null }} onValue={onValue} />);
    expect(valueOf('Amount (cash)')).toBe('100');
    rerender(<MantineProvider env="test"><Harness dues={{ dueAtBookingCash: 746.58, dueAtBookingPoints: null }} onValue={onValue} /></MantineProvider>);
    expect(valueOf('Amount (cash)')).toBe('746.58');
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '500' } });
    expect(onValue).toHaveBeenLastCalledWith({ ...draft, amountCash: '500', amountPoints: '', amountEdited: true });
    rerender(<MantineProvider env="test"><Harness dues={{ dueAtBookingCash: 900, dueAtBookingPoints: null }} onValue={onValue} /></MantineProvider>);
    expect(valueOf('Amount (cash)')).toBe('500');
  });

  it('is shown when nothing is due at booking, with empty amounts and no error', () => {
    renderWithMantine(<Harness dues={{ dueAtBookingCash: null, dueAtBookingPoints: null }} />);
    expect(valueOf('Amount (cash)')).toBe('');
    expect(screen.queryByText('Enter a payment amount')).toBeNull();
  });

  it('shows problems with typed amounts inline', () => {
    renderWithMantine(<Harness dues={{ dueAtBookingCash: 100, dueAtBookingPoints: null }} />);
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '0' } });
    expect(screen.getByText('Enter a payment amount')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount (points)'), { target: { value: '1.5' } });
    expect(screen.getByText('Payment points must be a whole number, 0 or more')).toBeTruthy();
  });

  it('hides the fields when unchecked and reports changes', () => {
    const onChange = vi.fn();
    const dues = { dueAtBookingCash: 10, dueAtBookingPoints: null };
    const { rerender } = renderWithMantine(<FirstPaymentFields value={draft} onChange={onChange} dues={dues} />);
    fireEvent.change(screen.getByLabelText('Payment date'), { target: { value: '2027-01-06' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, transactionDate: '2027-01-06' });
    fireEvent.click(screen.getByLabelText('Also record payment'));
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, enabled: false });
    rerender(
      <MantineProvider env="test">
        <FirstPaymentFields value={{ ...draft, enabled: false }} onChange={onChange} dues={dues} />
      </MantineProvider>,
    );
    expect(screen.queryByLabelText('Payment date')).toBeNull();
    expect(screen.queryByLabelText('Amount (cash)')).toBeNull();
  });
});
```

- [ ] **Step 2: Write the failing flow tests**

`client/src/__tests__/AddLodgingDialog.test.tsx`: replace the two tests `'records the first payment by default when something is due at booking'` and `'skips the first payment when unchecked or when everything is paid at check-in'` (through the end of the file, keeping the final `});` of the `describe`) with:

```tsx
  it('offers "Also record payment" for a booked stay and follows the due at booking', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    expect((screen.getByLabelText('Also record payment') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '500' } });
    expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('500');
    fireEvent.change(screen.getByLabelText('Payment date'), { target: { value: '2027-01-05' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.firstTransaction).toEqual({ transactionDate: '2027-01-05', paymentMethodId: null });
  }, 30000);

  it('records a different amount than the due at booking', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '746.58' } });
    fireEvent.change(screen.getByLabelText('Due at check-in (cash)'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Payment date'), { target: { value: '2027-01-05' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.booking).toMatchObject({ dueAtBookingCash: 746.58, dueLaterCash: 100 });
    expect(payload.firstTransaction).toEqual({ transactionDate: '2027-01-05', paymentMethodId: null, amountCash: 500, amountPoints: 0 });
  }, 30000);

  it('blocks saving a typed zero payment', async () => {
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '0' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    expect((await screen.findAllByText('Enter a payment amount')).length).toBeGreaterThan(0);
    expect(tripApi.createElement).not.toHaveBeenCalled();
  }, 30000);

  it('skips the first payment when unchecked', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '500' } });
    fireEvent.click(screen.getByLabelText('Also record payment'));
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    expect((vi.mocked(tripApi.createElement).mock.calls[0][1] as any).firstTransaction).toBeUndefined();
  }, 30000);

  it('sends no payment for a pay-at-property stay unless an amount is typed', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Due at check-in (cash)'), { target: { value: '820.49' } });
    fireEvent.change(screen.getByLabelText('Check-in note'), { target: { value: 'PHP 52,275.00' } });
    expect((screen.getByLabelText('Also record payment') as HTMLInputElement).checked).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.booking).toMatchObject({ dueAtBookingCash: null, dueLaterCash: 820.49, dueLaterNotes: 'PHP 52,275.00' });
    expect(payload.firstTransaction).toBeUndefined();
  }, 30000);
```

`client/src/__tests__/BookingCard.test.tsx`: in 'records the first payment with a new flight booking', replace
```tsx
    expect(screen.getByText('Records a payment of $412.20')).toBeTruthy();
```
with
```tsx
    expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('412.2');
```
and add this test right after that test:
```tsx
  it('records an edited first payment amount with a new flight booking', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '206.10');
    await user.clear(screen.getByLabelText('Amount (cash)'));
    await user.type(screen.getByLabelText('Amount (cash)'), '400');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      firstTransaction: expect.objectContaining({ amountCash: 400, amountPoints: 0 }),
    })));
  }, 15000);
```

`client/src/__tests__/RebookModal.test.tsx`: add after 'rebooks a stay with blank confirmation and itinerary numbers and the copied price':
```tsx
  it('records a different first payment for the new stay booking', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal(stayBooking, [stay]);
    expect((await screen.findByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('500');
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '300' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalledWith('trip-1', 'b2', {
      cancel: expect.objectContaining({ cancelledAt: today }),
      booking: expect.objectContaining({
        dueAtBookingCash: 500,
        firstTransaction: { transactionDate: today, paymentMethodId: null, amountCash: 300, amountPoints: 0 },
      }),
    }));
  });
```

`client/src/__tests__/MarkBookedModal.test.tsx`: add after 'books a planned stay with the booking fields shown and no payment when unticked':
```tsx
  it('blocks a typed zero payment', async () => {
    renderModal({ ...base, id: 'b2', confirmationNumber: null, elementIds: ['h1'], travelerIds: [], dueAtBookingCash: 500 }, [stay]);
    fireEvent.change(await screen.findByLabelText('Amount (cash)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    expect((await screen.findAllByText('Enter a payment amount')).length).toBeGreaterThan(0);
    expect(tripApi.markBooked).not.toHaveBeenCalled();
  });
```

- [ ] **Step 3: Run; expect FAIL**

Run: `npx vitest --run client/src/__tests__/FirstPaymentFields.test.tsx client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/BookingCard.test.tsx client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx`
Expected: FAIL.
- `Amount (cash)` is not found.
- "Also record payment" is missing before a due is entered.

- [ ] **Step 4: `FirstPaymentFields`**

Replace the whole content of `client/src/components/FirstPaymentFields.tsx` with:

```tsx
import { useId } from 'react';
import { Checkbox, Group, Paper, Stack, Text, TextInput } from '@mantine/core';
import { DueAtBooking, FirstPaymentDraft, firstPaymentAmounts, validateFirstPayment } from '../utils/priceEntry';
import { PaymentMethodSelect } from './PaymentMethodSelect';

interface FirstPaymentFieldsProps {
  value: FirstPaymentDraft;
  onChange: (value: FirstPaymentDraft) => void;
  /** The new booking's due at booking; the amounts follow it until the user types one. */
  dues: DueAtBooking;
}

// "Also record payment", shown while creating any booked booking.
export function FirstPaymentFields({ value, onChange, dues }: FirstPaymentFieldsProps) {
  const uid = useId();
  const shown = firstPaymentAmounts(value, dues);
  const problem = validateFirstPayment(value);
  // Typing in either amount stops both from following the due at booking.
  const setAmount = (key: 'amountCash' | 'amountPoints', typed: string) => {
    const next: FirstPaymentDraft = { ...value, amountCash: shown.cash, amountPoints: shown.points, amountEdited: true };
    next[key] = typed;
    onChange(next);
  };
  return (
    <Paper withBorder p="xs">
      <Stack gap="xs">
        <Checkbox id={`${uid}-enabled`} label="Also record payment" checked={value.enabled}
          onChange={e => onChange({ ...value, enabled: e.currentTarget.checked })} />
        {value.enabled && (
          <>
            <Group grow gap="xs" align="flex-start">
              <TextInput id={`${uid}-cash`} label="Amount (cash)" type="number" step="0.01" value={shown.cash}
                onChange={e => setAmount('amountCash', e.currentTarget.value)} />
              <TextInput id={`${uid}-points`} label="Amount (points)" type="number" step="1" value={shown.points}
                onChange={e => setAmount('amountPoints', e.currentTarget.value)} />
            </Group>
            <Group grow gap="xs" align="flex-start">
              <TextInput id={`${uid}-date`} label="Payment date" type="date" value={value.transactionDate}
                onChange={e => onChange({ ...value, transactionDate: e.currentTarget.value })} />
              <PaymentMethodSelect value={value.paymentMethodId} onChange={id => onChange({ ...value, paymentMethodId: id })} />
            </Group>
            {problem && <Text size="xs" c="red">{problem}</Text>}
          </>
        )}
      </Stack>
    </Paper>
  );
}
```

- [ ] **Step 5: `AddLodgingDialog`**

In `client/src/components/AddLodgingDialog.tsx`:

a) Replace
```tsx
import { dueAtBookingLabel, emptyFirstPayment, firstTransactionPayload, hasDueAtBooking } from '../utils/priceEntry';
```
with
```tsx
import { emptyFirstPayment, firstTransactionFor, toDues, validateFirstPayment } from '../utils/priceEntry';
```

b) Replace
```tsx
    const problem = validateStayDraft(draft, status);
```
with
```tsx
    const problem = validateStayDraft(draft, status) ?? (planned ? null : validateFirstPayment(firstPayment));
```

c) Replace
```tsx
      const firstTransaction = planned ? null : firstTransactionPayload(firstPayment, draft.price);
```
with
```tsx
      const firstTransaction = planned ? undefined : firstTransactionFor(firstPayment, toDues(draft.price));
```

d) Replace
```tsx
        {!planned && hasDueAtBooking(draft.price) && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} amountLabel={dueAtBookingLabel(draft.price)} />
          </Stack>
        )}
```
with
```tsx
        {!planned && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={toDues(draft.price)} />
          </Stack>
        )}
```

- [ ] **Step 6: `BookingForm` (flights)**

In `client/src/components/BookingForm.tsx`:

a) Replace
```tsx
import { emptyFirstPayment, firstTransactionForDues } from '../utils/priceEntry';
```
with
```tsx
import { emptyFirstPayment, firstTransactionFor, validateFirstPayment } from '../utils/priceEntry';
```

b) Replace
```tsx
  const dueLabel = formatPrice(dues.dueAtBookingCash, dues.dueAtBookingPoints);
```
with nothing (delete the line), and replace
```tsx
  const offerPayment = !booking && !planned && Boolean(dueLabel);
```
with
```tsx
  const offerPayment = !booking && !planned;
```

c) Replace
```tsx
    const priceProblem = validateGrid(priced);
    if (priceProblem) {
      setError(priceProblem);
      return;
    }
```
with
```tsx
    const priceProblem = validateGrid(priced) ?? (offerPayment ? validateFirstPayment(firstPayment) : null);
    if (priceProblem) {
      setError(priceProblem);
      return;
    }
```

d) Replace
```tsx
        const firstTransaction = offerPayment ? firstTransactionForDues(firstPayment, dues) : undefined;
```
with
```tsx
        const firstTransaction = offerPayment ? firstTransactionFor(firstPayment, dues) : undefined;
```

e) Replace
```tsx
          <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} amountLabel={dueLabel} />
```
with
```tsx
          <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={dues} />
```

`formatPrice` stays imported; it is still used for `storedTotalLabel`.

- [ ] **Step 7: `newBookingDraft` (Rebook and Mark as booked)**

In `client/src/utils/newBookingDraft.ts`:

a) Replace
```ts
import { FirstPaymentDraft, dueAtBookingLabel, emptyFirstPayment, firstTransactionForDues, firstTransactionPayload, hasDueAtBooking } from './priceEntry';
```
with
```ts
import { DueAtBooking, FirstPaymentDraft, emptyFirstPayment, firstTransactionFor, toDues, validateFirstPayment } from './priceEntry';
```

b) Replace
```ts
// What "Also record payment" would record; '' when nothing is due at booking.
export function newBookingDueLabel(d: NewBookingDraft): string {
  if (d.kind === 'stay') return hasDueAtBooking(d.stay.price) ? dueAtBookingLabel(d.stay.price) : '';
  const dues = gridDues(d.grid, d.travelerIds);
  return formatPrice(dues.dueAtBookingCash, dues.dueAtBookingPoints);
}
```
with
```ts
// The new booking's due at booking, which "Also record payment" follows.
export function newBookingDues(d: NewBookingDraft): DueAtBooking {
  if (d.kind === 'stay') {
    const { dueAtBookingCash, dueAtBookingPoints } = toDues(d.stay.price);
    return { dueAtBookingCash, dueAtBookingPoints };
  }
  return gridDues(d.grid, d.travelerIds);
}
```

c) Replace
```ts
  if (d.kind === 'stay') return validateStayDraft(d.stay);
  const problem = validateGrid(d.grid);
```
with
```ts
  if (d.kind === 'stay') return validateStayDraft(d.stay) ?? validateFirstPayment(d.first);
  const problem = validateGrid(d.grid) ?? validateFirstPayment(d.first);
```

d) Replace the whole `newBookingPayload` function with:
```ts
export function newBookingPayload(d: NewBookingDraft): LifecycleBookingPayload {
  const firstTransaction = firstTransactionFor(d.first, newBookingDues(d));
  if (d.kind === 'stay') {
    return { ...stayPayload(d.stay).booking, ...(firstTransaction ? { firstTransaction } : {}) };
  }
  return {
    confirmationNumber: d.confirmationNumber.trim() || null,
    loyaltyProgram: d.loyaltyProgram.trim() || null,
    journeyPrices: gridPayload(d.grid),
    ...(firstTransaction ? { firstTransaction } : {}),
  };
}
```

`formatPrice` stays imported; `legacyTotalLabel` uses it.

- [ ] **Step 8: `NewBookingFields`**

In `client/src/components/NewBookingFields.tsx`:

a) Replace
```tsx
import { NewBookingDraft, newBookingDueLabel } from '../utils/newBookingDraft';
```
with
```tsx
import { NewBookingDraft, newBookingDues } from '../utils/newBookingDraft';
```

b) Replace
```tsx
  const dueLabel = newBookingDueLabel(value);
  const payment = dueLabel
    ? <FirstPaymentFields value={value.first} onChange={first => onChange({ ...value, first })} amountLabel={dueLabel} />
    : null;
```
with
```tsx
  const payment = (
    <FirstPaymentFields value={value.first} onChange={first => onChange({ ...value, first })} dues={newBookingDues(value)} />
  );
```

c) Replace
```tsx
        {payment && <Box mt="sm">{payment}</Box>}
```
with
```tsx
        <Box mt="sm">{payment}</Box>
```

- [ ] **Step 9: Remove the old helpers**

Replace the whole content of `client/src/utils/priceEntry.ts` with the final version below. It is the Task 3 and Task 5 code, without `hasDueAtBooking`, `dueAtBookingLabel`, `firstTransactionPayload` and `firstTransactionForDues`.

```ts
import { BookingMoneyFields, FirstTransactionPayload } from '../types/trip';
import { dueTotals } from './dues';
import { formatPrice } from './flightRows';
import { formatMoney } from './money';

// "What you'll pay", typed the way the site or hotel states it. The total is due at booking + due at check-in.
export interface PriceEntryValue {
  atBookingCash: string;
  atBookingPoints: string;
  atCheckInCash: string;
  checkInNotes: string;
}

export interface Dues {
  dueAtBookingCash: number | null;
  dueAtBookingPoints: number | null;
  dueLaterCash: number | null;
  dueLaterNotes: string | null;
}

export function emptyPriceEntry(): PriceEntryValue {
  return { atBookingCash: '', atBookingPoints: '', atCheckInCash: '', checkInNotes: '' };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const str = (n: number | null | undefined) => (n == null ? '' : String(n));

function parse(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const cash = (v: string) => {
  const n = parse(v);
  return n == null ? null : round2(n);
};

// Blank → null; no amount is derived from another.
export function toDues(v: PriceEntryValue): Dues {
  return {
    dueAtBookingCash: cash(v.atBookingCash),
    dueAtBookingPoints: parse(v.atBookingPoints),
    dueLaterCash: cash(v.atCheckInCash),
    dueLaterNotes: v.checkInNotes.trim() || null,
  };
}

export function fromDues(b: BookingMoneyFields): PriceEntryValue {
  return {
    atBookingCash: str(b.dueAtBookingCash),
    atBookingPoints: str(b.dueAtBookingPoints),
    atCheckInCash: str(b.dueLaterCash),
    checkInNotes: b.dueLaterNotes ?? '',
  };
}

export function validatePriceEntry(v: PriceEntryValue): string | null {
  for (const s of [v.atBookingCash, v.atCheckInCash]) {
    if (s.trim()) {
      const n = Number(s);
      if (!Number.isFinite(n) || n < 0) return 'Amounts must be 0 or more';
    }
  }
  if (v.atBookingPoints.trim()) {
    const n = Number(v.atBookingPoints);
    if (!Number.isInteger(n) || n < 0) return 'Points must be a whole number, 0 or more';
  }
  return null;
}

type DueLineFields = Pick<BookingMoneyFields, 'dueAtBookingCash' | 'dueAtBookingPoints' | 'dueLaterCash' | 'dueLaterNotes'>;

// "Total … · At booking … · At check-in … (note)"; empty when no due field is set.
export function duesLine(d: DueLineFields, { withTotal = false }: { withTotal?: boolean } = {}): string {
  const totals = dueTotals(d);
  if (!totals) return '';
  const atBooking = formatPrice(d.dueAtBookingCash, d.dueAtBookingPoints);
  return [
    withTotal ? `Total ${formatPrice(totals.cash, totals.points) || formatMoney(0)}` : '',
    atBooking ? `At booking ${atBooking}` : '',
    d.dueLaterCash ? `At check-in ${formatMoney(d.dueLaterCash)}${d.dueLaterNotes ? ` (${d.dueLaterNotes})` : ''}` : '',
  ].filter(Boolean).join(' · ');
}

export function todayLocal(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// "Also record payment" state used while creating a booked booking.
export interface FirstPaymentDraft {
  enabled: boolean;
  transactionDate: string;
  paymentMethodId: string | null;
  amountCash: string;
  amountPoints: string;
  /** False → the amounts follow the due at booking. */
  amountEdited: boolean;
}

// The part of a booking's dues that "Also record payment" follows.
export interface DueAtBooking {
  dueAtBookingCash: number | null;
  dueAtBookingPoints: number | null;
}

export function emptyFirstPayment(now: Date = new Date()): FirstPaymentDraft {
  return { enabled: true, transactionDate: todayLocal(now), paymentMethodId: null, amountCash: '', amountPoints: '', amountEdited: false };
}

const shownDue = (n: number | null) => (n != null && n > 0 ? String(n) : '');

// What the amount fields show: the typed amounts, or the due at booking while not edited.
export function firstPaymentAmounts(first: FirstPaymentDraft, dues: DueAtBooking): { cash: string; points: string } {
  if (first.amountEdited) return { cash: first.amountCash, points: first.amountPoints };
  return { cash: shownDue(dues.dueAtBookingCash), points: shownDue(dues.dueAtBookingPoints) };
}

// Same rules and messages as the server's parseFirstTransaction; blank amounts count as 0.
export function validateFirstPayment(first: FirstPaymentDraft): string | null {
  if (!first.enabled || !first.amountEdited) return null;
  const cashText = first.amountCash.trim();
  const pointsText = first.amountPoints.trim();
  const amountCash = cashText ? Number(cashText) : 0;
  const amountPoints = pointsText ? Number(pointsText) : 0;
  if (!Number.isFinite(amountCash) || amountCash < 0) return 'Payment amount must be 0 or more';
  if (!Number.isInteger(amountPoints) || amountPoints < 0) return 'Payment points must be a whole number, 0 or more';
  if (amountCash === 0 && amountPoints === 0) return 'Enter a payment amount';
  return null;
}

// The `firstTransaction` to send, or undefined. Typed amounts are sent as given; otherwise the amounts are left out
// (the server records the due at booking) and nothing is sent when nothing is due at booking.
export function firstTransactionFor(first: FirstPaymentDraft, dues: DueAtBooking): FirstTransactionPayload | undefined {
  if (!first.enabled) return undefined;
  const base = { transactionDate: first.transactionDate || todayLocal(), paymentMethodId: first.paymentMethodId };
  if (first.amountEdited) {
    if (validateFirstPayment(first)) return undefined;
    const amountCash = first.amountCash.trim() ? round2(Number(first.amountCash)) : 0;
    const amountPoints = first.amountPoints.trim() ? Number(first.amountPoints) : 0;
    return { ...base, amountCash, amountPoints };
  }
  return (dues.dueAtBookingCash ?? 0) > 0 || (dues.dueAtBookingPoints ?? 0) > 0 ? base : undefined;
}
```

In `client/src/__tests__/priceEntry.test.ts`:
- Remove `hasDueAtBooking, dueAtBookingLabel,` from the import, so its first line reads `  emptyPriceEntry, toDues, fromDues, validatePriceEntry, duesLine,`.
- Delete the whole test `it('hasDueAtBooking / dueAtBookingLabel', …)` inside `describe('summaries')`.

Check that nothing else uses the removed names:
`grep -rn "hasDueAtBooking\|dueAtBookingLabel\|firstTransactionPayload\|firstTransactionForDues\|newBookingDueLabel\|amountLabel" client/src --include=*.ts --include=*.tsx`
Expected: no output.

- [ ] **Step 10: Run; expect PASS**

Run: `npx vitest --run client/src/__tests__/priceEntry.test.ts client/src/__tests__/FirstPaymentFields.test.tsx client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/BookingCard.test.tsx client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx client/src/__tests__/LodgingDetailsTab.test.tsx`
Expected: all pass. Two existing tests keep passing unchanged:
- The existing flight Rebook test still sends `firstTransaction: { transactionDate: today, paymentMethodId: null }`, because the amounts were not edited.
- 'allows booking a flight without a price' still sends no `firstTransaction`, because nothing is due.

- [ ] **Step 11: Type-check**

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: ≤ 93.

Run `npx tsc -p client/tsconfig.json --noEmit | grep -E "FirstPayment|priceEntry|newBookingDraft|NewBookingFields|BookingForm|AddLodgingDialog"`.
Expected: no output. None of these files had errors in the 93-error baseline.

- [ ] **Step 12: Commit**

```bash
git add client/src/components/FirstPaymentFields.tsx client/src/components/AddLodgingDialog.tsx client/src/components/BookingForm.tsx \
  client/src/utils/newBookingDraft.ts client/src/components/NewBookingFields.tsx client/src/utils/priceEntry.ts \
  client/src/__tests__/FirstPaymentFields.test.tsx client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/BookingCard.test.tsx \
  client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx client/src/__tests__/priceEntry.test.ts
git commit -m "feat(client): record a first payment of any amount on every booked create

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 7: Lodging row price labels and Paid on the second line

**Files:**
- Modify: `client/src/utils/lodging.ts`, `client/src/utils/lodgingRows.ts`, `client/src/components/LodgingSection.tsx`, `client/src/components/LodgingSection.module.css`
- Test: `client/src/__tests__/lodging.test.ts`, `client/src/__tests__/lodgingRows.test.ts`, `client/src/__tests__/LodgingSection.test.tsx`

Spec §4.4. Quote amounts are written the way sites advertise them: whole dollars without cents (`$747`, `$111/nt`), and cents only when there are any. Due amounts always show cents.

- [ ] **Step 1: Write the failing tests**

`client/src/__tests__/lodging.test.ts`:

a) In the import from `'../utils/lodging'`, replace `  nightlyPrice, paymentSummary, roomTitle, amenitiesLabel,` with `  nightlyPrice, paymentSummary, roomTitle, amenitiesLabel, formatQuoteMoney, formatQuotePrice,`.

b) Add at the end of the file:
```ts
describe('quote formatting', () => {
  it('drops the cents of whole-dollar quotes', () => {
    expect(formatQuoteMoney(747)).toBe('$747');
    expect(formatQuoteMoney(1612)).toBe('$1,612');
    expect(formatQuoteMoney(124.5)).toBe('$124.50');
  });

  it('formats points and cash like formatPrice', () => {
    expect(formatQuotePrice(747, null)).toBe('$747');
    expect(formatQuotePrice(79.96, 40000)).toBe('40,000 pts + $79.96');
    expect(formatQuotePrice(null, null)).toBe('');
  });
});
```

`client/src/__tests__/lodgingRows.test.ts`:

a) Replace the import line
```ts
import { buildLodgingRows, lodgingTotals, stayBooking } from '../utils/lodgingRows';
```
with
```ts
import { buildLodgingRows, lodgingTotals, stayBooking, stayPriceLabel } from '../utils/lodgingRows';
```

b) In 'builds price with nightly rate, confirm label, room count and remaining', replace
```ts
      priceLabel: '$1,612.00 ($403.00/nt)', confirmation: '7231004 / H-88213', roomCount: 1,
```
with
```ts
      priceLabel: '$1,612.40 total · $1,430.00 at booking · $182.40 at check-in ($403.10/nt)', paid: 'Paid $1,430.00',
      confirmation: '7231004 / H-88213', roomCount: 1,
```

c) Replace the whole test `'falls back to total ÷ nights, then paid, then a dash'` with:
```ts
  it('falls back to the quote, then paid, then a dash', () => {
    expect(buildLodgingRows([stay('h1')], [booking('h1', { advertisedPriceCash: 1612 })], [], now)[0].priceLabel).toBe('Quote $1,612 ($403/nt)');
    expect(buildLodgingRows([stay('h1')], [booking('h1', { actualTotalCash: 50 })], [], now)[0]).toMatchObject({ priceLabel: 'Paid $50.00', paid: null });
    expect(buildLodgingRows([stay('h1')], [], [], now)[0]).toMatchObject({ priceLabel: '—', confirmation: '—', remaining: null, deadline: null, paid: null });
  });

  it('shows what was paid on every row that has payments, any status', () => {
    const rows = buildLodgingRows(
      [stay('h1'), stay('h2'), stay('h3')],
      [
        booking('h1', { dueAtBookingCash: 746.58, dueLaterCash: 100, actualTotalCash: 500 }),
        booking('h2', { status: 'cancelled', dueAtBookingCash: 300, actualTotalCash: 20 }),
        booking('h3', { dueAtBookingCash: 300 }),
      ],
      [], now,
    );
    const byId = Object.fromEntries(rows.map(r => [r.id, r]));
    expect(byId.h1).toMatchObject({ paid: 'Paid $500.00', remaining: 'Remaining $346.58 (incl. $246.58 due at booking)' });
    expect(byId.h2.paid).toBe('Paid $20.00');
    expect(byId.h3.paid).toBeNull();
  });
```

d) Add before `describe('lodgingTotals', () => {`:
```ts
describe('stayPriceLabel', () => {
  const b = (over: Partial<Booking>) => booking('h1', over);

  it('labels the dues: total, the split, and per night for a cash-only total', () => {
    expect(stayPriceLabel(b({ dueAtBookingCash: 746.58, dueLaterCash: 100 }), 6))
      .toBe('$846.58 total · $746.58 at booking · $100.00 at check-in ($141.10/nt)');
    expect(stayPriceLabel(b({ dueAtBookingCash: 746.58 }), 6)).toBe('$746.58 total ($124.43/nt)');
    expect(stayPriceLabel(b({ dueLaterCash: 820.49, dueLaterNotes: 'PHP 52,275.00' }), 6)).toBe('$820.49 total · at check-in ($136.75/nt)');
    expect(stayPriceLabel(b({ dueAtBookingCash: 79.96, dueAtBookingPoints: 40000 }), 6)).toBe('40,000 pts + $79.96 total');
    expect(stayPriceLabel(b({ dueAtBookingCash: 746.58 }), null)).toBe('$746.58 total');
  });

  it('labels the quote when no due is set (or every due is 0)', () => {
    expect(stayPriceLabel(b({ advertisedPriceCash: 747, advertisedRateCash: 111 }), 6)).toBe('Quote $747 ($111/nt)');
    expect(stayPriceLabel(b({ advertisedPriceCash: 747 }), 6)).toBe('Quote $747 ($124.50/nt)');
    expect(stayPriceLabel(b({ advertisedRateCash: 111 }), 6)).toBe('Quote $111/nt');
    expect(stayPriceLabel(b({ advertisedPricePoints: 40000 }), 6)).toBe('Quote 40,000 pts');
    expect(stayPriceLabel(b({ advertisedPriceCash: 747, advertisedRateCash: 111, dueAtBookingCash: 0 }), 6)).toBe('Quote $747 ($111/nt)');
  });

  it('falls back to what was paid, then a dash', () => {
    expect(stayPriceLabel(b({ actualTotalCash: 50 }), 6)).toBe('Paid $50.00');
    expect(stayPriceLabel(b({}), 6)).toBe('—');
    expect(stayPriceLabel(null, 6)).toBe('—');
  });
});

```

`client/src/__tests__/LodgingSection.test.tsx`:

a) In the `rows` fixture, replace
```tsx
    destination: { name: 'Cabo', color: '#ff8800' }, deadline: { label: 'Free cancel until Feb 27', state: 'soon' }, remaining: 'Remaining $182.40 at check-in' },
```
with
```tsx
    destination: { name: 'Cabo', color: '#ff8800' }, deadline: { label: 'Free cancel until Feb 27', state: 'soon' }, paid: 'Paid $1,430.00', remaining: 'Remaining $182.40 at check-in' },
```
and replace
```tsx
    priceLabel: '—', confirmation: '—', roomCount: 0, status: 'booked', destination: null, deadline: { label: 'Cancel by Feb 1', state: 'passed' }, remaining: null },
```
with
```tsx
    priceLabel: '—', confirmation: '—', roomCount: 0, status: 'booked', destination: null, deadline: { label: 'Cancel by Feb 1', state: 'passed' }, paid: null, remaining: null },
```

b) Add after the test `'shows the sub-line when only a remaining amount is present'`:
```tsx
  it('shows what was paid before the remaining amount', () => {
    renderWithMantine(<LodgingSection rows={rows} totalLabel="" onOpen={() => {}} />);
    const row = screen.getByRole('button', { name: 'Open Hyatt Ziva' });
    const paid = within(row).getByText('Paid $1,430.00');
    const remaining = within(row).getByText('Remaining $182.40 at check-in');
    expect(paid.compareDocumentPosition(remaining) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Open Airport Inn' })).queryByText(/^Paid/)).toBeNull();
  });

  it('shows the sub-line when only a paid amount is present', () => {
    const only: LodgingRow[] = [{ ...rows[1], deadline: null, paid: 'Paid $20.00' }];
    renderWithMantine(<LodgingSection rows={only} totalLabel="" onOpen={() => {}} />);
    expect(screen.getByText('Paid $20.00')).toBeTruthy();
  });
```

- [ ] **Step 2: Run; expect FAIL**

Run: `npx vitest --run client/src/__tests__/lodging.test.ts client/src/__tests__/lodgingRows.test.ts client/src/__tests__/LodgingSection.test.tsx`
Expected: FAIL.
- `formatQuoteMoney` and `stayPriceLabel` are not functions.
- The row labels are still the old ones.
- `Paid $1,430.00` is not rendered.

- [ ] **Step 3: Quote formatting**

In `client/src/utils/lodging.ts`, insert right after the `nightlyPrice` function:
```ts
// Quotes are shown the way sites advertise them: whole dollars without cents.
export function formatQuoteMoney(amount: number): string {
  return Number.isInteger(amount) ? `$${amount.toLocaleString('en-US')}` : formatMoney(amount);
}

// formatPrice for quote amounts: "40,000 pts + $79.96", "$747"; '' when neither is set.
export function formatQuotePrice(cash?: number | null, points?: number | null): string {
  const parts: string[] = [];
  if (points) parts.push(`${points.toLocaleString('en-US')} pts`);
  if (cash) parts.push(formatQuoteMoney(cash));
  return parts.join(' + ');
}
```

- [ ] **Step 4: Row label and Paid**

In `client/src/utils/lodgingRows.ts`:

a) Replace the import block (lines 1–6):
```ts
import { Booking, TripDestination, TripElement } from '../types/trip';
import { formatPrice } from './flightRows';
import { formatMoney } from './money';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { nightsBetween } from './tripDates';
import { DeadlineState, cancelDeadlineState, cancelLabel, nightlyPrice, paymentSummary } from './lodging';
```
with
```ts
import { Booking, TripDestination, TripElement } from '../types/trip';
import { formatPrice } from './flightRows';
import { formatMoney } from './money';
import { dueTotals } from './dues';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { nightsBetween } from './tripDates';
import {
  DeadlineState, cancelDeadlineState, cancelLabel, formatQuoteMoney, formatQuotePrice, nightlyPrice, paymentSummary,
} from './lodging';
```

b) In `interface LodgingRow`, replace
```ts
  deadline: { label: string; state: Exclude<DeadlineState, 'none'> } | null;
  remaining: string | null;
```
with
```ts
  deadline: { label: string; state: Exclude<DeadlineState, 'none'> } | null;
  /** "Paid $500.00" when the booking has net payments (any status); null when none or when the price label already says it. */
  paid: string | null;
  remaining: string | null;
```

c) Insert after the `shortDate` function:
```ts
const round2 = (n: number) => Math.round(n * 100) / 100;

// The row's price: the dues when any is above 0, else the quote, else what was paid.
export function stayPriceLabel(b: Booking | null, nights: number | null): string {
  if (!b) return '—';
  const totals = dueTotals(b);
  if (totals && (totals.cash > 0 || totals.points > 0)) {
    let label = `${formatPrice(totals.cash, totals.points)} total`;
    const atBooking = formatPrice(b.dueAtBookingCash, b.dueAtBookingPoints);
    const atCheckIn = b.dueLaterCash ? formatMoney(b.dueLaterCash) : '';
    if (atBooking && atCheckIn) label += ` · ${atBooking} at booking · ${atCheckIn} at check-in`;
    else if (atCheckIn) label += ' · at check-in';
    if (totals.points === 0 && nights && nights > 0) label += ` (${formatMoney(round2(totals.cash / nights))}/nt)`;
    return label;
  }
  const quote = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const nightly = nightlyPrice(b, nights);
  if (quote) return `Quote ${quote}${nightly ? ` (${formatQuoteMoney(nightly)}/nt)` : ''}`;
  if (nightly) return `Quote ${formatQuoteMoney(nightly)}/nt`;
  if (b.actualTotalCash || b.actualTotalPoints) return `Paid ${formatPrice(b.actualTotalCash, b.actualTotalPoints)}`;
  return '—';
}
```

d) In `buildLodgingRows`, replace
```ts
      let priceLabel = '—';
      if (b && (b.advertisedPriceCash || b.advertisedPricePoints)) {
        priceLabel = formatPrice(b.advertisedPriceCash, b.advertisedPricePoints);
        const nightly = nightlyPrice(b, nights);
        if (nightly) priceLabel += ` (${formatMoney(nightly)}/nt)`;
      } else if (b && (b.actualTotalCash || b.actualTotalPoints)) {
        priceLabel = `Paid ${formatPrice(b.actualTotalCash, b.actualTotalPoints)}`;
      }
```
with
```ts
      const priceLabel = stayPriceLabel(b, nights);
      const paidCash = Math.max(0, b?.actualTotalCash ?? 0);
      const paidPoints = Math.max(0, b?.actualTotalPoints ?? 0);
      const paidText = paidCash > 0 || paidPoints > 0 ? `Paid ${formatPrice(paidCash, paidPoints)}` : null;
```

e) In the returned object, replace
```ts
        deadline: state !== 'none' ? { label: cancelLabel(b), state } : null,
```
with
```ts
        deadline: state !== 'none' ? { label: cancelLabel(b), state } : null,
        paid: paidText && paidText !== priceLabel ? paidText : null,
```

- [ ] **Step 5: Render Paid on the second line**

In `client/src/components/LodgingSection.tsx`, replace
```tsx
      {(row.destination || row.deadline || row.remaining) && (
```
with
```tsx
      {(row.destination || row.deadline || row.paid || row.remaining) && (
```
and replace
```tsx
          {row.remaining && <span className={classes.remaining}>{row.remaining}</span>}
```
with
```tsx
          {row.paid && <span className={classes.paid}>{row.paid}</span>}
          {row.remaining && <span className={classes.remaining}>{row.remaining}</span>}
```

In `client/src/components/LodgingSection.module.css`, insert before `.remaining {`:
```css
.paid {
  font-weight: 600;
}

```

- [ ] **Step 6: Run; expect PASS**

Run: `npx vitest --run client/src/__tests__/lodging.test.ts client/src/__tests__/lodgingRows.test.ts client/src/__tests__/LodgingSection.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: all pass.

- [ ] **Step 7: Type-check**

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: ≤ 93. Every `LodgingRow` literal is in `LodgingSection.test.tsx`, and Step 1 updated it; `grep -rn "LodgingRow\[\]" client/src` lists no other file.

- [ ] **Step 8: Commit**

```bash
git add client/src/utils/lodging.ts client/src/utils/lodgingRows.ts client/src/components/LodgingSection.tsx client/src/components/LodgingSection.module.css \
  client/src/__tests__/lodging.test.ts client/src/__tests__/lodgingRows.test.ts client/src/__tests__/LodgingSection.test.tsx
git commit -m "feat(client): lodging rows label the dues or the quote and show what was paid

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 8: Paid totals in the Flights and Lodging headers

**Files:**
- Modify: `client/src/utils/dues.ts`, `client/src/utils/flightRows.ts`, `client/src/utils/lodgingRows.ts`, `client/src/components/FlightsSection.tsx`, `client/src/components/LodgingSection.tsx`, `client/src/pages/TripDetailPage.tsx`
- Test: `client/src/__tests__/flightRows.test.ts`, `client/src/__tests__/lodgingRows.test.ts`, `client/src/__tests__/FlightsSection.test.tsx`, `client/src/__tests__/LodgingSection.test.tsx`, `client/src/__tests__/TripDetailPage.test.tsx`

Spec §4.5. Paid is the sum of net `actualTotalCash` / `actualTotalPoints` over every booking linked to at least one of the section's elements:
- any status counts, including cancelled bookings until their refund is recorded;
- each booking counts once.

"The section's elements" are the trip's elements of that type, as `flightTotals` already uses. The Total part keeps its current rules (booked only).

- [ ] **Step 1: Write the failing tests**

`client/src/__tests__/flightRows.test.ts`:

a) In 'sums booked bookings once each, from their dues', replace
```ts
    expect(flightTotals([a, b], [shared, other, unrelated])).toEqual({ cash: 131.2, points: 14000, label: '14,000 pts + $131.20' });
```
with
```ts
    expect(flightTotals([a, b], [shared, other, unrelated])).toEqual({
      cash: 131.2, points: 14000, label: '14,000 pts + $131.20', paidCash: 0, paidPoints: 0, paidLabel: '',
    });
```

b) Add after 'returns an empty label when nothing is priced':
```ts
  it('sums what was paid over every linked booking, any status, each once', () => {
    const shared = booking('b1', ['el-1', 'el-2'], { dueAtBookingCash: 11.2, dueAtBookingPoints: 14000, actualTotalCash: 11.2, actualTotalPoints: 14000 });
    const cancelled = booking('b2', ['el-2'], { status: 'cancelled', dueAtBookingCash: 480, actualTotalCash: 20 });
    const planned = booking('b3', ['el-1'], { status: 'planned', dueAtBookingCash: 500 });
    const hotel = booking('b4', ['hotel-1'], { actualTotalCash: 999 });
    expect(flightTotals([a, b], [shared, cancelled, planned, hotel])).toMatchObject({
      cash: 11.2, points: 14000, paidCash: 31.2, paidPoints: 14000, paidLabel: '14,000 pts + $31.20',
    });
    expect(flightTotals([a], []).paidLabel).toBe('');
  });
```

`client/src/__tests__/lodgingRows.test.ts`:

a) Replace
```ts
    expect(lodgingTotals(els, bs)).toEqual({ cash: 470, points: 1000, label: '1,000 pts + $470.00' });
```
with
```ts
    expect(lodgingTotals(els, bs)).toEqual({
      cash: 470, points: 1000, label: '1,000 pts + $470.00', paidCash: 50, paidPoints: 0, paidLabel: '$50.00',
    });
```

b) Replace
```ts
    expect(lodgingTotals(els, bs)).toEqual({ cash: 100, points: 0, label: '$100.00' });
```
with
```ts
    expect(lodgingTotals(els, bs)).toEqual({
      cash: 100, points: 0, label: '$100.00', paidCash: 20, paidPoints: 0, paidLabel: '$20.00',
    });
```

c) Add inside `describe('lodgingTotals')`, after 'counts booked stays only':
```ts
  it('sums what was paid over every stay booking, cancelled ones included, each once', () => {
    const flight: TripElement = { id: 'f1', tripId: 't1', elementType: 'flight', name: 'Out', sortPosition: 0, createdAt: '', updatedAt: '' };
    const els = [stay('h1'), stay('h2'), flight];
    const bs = [
      booking('h1', { id: 'b-old', status: 'cancelled', dueAtBookingCash: 800, actualTotalCash: 30 }),
      booking('h1', { replacesBookingId: 'b-old', dueAtBookingCash: 746.58, dueLaterCash: 100, actualTotalCash: 500 }),
      booking('h2', { status: 'planned', advertisedPriceCash: 747 }),
      booking('f1', { actualTotalCash: 999 }),
    ];
    expect(lodgingTotals(els, bs)).toMatchObject({ cash: 846.58, paidCash: 530, paidPoints: 0, paidLabel: '$530.00' });
  });
```

`client/src/__tests__/FlightsSection.test.tsx`: add after 'shows a muted note for flights without legs':
```tsx
  it('shows what was paid next to the total, or alone', () => {
    renderWithMantine(<FlightsSection rows={rows} totalLabel="$1,846.58" paidLabel="$1,246.58" onOpen={() => {}} />);
    expect(screen.getByText('Total $1,846.58 · Paid $1,246.58')).toBeTruthy();
    cleanup();
    renderWithMantine(<FlightsSection rows={rows} totalLabel="" paidLabel="$20.00" onOpen={() => {}} />);
    expect(screen.getByText('Paid $20.00')).toBeTruthy();
    expect(screen.queryByText(/^Total/)).toBeNull();
  });
```

`client/src/__tests__/LodgingSection.test.tsx`: add after 'opens on click and Enter':
```tsx
  it('shows what was paid next to the total, or alone', () => {
    renderWithMantine(<LodgingSection rows={rows} totalLabel="$1,846.58" paidLabel="$1,246.58" onOpen={() => {}} />);
    expect(within(screen.getByRole('region', { name: 'Lodging' })).getByText('Total $1,846.58 · Paid $1,246.58')).toBeTruthy();
    cleanup();
    renderWithMantine(<LodgingSection rows={rows} totalLabel="" paidLabel="$20.00" onOpen={() => {}} />);
    expect(screen.getByText('Paid $20.00')).toBeTruthy();
    expect(screen.queryByText(/^Total/)).toBeNull();
  });
```

`client/src/__tests__/TripDetailPage.test.tsx`: add after 'shows a notice for hidden elements, not counting hotels':
```tsx
  it('shows what was paid in the Flights and Lodging headers and on the stay row', async () => {
    const hotel = { id: 'h-1', tripId: 'trip-1', elementType: 'hotel', name: 'Resort', sortPosition: 2, createdAt: '', updatedAt: '', bookingId: 'b-2',
      hotelDetails: { address: null, phone: null, website: null, checkInDate: '2026-09-01', checkInTime: null, checkOutDate: '2026-09-03', checkOutTime: null, destinationId: null } };
    const money = { tripId: 'trip-1', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null, notes: null,
      createdAt: '', updatedAt: '', travelerIds: [], actualTotalPoints: 0 };
    api.listElements.mockResolvedValue([flightEl(), hotel]);
    api.listBookings.mockResolvedValue([
      { ...money, id: 'b-1', elementIds: ['el-1'], dueAtBookingCash: 420, actualTotalCash: 420 },
      { ...money, id: 'b-2', elementIds: ['h-1'], dueAtBookingCash: 746.58, dueLaterCash: 100, actualTotalCash: 500 },
    ]);
    renderPage();
    const flights = await screen.findByRole('region', { name: 'Flights' });
    expect(within(flights).getByText('Total $420.00 · Paid $420.00')).toBeTruthy();
    expect(within(flights).queryByText(/^Paid/)).toBeNull();
    const lodging = screen.getByRole('region', { name: 'Lodging' });
    expect(within(lodging).getByText('Total $846.58 · Paid $500.00')).toBeTruthy();
    const row = within(lodging).getByRole('button', { name: 'Open Resort' });
    expect(within(row).getByText('$846.58 total · $746.58 at booking · $100.00 at check-in ($423.29/nt)')).toBeTruthy();
    expect(within(row).getByText('Paid $500.00')).toBeTruthy();
  });
```

- [ ] **Step 2: Run; expect FAIL**

Run: `npx vitest --run client/src/__tests__/flightRows.test.ts client/src/__tests__/lodgingRows.test.ts client/src/__tests__/FlightsSection.test.tsx client/src/__tests__/LodgingSection.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: FAIL. The totals have no `paid*` fields, and the headers show only `Total …`.

- [ ] **Step 3: `paidTotals`**

In `client/src/utils/dues.ts`, replace
```ts
import { BookingMoneyFields } from '../types/trip';
```
with
```ts
import { Booking, BookingMoneyFields } from '../types/trip';
```
and append:
```ts
// Net paid over every booking (any status, each once) linked to one of the elements.
// Cancelled bookings count until their refund is recorded.
export function paidTotals(bookings: Booking[], elementIds: Set<string>): { paidCash: number; paidPoints: number } {
  let paidCash = 0;
  let paidPoints = 0;
  for (const booking of bookings) {
    if (!booking.elementIds.some(id => elementIds.has(id))) continue;
    paidCash += booking.actualTotalCash ?? 0;
    paidPoints += booking.actualTotalPoints ?? 0;
  }
  return { paidCash: Math.round(paidCash * 100) / 100, paidPoints };
}
```

- [ ] **Step 4: `flightTotals`**

In `client/src/utils/flightRows.ts`:

a) Replace `import { dueTotals } from './dues';` with `import { dueTotals, paidTotals } from './dues';`.

b) Replace
```ts
export interface FlightTotals {
  cash: number;
  points: number;
  label: string;
}
```
with
```ts
export interface FlightTotals {
  cash: number;
  points: number;
  label: string;
  paidCash: number;
  paidPoints: number;
  /** '' when nothing was paid. */
  paidLabel: string;
}

// Negative net amounts (refunds above payments) show as nothing paid.
export function formatPaid(paidCash: number, paidPoints: number): string {
  return formatPrice(Math.max(0, paidCash), Math.max(0, paidPoints));
}
```

c) Replace the comment and the last two lines of `flightTotals`:
```ts
// Booked bookings only, each counted once, from their dues (set from the per-person prices).
```
with
```ts
// Total: booked bookings only, each counted once, from their dues (set from the per-person prices).
// Paid: every linked booking, any status.
```
and
```ts
  cash = Math.round(cash * 100) / 100;
  return { cash, points, label: formatPrice(cash, points) };
}
```
(the end of `flightTotals`) with
```ts
  cash = Math.round(cash * 100) / 100;
  const paid = paidTotals(bookings, flightIds);
  return { cash, points, label: formatPrice(cash, points), ...paid, paidLabel: formatPaid(paid.paidCash, paid.paidPoints) };
}
```

- [ ] **Step 5: `lodgingTotals`**

In `client/src/utils/lodgingRows.ts`:

a) Replace
```ts
import { formatPrice } from './flightRows';
import { formatMoney } from './money';
import { dueTotals } from './dues';
```
with
```ts
import { FlightTotals, formatPaid, formatPrice } from './flightRows';
import { formatMoney } from './money';
import { dueTotals, paidTotals } from './dues';
```

b) Replace
```ts
// Per stay: the amounts due if any are set, else the advertised total, else what was paid.
export function lodgingTotals(elements: TripElement[], bookings: Booking[]): { cash: number; points: number; label: string } {
```
with
```ts
// Total, per booked stay: the amounts due if any are set, else the advertised total, else what was paid.
// Paid: every booking linked to a stay, any status, each once.
export function lodgingTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
```

c) Replace the end of `lodgingTotals`:
```ts
  cash = Math.round(cash * 100) / 100;
  return { cash, points, label: formatPrice(cash, points) };
}
```
with
```ts
  cash = Math.round(cash * 100) / 100;
  const hotelIds = new Set(elements.filter(e => e.elementType === 'hotel').map(e => e.id));
  const paid = paidTotals(bookings, hotelIds);
  return { cash, points, label: formatPrice(cash, points), ...paid, paidLabel: formatPaid(paid.paidCash, paid.paidPoints) };
}
```

`lodgingTotals` is the last function in the file, so this `return` is the only one that matches.

- [ ] **Step 6: Section headers**

`client/src/components/FlightsSection.tsx`:

a) Replace
```tsx
interface FlightsSectionProps {
  rows: FlightRow[];
  totalLabel: string;
  onOpen: (elementId: string) => void;
}

export function FlightsSection({ rows, totalLabel, onOpen }: FlightsSectionProps) {
  const [showArchived, setShowArchived] = useState(false);
  const active = rows.filter(row => !isArchived(row.status));
  const archived = rows.filter(row => isArchived(row.status));
```
with
```tsx
interface FlightsSectionProps {
  rows: FlightRow[];
  totalLabel: string;
  /** Paid across the section's bookings; '' hides it. */
  paidLabel?: string;
  onOpen: (elementId: string) => void;
}

export function FlightsSection({ rows, totalLabel, paidLabel = '', onOpen }: FlightsSectionProps) {
  const [showArchived, setShowArchived] = useState(false);
  const active = rows.filter(row => !isArchived(row.status));
  const archived = rows.filter(row => isArchived(row.status));
  const summary = [totalLabel && `Total ${totalLabel}`, paidLabel && `Paid ${paidLabel}`].filter(Boolean).join(' · ');
```

b) Replace
```tsx
        {totalLabel && (
          <Text size="sm" c="dimmed">
            Total {totalLabel}
          </Text>
        )}
```
with
```tsx
        {summary && <Text size="sm" c="dimmed">{summary}</Text>}
```

`client/src/components/LodgingSection.tsx`:

a) Replace
```tsx
interface LodgingSectionProps {
  rows: LodgingRow[];
  totalLabel: string;
  onOpen: (elementId: string) => void;
}

export function LodgingSection({ rows, totalLabel, onOpen }: LodgingSectionProps) {
  const [showArchived, setShowArchived] = useState(false);
  const active = rows.filter(row => !isArchived(row.status));
  const archived = rows.filter(row => isArchived(row.status));
```
with
```tsx
interface LodgingSectionProps {
  rows: LodgingRow[];
  totalLabel: string;
  /** Paid across the section's bookings; '' hides it. */
  paidLabel?: string;
  onOpen: (elementId: string) => void;
}

export function LodgingSection({ rows, totalLabel, paidLabel = '', onOpen }: LodgingSectionProps) {
  const [showArchived, setShowArchived] = useState(false);
  const active = rows.filter(row => !isArchived(row.status));
  const archived = rows.filter(row => isArchived(row.status));
  const summary = [totalLabel && `Total ${totalLabel}`, paidLabel && `Paid ${paidLabel}`].filter(Boolean).join(' · ');
```

b) Replace
```tsx
        {totalLabel && <Text size="sm" c="dimmed">Total {totalLabel}</Text>}
```
with
```tsx
        {summary && <Text size="sm" c="dimmed">{summary}</Text>}
```

- [ ] **Step 7: Wire the page**

In `client/src/pages/TripDetailPage.tsx`, replace
```tsx
          {rows.length > 0 && <FlightsSection rows={rows} totalLabel={totals.label} onOpen={id => openElement(id)} />}
          {lodgingRows.length > 0 && <LodgingSection rows={lodgingRows} totalLabel={lodgingTotal.label} onOpen={id => openElement(id)} />}
```
with
```tsx
          {rows.length > 0 && (
            <FlightsSection rows={rows} totalLabel={totals.label} paidLabel={totals.paidLabel} onOpen={id => openElement(id)} />
          )}
          {lodgingRows.length > 0 && (
            <LodgingSection rows={lodgingRows} totalLabel={lodgingTotal.label} paidLabel={lodgingTotal.paidLabel} onOpen={id => openElement(id)} />
          )}
```

- [ ] **Step 8: Run; expect PASS**

Run: `npx vitest --run client/src/__tests__/flightRows.test.ts client/src/__tests__/lodgingRows.test.ts client/src/__tests__/FlightsSection.test.tsx client/src/__tests__/LodgingSection.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: all pass.

- [ ] **Step 9: Type-check**

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: ≤ 93.

- [ ] **Step 10: Commit**

```bash
git add client/src/utils/dues.ts client/src/utils/flightRows.ts client/src/utils/lodgingRows.ts client/src/components/FlightsSection.tsx \
  client/src/components/LodgingSection.tsx client/src/pages/TripDetailPage.tsx client/src/__tests__/flightRows.test.ts \
  client/src/__tests__/lodgingRows.test.ts client/src/__tests__/FlightsSection.test.tsx client/src/__tests__/LodgingSection.test.tsx \
  client/src/__tests__/TripDetailPage.test.tsx
git commit -m "feat(client): Paid totals in the Flights and Lodging headers

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 9: Stay details quote line; drop `advertisedIncludesTaxes` from the client

**Files:**
- Modify: `client/src/components/LodgingDetailsTab.tsx`, `client/src/types/trip.ts`
- Test: `client/src/__tests__/LodgingDetailsTab.test.tsx`, `client/src/__tests__/lodgingDrafts.test.ts`

Spec §4.6. The line becomes `Quote $747 total · $111/nt · <rate options>` instead of `Adv … incl. taxes`. The dues line stays as it is.

- [ ] **Step 1: Write the failing tests**

`client/src/__tests__/LodgingDetailsTab.test.tsx`:

a) In the `booking` fixture, replace
```ts
  bookingSite: 'Expedia', siteItineraryNumber: '7231004', advertisedIncludesTaxes: true, advertisedRateCash: 403,
```
with
```ts
  bookingSite: 'Expedia', siteItineraryNumber: '7231004', rateNotes: 'Pay now', advertisedRateCash: 403,
```

b) Replace
```ts
    expect(screen.getByText('Adv $403.00/nt · $1,612.00 total incl. taxes')).toBeTruthy();
```
with
```ts
    expect(screen.getByText('Quote $1,612 total · $403/nt · Pay now')).toBeTruthy();
```

c) Add after 'shows booking, price, payment, cancellation, amenities and coupons':
```tsx
  it('shows only the quote parts that are set', () => {
    renderTab({ booking: { ...booking, advertisedPriceCash: 747, advertisedRateCash: null, rateNotes: null } });
    expect(screen.getByText('Quote $747 total')).toBeTruthy();
    cleanup();
    renderTab({ booking: { ...booking, advertisedPriceCash: null, advertisedRateCash: null, rateNotes: '  ' } });
    expect(screen.queryByText(/^Quote/)).toBeNull();
  });
```

`client/src/__tests__/lodgingDrafts.test.ts`: in the `booking` fixture, replace
```ts
  bookingSite: 'Expedia', siteItineraryNumber: '7231', advertisedIncludesTaxes: true, rateNotes: 'Pay now',
```
with
```ts
  bookingSite: 'Expedia', siteItineraryNumber: '7231', rateNotes: 'Pay now',
```

- [ ] **Step 2: Run; expect FAIL**

Run: `npx vitest --run client/src/__tests__/LodgingDetailsTab.test.tsx`
Expected: FAIL. The page still shows `Adv $403.00/nt · $1,612.00 total`.

- [ ] **Step 3: Quote line**

In `client/src/components/LodgingDetailsTab.tsx`:

a) Replace
```tsx
import { amenitiesLabel, cancelDeadlineState, cancelLabel, couponsLabel, formatTime } from '../utils/lodging';
import { formatPrice } from '../utils/flightRows';
```
with
```tsx
import { amenitiesLabel, cancelDeadlineState, cancelLabel, couponsLabel, formatQuotePrice, formatTime } from '../utils/lodging';
```

b) Replace the whole `priceLine` function:
```tsx
function priceLine(b: Booking): string {
  const nightly = formatPrice(b.advertisedRateCash, b.advertisedRatePoints);
  const total = formatPrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const parts = [
    nightly ? `${nightly}/nt` : '',
    total ? `${total} total${b.advertisedIncludesTaxes ? ' incl. taxes' : ''}` : '',
  ].filter(Boolean);
  return parts.length ? `Adv ${parts.join(' · ')}` : '';
}
```
with
```tsx
// "Quote $747 total · $111/nt · <rate options>"; '' when no quote part is set.
function priceLine(b: Booking): string {
  const total = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const nightly = formatQuotePrice(b.advertisedRateCash, b.advertisedRatePoints);
  const parts = [total ? `${total} total` : '', nightly ? `${nightly}/nt` : '', b.rateNotes?.trim() ?? ''].filter(Boolean);
  return parts.length ? `Quote ${parts.join(' · ')}` : '';
}
```

- [ ] **Step 4: Remove the last client reader of `advertisedIncludesTaxes`**

In `client/src/types/trip.ts`, in `interface BookingMoneyFields`, delete the line
```ts
  advertisedIncludesTaxes?: boolean;
```

Then check that nothing in the client still uses it:
`grep -rn "advertisedIncludesTaxes\|includesTaxes" client/src --include=*.ts --include=*.tsx`
Expected: only string literals inside `not.toHaveProperty('advertisedIncludesTaxes')` assertions, in `lodgingDrafts.test.ts` and `AddLodgingDialog.test.tsx`.

- [ ] **Step 5: Run; expect PASS**

Run: `npx vitest --run client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/lodgingDrafts.test.ts client/src/__tests__/AddLodgingDialog.test.tsx`
Expected: all pass.

- [ ] **Step 6: Type-check**

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: ≤ 93.

- [ ] **Step 7: Commit**

```bash
git add client/src/components/LodgingDetailsTab.tsx client/src/types/trip.ts client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/lodgingDrafts.test.ts
git commit -m "feat(client): stay details show the quote with rate options

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 10: Documentation

**Files:**
- Modify: `docs/ServerAPIUsage.md`, `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md`

Docs only, so there are no tests. Each step is an exact replacement.

- [ ] **Step 1: `docs/ServerAPIUsage.md`**

In the `POST /trips/:tripId/elements, PUT /trips/:tripId/elements/:elementId` entry:

a) Replace
```
`advertisedPriceCash/Points`, `advertisedIncludesTaxes`, `dueAtBookingCash/Points`,
```
with
```
`advertisedPriceCash/Points`, `rateNotes`, `advertisedIncludesTaxes`, `dueAtBookingCash/Points`,
```

b) Replace
```
`payAt` (`'booking' | 'checkin'`, default `'booking'`, else 400) records which time the user treated as primary. On create only, a hotel body may also include `firstTransaction { transactionDate: 'YYYY-MM-DD', paymentMethodId? }`: a transaction for the amount due at booking is written atomically with the stay (400 "Nothing is due at booking" when that is 0).
```
with
```
`rateNotes` (the rate options picked on the site, e.g. "Breakfast buffet +$18/nt · Pay now") is a string or null, trimmed, blank → null (400 "Rate options must be text" otherwise). `payAt` (`'booking' | 'checkin'`, default `'booking'`, else 400) and `advertisedIncludesTaxes` are still accepted and returned for compatibility; the client no longer sends or shows them. On create only, a hotel body may also include `firstTransaction` (see **First payment** below), written atomically with the stay.
```

In the `POST /trips/:tripId/bookings, PATCH /trips/:tripId/bookings/:id` entry:

c) Replace
```
All bookings accept the money fields listed above (including `payAt`); `coupons` is a full replacement. `POST` also accepts `firstTransaction { transactionDate, paymentMethodId? }` (create only; amount = due at booking; written atomically with the booking).
```
with
```
All bookings accept the money fields listed above (including `rateNotes` and `payAt`); `coupons` is a full replacement. `POST` also accepts `firstTransaction` (create only; see **First payment** below; written atomically with the booking).
```

d) Insert a new entry right before `- POST /trips/:tripId/bookings/:id/cancel`:
```
- First payment (`firstTransaction`)
  - Accepted on stay create (`POST /trips/:tripId/elements`), `POST /trips/:tripId/bookings`, `POST …/bookings/:id/book` and `POST …/bookings/:id/rebook` (inside `booking`). Rejected with 400 for planned bookings.
  - Body `{ transactionDate: 'YYYY-MM-DD', paymentMethodId?, amountCash?, amountPoints? }`.
  - Without amounts, the payment is the booking's due at booking (400 "Nothing is due at booking" when that is 0).
  - When `amountCash` or `amountPoints` is present, those amounts are recorded instead; a missing or null part counts as 0, and the total may be more or less than the due at booking. 400 "Payment amount must be 0 or more" (cash not a finite number ≥ 0), "Payment points must be a whole number, 0 or more", or "Enter a payment amount" (both 0).

```

e) In the `rebook` entry, replace
```
The first payment must equal the dues the new booking will have.
```
with
```
The first payment is the new booking's due at booking unless `firstTransaction` carries amounts.
```

f) In the `book` entry, replace
```
Fields are merged over the booking's current values, and the first payment is validated against the dues after the update:
```
with
```
Fields are merged over the booking's current values, and (unless `firstTransaction` carries amounts) the first payment is the due at booking after the update:
```

- [ ] **Step 2: `client/src/APIUsage.md`**

Replace
```
- `createElement` / `createBooking` also accept `firstTransaction` (see `AddLodgingDialog.tsx`, `BookingForm.tsx`).
```
with
```
- `createElement`, `createBooking`, `rebookBooking` and `markBooked` also accept `firstTransaction`, built by `firstTransactionFor` in `utils/priceEntry.ts` (see `AddLodgingDialog.tsx`, `BookingForm.tsx`, `utils/newBookingDraft.ts`): `{ transactionDate, paymentMethodId }`, plus `amountCash` / `amountPoints` only when the user typed an amount under "Also record payment".
- Stay payloads (`stayPayload` in `utils/stayDraft.ts`) send `rateNotes` and no longer send `payAt` or `advertisedIncludesTaxes`; a planned stay's payload leaves the dues out.
```

- [ ] **Step 3: `client/src/components/ComponentUsage.md`**

a) FlightsSection: replace
```
Compact flights table (CSS grid) that reflows to cards on mobile; shows legs, layovers, per-person price and totals.
```
with
```
Compact flights table (CSS grid) that reflows to cards on mobile; shows legs, layovers and per-person price. The header shows `Total …` (booked bookings) and `Paid …` (`paidLabel`: net paid over every linked booking, any status); flight rows show no Paid.
```

b) LodgingSection: replace
```
Lodging rows and total on the trip page. Planned stays show a Planned badge and a dimmed price; cancelled and dismissed stays sit under a collapsed "Archived (n)" toggle.
```
with
```
Lodging rows on the trip page, with `Total …` and `Paid …` (`paidLabel`) in the header. The price column comes from `stayPriceLabel`: "$846.58 total · $746.58 at booking · $100.00 at check-in ($141.10/nt)" from the dues, else "Quote $747 ($111/nt)", else "Paid $X". The second line shows destination · cancel deadline · Paid · Remaining. Planned stays show a Planned badge and a dimmed price; cancelled and dismissed stays sit under a collapsed "Archived (n)" toggle.
```

c) LodgingStayForm: replace
```
Stay fields shared by add and edit: hotel, check-in/out hours (`HourPicker`), booking references, advertised nightly and total price, coupons, `PriceEntry` (what you'll pay), cancellation, property amenities and notes. With `planned` the booking and cancellation sections are hidden and the price is titled "Estimated price".
```
with
```
Stay fields shared by add and edit: hotel, check-in/out hours (`HourPicker`), booking references, the quote (total, nightly, rate options, coupons), `PriceEntry` (what you'll pay), cancellation, property amenities and notes. With `planned` the booking and cancellation sections and "What you'll pay" are hidden, so only the quote is shown.
```

d) PriceEntry: replace
```
**Used in:**
  - `LodgingStayForm`
  - `BookingForm`

"What you'll pay": total price (cash/points), Pay at Booking | Check-in, the other-time amount and a check-in note, with a preview line. Values convert to/from the stored dues with `utils/priceEntry.ts`.
```
with
```
**Used in:**
  - `StayBookingFields` (`StayPriceSection`, booked stays only)

"What you'll pay": due at booking (cash/points), due at check-in (cash) and a check-in note, with a preview line ("Total … · At booking … · At check-in … (note)"). Nothing is derived from another field. Values convert to/from the stored dues with `utils/priceEntry.ts`.
```

e) FirstPaymentFields: replace
```
"Also record payment" checkbox with payment date and method; shown while creating when something is due at booking. Sent as `firstTransaction`.
```
with
```
"Also record payment" checkbox with amount (cash/points), payment date and method; shown for every booked create. The amounts follow the due at booking (`dues` prop) until the user types one, then keep the typed value. Typed amounts are checked inline. Sent as `firstTransaction` via `firstTransactionFor`, with amounts only when typed.
```

f) LodgingDetailsTab: replace
```
Stay read view (maps, phone, website, booking references, price, payment schedule, cancellation, amenities, coupons) with edit and delete;
```
with
```
Stay read view (maps, phone, website, booking references, quote line "Quote $747 total · $111/nt · <rate options>", payment schedule, cancellation, amenities, coupons) with edit and delete;
```

g) StayBookingFields: replace
```
Exports `FormSection`, `StayBookingSection` (site, itinerary, confirmation, loyalty), `StayPriceSection` (advertised prices + `PriceEntry`) and `StayCancellationSection`.
```
with
```
Exports `FormSection`, `StayBookingSection` (site, itinerary, confirmation, loyalty), `StayPriceSection` (Quote: total and nightly cash/points, rate options, coupons; then `PriceEntry` unless `planned`) and `StayCancellationSection`.
```

h) NewBookingFields: replace
```
New-booking inputs: confirmation number plus `JourneyPriceGrid` for flights, or the stay booking sections for stays, plus "Also record payment".
```
with
```
New-booking inputs: confirmation number plus `JourneyPriceGrid` for flights, or the stay booking sections for stays, plus "Also record payment" (always shown; its amounts follow `newBookingDues`).
```

- [ ] **Step 4: Check that the replacements landed**

Run:
```bash
grep -c "rateNotes" docs/ServerAPIUsage.md
grep -n "First payment (\`firstTransaction\`)" docs/ServerAPIUsage.md
grep -n "must equal the dues\|Pay at Booking | Check-in\|Estimated price" docs/ServerAPIUsage.md client/src/APIUsage.md client/src/components/ComponentUsage.md
```
Expected:
- the first command prints 3 or more;
- the second prints one line;
- the third prints nothing.

- [ ] **Step 5: Commit**

```bash
git add docs/ServerAPIUsage.md client/src/APIUsage.md client/src/components/ComponentUsage.md
git commit -m "docs: rate options, first payment amounts and Paid totals

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 11: Full verification, migration on a copy of the real DB, UI smoke

**Files:**
- No repository changes unless a check fails. If one fails, fix it in the task that owns the code, re-run that task's tests, and commit the fix with a `fix:` message.
- Scratch, outside the repo:
  - `/tmp/sp-mig/` and `/tmp/sp-smoke/` (DB copies);
  - `/config/workspace/shots/sp-smoke.cjs` (smoke script);
  - `/config/workspace/shots/sp-*.png` (screenshots).

> ⚠️ A dev server is running on ports 3000/3001 against the real DB (`/config/localData/travel-list/data/travel-list.sqlite`). Do not stop it, restart it, or point anything at that file. Use only copies, and use port **3101** for the smoke. Do not run `node server/migrations/run-migrations.cjs` against a copy of the real DB: it reads `server/migrations/migrations.json` in the repo, which is stale for that DB, and would re-run old migrations.

- [ ] **Step 1: Type-check both projects**

```bash
npx tsc -p tsconfig.build.json --noEmit
npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"
```
Expected:
- The server prints nothing.
- The client prints `93` or less.

If the client count is higher, run `npx tsc -p client/tsconfig.json --noEmit | grep "error TS"`. Then fix every error in a file this plan touched (compare with the file list in the File map).

- [ ] **Step 2: Full test suite**

Run: `npx vitest --run`
Expected: every test file passes. If a test times out only in the full run, give it an explicit timeout (15000–30000) instead of changing behaviour.

- [ ] **Step 3: Scan for leftovers of the old model**

```bash
grep -rn "payAt\|PayAt\|OTHER_AMOUNT_LABEL\|totalCash\|otherCash\|includesTaxes\|firstTransactionPayload\|firstTransactionForDues\|hasDueAtBooking\|dueAtBookingLabel\|newBookingDueLabel\|Records a payment of" client/src --include=*.ts --include=*.tsx
```
Expected: only these hits:
- `not.toHaveProperty('payAt')` and `not.toHaveProperty('advertisedIncludesTaxes')` assertions in tests;
- `totalCash?: number;` in `interface TripElement` in `client/src/types/trip.ts`. This is an unrelated legacy element field that predates bookings; leave it.

`payAt` must not appear in `client/src/types/trip.ts` or in any component or util.

- [ ] **Step 4: Migration up/down on a copy of the real DB**

The real DB is already migrated through `20261128_01`, so only `20261129_01_booking_rate_notes` is pending. Run the migration module directly against a copy:

```bash
rm -rf /tmp/sp-mig && mkdir -p /tmp/sp-mig
cp /config/localData/travel-list/data/travel-list.sqlite /tmp/sp-mig/
node -e "
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const m = require('./server/migrations/migrations/20261129_01_booking_rate_notes.cjs');
(async () => {
  const db = await open({ filename: '/tmp/sp-mig/travel-list.sqlite', driver: sqlite3.Database });
  const cols = async () => (await db.all('PRAGMA table_info(bookings)')).map(c => c.name);
  const count = async () => (await db.get('SELECT COUNT(*) n FROM bookings')).n;
  const before = await count();
  console.log('before: rate_notes?', (await cols()).includes('rate_notes'), 'bookings', before);
  await m.up({ db }); await m.up({ db });
  console.log('after up x2: rate_notes count', (await cols()).filter(c => c === 'rate_notes').length, 'bookings', await count());
  await db.run(\"UPDATE bookings SET rate_notes = 'smoke' WHERE id = (SELECT id FROM bookings LIMIT 1)\");
  await m.down({ db });
  console.log('after down: rate_notes?', (await cols()).includes('rate_notes'), 'bookings', await count());
  console.log('fk problems', (await db.all('PRAGMA foreign_key_check')).length);
  await m.up({ db });
  console.log('after up again: rate_notes?', (await cols()).includes('rate_notes'));
  await db.close();
})().catch(e => { console.error(e); process.exit(1); });
"
```
Expected output:
```
before: rate_notes? false bookings <N>
after up x2: rate_notes count 1 bookings <N>
after down: rate_notes? false bookings <N>
fk problems 0
after up again: rate_notes? true
```
`<N>` is the same number on every line. Afterwards: `rm -rf /tmp/sp-mig`.

- [ ] **Step 5: Start a smoke server on port 3101 against a DB copy**

```bash
npm --prefix client run build
rm -rf /tmp/sp-smoke && mkdir -p /tmp/sp-smoke
cp /config/localData/travel-list/data/travel-list.sqlite /config/localData/travel-list/data/migrations.json /tmp/sp-smoke/
```

Start the server in the background (detached), from the repo root:
```bash
PORT=3101 DB_FILE=/tmp/sp-smoke/travel-list.sqlite npx tsx server/index.ts > /tmp/sp-smoke/server.log 2>&1 &
echo $! > /tmp/sp-smoke/server.pid
```

Then check it:
```bash
sleep 8
grep -n "migrations.json\|20261129_01" /tmp/sp-smoke/server.log
grep -c "20261129_01_booking_rate_notes" /tmp/sp-smoke/migrations.json
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3101/
git status --porcelain
```
Expected:
- The log says `Using migration storage at /tmp/sp-smoke/migrations.json` and that it applied `20261129_01_booking_rate_notes.cjs`.
- The `grep -c` prints `1`.
- `curl` prints `200`.
- `git status --porcelain` prints nothing: the repo `migrations.json` is untouched.

- [ ] **Step 6: Write the smoke script**

Create `/config/workspace/shots/sp-smoke.cjs`. It reuses `/config/workspace/shots/cr-lib.cjs`:
- `api`, `login`, `seed(name)`, `mkCheck`, `openBrowser(viewport)` and `B = 'http://localhost:3101'`;
- `seed` creates a trip 2027-03-10 → 2027-03-17 with flights MCI → SAN (`out`), SAN → MCI (`back`) and DEN → LAX (`solo`), travelers Mom/Dad/Kid, and the "Smoke Visa" card;
- `/config/workspace/shots/cr-smoke.cjs` is an example of a full script.

```js
const { login, seed, mkCheck, openBrowser, api, B } = require('./cr-lib.cjs');
const OUT = '/config/workspace/shots';
const results = [];
const check = mkCheck(results);

async function run(label, viewport) {
  await login();
  const S = await seed(`SP Smoke ${label}`);
  // A flight booking with a recorded first payment: the Flights header shows Paid.
  await api('POST', `/trips/${S.tripId}/bookings`, {
    elementIds: [S.out], travelerIds: [S.people.Mom, S.people.Dad], confirmationNumber: 'SW1',
    journeyPrices: [{ elementId: S.out, priceCash: 120, pricePoints: null }],
    firstTransaction: { transactionDate: '2027-01-05', paymentMethodId: S.card },
  });

  const { b, p } = await openBrowser(viewport);
  const shot = (n) => p.screenshot({ path: `${OUT}/sp-${label}-${n}.png` });
  const overflow = async (where) => {
    const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    const d = await p.evaluate(() => { const el = [...document.querySelectorAll('[role=dialog]')].pop(); return el ? { sw: el.scrollWidth, cw: el.clientWidth } : null; });
    check(`${label}: no page overflow (${where})`, o.sw <= o.iw, JSON.stringify(o));
    if (d) check(`${label}: no dialog overflow (${where})`, d.sw <= d.cw, JSON.stringify(d));
  };
  const text = async (loc) => (await loc.innerText().catch(() => '')).replace(/\n+/g, ' | ');
  await p.goto(`${B}/trips/${S.tripId}`);
  await p.getByText('MCI → SAN').first().waitFor();

  const flights = p.getByRole('region', { name: 'Flights' });
  const ft = await text(flights);
  console.log(label, 'flights:', ft);
  check(`${label}: Flights header shows Total and Paid`, ft.includes('Total $240.00 · Paid $240.00'), ft);
  check(`${label}: flight rows show no Paid`, (ft.match(/Paid/g) || []).length === 1, ft);
  await shot('1-flights');

  async function addStay(name, { planned } = {}) {
    await p.getByRole('button', { name: 'Add', exact: true }).click();
    await p.getByRole('menuitem', { name: 'Lodging' }).click();
    const add = p.getByRole('dialog', { name: 'Add lodging' });
    await add.waitFor();
    if (planned) await add.getByText('Planned', { exact: true }).click();
    await add.getByLabel('Hotel name').fill(name);
    await add.getByLabel('Check-in date').fill('2027-03-10');
    await add.getByLabel('Check-out date').fill('2027-03-16');
    return add;
  }
  async function saveStay(add, name) {
    await add.getByRole('button', { name: 'Save stay' }).click();
    const stay = p.getByRole('dialog', { name });
    await stay.waitFor();
    await p.waitForTimeout(600);
    return stay;
  }
  const closeStayDialog = async () => {
    await p.locator('.mantine-Modal-close').last().click();
    await p.waitForTimeout(500);
    if (await p.getByText('Discard unsaved changes?').count()) await p.getByRole('button', { name: 'Discard', exact: true }).click();
    await p.waitForTimeout(500);
  };
  const lodging = p.getByRole('region', { name: 'Lodging' });
  const row = (name) => p.getByRole('button', { name: `Open ${name}` }).first();

  // 1. Expedia "Pay now": quote $747 ($111/nt), $746.58 at booking, $100 resort fee at check-in, $500 recorded.
  {
    const name = 'Expedia Pay Now';
    const add = await addStay(name);
    await add.getByLabel('Total (cash)', { exact: true }).fill('747');
    await add.getByLabel('Nightly (cash)', { exact: true }).fill('111');
    await add.getByLabel('Rate options').fill('Pay now · Breakfast buffet +$18/nt');
    await add.getByLabel('Due at booking (cash)', { exact: true }).fill('746.58');
    await add.getByLabel('Due at check-in (cash)', { exact: true }).fill('100');
    await add.getByLabel('Check-in note').fill('Resort fee $10/nt');
    const at = add.getByLabel('Amount (cash)', { exact: true });
    check(`${label}: payment amount follows the due at booking`, (await at.inputValue()) === '746.58', await at.inputValue());
    const dt = await text(add);
    check(`${label}: no Pay-at toggle or includes-taxes checkbox`, !/Pay at|Includes taxes/.test(dt), dt);
    check(`${label}: preview line`, dt.includes('Total $846.58 · At booking $746.58 · At check-in $100.00 (Resort fee $10/nt)'), dt);
    await at.fill('500');
    await shot('2a-add-pay-now');
    await overflow('add pay now');
    await saveStay(add, name);
    await closeStayDialog();
    const rt = await text(row(name));
    console.log(label, 'pay now row:', rt);
    check(`${label}: pay now row label`, rt.includes('$846.58 total · $746.58 at booking · $100.00 at check-in ($141.10/nt)'), rt);
    check(`${label}: pay now row Paid`, rt.includes('Paid $500.00'), rt);
    const lt = await text(lodging);
    check(`${label}: Lodging header Total and Paid`, lt.includes('Total $846.58 · Paid $500.00'), lt);
    await shot('2b-row-pay-now');
    await overflow('row pay now');

    await row(name).click();
    const stay = p.getByRole('dialog', { name });
    await stay.waitFor();
    await stay.getByRole('tab', { name: /Details/ }).click();
    await p.waitForTimeout(400);
    const st = await text(stay);
    check(`${label}: details quote line`, st.includes('Quote $747 total · $111/nt · Pay now · Breakfast buffet +$18/nt'), st);
    check(`${label}: details dues line`, st.includes('Total $846.58 · At booking $746.58 · At check-in $100.00 (Resort fee $10/nt)'), st);
    await shot('2c-details-pay-now');
    await overflow('details pay now');
    await stay.getByRole('tab', { name: /Payments/ }).click();
    await p.waitForTimeout(500);
    const pt = await text(stay);
    check(`${label}: one $500 payment recorded`, pt.includes('$500.00'), pt);
    await shot('2d-payments-pay-now');
    await closeStayDialog();
  }

  // 2. Expedia "Pay at property": nothing at booking, $820.49 at check-in (PHP 52,275.00).
  {
    const name = 'Expedia Pay Later';
    const add = await addStay(name);
    await add.getByLabel('Total (cash)', { exact: true }).fill('820');
    await add.getByLabel('Due at check-in (cash)', { exact: true }).fill('820.49');
    await add.getByLabel('Check-in note').fill('PHP 52,275.00');
    check(`${label}: payment amount blank when nothing is due at booking`, (await add.getByLabel('Amount (cash)', { exact: true }).inputValue()) === '');
    await shot('3a-add-pay-later');
    await overflow('add pay later');
    await saveStay(add, name);
    await closeStayDialog();
    const rt = await text(row(name));
    console.log(label, 'pay later row:', rt);
    check(`${label}: pay later row label`, rt.includes('$820.49 total · at check-in ($136.75/nt)'), rt);
    check(`${label}: pay later row has no Paid`, !rt.includes('Paid'), rt);
    const lt = await text(lodging);
    check(`${label}: Lodging header after pay later`, lt.includes('Total $1,667.07 · Paid $500.00'), lt);
    await shot('3b-rows');
    await overflow('rows');
  }

  // 3. Planned stay: quote only.
  {
    const name = 'Maybe Resort';
    const add = await addStay(name, { planned: true });
    const dt = await text(add);
    check(`${label}: planned shows the quote only`, dt.includes('Quote') && !dt.includes("What you'll pay") && !dt.includes('Also record payment'), dt);
    await add.getByLabel('Total (cash)', { exact: true }).fill('747');
    await add.getByLabel('Nightly (cash)', { exact: true }).fill('111');
    await shot('4a-add-planned');
    await overflow('add planned');
    await saveStay(add, name);
    await closeStayDialog();
    const rt = await text(row(name));
    console.log(label, 'planned row:', rt);
    check(`${label}: planned row label`, rt.includes('Quote $747 ($111/nt)'), rt);
    const lt = await text(lodging);
    check(`${label}: planned stay left out of the Lodging total`, lt.includes('Total $1,667.07 · Paid $500.00'), lt);
    await shot('4b-rows-with-planned');
  }

  await b.close();
  return S;
}

(async () => {
  const which = process.argv[2] || 'both';
  if (which !== 'mobile') await run('desktop', { width: 1440, height: 900 });
  if (which !== 'desktop') await run('mobile', { width: 390, height: 844 });
  const fails = results.filter(r => !r.ok);
  console.log(`\n${results.length - fails.length}/${results.length} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('SCRIPT ERROR', e); process.exit(2); });
```

- [ ] **Step 7: Run the smoke and look at the screenshots**

Run: `cd /config/workspace/shots && node sp-smoke.cjs`
Expected: `N/N checks passed`, no `PAGEERROR` lines, and exit code 0.

Open each `sp-desktop-*.png` and `sp-mobile-*.png`, and confirm:
- The Add lodging dialog has a "Quote" group: Total/Nightly (cash, points), Rate options, Coupons. Then "What you'll pay": due at booking cash/points, due at check-in cash, check-in note, and the preview line.
- There is no Pay at toggle and no "Includes taxes" checkbox.
- "Also record payment" shows Amount (cash/points), Payment date and Payment method.
- The rows' price labels and "Paid …" fit on mobile: they may wrap, but nothing overflows.
- The headers read "Total … · Paid …".

If a selector in the script does not match the UI, fix the script, not the app. A failing assertion about labels or amounts, though, means the app is wrong: fix it in the owning task.

- [ ] **Step 8: Stop the smoke server and clean up**

```bash
kill "$(cat /tmp/sp-smoke/server.pid)"
sleep 1
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3101/ || true
rm -rf /tmp/sp-smoke
git status --porcelain
```
Expected:
- `curl` prints `000`: nothing listens on 3101 any more.
- The dev server on 3000/3001 is untouched.
- `git status --porcelain` prints nothing. The smoke script and screenshots live outside the repo and are not committed.

- [ ] **Step 9: Final commit (only if the checks needed fixes)**

If Steps 1–7 led to code fixes, they were already committed per fix. Otherwise there is nothing to commit. Confirm with `git --no-pager log --oneline -12`: expect the commits of Tasks 1–10 (plus any `fix:` commits) on top of `fc406e1`.
