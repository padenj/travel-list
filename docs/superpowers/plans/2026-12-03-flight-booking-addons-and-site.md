# Flight booking site, advertised price and add-ons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a flight booking record the booking site + site itinerary # next to the airline confirmation #, an advertised per-person price, and named per-person add-ons (e.g. "Trip Protection Plus" $68.44/person) that count toward what is due.

**Architecture:** A new `booking_addons` table holds per-person add-ons; the server adds `Σ add-ons × travelers` to a flight booking's derived dues everywhere dues are computed (stored dues and first-payment validation). The client gets small pure helpers (`bookingAddons.ts`, `flightBookingInfo.ts`) and three small components (`FlightBookingFields.tsx`) shared by the create/edit form (`BookingForm`) and the rebook / mark-as-booked form (`NewBookingFields`).

**Tech Stack:** Express + sqlite (server), React + Mantine (client), Vitest + Testing Library + supertest.

**Spec:** `docs/superpowers/specs/2026-12-03-flight-booking-addons-and-site-design.md`

**Conventions used by every task**
- Run tests from the repo root: `npx vitest --run <files>`.
- Server tests under `server/**` are picked up automatically. **Client test files must be listed in `vitest.config.ts` `include`** (add a line next to the related entries, with a short comment).
- Type-check: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "src/(utils|components)/(bookingAddons|flightBookingInfo|FlightBookingFields|BookingForm|NewBookingFields|JourneyPriceGrid|BookingBlock|newBookingDraft|flightRows)"` must print nothing (the client project has ~105 unrelated pre-existing errors). Server: `npx tsc -p tsconfig.build.json --noEmit 2>&1 | grep -E "bookingAddons|bookingRepository|tripRoutes"` must print nothing.
- Commit messages end with the trailer `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.
- Only `git add` the files named in the task (the working tree has unrelated uncommitted flight time-zone work).

---

## File structure

| File | Responsibility |
|---|---|
| `server/utils/bookingAddons.ts` (new) | Add-on type, validation, normalization, `withAddonDues` |
| `server/migrations/migrations/20261203_01_booking_addons.cjs` (new) | Creates `booking_addons` |
| `server/db.ts` | Same table for fresh/test databases |
| `server/repositories/bookingRepository.ts` | Read/write add-ons, include them in dues, delete them |
| `server/routes/tripRoutes.ts` | Accept/validate `addons` on create, PATCH, rebook, mark-booked; first-payment dues include add-ons |
| `client/src/types/trip.ts` | `BookingAddon`; `Booking.addons`; `CreateBookingPayload.addons` |
| `client/src/utils/bookingAddons.ts` (new) | Add-on drafts: from booking, validate, payload, per-person sum, dues, display lines |
| `client/src/utils/flightBookingInfo.ts` (new) | Site / itinerary / confirmation / loyalty / advertised draft, payload, fare comparison, `bookingReference` |
| `client/src/utils/bookingLabels.ts` | `FLIGHT_BOOKING_SITES` |
| `client/src/components/FlightBookingFields.tsx` (new) | `FlightBookingSection`, `AdvertisedPriceFields`, `BookingAddonsEditor` |
| `client/src/components/JourneyPriceGrid.tsx` | `addonsPerPerson` in the total, `extras` slot |
| `client/src/components/BookingForm.tsx` | Uses the new fields |
| `client/src/utils/newBookingDraft.ts`, `client/src/components/NewBookingFields.tsx` | Flight rebook / mark-booked uses the new fields |
| `client/src/components/BookingBlock.tsx`, `client/src/utils/flightRows.ts` | Show site, itinerary # / confirmation, add-on lines |

---

### Task 1: Server add-on helpers

**Files:**
- Create: `server/utils/bookingAddons.ts`
- Test: `server/utils/bookingAddons.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/utils/bookingAddons.test.ts
import { describe, it, expect } from 'vitest';
import { addonsError, normalizeAddons, withAddonDues } from './bookingAddons';

describe('addonsError', () => {
  it('accepts named, non-negative per-person amounts on flights', () => {
    expect(addonsError([{ label: 'Trip Protection Plus', priceCash: 68.44 }, { label: 'Seats', priceCash: 0 }], 'flight')).toBeNull();
    expect(addonsError([], 'flight')).toBeNull();
  });

  it.each([
    [{}, 'addons must be an array'],
    [[null], 'addons must be an array of objects'],
    [[{ label: '  ', priceCash: 1 }], 'Each add-on needs a name'],
    [[{ label: 'x'.repeat(101), priceCash: 1 }], 'Each add-on needs a name'],
    [[{ label: 'Bags', priceCash: -1 }], 'Add-on amounts must be 0 or more'],
    [[{ label: 'Bags', priceCash: '5' }], 'Add-on amounts must be 0 or more'],
    [[{ label: 'Bags' }], 'Add-on amounts must be 0 or more'],
    [Array.from({ length: 21 }, () => ({ label: 'A', priceCash: 1 })), 'At most 20 add-ons'],
  ])('rejects %j', (value, error) => {
    expect(addonsError(value, 'flight')).toBe(error);
  });

  it('only allows add-ons on flight bookings', () => {
    expect(addonsError([], 'hotel')).toBe('Add-ons are only for flight bookings');
  });
});

describe('normalizeAddons', () => {
  it('trims labels and rounds amounts to cents', () => {
    expect(normalizeAddons([{ label: ' Trip Protection Plus ', priceCash: 68.444 }])).toEqual([{ label: 'Trip Protection Plus', priceCash: 68.44 }]);
  });
});

describe('withAddonDues', () => {
  it('adds every traveler\'s add-ons to the cash due', () => {
    const dues = { dueAtBookingCash: 2899.96, dueAtBookingPoints: null };
    expect(withAddonDues(dues, [{ label: 'Trip Protection Plus', priceCash: 68.44 }], 4)).toEqual({ dueAtBookingCash: 3173.72, dueAtBookingPoints: null });
  });

  it('starts from zero cash when only points were priced, and keeps points', () => {
    expect(withAddonDues({ dueAtBookingCash: null, dueAtBookingPoints: 30000 }, [{ label: 'Bags', priceCash: 35 }], 2))
      .toEqual({ dueAtBookingCash: 70, dueAtBookingPoints: 30000 });
  });

  it('returns the dues unchanged without add-ons', () => {
    const dues = { dueAtBookingCash: null, dueAtBookingPoints: null };
    expect(withAddonDues(dues, [], 4)).toBe(dues);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run server/utils/bookingAddons.test.ts`
Expected: FAIL — `Failed to resolve import "./bookingAddons"`.

- [ ] **Step 3: Write minimal implementation**

```ts
// server/utils/bookingAddons.ts
// Per-person extras on a flight booking (e.g. "Trip Protection Plus" $68.44/person), charged for every traveler.
export interface BookingAddon { label: string; priceCash: number }
export interface Dues { dueAtBookingCash: number | null; dueAtBookingPoints: number | null }

export const MAX_ADDONS = 20;
const MAX_LABEL = 100;
const round2 = (n: number) => Math.round(n * 100) / 100;

export function addonsError(value: unknown, kind: string): string | null {
  if (kind !== 'flight') return 'Add-ons are only for flight bookings';
  if (!Array.isArray(value)) return 'addons must be an array';
  if (value.length > MAX_ADDONS) return `At most ${MAX_ADDONS} add-ons`;
  for (const a of value) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return 'addons must be an array of objects';
    const label = typeof a.label === 'string' ? a.label.trim() : '';
    if (!label || label.length > MAX_LABEL) return 'Each add-on needs a name';
    if (typeof a.priceCash !== 'number' || !Number.isFinite(a.priceCash) || a.priceCash < 0) return 'Add-on amounts must be 0 or more';
  }
  return null;
}

// Call after `addonsError` returned null.
export function normalizeAddons(value: BookingAddon[]): BookingAddon[] {
  return value.map(a => ({ label: a.label.trim(), priceCash: round2(a.priceCash) }));
}

// Adds every traveler's add-ons to the cash due; points are unchanged. Without add-ons `dues` is returned as is.
export function withAddonDues<T extends Dues>(dues: T, addons: BookingAddon[], travelerCount: number): T {
  if (addons.length === 0) return dues;
  const perPerson = addons.reduce((sum, a) => sum + a.priceCash, 0);
  return { ...dues, dueAtBookingCash: round2((dues.dueAtBookingCash ?? 0) + perPerson * travelerCount) };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest --run server/utils/bookingAddons.test.ts`
Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add server/utils/bookingAddons.ts server/utils/bookingAddons.test.ts
git commit -m "feat(server): booking add-on validation and dues helper"
```

---

### Task 2: `booking_addons` table

**Files:**
- Create: `server/migrations/migrations/20261203_01_booking_addons.cjs`
- Modify: `server/db.ts` (next to `booking_coupons`, ~line 502, and its index ~line 592)
- Test: `server/__tests__/booking-addons-migration.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/__tests__/booking-addons-migration.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261203_01_booking_addons.cjs';

async function baseDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`CREATE TABLE bookings (id TEXT PRIMARY KEY); INSERT INTO bookings VALUES ('b1');`);
  return db;
}

const tables = async (db: Database) =>
  (await db.all(`SELECT name FROM sqlite_master WHERE type IN ('table', 'index') AND name LIKE '%booking_addons%'`)).map((r: { name: string }) => r.name).sort();

describe('20261203_01_booking_addons migration', () => {
  let db: Database;
  beforeEach(async () => { db = await baseDb(); });

  it('creates booking_addons with its index', async () => {
    await migration.up({ db });
    expect(await tables(db)).toEqual(['booking_addons', 'idx_booking_addons_booking']);
    await db.run(`INSERT INTO booking_addons (id, booking_id, label, price_cash, position) VALUES ('a1', 'b1', 'Trip Protection Plus', 68.44, 0)`);
    expect(await db.get('SELECT label, price_cash AS priceCash FROM booking_addons')).toEqual({ label: 'Trip Protection Plus', priceCash: 68.44 });
  });

  it('is idempotent', async () => {
    await migration.up({ db });
    await migration.up({ db });
    expect(await tables(db)).toEqual(['booking_addons', 'idx_booking_addons_booking']);
  });

  it('down drops the table and keeps bookings', async () => {
    await migration.up({ db });
    await migration.down({ db });
    expect(await tables(db)).toEqual([]);
    expect(await db.get('SELECT id FROM bookings')).toEqual({ id: 'b1' });
    await migration.down({ db });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run server/__tests__/booking-addons-migration.test.ts`
Expected: FAIL — cannot resolve the migration file.

- [ ] **Step 3: Write the migration**

```js
// server/migrations/migrations/20261203_01_booking_addons.cjs
/*
  Migration: booking_addons — named per-person extras on a flight booking (e.g. "Trip Protection Plus" $68.44/person).
  See docs/superpowers/specs/2026-12-03-flight-booking-addons-and-site-design.md.
  Idempotent: fresh databases already get this table from server/db.ts.
*/
'use strict';

async function inTransaction(db, sql) {
  await db.exec('BEGIN');
  try {
    await db.exec(sql);
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

async function up({ db }) {
  await inTransaction(db, `
    CREATE TABLE IF NOT EXISTS booking_addons (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      label TEXT NOT NULL,
      price_cash DECIMAL NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_booking_addons_booking ON booking_addons(booking_id);
  `);
}

async function down({ db }) {
  await inTransaction(db, `
    DROP INDEX IF EXISTS idx_booking_addons_booking;
    DROP TABLE IF EXISTS booking_addons;
  `);
}

module.exports = { up, down };
```

- [ ] **Step 4: Add the table to `server/db.ts`**

Directly after the `booking_coupons` `CREATE TABLE ... );` block add:

```sql
    CREATE TABLE IF NOT EXISTS booking_addons (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      label TEXT NOT NULL,
      price_cash DECIMAL NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );
```

and after `CREATE INDEX IF NOT EXISTS idx_booking_coupons_booking ON booking_coupons(booking_id);` add:

```sql
    CREATE INDEX IF NOT EXISTS idx_booking_addons_booking ON booking_addons(booking_id);
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest --run server/__tests__/booking-addons-migration.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add server/migrations/migrations/20261203_01_booking_addons.cjs server/db.ts server/__tests__/booking-addons-migration.test.ts
git commit -m "feat(server): booking_addons table"
```

---

### Task 3: Store add-ons and include them in a flight booking's dues (create / PATCH)

**Files:**
- Modify: `server/repositories/bookingRepository.ts`
- Modify: `server/routes/tripRoutes.ts` (create `POST /:tripId/bookings` ~line 777, `PATCH /:tripId/bookings/:id` ~line 851)
- Test: `server/__tests__/bookingAddons.routes.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/__tests__/bookingAddons.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

const PROTECTION = { label: 'Trip Protection Plus', priceCash: 68.44 };

describe('flight booking add-ons', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  async function family() {
    const flight = await t.flight('MNL → DEN');
    const people = [await t.traveler('Dad'), await t.traveler('Mom'), await t.traveler('Kid 1'), await t.traveler('Kid 2')];
    return { flight, people };
  }

  async function expediaBooking(extra: Record<string, unknown> = {}) {
    const { flight, people } = await family();
    const res = await t.post('/bookings', {
      elementIds: [flight], travelerIds: people,
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', advertisedPriceCash: 725,
      journeyPrices: [{ elementId: flight, priceCash: 724.99 }],
      addons: [{ label: ' Trip Protection Plus ', priceCash: 68.44 }],
      ...extra,
    });
    return { res, flight, people };
  }

  it('stores the booking site, references, advertised price and add-ons, and adds them for every traveler', async () => {
    const { res } = await expediaBooking();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', advertisedPriceCash: 725,
      addons: [PROTECTION], dueAtBookingCash: 3173.72,
    });
  });

  it('returns an empty add-on list for bookings without add-ons', async () => {
    const { flight, people } = await family();
    const res = await t.post('/bookings', { elementIds: [flight], travelerIds: people, journeyPrices: [{ elementId: flight, priceCash: 100 }] });
    expect(res.body.addons).toEqual([]);
    expect(res.body.dueAtBookingCash).toBe(400);
  });

  it('replaces add-ons on PATCH and keeps them when the request leaves them out', async () => {
    const { res } = await expediaBooking();
    const id = res.body.id;
    const kept = await t.patch(`/bookings/${id}`, { notes: 'Window seats' });
    expect(kept.body.addons).toEqual([PROTECTION]);
    const replaced = await t.patch(`/bookings/${id}`, { addons: [{ label: 'Bags', priceCash: 35 }, PROTECTION] });
    expect(replaced.status).toBe(200);
    expect(replaced.body.addons).toEqual([{ label: 'Bags', priceCash: 35 }, PROTECTION]);
    expect(replaced.body.dueAtBookingCash).toBe(3313.72);
    const cleared = await t.patch(`/bookings/${id}`, { addons: [] });
    expect(cleared.body.addons).toEqual([]);
    expect(cleared.body.dueAtBookingCash).toBe(2899.96);
  });

  it('re-derives dues with the new traveler count', async () => {
    const { res, people } = await expediaBooking();
    const updated = await t.patch(`/bookings/${res.body.id}`, { travelerIds: people.slice(0, 3) });
    expect(updated.body.dueAtBookingCash).toBe(2380.29);
  });

  it('counts add-ons on a booking without per-person prices', async () => {
    const { flight, people } = await family();
    const res = await t.post('/bookings', { elementIds: [flight], travelerIds: people.slice(0, 2), addons: [PROTECTION] });
    expect(res.status).toBe(201);
    expect(res.body.dueAtBookingCash).toBe(136.88);
  });

  it('records a first payment of the add-on-inclusive total', async () => {
    const { res } = await expediaBooking({ firstTransaction: { transactionDate: '2026-12-01' } });
    expect(res.status).toBe(201);
    expect(res.body.actualTotalCash).toBe(3173.72);
  });

  it('rejects invalid add-ons and add-ons on a stay', async () => {
    const { flight, people } = await family();
    const bad = await t.post('/bookings', { elementIds: [flight], travelerIds: people, addons: [{ label: '', priceCash: 5 }] });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Each add-on needs a name');
    const stay = await t.stay({ status: 'booked' });
    const stayBooking = await t.stayBooking(stay.body.id);
    const onStay = await t.patch(`/bookings/${stayBooking.id}`, { addons: [PROTECTION] });
    expect(onStay.status).toBe(400);
    expect(onStay.body.error).toBe('Add-ons are only for flight bookings');
  });

  it('deletes add-ons with the booking', async () => {
    const { res } = await expediaBooking();
    expect((await t.del(`/bookings/${res.body.id}`)).status).toBe(204);
    const { getDb } = await import('../db');
    const db = await getDb();
    expect(await db.get('SELECT COUNT(*) AS n FROM booking_addons')).toEqual({ n: 0 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run server/__tests__/bookingAddons.routes.test.ts`
Expected: FAIL — `addons` is `undefined` in responses and dues miss the add-ons (e.g. `expected 2899.96 to be 3173.72`).

If the stay test fails because `t.stay({ status: 'booked' })` creates no booking, read `server/__tests__/helpers/tripApp.ts` and the element-create route and adjust only the test setup, not the add-on assertions.

- [ ] **Step 3: Repository changes (`server/repositories/bookingRepository.ts`)**

1. Import (top of file, after the journeyPrices import):

```ts
import { BookingAddon, normalizeAddons, withAddonDues } from '../utils/bookingAddons';
```

2. In `interface Booking`, after `coupons: BookingCoupon[];` add `addons: BookingAddon[];`. In both `CreateBookingInput` and `UpdateBookingInput`, after `journeyPrices?: JourneyPriceInput[];` add `addons?: BookingAddon[];`.

3. After `readJourneyPrices`, add:

```ts
async function readAddons(db: any, bookingId: string): Promise<BookingAddon[]> {
  const rows = await db.all('SELECT label, price_cash AS priceCash FROM booking_addons WHERE booking_id = ? ORDER BY position', [bookingId]);
  return rows.map((r: any) => ({ label: r.label, priceCash: r.priceCash }));
}
```

4. In `createBooking`, after `if (input.journeyPrices !== undefined) await this.writeJourneyPrices(db, id, input.journeyPrices);` add:

```ts
      await this.writeAddons(db, id, input.addons);
```

5. Add the writer next to `writeJourneyPrices`:

```ts
  private async writeAddons(db: any, bookingId: string, addons: BookingAddon[] | undefined): Promise<void> {
    if (addons === undefined) return;
    await db.run('DELETE FROM booking_addons WHERE booking_id = ?', [bookingId]);
    for (const [i, a] of normalizeAddons(addons).entries()) {
      await db.run('INSERT INTO booking_addons (id, booking_id, label, price_cash, position) VALUES (?, ?, ?, ?, ?)',
        [uuidv4(), bookingId, a.label, a.priceCash, i]);
    }
    await this.recomputeDues(db, bookingId);
  }
```

6. `pruneJourneyPrices`: replace the first two lines

```ts
    const { n } = await db.get('SELECT COUNT(*) AS n FROM booking_journey_prices WHERE booking_id = ?', [bookingId]);
    if (n === 0) return;
```

with

```ts
    // Bookings with neither prices nor add-ons keep their typed dues.
    const { n } = await db.get(
      `SELECT (SELECT COUNT(*) FROM booking_journey_prices WHERE booking_id = ?)
            + (SELECT COUNT(*) FROM booking_addons WHERE booking_id = ?) AS n`, [bookingId, bookingId]);
    if (n === 0) return;
```

and update its comment to `// Drops prices for flights/travelers no longer on the booking; recomputes dues if it has prices or add-ons.`

7. `recomputeDues`: replace its final `await db.run(...)` (the non-activity `UPDATE`, after the `if (activity) { ... return; }` block) with:

```ts
    const flightDues = withAddonDues(dues, await readAddons(db, bookingId), travelers.length);
    await db.run(
      `UPDATE bookings SET due_at_booking_cash = ?, due_at_booking_points = ?, due_later_cash = NULL, pay_at = 'booking',
              updated_at = datetime('now') WHERE id = ?`,
      [flightDues.dueAtBookingCash, flightDues.dueAtBookingPoints, bookingId]);
```

Update the comment above `recomputeDues` so it starts `// Flight dues are derived from the per-person prices plus add-ons for every traveler.` (keep the rest).

8. `updateBooking`: after the line `else if (elementIds || travelerIds) await this.pruneJourneyPrices(db, id);` add:

```ts
      await this.writeAddons(db, id, updates.addons);
```

9. `deleteBooking`: after `await db.run(\`DELETE FROM booking_coupons WHERE booking_id = ?\`, [id]);` add:

```ts
      await db.run(`DELETE FROM booking_addons WHERE booking_id = ?`, [id]);
```

10. `hydrate`: after `journeyPrices,` in the returned object add `addons: await readAddons(db, row.id),`.

11. `recomputeDuesForElement` (deleting a flight re-derives dues): bookings with add-ons but no prices must be included too. Replace its `WHERE` clause's last condition

```sql
       WHERE bl.element_id = ? AND EXISTS (SELECT 1 FROM booking_journey_prices jp WHERE jp.booking_id = bl.booking_id)`,
```

with

```sql
       WHERE bl.element_id = ? AND (EXISTS (SELECT 1 FROM booking_journey_prices jp WHERE jp.booking_id = bl.booking_id)
         OR EXISTS (SELECT 1 FROM booking_addons ba WHERE ba.booking_id = bl.booking_id))`,
```

- [ ] **Step 4: Route changes (`server/routes/tripRoutes.ts`)**

1. Imports — after the `journeyPrices` import line add:

```ts
import { BookingAddon, addonsError, normalizeAddons, withAddonDues } from '../utils/bookingAddons';
```

2. After `checkJourneyPrices` add:

```ts
// Validates `addons` (flights only). `value` is the normalized list, or undefined when the request leaves add-ons alone.
function checkAddons(value: unknown, kind: string): { error?: string; value?: BookingAddon[] } {
  if (value === undefined) return {};
  const error = addonsError(value, kind);
  return error ? { error } : { value: normalizeAddons(value as BookingAddon[]) };
}

// A flight booking's dues once the request is applied: its per-person prices plus add-ons for every traveler.
function flightDuesWithAddons(
  body: any, current: Booking | null, elementIds: string[], travelerIds: string[], addons: BookingAddon[],
): { dueAtBookingCash: number | null; dueAtBookingPoints: number | null } {
  const prices = body.journeyPrices !== undefined
    ? normalizeJourneyPrices(body.journeyPrices as JourneyPriceInput[])
    : pruneJourneyPrices(current?.journeyPrices ?? [], elementIds, travelerIds);
  return withAddonDues(journeyDues(prices, travelerIds), addons, travelerIds.length);
}
```

3. In `POST /:tripId/bookings`, replace

```ts
    const first = parseFirstTransaction(req.body.firstTransaction, prices.dues ?? req.body);
```

with

```ts
    const addons = checkAddons(req.body.addons, kind);
    if (addons.error) return res.status(400).json({ error: addons.error });
    const dues = addons.value?.length
      ? flightDuesWithAddons(req.body, null, elementIds, travelerIds ?? [], addons.value)
      : prices.dues ?? req.body;
    const first = parseFirstTransaction(req.body.firstTransaction, dues);
```

and in the `bookingService.createBooking(...)` input object, after the `journeyPrices` spread add:

```ts
      ...(addons.value !== undefined ? { addons: addons.value } : {}),
```

4. In `PATCH /:tripId/bookings/:id`, after `if (prices.error) return res.status(400).json({ error: prices.error });` add:

```ts
    const addons = checkAddons(req.body?.addons, kind);
    if (addons.error) return res.status(400).json({ error: addons.error });
```

and after `if (req.body?.journeyPrices !== undefined) updates.journeyPrices = req.body.journeyPrices;` add:

```ts
    if (addons.value !== undefined) updates.addons = addons.value;
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest --run server/__tests__/bookingAddons.routes.test.ts server/__tests__/bookingIntegrity.routes.test.ts server/__tests__/bookingStatus.routes.test.ts server/__tests__/firstTransactionOverride.routes.test.ts server/__tests__/activityBookings.routes.test.ts`
Expected: PASS.

- [ ] **Step 6: Type-check and commit**

Run the server type-check from "Conventions"; expect no output.

```bash
git add server/repositories/bookingRepository.ts server/routes/tripRoutes.ts server/__tests__/bookingAddons.routes.test.ts
git commit -m "feat(server): per-person add-ons on flight bookings count toward dues"
```

---

### Task 4: Add-ons on rebook and mark as booked

**Files:**
- Modify: `server/routes/tripRoutes.ts` (`lifecycleBookingError` ~line 1047, `lifecycleBookingInput` ~line 1074)
- Test: `server/__tests__/bookingAddons.routes.test.ts` (append)

- [ ] **Step 1: Write the failing tests** — append inside the `describe` block:

```ts
  it('rebooks with add-ons and a first payment of the add-on-inclusive total', async () => {
    const { res, flight } = await expediaBooking();
    const rebooked = await t.post(`/bookings/${res.body.id}/rebook`, {
      cancel: { cancelledAt: '2026-12-02' },
      booking: {
        bookingSite: 'Expedia', journeyPrices: [{ elementId: flight, priceCash: 700 }], addons: [PROTECTION],
        firstTransaction: { transactionDate: '2026-12-02' },
      },
    });
    expect(rebooked.status).toBe(201);
    expect(rebooked.body).toMatchObject({ bookingSite: 'Expedia', addons: [PROTECTION], dueAtBookingCash: 3073.76, actualTotalCash: 3073.76 });
  });

  it('keeps a planned booking\'s add-ons when marking it as booked', async () => {
    const { res } = await expediaBooking({ status: 'planned', confirmationNumber: null });
    const booked = await t.post(`/bookings/${res.body.id}/book`, { confirmationNumber: 'PRABC1', firstTransaction: { transactionDate: '2026-12-02' } });
    expect(booked.status).toBe(200);
    expect(booked.body).toMatchObject({ status: 'booked', addons: [PROTECTION], actualTotalCash: 3173.72 });
  });

  it('rejects invalid add-ons when rebooking', async () => {
    const { res } = await expediaBooking();
    const bad = await t.post(`/bookings/${res.body.id}/rebook`, { cancel: { cancelledAt: '2026-12-02' }, booking: { addons: [{ label: 'Bags', priceCash: -5 }] } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Add-on amounts must be 0 or more');
  });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run server/__tests__/bookingAddons.routes.test.ts`
Expected: FAIL — rebooked booking has `addons: []` / payment amounts exclude add-ons; bad add-ons return 201.

- [ ] **Step 3: Implement**

In `lifecycleBookingError`, replace

```ts
  const dues = prices.dues ?? duesAfterUpdate(body, current, travelerIds);
```

with

```ts
  const addons = checkAddons(body.addons, kind);
  if (addons.error) return { error: addons.error };
  const addonList = addons.value ?? current?.addons ?? [];
  const dues = kind === 'flight' && addonList.length > 0
    ? flightDuesWithAddons(body, current, elementIds, travelerIds, addonList)
    : prices.dues ?? duesAfterUpdate(body, current, travelerIds);
```

In `lifecycleBookingInput`, after the `journeyPrices` spread add:

```ts
    ...(body.addons !== undefined ? { addons: normalizeAddons(body.addons) } : {}),
```

(`lifecycleBookingInput` is only called after `lifecycleBookingError` succeeded, so `body.addons` is valid.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest --run server/__tests__/bookingAddons.routes.test.ts server/__tests__/bookingLifecycle.routes.test.ts server/services/bookingLifecycleService.test.ts server/repositories/bookingRepository.lifecycle.test.ts`
Expected: PASS.

- [ ] **Step 5: Type-check and commit**

```bash
git add server/routes/tripRoutes.ts server/__tests__/bookingAddons.routes.test.ts
git commit -m "feat(server): add-ons on rebook and mark as booked"
```

---

### Task 5: Client types and helpers

**Files:**
- Modify: `client/src/types/trip.ts`
- Modify: `client/src/utils/bookingLabels.ts`
- Create: `client/src/utils/bookingAddons.ts`, `client/src/utils/flightBookingInfo.ts`
- Test: `client/src/__tests__/bookingAddons.test.ts`, `client/src/__tests__/flightBookingInfo.test.ts`
- Modify: `vitest.config.ts` (add both test files)

- [ ] **Step 1: Types and sites (no behavior)**

In `client/src/types/trip.ts`, before `export interface Booking extends BookingMoneyFields {` add:

```ts
/** Per-person extra on a flight booking, charged for every traveler (e.g. "Trip Protection Plus"). */
export interface BookingAddon {
  label: string;
  priceCash: number;
}
```

In `interface Booking` after `journeyPrices?: JourneyPrice[];` add `addons?: BookingAddon[];`. In `CreateBookingPayload` after `journeyPrices?: JourneyPricePayload[];` add `addons?: BookingAddon[];`.

In `client/src/utils/bookingLabels.ts`, after `CAR_BOOKING_SITES` add:

```ts
export const FLIGHT_BOOKING_SITES = [
  'Expedia', 'Direct', 'Google Flights', 'Priceline', 'Kayak', 'Chase Travel', 'Amex Travel', 'Capital One Travel',
];
```

- [ ] **Step 2: Write the failing tests**

```ts
// client/src/__tests__/bookingAddons.test.ts
import { describe, it, expect } from 'vitest';
import { addonDraftsFrom, addonLines, addonPayload, addonsPerPerson, validateAddonDrafts, withAddonDues } from '../utils/bookingAddons';

const protection = { label: 'Trip Protection Plus', cash: '68.44' };

describe('add-on drafts', () => {
  it('round-trips stored add-ons', () => {
    expect(addonDraftsFrom([{ label: 'Trip Protection Plus', priceCash: 68.44 }])).toEqual([protection]);
    expect(addonDraftsFrom(undefined)).toEqual([]);
    expect(addonPayload([{ label: ' Trip Protection Plus ', cash: '68.44' }, { label: '', cash: '' }])).toEqual([
      { label: 'Trip Protection Plus', priceCash: 68.44 },
    ]);
  });

  it('validates rows, ignoring blank ones', () => {
    expect(validateAddonDrafts([protection, { label: ' ', cash: '' }])).toBeNull();
    expect(validateAddonDrafts([{ label: '', cash: '5' }])).toBe('Each add-on needs a name');
    expect(validateAddonDrafts([{ label: 'Bags', cash: '' }])).toBe('Add-on amounts must be 0 or more');
    expect(validateAddonDrafts([{ label: 'Bags', cash: '-1' }])).toBe('Add-on amounts must be 0 or more');
  });

  it('sums valid per-person amounts', () => {
    expect(addonsPerPerson([protection, { label: 'Bags', cash: '35' }, { label: 'Typo', cash: 'x' }])).toBe(103.44);
    expect(addonsPerPerson([])).toBe(0);
  });

  it('adds add-ons for every traveler to the cash due, like the server', () => {
    expect(withAddonDues({ dueAtBookingCash: 2899.96, dueAtBookingPoints: null }, [protection], 4))
      .toEqual({ dueAtBookingCash: 3173.72, dueAtBookingPoints: null });
    const none = { dueAtBookingCash: null, dueAtBookingPoints: null };
    expect(withAddonDues(none, [{ label: '', cash: '' }], 4)).toBe(none);
  });

  it('describes stored add-ons per person', () => {
    expect(addonLines({ addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }] })).toEqual(['Trip Protection Plus $68.44/person']);
    expect(addonLines({})).toEqual([]);
  });
});
```

```ts
// client/src/__tests__/flightBookingInfo.test.ts
import { describe, it, expect } from 'vitest';
import { Booking } from '../types/trip';
import { bookingReference, fareComparison, flightInfoFrom, flightInfoPayload, validateFlightInfo } from '../utils/flightBookingInfo';
import { JourneyGridValue } from '../utils/journeyPrices';

const booking = {
  bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', loyaltyProgram: null,
  advertisedPriceCash: 725, advertisedPricePoints: null,
} as Booking;

const grid = (...cash: string[]): JourneyGridValue => ({
  perTraveler: false,
  journeys: cash.map((c, i) => ({ elementId: `f${i}`, price: { cash: c, points: '' }, travelers: {} })),
});

describe('flight booking info', () => {
  it('fills the draft from a booking and back', () => {
    const info = flightInfoFrom(booking);
    expect(info).toEqual({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', loyaltyProgram: '', advertisedCash: '725', advertisedPoints: '',
    });
    expect(flightInfoPayload(info)).toEqual({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', loyaltyProgram: null,
      advertisedPriceCash: 725, advertisedPricePoints: null,
    });
    expect(flightInfoFrom(undefined).bookingSite).toBe('');
  });

  it('sends no itinerary or confirmation number for a new planned booking', () => {
    expect(flightInfoPayload(flightInfoFrom(booking), { references: false })).toMatchObject({ siteItineraryNumber: null, confirmationNumber: null });
  });

  it('validates the advertised price', () => {
    expect(validateFlightInfo({ ...flightInfoFrom(booking), advertisedCash: '-1' })).toBe('Amounts must be 0 or more');
    expect(validateFlightInfo({ ...flightInfoFrom(booking), advertisedPoints: '1.5' })).toBe('Points must be a whole number, 0 or more');
    expect(validateFlightInfo(flightInfoFrom(booking))).toBeNull();
  });

  it('compares the per-person fare with the advertised price', () => {
    expect(fareComparison(grid('724.99'), '725')).toBe('Fare $724.99/person vs advertised $725.00 (-$0.01)');
    expect(fareComparison(grid('400', '350'), '725')).toBe('Fare $750.00/person vs advertised $725.00 (+$25.00)');
    expect(fareComparison(grid('725'), '725')).toBe('Fare $725.00/person vs advertised $725.00 (same)');
    expect(fareComparison(grid(''), '725')).toBe('');
    expect(fareComparison(grid('724.99'), '')).toBe('');
  });

  it('joins the site itinerary # and the airline confirmation #', () => {
    expect(bookingReference(booking)).toBe('7212345 / PRABC1');
    expect(bookingReference({ siteItineraryNumber: null, confirmationNumber: 'ABC123' })).toBe('ABC123');
    expect(bookingReference({ siteItineraryNumber: null, confirmationNumber: null })).toBe('');
  });
});
```

Add both files to `vitest.config.ts` `include`, after `'client/src/__tests__/bookingDraft.test.ts', ...`:

```ts
      'client/src/__tests__/bookingAddons.test.ts', // Flight booking add-on drafts and dues
      'client/src/__tests__/flightBookingInfo.test.ts', // Flight booking site, references and advertised price
```

- [ ] **Step 3: Run to verify they fail**

Run: `npx vitest --run client/src/__tests__/bookingAddons.test.ts client/src/__tests__/flightBookingInfo.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 4: Implement**

```ts
// client/src/utils/bookingAddons.ts
import { Booking, BookingAddon } from '../types/trip';
import { formatMoney } from './money';

/** One add-on row as typed: name and cash per person. */
export interface AddonDraft {
  label: string;
  cash: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const isBlank = (d: AddonDraft) => !d.label.trim() && !d.cash.trim();
const amount = (d: AddonDraft): number | null => {
  const n = Number(d.cash);
  return d.cash.trim() && Number.isFinite(n) && n >= 0 ? n : null;
};

export function addonDraftsFrom(addons: BookingAddon[] | null | undefined): AddonDraft[] {
  return (addons ?? []).map(a => ({ label: a.label, cash: String(a.priceCash) }));
}

// Blank rows are ignored (and dropped by `addonPayload`).
export function validateAddonDrafts(drafts: AddonDraft[]): string | null {
  for (const d of drafts) {
    if (isBlank(d)) continue;
    if (!d.label.trim()) return 'Each add-on needs a name';
    if (amount(d) === null) return 'Add-on amounts must be 0 or more';
  }
  return null;
}

// Assumes validateAddonDrafts returned null.
export function addonPayload(drafts: AddonDraft[]): BookingAddon[] {
  return drafts.filter(d => !isBlank(d)).map(d => ({ label: d.label.trim(), priceCash: Number(d.cash) }));
}

export function addonsPerPerson(drafts: AddonDraft[]): number {
  return round2(drafts.reduce((sum, d) => sum + (amount(d) ?? 0), 0));
}

// Mirrors the server: add-ons are added to the cash due for every traveler.
export function withAddonDues<T extends { dueAtBookingCash: number | null; dueAtBookingPoints: number | null }>(
  dues: T, drafts: AddonDraft[], travelerCount: number,
): T {
  if (drafts.every(isBlank)) return dues;
  return { ...dues, dueAtBookingCash: round2((dues.dueAtBookingCash ?? 0) + addonsPerPerson(drafts) * travelerCount) };
}

// "Trip Protection Plus $68.44/person" for each stored add-on.
export function addonLines(booking: Pick<Booking, 'addons'>): string[] {
  return (booking.addons ?? []).map(a => `${a.label} ${formatMoney(a.priceCash)}/person`);
}
```

```ts
// client/src/utils/flightBookingInfo.ts
import { Booking } from '../types/trip';
import { JourneyGridValue } from './journeyPrices';
import { formatMoney } from './money';

/** A flight booking's references and advertised per-person price, as typed. */
export interface FlightBookingInfo {
  bookingSite: string;
  siteItineraryNumber: string;
  confirmationNumber: string;
  loyaltyProgram: string;
  advertisedCash: string;
  advertisedPoints: string;
}

const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const textOrNull = (v: string) => v.trim() || null;
const numOrNull = (v: string) => (v.trim() ? Number(v) : null);
const round2 = (n: number) => Math.round(n * 100) / 100;

export function flightInfoFrom(b?: Booking | null): FlightBookingInfo {
  return {
    bookingSite: b?.bookingSite ?? '',
    siteItineraryNumber: b?.siteItineraryNumber ?? '',
    confirmationNumber: b?.confirmationNumber ?? '',
    loyaltyProgram: b?.loyaltyProgram ?? '',
    advertisedCash: str(b?.advertisedPriceCash),
    advertisedPoints: str(b?.advertisedPricePoints),
  };
}

export function validateFlightInfo(info: FlightBookingInfo): string | null {
  const cash = Number(info.advertisedCash);
  if (info.advertisedCash.trim() && (!Number.isFinite(cash) || cash < 0)) return 'Amounts must be 0 or more';
  const points = Number(info.advertisedPoints);
  if (info.advertisedPoints.trim() && (!Number.isInteger(points) || points < 0)) return 'Points must be a whole number, 0 or more';
  return null;
}

// `references: false` (a new planned booking) sends no itinerary or confirmation number.
export function flightInfoPayload(info: FlightBookingInfo, { references = true }: { references?: boolean } = {}) {
  return {
    bookingSite: textOrNull(info.bookingSite),
    siteItineraryNumber: references ? textOrNull(info.siteItineraryNumber) : null,
    confirmationNumber: references ? textOrNull(info.confirmationNumber) : null,
    loyaltyProgram: textOrNull(info.loyaltyProgram),
    advertisedPriceCash: numOrNull(info.advertisedCash),
    advertisedPricePoints: numOrNull(info.advertisedPoints),
  };
}

// "Fare $724.99/person vs advertised $725.00 (-$0.01)"; '' unless both are entered. Fare = Σ the flights' cash per person.
export function fareComparison(grid: JourneyGridValue, advertisedCash: string): string {
  const advertised = Number(advertisedCash);
  if (!advertisedCash.trim() || !Number.isFinite(advertised)) return '';
  const cash = grid.journeys.map(j => j.price.cash.trim()).filter(Boolean).map(Number);
  if (cash.length === 0 || cash.some(n => !Number.isFinite(n))) return '';
  const fare = round2(cash.reduce((sum, n) => sum + n, 0));
  const diff = round2(fare - advertised);
  const delta = diff === 0 ? 'same' : `${diff > 0 ? '+' : '-'}${formatMoney(Math.abs(diff))}`;
  return `Fare ${formatMoney(fare)}/person vs advertised ${formatMoney(advertised)} (${delta})`;
}

// "7212345 / PRABC1": the booking site's itinerary # then the airline's confirmation #.
export function bookingReference(b: Pick<Booking, 'siteItineraryNumber' | 'confirmationNumber'>): string {
  return [b.siteItineraryNumber, b.confirmationNumber].filter(Boolean).join(' / ');
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest --run client/src/__tests__/bookingAddons.test.ts client/src/__tests__/flightBookingInfo.test.ts`
Expected: PASS.

- [ ] **Step 6: Type-check and commit**

```bash
git add client/src/types/trip.ts client/src/utils/bookingLabels.ts client/src/utils/bookingAddons.ts client/src/utils/flightBookingInfo.ts \
  client/src/__tests__/bookingAddons.test.ts client/src/__tests__/flightBookingInfo.test.ts vitest.config.ts
git commit -m "feat(client): flight booking add-on and booking-info helpers"
```

---

### Task 6: Flight booking field components and grid total

**Files:**
- Create: `client/src/components/FlightBookingFields.tsx`
- Modify: `client/src/components/JourneyPriceGrid.tsx`
- Test: `client/src/__tests__/FlightBookingFields.test.tsx`; extend `client/src/__tests__/JourneyPriceGrid.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

```tsx
// client/src/__tests__/FlightBookingFields.test.tsx
/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { AdvertisedPriceFields, BookingAddonsEditor, FlightBookingSection } from '../components/FlightBookingFields';
import { AddonDraft } from '../utils/bookingAddons';
import { FlightBookingInfo, flightInfoFrom } from '../utils/flightBookingInfo';

let info: FlightBookingInfo;
let addons: AddonDraft[];

function InfoHarness({ planned = false }: { planned?: boolean }) {
  const [value, setValue] = useState(flightInfoFrom(undefined));
  info = value;
  return (
    <>
      <FlightBookingSection value={value} onChange={setValue} planned={planned} />
      <AdvertisedPriceFields value={value} onChange={setValue} comparison="Fare $724.99/person vs advertised $725.00 (-$0.01)" />
    </>
  );
}

function AddonsHarness() {
  const [value, setValue] = useState<AddonDraft[]>([]);
  addons = value;
  return <BookingAddonsEditor value={value} onChange={setValue} />;
}

describe('FlightBookingFields', () => {
  afterEach(() => cleanup());

  it('edits the booking site, references and advertised price', () => {
    renderWithMantine(<InfoHarness />);
    fireEvent.change(screen.getByLabelText('Booking site'), { target: { value: 'Expedia' } });
    fireEvent.change(screen.getByLabelText('Site itinerary #'), { target: { value: '7212345' } });
    fireEvent.change(screen.getByLabelText('Airline confirmation #'), { target: { value: 'PRABC1' } });
    fireEvent.change(screen.getByLabelText('Advertised per person (cash)'), { target: { value: '725' } });
    expect(info).toMatchObject({ bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', advertisedCash: '725' });
    expect(screen.getByText('Fare $724.99/person vs advertised $725.00 (-$0.01)')).toBeTruthy();
  });

  it('hides the itinerary and confirmation numbers for a planned booking', () => {
    renderWithMantine(<InfoHarness planned />);
    expect(screen.queryByLabelText('Site itinerary #')).toBeNull();
    expect(screen.queryByLabelText('Airline confirmation #')).toBeNull();
    expect(screen.getByLabelText('Booking site')).toBeTruthy();
  });

  it('adds, edits and removes add-ons', () => {
    renderWithMantine(<AddonsHarness />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add-on' }));
    fireEvent.change(screen.getByLabelText('Add-on 1 name'), { target: { value: 'Trip Protection Plus' } });
    fireEvent.change(screen.getByLabelText('Add-on 1 cash'), { target: { value: '68.44' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Add-on' }));
    expect(addons).toEqual([{ label: 'Trip Protection Plus', cash: '68.44' }, { label: '', cash: '' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove add-on 2' }));
    expect(addons).toEqual([{ label: 'Trip Protection Plus', cash: '68.44' }]);
  });
});
```

In `client/src/__tests__/JourneyPriceGrid.test.tsx`, let the existing `Harness` pass the two new props through:

```tsx
function Harness({ previous, extraTravelers, addonsPerPerson, extras }: {
  previous?: JourneyPrice[]; extraTravelers?: number; addonsPerPerson?: number; extras?: React.ReactNode;
}) {
  const [value, setValue] = useState<JourneyGridValue>(() => gridFromBooking(null, ['out', 'back'], ['dad', 'mom']));
  return (
    <JourneyPriceGrid value={value} onChange={setValue} flights={flights} travelers={people} previous={previous}
      extraTravelers={extraTravelers} addonsPerPerson={addonsPerPerson} extras={extras} />
  );
}
```

and add inside `describe('JourneyPriceGrid', …)`:

```tsx
  it('includes per-person add-ons in the total and renders extras above it', () => {
    renderWithMantine(<Harness addonsPerPerson={68.44} extras={<p>Add-ons here</p>} />);
    fireEvent.change(screen.getByLabelText('MCI → SAN cash'), { target: { value: '724.99' } });
    expect(screen.getByText('Total (2 travelers): $1,586.86')).toBeTruthy();
    expect(screen.getByText('Add-ons here')).toBeTruthy();
  });
```

Add to `vitest.config.ts` after the `JourneyPriceGrid.test.tsx` entry:

```ts
      'client/src/__tests__/FlightBookingFields.test.tsx', // Flight booking site/references, advertised price, add-ons editor
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run client/src/__tests__/FlightBookingFields.test.tsx client/src/__tests__/JourneyPriceGrid.test.tsx`
Expected: FAIL — module not found; total shows `$2,899.96`.

- [ ] **Step 3: Implement the components**

```tsx
// client/src/components/FlightBookingFields.tsx
import { useId } from 'react';
import { ActionIcon, Autocomplete, Button, Group, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { FLIGHT_BOOKING_SITES } from '../utils/bookingLabels';
import { AddonDraft } from '../utils/bookingAddons';
import { FlightBookingInfo } from '../utils/flightBookingInfo';

interface InfoProps {
  value: FlightBookingInfo;
  onChange: (value: FlightBookingInfo) => void;
}

// Booking site, its itinerary #, the airline's confirmation # and loyalty program. `planned` hides the two numbers.
export function FlightBookingSection({ value, onChange, planned = false }: InfoProps & { planned?: boolean }) {
  const uid = useId();
  const set = (patch: Partial<FlightBookingInfo>) => onChange({ ...value, ...patch });
  return (
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
      <Autocomplete id={`${uid}-site`} label="Booking site" data={FLIGHT_BOOKING_SITES} value={value.bookingSite}
        onChange={bookingSite => set({ bookingSite })} />
      {!planned && (
        <TextInput id={`${uid}-itin`} label="Site itinerary #" value={value.siteItineraryNumber}
          onChange={e => set({ siteItineraryNumber: e.currentTarget.value })} />
      )}
      {!planned && (
        <TextInput id={`${uid}-conf`} label="Airline confirmation #" value={value.confirmationNumber}
          onChange={e => set({ confirmationNumber: e.currentTarget.value })} />
      )}
      <TextInput id={`${uid}-loyalty`} label="Loyalty program" value={value.loyaltyProgram}
        onChange={e => set({ loyaltyProgram: e.currentTarget.value })} />
    </SimpleGrid>
  );
}

// What the booking site advertised per person, and how the fare entered below compares.
export function AdvertisedPriceFields({ value, onChange, comparison }: InfoProps & { comparison: string }) {
  const set = (patch: Partial<FlightBookingInfo>) => onChange({ ...value, ...patch });
  return (
    <Stack gap={4}>
      <Text size="sm" fw={600}>Advertised per person</Text>
      <SimpleGrid cols={2} spacing="xs">
        <TextInput label="Points" aria-label="Advertised per person (points)" type="number" step="1" size="xs"
          value={value.advertisedPoints} onChange={e => set({ advertisedPoints: e.currentTarget.value })} />
        <TextInput label="Cash" aria-label="Advertised per person (cash)" type="number" step="0.01" size="xs"
          value={value.advertisedCash} onChange={e => set({ advertisedCash: e.currentTarget.value })} />
      </SimpleGrid>
      {comparison && <Text size="xs" c="dimmed">{comparison}</Text>}
    </Stack>
  );
}

// Named per-person extras (e.g. "Trip Protection Plus"), charged for every traveler.
export function BookingAddonsEditor({ value, onChange }: { value: AddonDraft[]; onChange: (value: AddonDraft[]) => void }) {
  const setRow = (index: number, patch: Partial<AddonDraft>) => onChange(value.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  return (
    <Stack gap={4}>
      <Text size="sm" fw={600}>Add-ons per person</Text>
      {value.map((d, i) => (
        <Group key={i} gap="xs" align="flex-end" wrap="nowrap">
          <TextInput style={{ flex: 2 }} size="xs" label="Name" aria-label={`Add-on ${i + 1} name`} placeholder="Trip protection"
            value={d.label} onChange={e => setRow(i, { label: e.currentTarget.value })} />
          <TextInput style={{ flex: 1 }} size="xs" label="Cash" aria-label={`Add-on ${i + 1} cash`} type="number" step="0.01"
            value={d.cash} onChange={e => setRow(i, { cash: e.currentTarget.value })} />
          <ActionIcon variant="subtle" color="red" aria-label={`Remove add-on ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      ))}
      <Button variant="light" size="compact-xs" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...value, { label: '', cash: '' }])}>
        + Add-on
      </Button>
    </Stack>
  );
}
```

- [ ] **Step 4: Update `JourneyPriceGrid`**

1. `import { ReactNode } from 'react';` at the top.
2. Add props to `JourneyPriceGridProps`:

```ts
  /** Cash per traveler added to the total (flight add-ons). */
  addonsPerPerson?: number;
  /** Rendered above the total line (e.g. the add-ons editor). */
  extras?: ReactNode;
```

3. Destructure `addonsPerPerson = 0, extras` and replace `const total = gridTotals(value, countIds);` with:

```ts
  const base = gridTotals(value, countIds);
  const n = countIds.length;
  const totalLabel = formatPrice(Math.round((base.cash + addonsPerPerson * n) * 100) / 100, base.points);
```

(remove the old `const n = countIds.length;` line), render `{extras}` right before the total `<Text>`, and change the total text to `` `Total (${n} traveler${n === 1 ? '' : 's'}): ${totalLabel || '$0.00'}` ``.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest --run client/src/__tests__/FlightBookingFields.test.tsx client/src/__tests__/JourneyPriceGrid.test.tsx client/src/__tests__/ActivityForm.test.tsx`
Expected: PASS. (If `ActivityForm.test.tsx` is not a file in the repo, drop it from the command.)

- [ ] **Step 6: Type-check and commit**

```bash
git add client/src/components/FlightBookingFields.tsx client/src/components/JourneyPriceGrid.tsx \
  client/src/__tests__/FlightBookingFields.test.tsx client/src/__tests__/JourneyPriceGrid.test.tsx vitest.config.ts
git commit -m "feat(client): flight booking fields, add-ons editor, add-ons in grid total"
```

---

### Task 7: `BookingForm` uses the new fields

**Files:**
- Modify: `client/src/components/BookingForm.tsx`
- Test: `client/src/__tests__/BookingCard.test.tsx`

- [ ] **Step 1: Write the failing test and update stale expectations**

In `BookingCard.test.tsx`:

1. Replace every `getByLabelText('Confirmation number')` / `queryByLabelText('Confirmation number')` **in flight-booking form tests** with `'Airline confirmation #'` (lines ~135, ~163, ~313). Leave the cancelled-booking assertion at ~427 as `'Confirmation number'` → change it to `'Airline confirmation #'` too (it must still be absent).
2. In "creates a booking with smart defaults…", the exact `createBooking` payload becomes:

```ts
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', {
      confirmationNumber: 'NEW1', loyaltyProgram: null, notes: null, status: 'booked',
      bookingSite: null, siteItineraryNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
      journeyPrices: [{ elementId: 'el-1', priceCash: null, pricePoints: null }], addons: [],
      elementIds: ['el-1'], travelerIds: ['p2', 'p3'],
    }));
```

3. In "saves one per-person price per ticked flight", replace `expect(screen.queryByLabelText(/Advertised price per person/)).toBeNull();` with `expect(screen.getByLabelText('Advertised per person (cash)')).toBeTruthy();`.
4. In "shows a legacy booking's stored total…", the text becomes `'Current total $824.40 (entered as a total). Entering per-person prices or add-ons replaces it.'`.
5. Add a new test:

```tsx
  it('records an Expedia booking: site, itinerary #, advertised price, fare and add-ons', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('Booking site'), 'Expedia');
    await user.type(screen.getByLabelText('Site itinerary #'), '7212345');
    await user.type(screen.getByLabelText('Airline confirmation #'), 'PRABC1');
    await user.type(screen.getByLabelText('Advertised per person (cash)'), '725');
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '724.99');
    expect(screen.getByText('Fare $724.99/person vs advertised $725.00 (-$0.01)')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '+ Add-on' }));
    await user.type(screen.getByLabelText('Add-on 1 name'), 'Trip Protection Plus');
    await user.type(screen.getByLabelText('Add-on 1 cash'), '68.44');
    expect(screen.getByText('Total (2 travelers): $1,586.86')).toBeTruthy();
    expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('1586.86');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', advertisedPriceCash: 725,
      journeyPrices: [{ elementId: 'el-1', priceCash: 724.99, pricePoints: null }],
      addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }],
    })));
  }, 20000);

  it('blocks an add-on without a name', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.click(screen.getByRole('button', { name: '+ Add-on' }));
    await user.type(screen.getByLabelText('Add-on 1 cash'), '10');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    expect(await screen.findByText('Each add-on needs a name')).toBeTruthy();
    expect(api.createBooking).not.toHaveBeenCalled();
  }, 15000);
```

- [ ] **Step 2: Run to verify the new tests fail**

Run: `npx vitest --run client/src/__tests__/BookingCard.test.tsx`
Expected: FAIL — no "Booking site" / "Airline confirmation #" fields.

- [ ] **Step 3: Implement in `BookingForm.tsx`**

1. Imports — remove `SimpleGrid, TextInput` only if no longer used (the "+ New traveler" input still uses `TextInput`); add:

```ts
import { AdvertisedPriceFields, BookingAddonsEditor, FlightBookingSection } from './FlightBookingFields';
import { AddonDraft, addonDraftsFrom, addonPayload, addonsPerPerson, validateAddonDrafts, withAddonDues } from '../utils/bookingAddons';
import { fareComparison, flightInfoFrom, flightInfoPayload, validateFlightInfo } from '../utils/flightBookingInfo';
```

2. Replace the `confirmationNumber` and `loyaltyProgram` `useState` lines with:

```ts
  const [info, setInfo] = useState(() => flightInfoFrom(booking));
  const [addons, setAddons] = useState<AddonDraft[]>(() => addonDraftsFrom(booking?.addons));
```

3. Replace `const dues = gridDues(priced, [...travelerIds, ...(extraTravelers ? ['__new'] : [])]);` with:

```ts
  const dueIds = [...travelerIds, ...(extraTravelers ? ['__new'] : [])];
  const dues = withAddonDues(gridDues(priced, dueIds), addons, dueIds.length);
```

4. In `save`, replace the `priceProblem` line with:

```ts
    const priceProblem = validateGrid(priced) ?? validateFlightInfo(info) ?? validateAddonDrafts(addons)
      ?? (offerPayment ? validateFirstPayment(firstPayment) : null);
```

and replace the `sendPrices` line (keep the `pricesEntered` line — `dues` now includes add-ons, so entering an add-on counts) with:

```ts
    const addonList = addonPayload(addons);
    const sendPrices = !booking || pricesEntered || (booking.journeyPrices?.length ?? 0) > 0 || (booking.addons?.length ?? 0) > 0;
```

5. Replace the payload's first two keys (`confirmationNumber`, `loyaltyProgram`) with `...flightInfoPayload(info, { references: !(planned && !booking) }),` and the prices spread with `...(sendPrices ? { journeyPrices: gridPayload(priced), addons: addonList } : {}),`.

6. JSX: replace the `<SimpleGrid>…</SimpleGrid>` holding Confirmation number / Loyalty program with:

```tsx
      <FlightBookingSection value={info} onChange={setInfo} planned={planned} />
```

replace the `<Box mt="sm"><JourneyPriceGrid … /></Box>` block with:

```tsx
      <Box mt="sm">
        <AdvertisedPriceFields value={info} onChange={setInfo} comparison={fareComparison(priced, info.advertisedCash)} />
      </Box>
      <Box mt="sm">
        <JourneyPriceGrid
          value={priced}
          onChange={next => setGrid(mergeGrid(grid, next))}
          flights={flights}
          travelers={participants.filter(p => travelerIds.includes(p.id))}
          extraTravelers={extraTravelers}
          addonsPerPerson={addonsPerPerson(addons)}
          extras={<BookingAddonsEditor value={addons} onChange={setAddons} />}
        />
      </Box>
```

and change the legacy hint text to `Current total {storedTotalLabel} (entered as a total). Entering per-person prices or add-ons replaces it.`

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest --run client/src/__tests__/BookingCard.test.tsx client/src/__tests__/FlightBookingFields.test.tsx`
Expected: PASS.

- [ ] **Step 5: Type-check and commit**

```bash
git add client/src/components/BookingForm.tsx client/src/__tests__/BookingCard.test.tsx
git commit -m "feat(client): booking site, itinerary #, advertised price and add-ons on the flight booking form"
```

---

### Task 8: Rebook and mark-as-booked flight fields

**Files:**
- Modify: `client/src/utils/newBookingDraft.ts`, `client/src/components/NewBookingFields.tsx`
- Test: `client/src/__tests__/RebookModal.test.tsx`, `client/src/__tests__/MarkBookedModal.test.tsx`

- [ ] **Step 1: Update tests**

In `RebookModal.test.tsx`: replace `'Confirmation number'` with `'Airline confirmation #'` (3 places). In the first flight test the expected `booking` payload becomes:

```ts
      booking: {
        confirmationNumber: 'NEW1', loyaltyProgram: 'Rapid Rewards',
        bookingSite: null, siteItineraryNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
        journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 12000 }], addons: [],
        firstTransaction: { transactionDate: today, paymentMethodId: null },
      },
```

(If `flightBooking` in that file has `advertisedPriceCash` set, expect that value instead of `null` — read the fixture.) Add a test:

```tsx
  it('copies the booking site, advertised price and add-ons, but not the itinerary #', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal({
      ...flightBooking, bookingSite: 'Expedia', siteItineraryNumber: '7212345', advertisedPriceCash: 725,
      addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }],
    }, [flight]);
    expect(((await screen.findByLabelText('Booking site')) as HTMLInputElement).value).toBe('Expedia');
    expect((screen.getByLabelText('Site itinerary #') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Add-on 1 name') as HTMLInputElement).value).toBe('Trip Protection Plus');
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalledWith('trip-1', flightBooking.id, expect.objectContaining({
      booking: expect.objectContaining({
        bookingSite: 'Expedia', siteItineraryNumber: null, advertisedPriceCash: 725,
        addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }],
      }),
    })));
  });
```

In `MarkBookedModal.test.tsx`: replace `'Confirmation number'` with `'Airline confirmation #'` and the expected flight payload with:

```ts
      confirmationNumber: 'NEW1', loyaltyProgram: null,
      bookingSite: null, siteItineraryNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
      journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 12000 }], addons: [],
      firstTransaction: { transactionDate: todayLocal(), paymentMethodId: null },
```

(again, use the fixture's `advertisedPriceCash` if `base` sets one).

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx`
Expected: FAIL — label "Airline confirmation #" not found.

- [ ] **Step 3: Implement `newBookingDraft.ts`**

1. Imports: add

```ts
import { AddonDraft, addonDraftsFrom, addonPayload, validateAddonDrafts, withAddonDues } from './bookingAddons';
import { FlightBookingInfo, flightInfoFrom, flightInfoPayload, validateFlightInfo } from './flightBookingInfo';
```

2. `FlightBookingDraft`: replace `confirmationNumber: string; loyaltyProgram: string;` with `info: FlightBookingInfo; addons: AddonDraft[];`.

3. In `newBookingDraft`, the flight return becomes:

```ts
  const info = flightInfoFrom(booking);
  return {
    kind: 'flight',
    info: fresh ? { ...info, confirmationNumber: '', siteItineraryNumber: '' } : info,
    addons: addonDraftsFrom(booking.addons),
    grid: gridFromBooking(booking, journeyIds, booking.travelerIds),
    travelerIds: booking.travelerIds,
    first: emptyFirstPayment(),
  };
```

4. `newBookingDues` flight line: `return withAddonDues(gridDues(d.grid, d.travelerIds), d.addons, d.travelerIds.length);`

5. `validateNewBooking` flight line: `const problem = validateGrid(d.grid) ?? validateFlightInfo(d.info) ?? validateAddonDrafts(d.addons) ?? validateFirstPayment(d.first);`

6. `newBookingPayload` flight return:

```ts
  return {
    ...flightInfoPayload(d.info),
    journeyPrices: gridPayload(d.grid),
    addons: addonPayload(d.addons),
    ...(firstTransaction ? { firstTransaction } : {}),
  };
```

- [ ] **Step 4: Implement `NewBookingFields.tsx` flight branch**

Replace the flight branch's `<SimpleGrid>…</SimpleGrid>` and `<JourneyPriceGrid … />` with:

```tsx
      <FlightBookingSection value={current.info} onChange={info => onChange({ ...current, info })} />
      {previousTotal && <Text size="xs" c="dimmed">{`Was ${previousTotal} total`}</Text>}
      <AdvertisedPriceFields value={current.info} onChange={info => onChange({ ...current, info })}
        comparison={fareComparison(current.grid, current.info.advertisedCash)} />
      <JourneyPriceGrid
        value={current.grid}
        onChange={grid => onChange({ ...current, grid })}
        flights={sortFlightsByDate(elements)}
        travelers={participants.filter(p => current.travelerIds.includes(p.id))}
        previous={previous}
        addonsPerPerson={addonsPerPerson(current.addons)}
        extras={<BookingAddonsEditor value={current.addons} onChange={addons => onChange({ ...current, addons })} />}
      />
```

(keep the existing `previousTotal` line only once), with imports:

```ts
import { AdvertisedPriceFields, BookingAddonsEditor, FlightBookingSection } from './FlightBookingFields';
import { addonsPerPerson } from '../utils/bookingAddons';
import { fareComparison } from '../utils/flightBookingInfo';
```

and drop `SimpleGrid, TextInput` from the Mantine import if unused.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest --run client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx client/src/__tests__/NewBookingFields.car.test.tsx client/src/__tests__/ElementActions.test.tsx`
Expected: PASS.

- [ ] **Step 6: Type-check and commit**

```bash
git add client/src/utils/newBookingDraft.ts client/src/components/NewBookingFields.tsx \
  client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx
git commit -m "feat(client): booking site, advertised price and add-ons when rebooking or marking a flight booked"
```

---

### Task 9: Show the site, itinerary # and add-ons

**Files:**
- Modify: `client/src/components/BookingBlock.tsx`, `client/src/utils/flightRows.ts`
- Test: `client/src/__tests__/BookingCard.test.tsx`, `client/src/__tests__/flightRows.test.ts`

- [ ] **Step 1: Write the failing tests**

`BookingCard.test.tsx`:

```tsx
  it('shows the booking site, itinerary # with the confirmation, and add-ons', async () => {
    renderCard({ bookings: [makeBooking({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1',
      addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }],
    })] });
    expect(screen.getByText('7212345 / PRABC1')).toBeTruthy();
    expect(screen.getByText('Expedia')).toBeTruthy();
    expect(screen.getByText('Trip Protection Plus $68.44/person')).toBeTruthy();
    await screen.findAllByText(/no transactions yet/i);
  });
```

`flightRows.test.ts`, inside `describe('buildFlightRows', …)`:

```ts
  it('shows the site itinerary # before the airline confirmation', () => {
    const viaExpedia = booking('b5', ['el-1'], { confirmationNumber: 'PRABC1', siteItineraryNumber: '7212345' });
    expect(buildFlightRows([outbound], [viaExpedia])[0].confirmation).toBe('7212345 / PRABC1');
  });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run client/src/__tests__/BookingCard.test.tsx client/src/__tests__/flightRows.test.ts`
Expected: FAIL — header shows `PRABC1` only; row confirmation is `PRABC1`.

- [ ] **Step 3: Implement**

`flightRows.ts`: `import { bookingReference } from './flightBookingInfo';` and replace

```ts
      const confirmations = shown
        .map(b => b.confirmationNumber)
        .filter((c): c is string => Boolean(c));
```

with

```ts
      const confirmations = shown.map(bookingReference).filter(Boolean);
```

`BookingBlock.tsx`: import `bookingReference` from `../utils/flightBookingInfo` and `addonLines` from `../utils/bookingAddons`. Replace `const conf = booking.confirmationNumber;` with `const conf = bookingReference(booking);`. In the header `<Group gap="xs">`, before the `<Text fw={700}>` add:

```tsx
          {booking.bookingSite && <Text c="dimmed" size="sm">{booking.bookingSite}</Text>}
```

After the `journeyPriceLines(...)` line add:

```tsx
      {addonLines(booking).map(line => <Text key={line} size="sm">{line}</Text>)}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest --run client/src/__tests__/BookingCard.test.tsx client/src/__tests__/flightRows.test.ts client/src/__tests__/TripDetailPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Type-check and commit**

```bash
git add client/src/components/BookingBlock.tsx client/src/utils/flightRows.ts client/src/__tests__/BookingCard.test.tsx client/src/__tests__/flightRows.test.ts
git commit -m "feat(client): show booking site, itinerary # and add-ons on flight bookings"
```

---

### Task 10: Docs and full verification

**Files:**
- Modify: `client/src/components/ComponentUsage.md`, `client/src/APIUsage.md`

- [ ] **Step 1: ComponentUsage.md**

Add a section (alphabetical position near `FirstPaymentFields`):

```markdown
### FlightBookingFields
**Used in:**
  - `BookingForm`
  - `NewBookingFields` (flights)

Three pieces: `FlightBookingSection` (booking site with suggestions, site itinerary #, airline confirmation #, loyalty program; `planned` hides the two numbers), `AdvertisedPriceFields` (advertised price per person with a "Fare … vs advertised …" hint) and `BookingAddonsEditor` (named per-person add-ons such as trip protection, counted for every traveler). Drafts live in `utils/flightBookingInfo.ts` and `utils/bookingAddons.ts`.
```

Update the `BookingForm` paragraph: replace `confirmation, loyalty program,` with `booking site, site itinerary #, airline confirmation # and loyalty program (\`FlightBookingFields\`), advertised price per person,` and `per-person prices per flight (\`JourneyPriceGrid\`)` with `per-person prices per flight (\`JourneyPriceGrid\`) plus per-person add-ons (included in the total and first payment)`. Update the `JourneyPriceGrid` paragraph: append `Optional \`addonsPerPerson\` is added to the total and \`extras\` renders above it.`

- [ ] **Step 2: APIUsage.md**

Under the bookings / trip API section that lists `createBooking`/`updateBooking`, add a line: `- Bookings carry \`addons\` ({ label, priceCash per person }, flights only) on create, update, rebook and mark-as-booked; dues include them for every traveler.` (Find the section with `grep -n "createBooking\|rebookBooking" client/src/APIUsage.md`; if none exists, add it at the end under `### Trip bookings`.)

- [ ] **Step 3: Full verification**

Run: `npx vitest --run 2>&1 | grep -E "^ *(×|FAIL)|Test Files|Tests  "`
Expected: no failures other than ones that already fail without this work. Known pre-existing candidates: `LodgingDetailsTab`, `AddItemsDrawer`, `PackingListsSideBySide.fillViewport`. To confirm a failure is pre-existing, **do not use `git stash`** (the tree has other uncommitted work); instead:

```bash
git worktree add /tmp/baseline ed636c5 && cd /tmp/baseline && npm ci --silent && npx vitest --run <failing test files>; cd - && git worktree remove --force /tmp/baseline
```

Run both type-check commands from "Conventions"; expect no output.

- [ ] **Step 4: Commit**

```bash
git add client/src/components/ComponentUsage.md client/src/APIUsage.md
git commit -m "docs: flight booking add-ons, booking site and advertised price"
```
