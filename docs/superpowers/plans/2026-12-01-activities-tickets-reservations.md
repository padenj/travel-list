# Activities (Tickets, Reservations, Tours) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users record tickets, reservations and tours on a trip, with schedule, location, travelers, quantity, source, price and payments, shown in a new Activities section.

**Architecture:** Reuse the existing `activity` element type, adding columns to `activity_element_details`. Each activity owns one booking, created in the same transaction (an `ActivityService` modeled on `StayService`), so quotes, dues, payments, planned/booked/cancelled status and per-person prices (`journeyPrices`) all come from the booking system. The client adds an `ActivityForm`, add dialog, details tab and section that mirror the lodging components and reuse `LodgingPaymentsTab`, `JourneyPriceGrid`, `FirstPaymentFields` and `CancelBookingModal`.

**Tech Stack:** Express + SQLite (`sqlite`/`sqlite3`), TypeScript, React + Mantine, Vitest + Testing Library + supertest.

**Spec:** `docs/superpowers/specs/2026-12-01-activities-tickets-reservations-design.md`

---

## Conventions (read first)

- Run a test file: `npx vitest --run <path>` from the repo root.
- **New client test files must be added to the `include` list in `vitest.config.ts`** (the `src/**` glob does not match `client/src`). Server tests under `server/**/*.test.ts` are picked up automatically.
- Type-check: `npx tsc -p client/tsconfig.json --noEmit` and `npx tsc -p server/tsconfig.json --noEmit`.
- The repo is ESM, so migrations are `.cjs`. Tests use the schema in `server/db.ts` (not migrations), so every new column goes in both places.
- Route tests use `makeTripApp()` from `server/__tests__/helpers/tripApp.ts` with `vi.resetModules()` in `beforeEach` and `await t.closeDb()` in `afterEach`. Import repositories dynamically inside tests (`await import(...)`).
- Every commit message ends with a blank line and `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.

## File map

**Server**
- Create `server/migrations/migrations/20261201_01_activity_details.cjs`: new columns, trims start times.
- Modify `server/db.ts`: same columns in the schema.
- Create `server/utils/activityValidation.ts`: `validateActivity`.
- Modify `server/repositories/tripElementRepository.ts`: new `ActivityDetails` shape, create/hydrate/update activity details, shared `bookingId` lookup.
- Modify `server/repositories/bookingRepository.ts`: `recomputeDues` rules for activities.
- Create `server/services/activityService.ts`: create/update activity + booking in one transaction.
- Modify `server/routes/tripRoutes.ts`: activity create/update branches, booking kind, per-person prices, single-booking rule, lifecycle travelers.
- Modify `server/services/bookingLifecycleService.ts`: uncancel check for activities.
- Modify `server/__tests__/helpers/tripApp.ts`: `activity()` helper.

**Client**
- Modify `client/src/types/trip.ts`, `client/src/api/tripApi.ts`: activity types, `ActivityBookingPayload`.
- Create `client/src/utils/activityLabels.ts`: kind/source/quantity/due-later labels.
- Create `client/src/utils/activityDraft.ts`: form draft ↔ API payload.
- Modify `client/src/utils/lodgingRows.ts`: `elementTotals`.
- Modify `client/src/utils/priceEntry.ts`: `duesLine` `laterLabel` option.
- Create `client/src/utils/activityRows.ts`: when/who/price labels, rows, totals.
- Modify `client/src/components/JourneyPriceGrid.tsx` (`rowLabel`), `LodgingPaymentsTab.tsx` (`emptyText`).
- Create `client/src/components/ActivityForm.tsx`, `AddActivityDialog.tsx`, `ActivityDetailsTab.tsx`, `ActivitiesSection.tsx`.
- Modify `client/src/components/AddMenu.tsx`, `TripHeader.tsx`, `client/src/pages/TripDetailPage.tsx`.
- Docs: `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md`, `docs/ServerAPIUsage.md`.

---

### Task 1: Migration and schema

**Files:**
- Create: `server/migrations/migrations/20261201_01_activity_details.cjs`
- Modify: `server/db.ts` (the `CREATE TABLE IF NOT EXISTS activity_element_details` block, ~line 529)
- Test: `server/__tests__/activity-details-migration.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/__tests__/activity-details-migration.test.ts
import { describe, it, expect } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261201_01_activity_details.cjs';

async function legacyDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE activity_element_details (
      element_id TEXT PRIMARY KEY, venue_name TEXT, activity_date TEXT, activity_time TEXT,
      num_tickets INTEGER, ticket_type TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO activity_element_details (element_id, venue_name, activity_date, activity_time, num_tickets)
      VALUES ('a1', 'Park', '2026-06-02', '10:00:00', 2), ('a2', NULL, '2026-06-03', NULL, NULL);
  `);
  return db;
}

const NEW_COLUMNS = ['kind', 'address', 'end_date', 'end_time', 'duration_value', 'duration_unit', 'source_type', 'website'];
const columns = async (db: Database) => (await db.all('PRAGMA table_info(activity_element_details)')).map((c: any) => c.name);

describe('20261201_01_activity_details', () => {
  it('adds the columns, reads old rows as tickets and trims seconds from start times', async () => {
    const db = await legacyDb();
    await migration.up({ db });
    expect(await columns(db)).toEqual(expect.arrayContaining(NEW_COLUMNS));
    expect(await db.all('SELECT element_id, kind, activity_time FROM activity_element_details ORDER BY element_id')).toEqual([
      { element_id: 'a1', kind: 'ticket', activity_time: '10:00' },
      { element_id: 'a2', kind: 'ticket', activity_time: null },
    ]);
    await migration.up({ db });
    expect((await columns(db)).filter(c => c === 'kind')).toHaveLength(1);
  });

  it('down removes the new columns and keeps the data', async () => {
    const db = await legacyDb();
    await migration.up({ db });
    await migration.down({ db });
    const cols = await columns(db);
    for (const c of NEW_COLUMNS) expect(cols).not.toContain(c);
    expect(await db.get("SELECT venue_name, num_tickets FROM activity_element_details WHERE element_id = 'a1'"))
      .toEqual({ venue_name: 'Park', num_tickets: 2 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run server/__tests__/activity-details-migration.test.ts`
Expected: FAIL, cannot find module `20261201_01_activity_details.cjs`.

- [ ] **Step 3: Write the migration**

```js
// server/migrations/migrations/20261201_01_activity_details.cjs
// Activities: kind, address, end, duration, source and website; start times stored as HH:MM.
const COLUMNS = [
  ['kind', "TEXT NOT NULL DEFAULT 'ticket'"],
  ['address', 'TEXT'],
  ['end_date', 'TEXT'],
  ['end_time', 'TEXT'],
  ['duration_value', 'REAL'],
  ['duration_unit', 'TEXT'],
  ['source_type', 'TEXT'],
  ['website', 'TEXT'],
];

async function columnNames(db) {
  return (await db.all('PRAGMA table_info(activity_element_details)')).map(c => c.name);
}

async function up({ db }) {
  await db.exec('BEGIN');
  try {
    const existing = await columnNames(db);
    for (const [name, type] of COLUMNS) {
      if (!existing.includes(name)) await db.exec(`ALTER TABLE activity_element_details ADD COLUMN ${name} ${type}`);
    }
    await db.exec(`UPDATE activity_element_details SET activity_time = substr(activity_time, 1, 5) WHERE length(activity_time) > 5`);
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

async function down({ db }) {
  await db.exec('BEGIN');
  try {
    const existing = await columnNames(db);
    for (const [name] of [...COLUMNS].reverse()) {
      if (existing.includes(name)) await db.exec(`ALTER TABLE activity_element_details DROP COLUMN ${name}`);
    }
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { up, down };
```

- [ ] **Step 4: Mirror the columns in `server/db.ts`**

Replace the `activity_element_details` block with:

```sql
    CREATE TABLE IF NOT EXISTS activity_element_details (
      element_id TEXT PRIMARY KEY,
      venue_name TEXT,
      activity_date TEXT,
      activity_time TEXT,
      num_tickets INTEGER,
      ticket_type TEXT,
      kind TEXT NOT NULL DEFAULT 'ticket',
      address TEXT,
      end_date TEXT,
      end_time TEXT,
      duration_value REAL,
      duration_unit TEXT,
      source_type TEXT,
      website TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE
    );
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest --run server/__tests__/activity-details-migration.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add server/migrations/migrations/20261201_01_activity_details.cjs server/db.ts server/__tests__/activity-details-migration.test.ts
git commit -m "feat(server): activity details columns migration

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 2: `validateActivity`

**Files:**
- Create: `server/utils/activityValidation.ts`
- Test: `server/utils/activityValidation.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/utils/activityValidation.test.ts
import { describe, it, expect } from 'vitest';
import { validateActivity } from './activityValidation';

const base = { name: 'Hamilton', kind: 'ticket', startDate: '2027-05-08' };

describe('validateActivity', () => {
  it('accepts a minimal activity and a full one', () => {
    expect(validateActivity(base, { partial: false })).toBeNull();
    expect(validateActivity({
      ...base, kind: 'tour', startTime: '05:00', endDate: '2027-05-11', endTime: '14:00', durationValue: 4, durationUnit: 'days',
      locationName: 'Cusco', address: '1 Plaza', quantity: 2, sourceType: 'website', website: 'https://x.example',
    }, { partial: false })).toBeNull();
  });

  it.each([
    [{ name: '  ' }, 'Name is required'],
    [{ kind: 'concert' }, 'Kind must be ticket, reservation or tour'],
    [{ kind: undefined }, 'Kind must be ticket, reservation or tour'],
    [{ startDate: undefined }, 'Start date is required'],
    [{ startDate: '05/08/2027' }, 'Start date must be YYYY-MM-DD'],
    [{ endDate: '2027-5-9' }, 'End date must be YYYY-MM-DD'],
    [{ startTime: '7:30 PM' }, 'Times must be HH:MM'],
    [{ endTime: '24:00' }, 'Times must be HH:MM'],
    [{ endDate: '2027-05-07' }, "End date can't be before the start date"],
    [{ startTime: '20:00', endTime: '19:00' }, "End time can't be before the start time"],
    [{ startTime: '20:00', endDate: '2027-05-08', endTime: '19:00' }, "End time can't be before the start time"],
    [{ durationValue: 0, durationUnit: 'hours' }, 'Duration must be more than 0'],
    [{ durationValue: 'two', durationUnit: 'hours' }, 'Duration must be more than 0'],
    [{ durationValue: 1.5, durationUnit: 'days' }, 'Days must be a whole number'],
    [{ durationValue: 2 }, 'Duration unit must be hours or days'],
    [{ durationValue: 2, durationUnit: 'weeks' }, 'Duration unit must be hours or days'],
    [{ quantity: 0 }, 'Quantity must be a whole number, 1 or more'],
    [{ quantity: 1.5 }, 'Quantity must be a whole number, 1 or more'],
    [{ sourceType: 'fax' }, 'Source must be direct, website, app, phone or other'],
  ])('rejects %o', (patch, message) => {
    expect(validateActivity({ ...base, ...patch }, { partial: false })).toBe(message);
  });

  it('allows an end time on the next day and an end time without an end date', () => {
    expect(validateActivity({ ...base, startTime: '20:00', endDate: '2027-05-09', endTime: '01:00' }, { partial: false })).toBeNull();
    expect(validateActivity({ ...base, startTime: '19:30', endTime: '22:00' }, { partial: false })).toBeNull();
  });

  it('compares a partial update with the stored values', () => {
    const existing = { startDate: '2027-05-08', endDate: '2027-05-09', startTime: '10:00', endTime: null, durationValue: null, durationUnit: null };
    expect(validateActivity({ startDate: '2027-05-10' }, { partial: true, existing })).toBe("End date can't be before the start date");
    expect(validateActivity({ endDate: '' , endTime: '09:00' }, { partial: true, existing })).toBe("End time can't be before the start time");
    expect(validateActivity({ startTime: '14:00' }, { partial: true, existing })).toBeNull();
    expect(validateActivity({ durationValue: 3 }, { partial: true, existing: { ...existing, durationUnit: 'hours' } })).toBeNull();
    expect(validateActivity({ startDate: null }, { partial: true, existing })).toBe('Start date is required');
    expect(validateActivity({}, { partial: true, existing })).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run server/utils/activityValidation.test.ts`
Expected: FAIL, cannot find module `./activityValidation`.

- [ ] **Step 3: Implement**

```ts
// server/utils/activityValidation.ts
export const ACTIVITY_KINDS = ['ticket', 'reservation', 'tour'] as const;
export const ACTIVITY_SOURCES = ['direct', 'website', 'app', 'phone', 'other'] as const;
export const DURATION_UNITS = ['hours', 'days'] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface ActivitySchedule {
  startDate?: string | null;
  startTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  durationValue?: number | null;
  durationUnit?: string | null;
}

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const blank = (v: unknown) => v === undefined || v === null || v === '';

// Returns the first error (spec §4.2) or null. On a partial update, fields that were not sent come from `existing`.
export function validateActivity(
  data: Record<string, unknown>, opts: { partial: boolean; existing?: ActivitySchedule },
): string | null {
  const { partial } = opts;
  const existing = (opts.existing ?? {}) as Record<string, unknown>;
  const sent = (k: string) => !partial || has(data, k);

  if (sent('name') && (typeof data.name !== 'string' || !data.name.trim())) return 'Name is required';
  if (sent('kind') && !ACTIVITY_KINDS.includes(data.kind as any)) return 'Kind must be ticket, reservation or tour';
  if (sent('startDate') && blank(data.startDate)) return 'Start date is required';
  if (!blank(data.startDate) && (typeof data.startDate !== 'string' || !DATE_RE.test(data.startDate))) return 'Start date must be YYYY-MM-DD';
  if (!blank(data.endDate) && (typeof data.endDate !== 'string' || !DATE_RE.test(data.endDate))) return 'End date must be YYYY-MM-DD';
  for (const key of ['startTime', 'endTime']) {
    const v = data[key];
    if (!blank(v) && (typeof v !== 'string' || !TIME_RE.test(v))) return 'Times must be HH:MM';
  }

  const pick = (k: string) => (has(data, k) ? (blank(data[k]) ? null : data[k]) : (existing[k] ?? null));
  const startDate = pick('startDate') as string | null;
  const endDate = pick('endDate') as string | null;
  const startTime = pick('startTime') as string | null;
  const endTime = pick('endTime') as string | null;
  if (startDate && endDate && endDate < startDate) return "End date can't be before the start date";
  if ((!endDate || endDate === startDate) && startTime && endTime && endTime < startTime) {
    return "End time can't be before the start time";
  }

  if (!blank(data.durationValue)) {
    const n = data.durationValue;
    if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return 'Duration must be more than 0';
  }
  if (!blank(data.durationUnit) && !DURATION_UNITS.includes(data.durationUnit as any)) return 'Duration unit must be hours or days';
  const durationValue = pick('durationValue') as number | null;
  const durationUnit = pick('durationUnit') as string | null;
  if (durationValue != null && durationUnit == null) return 'Duration unit must be hours or days';
  if (durationUnit === 'days' && durationValue != null && !Number.isInteger(durationValue)) return 'Days must be a whole number';

  if (!blank(data.quantity) && !(Number.isInteger(data.quantity) && (data.quantity as number) >= 1)) {
    return 'Quantity must be a whole number, 1 or more';
  }
  if (!blank(data.sourceType) && !ACTIVITY_SOURCES.includes(data.sourceType as any)) {
    return 'Source must be direct, website, app, phone or other';
  }
  return null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest --run server/utils/activityValidation.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/utils/activityValidation.ts server/utils/activityValidation.test.ts
git commit -m "feat(server): validateActivity

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 3: Repository — activity details and `bookingId`

**Files:**
- Modify: `server/repositories/tripElementRepository.ts` (interfaces ~8-110; create ~185-200; hydrate hotel `bookingId` query ~249-256 and activity ~268-279; `updateElement` ~331-336)
- Test: `server/repositories/tripElementRepository.test.ts` (~142-175, ~513-530, ~791-795)

- [ ] **Step 1: Update the repository tests**

In `server/repositories/tripElementRepository.test.ts`:

1. Replace the test `'should create an activity element with details'` (~line 142) with:

```ts
    it('should create an activity element with details', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'activity',
        name: 'Disneyland',
        sortPosition: 4,
        typeSpecificData: {
          kind: 'ticket', locationName: 'Disneyland Park', startDate: '2026-06-02', startTime: '10:00', quantity: 2,
        },
      });

      expect(element.elementType).toBe('activity');
      expect(element.name).toBe('Disneyland');
      expect((element as any).activityDetails).toEqual({
        kind: 'ticket', locationName: 'Disneyland Park', address: null, startDate: '2026-06-02', startTime: '10:00',
        endDate: null, endTime: null, durationValue: null, durationUnit: null, quantity: 2, sourceType: null, website: null,
      });
      expect(element.bookingId).toBeNull();
    });
```

2. Replace `'should hydrate activity with all optional fields'` (~line 513) with:

```ts
    it('should hydrate activity with all optional fields', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'activity',
        name: 'Inca Trail',
        typeSpecificData: {
          kind: 'tour', locationName: 'Cusco pickup', address: '1 Plaza de Armas', startDate: '2027-05-10', startTime: '05:00',
          endDate: '2027-05-13', endTime: '14:00', durationValue: 4, durationUnit: 'days', quantity: 2,
          sourceType: 'website', website: 'https://tours.example',
        },
      });

      const details = (await repo.getElementById(element.id) as any).activityDetails;
      expect(details).toEqual({
        kind: 'tour', locationName: 'Cusco pickup', address: '1 Plaza de Armas', startDate: '2027-05-10', startTime: '05:00',
        endDate: '2027-05-13', endTime: '14:00', durationValue: 4, durationUnit: 'days', quantity: 2,
        sourceType: 'website', website: 'https://tours.example',
      });
    });

    it('reads legacy activity rows as tickets', async () => {
      const element = await repo.createElement(tripId, { elementType: 'activity', name: 'Old' });
      const db = await getDb();
      await db.run("UPDATE activity_element_details SET venue_name = 'Zoo', activity_date = '2026-01-02' WHERE element_id = ?", [element.id]);
      const details = (await repo.getElementById(element.id) as any).activityDetails;
      expect(details).toMatchObject({ kind: 'ticket', locationName: 'Zoo', startDate: '2026-01-02', startTime: null });
    });

    it('updates activity details partially and stores blanks as null', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'activity', name: 'Dinner',
        typeSpecificData: { kind: 'reservation', startDate: '2027-05-09', startTime: '20:00', locationName: 'Tegui' },
      });
      const updated = await repo.updateElement(element.id, { typeSpecificData: { startTime: '21:00', locationName: '  ', quantity: 4 } });
      expect((updated as any).activityDetails).toMatchObject({
        kind: 'reservation', startDate: '2027-05-09', startTime: '21:00', locationName: null, quantity: 4,
      });
    });
```

3. In `'does not add rooms or bookingId to non-hotel elements'` (~line 791), change the element to a car rental (activities now have `bookingId`):

```ts
    it('does not add rooms or bookingId to non-hotel elements', async () => {
      const el = await repo.createElement(tripId, { elementType: 'car_rental', name: 'Hertz' });
      expect(el).not.toHaveProperty('rooms');
      expect(el).not.toHaveProperty('bookingId');
    });
```

4. Add next to it:

```ts
    it('adds the active bookingId to activities', async () => {
      const el = await repo.createElement(tripId, { elementType: 'activity', name: 'Zip line', typeSpecificData: { startDate: '2027-01-01' } });
      const { BookingRepository } = await import('./bookingRepository');
      const booking = await new BookingRepository().createBooking(tripId, { elementIds: [el.id], travelerIds: [] });
      expect((await repo.getElementById(el.id))!.bookingId).toBe(booking.id);
    });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest --run server/repositories/tripElementRepository.test.ts`
Expected: FAIL on the four activity tests (old field names / missing `bookingId`).

- [ ] **Step 3: Implement**

In `server/repositories/tripElementRepository.ts`:

a) Add `activityDetails` to `TripElement` (after `bookingId?: string | null;`):

```ts
  activityDetails?: ActivityDetails | null;
```

b) Replace the `ActivityDetails` interface (~line 103) with:

```ts
export type ActivityKind = 'ticket' | 'reservation' | 'tour';

export interface ActivityDetails {
  kind: ActivityKind;
  locationName: string | null;
  address: string | null;
  startDate: string | null;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  durationValue: number | null;
  durationUnit: 'hours' | 'days' | null;
  quantity: number | null;
  sourceType: string | null;
  website: string | null;
}

// API field → column. `venue_name`, `activity_date`, `activity_time` and `num_tickets` predate activities.
const ACTIVITY_COLUMNS: Record<keyof ActivityDetails, string> = {
  kind: 'kind', locationName: 'venue_name', address: 'address', startDate: 'activity_date', startTime: 'activity_time',
  endDate: 'end_date', endTime: 'end_time', durationValue: 'duration_value', durationUnit: 'duration_unit',
  quantity: 'num_tickets', sourceType: 'source_type', website: 'website',
};

function activityDetailsFrom(row: Record<string, unknown> | undefined): ActivityDetails {
  const out: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(ACTIVITY_COLUMNS)) out[key] = row?.[column] ?? null;
  out.kind = row?.kind ?? 'ticket';
  return out as unknown as ActivityDetails;
}
```

c) Add a module-level helper (near `parseAmenities`) and use it for hotels:

```ts
// The element's active booking, else its last cancelled one (an archived stay or activity).
async function bookingIdForElement(db: any, elementId: string): Promise<string | null> {
  const link = await db.get(
    `SELECT bl.booking_id AS bookingId FROM booking_links bl JOIN bookings b ON b.id = bl.booking_id
      WHERE bl.element_id = ?
      ORDER BY (b.status = 'cancelled'),
               CASE WHEN b.status = 'cancelled' THEN b.created_at END DESC,
               CASE WHEN b.status = 'cancelled' THEN b.rowid END DESC,
               b.created_at, b.id LIMIT 1`, [elementId]);
  return link?.bookingId ?? null;
}
```

In the hotel hydrate branch, replace the `const link = await db.get(...)` query and `(row as any).bookingId = link?.bookingId ?? null;` with:

```ts
      (row as any).bookingId = await bookingIdForElement(db, elementId);
```

d) Replace the activity create branch (`} else if (element.elementType === 'activity' && element.typeSpecificData) { ... }`, ~lines 185-200) with:

```ts
    } else if (element.elementType === 'activity') {
      await db.run('INSERT INTO activity_element_details (element_id) VALUES (?)', [id]);
      await this.updateActivityDetails(db, id, (element.typeSpecificData ?? {}) as Partial<ActivityDetails>);
```

e) Replace the activity hydrate branch (~lines 268-279) with:

```ts
    } else if (row.elementType === 'activity') {
      const details = await db.get('SELECT * FROM activity_element_details WHERE element_id = ?', [elementId]);
      (row as any).activityDetails = activityDetailsFrom(details);
      (row as any).bookingId = await bookingIdForElement(db, elementId);
    }
```

f) In `updateElement`, extend the `typeSpecificData` dispatch:

```ts
      if (existing?.elementType === 'hotel') {
        await this.updateHotelDetails(db, elementId, updates.typeSpecificData);
      } else if (existing?.elementType === 'activity') {
        await this.updateActivityDetails(db, elementId, updates.typeSpecificData);
      }
```

g) Add the method next to `updateHotelDetails`:

```ts
  // Writes only the fields present in `data`; blank strings become null. `kind` is never cleared.
  private async updateActivityDetails(db: any, elementId: string, data: Partial<ActivityDetails>): Promise<void> {
    await db.run('INSERT OR IGNORE INTO activity_element_details (element_id) VALUES (?)', [elementId]);
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [key, column] of Object.entries(ACTIVITY_COLUMNS)) {
      if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
      const raw = (data as Record<string, unknown>)[key];
      const value = typeof raw === 'string' ? (raw.trim() || null) : (raw ?? null);
      if (key === 'kind' && value === null) continue;
      sets.push(`${column} = ?`);
      values.push(value);
    }
    if (sets.length === 0) return;
    await db.run(
      `UPDATE activity_element_details SET ${sets.join(', ')}, updated_at = datetime('now') WHERE element_id = ?`,
      [...values, elementId]);
  }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest --run server/repositories/tripElementRepository.test.ts`
Expected: PASS.

- [ ] **Step 5: Type-check the server**

Run: `npx tsc -p server/tsconfig.json --noEmit`
Expected: no errors. (`server/repositories.ts` re-exports `ActivityDetails`; nothing else uses the old fields.)

- [ ] **Step 6: Commit**

```bash
git add server/repositories/tripElementRepository.ts server/repositories/tripElementRepository.test.ts
git commit -m "feat(server): activity details fields and bookingId on activities

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---
### Task 4: Activity create and update routes (with `ActivityService` and dues rules)

**Files:**
- Create: `server/services/activityService.ts`
- Modify: `server/repositories/bookingRepository.ts` (`recomputeDues`, ~line 276)
- Modify: `server/routes/tripRoutes.ts` (imports ~1-40; helpers ~210-250; `checkJourneyPrices` ~646; POST `/elements` ~252; PUT `/elements/:elementId` ~313)
- Modify: `server/__tests__/helpers/tripApp.ts`
- Test: `server/__tests__/activities.routes.test.ts`

- [ ] **Step 1: Add the `activity()` test helper**

In `server/__tests__/helpers/tripApp.ts`, add after `stay(...)`:

```ts
    async activity(typeSpecificData: Record<string, unknown> = {}, booking: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
      return t.post('/elements', {
        elementType: 'activity', name: 'Hamilton',
        typeSpecificData: { kind: 'ticket', startDate: '2027-05-08', ...typeSpecificData }, booking, ...extra,
      });
    },
```

(`t.stayBooking(elementId)` already returns the non-cancelled booking linked to any element, so it works for activities too.)

- [ ] **Step 2: Write the failing tests**

```ts
// server/__tests__/activities.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('activity element routes', () => {
  let t: TripApp;
  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });
  afterEach(async () => {
    await t.closeDb();
  });

  it('creates a ticket with its details and a booked booking', async () => {
    const dad = await t.traveler('Dad');
    const mom = await t.traveler('Mom');
    const res = await t.activity(
      { startTime: '19:30', endTime: '22:00', locationName: 'Richard Rodgers Theatre', address: '226 W 46th St', quantity: 2,
        sourceType: 'website', website: 'https://hamilton.example' },
      { bookingSite: 'Ticketmaster', confirmationNumber: 'TM-1', travelerIds: [dad, mom], dueAtBookingCash: 398 },
      { notes: 'Row F' },
    );
    expect(res.status).toBe(201);
    expect(res.body.notes).toBe('Row F');
    expect(res.body.activityDetails).toEqual({
      kind: 'ticket', locationName: 'Richard Rodgers Theatre', address: '226 W 46th St', startDate: '2027-05-08', startTime: '19:30',
      endDate: null, endTime: '22:00', durationValue: null, durationUnit: null, quantity: 2, sourceType: 'website',
      website: 'https://hamilton.example',
    });
    const booking = await t.stayBooking(res.body.id);
    expect(res.body.bookingId).toBe(booking.id);
    expect(booking).toMatchObject({ status: 'booked', bookingSite: 'Ticketmaster', confirmationNumber: 'TM-1', dueAtBookingCash: 398 });
    expect([...booking.travelerIds].sort()).toEqual([dad, mom].sort());
    expect((await t.get(`/elements/${res.body.id}`)).body.activityDetails.kind).toBe('ticket');
  });

  it('creates a reservation with no price as a booked booking with nothing due', async () => {
    const res = await t.activity({ kind: 'reservation', startTime: '20:00', quantity: 4 }, { bookingSite: 'OpenTable' });
    expect(res.status).toBe(201);
    const booking = await t.stayBooking(res.body.id);
    expect(booking).toMatchObject({
      status: 'booked', travelerIds: [], dueAtBookingCash: null, dueAtBookingPoints: null, dueLaterCash: null, actualTotalCash: 0,
    });
  });

  it('creates a planned activity', async () => {
    const res = await t.activity({}, { status: 'planned', advertisedPriceCash: 120 });
    expect(res.status).toBe(201);
    expect(await t.stayBooking(res.body.id)).toMatchObject({ status: 'planned', advertisedPriceCash: 120 });
  });

  it('derives due at booking from per-person prices and keeps the amount due on the tour', async () => {
    const dad = await t.traveler('Dad');
    const mom = await t.traveler('Mom');
    const res = await t.activity(
      { kind: 'tour', startDate: '2027-05-10', endDate: '2027-05-13', durationValue: 4, durationUnit: 'days' },
      {
        travelerIds: [dad, mom],
        journeyPrices: [{ elementId: '__self__', priceCash: 750, travelerPrices: [{ participantId: mom, priceCash: 700 }] }],
        dueLaterCash: 100, dueLaterNotes: 'Porter tips',
      },
    );
    expect(res.status).toBe(201);
    const booking = await t.stayBooking(res.body.id);
    expect(booking).toMatchObject({ dueAtBookingCash: 1450, dueLaterCash: 100, dueLaterNotes: 'Porter tips' });
    expect(booking.journeyPrices).toEqual([{
      elementId: res.body.id, priceCash: 750, pricePoints: null,
      travelerPrices: [{ participantId: mom, priceCash: 700, pricePoints: null }],
    }]);
  });

  it('records a first payment from the per-person total', async () => {
    const dad = await t.traveler('Dad');
    const mom = await t.traveler('Mom');
    const res = await t.activity(
      {}, { travelerIds: [dad, mom], journeyPrices: [{ elementId: '__self__', priceCash: 60 }] },
      { firstTransaction: { transactionDate: '2026-12-01' } },
    );
    expect(res.status).toBe(201);
    expect(await t.stayBooking(res.body.id)).toMatchObject({ dueAtBookingCash: 120, actualTotalCash: 120 });
  });

  it('rejects a first payment on a planned activity', async () => {
    const res = await t.activity({}, { status: 'planned' }, { firstTransaction: { transactionDate: '2026-12-01' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Planned bookings cannot record a payment');
  });

  it.each([
    [{ kind: 'concert' }, 'Kind must be ticket, reservation or tour'],
    [{ startDate: undefined }, 'Start date is required'],
    [{ startDate: '05/08/2027' }, 'Start date must be YYYY-MM-DD'],
    [{ startTime: '7pm' }, 'Times must be HH:MM'],
    [{ endDate: '2027-05-07' }, "End date can't be before the start date"],
    [{ startTime: '20:00', endTime: '19:00' }, "End time can't be before the start time"],
    [{ durationValue: 0, durationUnit: 'hours' }, 'Duration must be more than 0'],
    [{ durationValue: 1.5, durationUnit: 'days' }, 'Days must be a whole number'],
    [{ durationValue: 2 }, 'Duration unit must be hours or days'],
    [{ quantity: 0 }, 'Quantity must be a whole number, 1 or more'],
    [{ sourceType: 'fax' }, 'Source must be direct, website, app, phone or other'],
  ])('rejects %o on create', async (patch, message) => {
    const res = await t.activity(patch);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
  });

  it('requires a name', async () => {
    const res = await t.activity({}, {}, { name: '' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Name is required');
  });

  it('rejects bad travelers', async () => {
    expect((await t.activity({}, { travelerIds: ['nope'] })).status).toBe(404);
    expect((await t.activity({}, { travelerIds: 'dad' })).body.error).toBe('travelerIds must be an array');
    const dad = await t.traveler('Dad');
    expect((await t.activity({}, { travelerIds: [dad, dad] })).body.error).toBe('travelerIds must not repeat');
  });

  it('updates details partially against the stored dates', async () => {
    const res = await t.activity({ endDate: '2027-05-09' });
    const bad = await t.put(`/elements/${res.body.id}`, { typeSpecificData: { startDate: '2027-05-10' } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("End date can't be before the start date");
    const ok = await t.put(`/elements/${res.body.id}`, { name: 'Hamilton (matinee)', typeSpecificData: { startTime: '14:00', quantity: 3 } });
    expect(ok.status).toBe(200);
    expect(ok.body.name).toBe('Hamilton (matinee)');
    expect(ok.body.activityDetails).toMatchObject({ startDate: '2027-05-08', endDate: '2027-05-09', startTime: '14:00', quantity: 3 });
    const blankName = await t.put(`/elements/${res.body.id}`, { name: ' ' });
    expect(blankName.body.error).toBe('Name is required');
  });

  it('updates travelers and per-person prices, then switches back to a single total', async () => {
    const dad = await t.traveler('Dad');
    const mom = await t.traveler('Mom');
    const res = await t.activity({}, { travelerIds: [dad], journeyPrices: [{ elementId: '__self__', priceCash: 750 }], dueLaterCash: 50 });
    const id = res.body.id;
    const more = await t.put(`/elements/${id}`, { booking: { travelerIds: [dad, mom], journeyPrices: [{ elementId: '__self__', priceCash: 750 }] } });
    expect(more.status).toBe(200);
    expect(await t.stayBooking(id)).toMatchObject({ dueAtBookingCash: 1500, dueLaterCash: 50 });
    const byId = await t.put(`/elements/${id}`, { booking: { journeyPrices: [{ elementId: id, priceCash: 700 }] } });
    expect(byId.status).toBe(200);
    expect(await t.stayBooking(id)).toMatchObject({ dueAtBookingCash: 1400 });
    const total = await t.put(`/elements/${id}`, { booking: { journeyPrices: [], dueAtBookingCash: 1300 } });
    expect(total.status).toBe(200);
    const booking = await t.stayBooking(id);
    expect(booking).toMatchObject({ dueAtBookingCash: 1300, dueLaterCash: 50, journeyPrices: [] });
  });

  it('rejects per-person prices for another element', async () => {
    const dad = await t.traveler('Dad');
    const flight = await t.flight();
    const res = await t.activity({}, { travelerIds: [dad], journeyPrices: [{ elementId: flight, priceCash: 1 }] });
    expect(res.status).toBe(400);
  });

  it('rejects status changes through PUT and edits to a cancelled booking', async () => {
    const res = await t.activity();
    const id = res.body.id;
    const status = await t.put(`/elements/${id}`, { booking: { status: 'planned' } });
    expect(status.status).toBe(400);
    expect(status.body.error).toBe('Use the booking actions to change status');
    await t.post(`/bookings/${res.body.bookingId}/cancel`, { cancelledAt: '2026-12-02' });
    const edit = await t.put(`/elements/${id}`, { booking: { confirmationNumber: 'X' } });
    expect(edit.status).toBe(400);
    expect(edit.body.error).toBe('A cancelled booking cannot be edited');
    expect((await t.put(`/elements/${id}`, { name: 'Still here' })).status).toBe(200);
  });

  it('creates the booking on the first booking update of an activity saved before bookings', async () => {
    const { TripElementRepository } = await import('../repositories/tripElementRepository');
    const el = await new TripElementRepository().createElement(t.tripId, {
      elementType: 'activity', name: 'Old', typeSpecificData: { startDate: '2027-01-01' },
    } as any);
    expect(el.bookingId).toBeNull();
    const res = await t.put(`/elements/${el.id}`, { booking: { confirmationNumber: 'X1' } });
    expect(res.status).toBe(200);
    expect(res.body.bookingId).toBeTruthy();
    expect(await t.stayBooking(el.id)).toMatchObject({ id: res.body.bookingId, confirmationNumber: 'X1', status: 'booked' });
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest --run server/__tests__/activities.routes.test.ts`
Expected: FAIL (no booking is created for activities; old details are used).

- [ ] **Step 4: Keep typed activity totals in `recomputeDues`**

In `server/repositories/bookingRepository.ts`, replace `recomputeDues` with:

```ts
  // Flight dues are derived from the per-person prices. An activity keeps its "due at the activity" amount,
  // and keeps typed totals when it has no per-person prices.
  private async recomputeDues(db: any, bookingId: string): Promise<void> {
    const prices = await readJourneyPrices(db, bookingId);
    const { n } = await db.get(
      `SELECT COUNT(*) AS n FROM booking_links bl JOIN trip_elements e ON e.id = bl.element_id
        WHERE bl.booking_id = ? AND e.element_type = 'activity'`, [bookingId]);
    const activity = n > 0;
    if (activity && prices.length === 0) return;
    const travelers = (await db.all('SELECT participant_id AS id FROM booking_travelers WHERE booking_id = ?', [bookingId]))
      .map((r: any) => r.id as string);
    const dues = journeyDues(prices, travelers);
    if (activity) {
      await db.run(
        `UPDATE bookings SET due_at_booking_cash = ?, due_at_booking_points = ?, updated_at = datetime('now') WHERE id = ?`,
        [dues.dueAtBookingCash, dues.dueAtBookingPoints, bookingId]);
      return;
    }
    await db.run(
      `UPDATE bookings SET due_at_booking_cash = ?, due_at_booking_points = ?, due_later_cash = NULL, pay_at = 'booking',
              updated_at = datetime('now') WHERE id = ?`,
      [dues.dueAtBookingCash, dues.dueAtBookingPoints, bookingId]);
  }
```

- [ ] **Step 5: Create `ActivityService`**

```ts
// server/services/activityService.ts
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { TripElement, TripElementRepository } from '../repositories/tripElementRepository';
import { BookingRepository, UpdateBookingInput } from '../repositories/bookingRepository';
import { BookingService } from './bookingService';
import { FirstTransaction } from '../utils/firstTransaction';
import { JourneyPriceInput } from '../utils/journeyPrices';

// Per-person prices sent before the activity exists use this id; it is replaced with the activity's id.
export const ACTIVITY_SELF = '__self__';

export interface ActivityInput {
  name?: string;
  notes?: string | null;
  typeSpecificData?: Record<string, unknown>;
  booking?: UpdateBookingInput & { status?: 'planned' | 'booked' };
  firstTransaction?: FirstTransaction | null;
}

function withElementId<T extends { journeyPrices?: JourneyPriceInput[] }>(booking: T, elementId: string): T {
  if (!booking.journeyPrices) return booking;
  return {
    ...booking,
    journeyPrices: booking.journeyPrices.map(j => (j.elementId === ACTIVITY_SELF ? { ...j, elementId } : j)),
  };
}

// An activity owns at most one active booking; both are written in one transaction (like StayService).
export class ActivityService {
  private elements = new TripElementRepository();
  private bookings = new BookingRepository();
  private bookingService = new BookingService();

  async createActivity(tripId: string, input: ActivityInput): Promise<TripElement> {
    const db = await getDb();
    const id = await withTransaction(db, async () => {
      const element = await this.elements.createElement(tripId, {
        elementType: 'activity', name: input.name, notes: input.notes ?? undefined, typeSpecificData: input.typeSpecificData,
      } as any);
      const booking = withElementId(input.booking ?? {}, element.id);
      await this.bookingService.createBooking(
        tripId, { ...booking, elementIds: [element.id], travelerIds: booking.travelerIds ?? [] } as any, input.firstTransaction ?? null,
      );
      return element.id;
    });
    return (await this.elements.getElementById(id))!;
  }

  async updateActivity(tripId: string, elementId: string, input: ActivityInput): Promise<TripElement> {
    const db = await getDb();
    await withTransaction(db, async () => {
      const { booking, firstTransaction: _ignored, ...elementUpdates } = input;
      if (Object.keys(elementUpdates).length > 0) {
        await this.elements.updateElement(elementId, elementUpdates as any);
      }
      if (booking !== undefined) {
        const updates = withElementId(booking, elementId);
        const bookingId = await this.bookings.getBookingIdForElement(elementId);
        if (bookingId) await this.bookings.updateBooking(bookingId, updates);
        else await this.bookings.createBooking(tripId, { ...updates, elementIds: [elementId], travelerIds: updates.travelerIds ?? [] } as any);
      }
    });
    return (await this.elements.getElementById(elementId))!;
  }
}
```

- [ ] **Step 6: Route helpers**

In `server/routes/tripRoutes.ts`:

a) Imports (next to the `StayService` and `validateStay` imports):

```ts
import { ActivityService, ACTIVITY_SELF } from '../services/activityService';
import { validateActivity } from '../utils/activityValidation';
```

and next to `const stayService = new StayService();` (search for it):

```ts
const activityService = new ActivityService();
```

b) After `foreignTravelerError` add:

```ts
function activityTravelersError(travelerIds: unknown): string | null {
  if (travelerIds === undefined) return null;
  if (!Array.isArray(travelerIds)) return 'travelerIds must be an array';
  if (travelerIds.some(id => typeof id !== 'string')) return 'travelerIds must be strings';
  if (new Set(travelerIds).size !== travelerIds.length) return 'travelerIds must not repeat';
  return null;
}

// Booking fields an activity accepts: the stay fields plus travelers and per-person prices.
function activityBookingInput(b: any) {
  return {
    ...pickBookingInput(b ?? {}),
    ...(b?.travelerIds !== undefined ? { travelerIds: b.travelerIds } : {}),
    ...(b?.journeyPrices !== undefined ? { journeyPrices: b.journeyPrices } : {}),
  };
}
```

c) Replace `checkJourneyPrices` with:

```ts
// Validates `journeyPrices` against the booking's flights/activity and travelers after the request; returns the dues they imply.
// An activity's empty list means "one total", so its dues come from the request body.
function checkJourneyPrices(
  value: unknown, kind: string, elementIds: string[], travelerIds: string[],
): { error?: string; dues?: { dueAtBookingCash: number | null; dueAtBookingPoints: number | null } } {
  if (value === undefined) return {};
  if (kind !== 'flight' && kind !== 'activity') return { error: 'Prices per person are only for flights and activities' };
  const error = journeyPricesError(value, elementIds, travelerIds);
  if (error) return { error };
  if (kind === 'activity' && (value as unknown[]).length === 0) return {};
  return { dues: journeyDues(normalizeJourneyPrices(value as JourneyPriceInput[]), travelerIds) };
}
```

(`checkJourneyPrices` is a function declaration, so it is hoisted and can be used by the element routes above it.)

- [ ] **Step 7: POST `/elements` activity branch**

Change the required-fields check so activities report `Name is required` themselves:

```ts
    if (!elementType || (!name && elementType !== 'flight' && elementType !== 'activity')) {
```

Add this branch right after the hotel branch's closing `}` (before `const element = await tripElementRepository.createElement(`):

```ts
    if (elementType === 'activity') {
      const activityError = validateActivity({ name, ...(typeSpecificData ?? {}) }, { partial: false });
      if (activityError) return res.status(400).json({ error: activityError });
      const booking = req.body.booking ?? {};
      const bookingError = validateBookingFields(booking);
      if (bookingError) return res.status(400).json({ error: bookingError });
      const travelerError = activityTravelersError(booking.travelerIds);
      if (travelerError) return res.status(400).json({ error: travelerError });
      const foreign = await foreignTravelerError(req.trip!.id, booking.travelerIds);
      if (foreign) return res.status(404).json({ error: foreign });
      const { status, error: statusError } = parseCreateStatus({ ...booking, firstTransaction: req.body.firstTransaction });
      if (statusError) return res.status(400).json({ error: statusError });
      const prices = checkJourneyPrices(booking.journeyPrices, 'activity', [ACTIVITY_SELF], booking.travelerIds ?? []);
      if (prices.error) return res.status(400).json({ error: prices.error });
      const first = parseFirstTransaction(req.body.firstTransaction, prices.dues ?? booking);
      if (first.error) return res.status(400).json({ error: first.error });
      if (first.value) {
        const methodError = await paymentMethodError(req.trip!.family_id, first.value.paymentMethodId);
        if (methodError) return res.status(400).json({ error: methodError });
      }
      const activity = await activityService.createActivity(req.trip!.id, {
        name, notes, typeSpecificData, booking: { ...activityBookingInput(booking), status }, firstTransaction: first.value,
      });
      return res.status(201).json(activity);
    }
```

- [ ] **Step 8: PUT `/elements/:elementId` activity branch**

Add after the hotel branch's closing `}` (before `const updated = await tripElementRepository.updateElement(`):

```ts
    if (element.elementType === 'activity') {
      const { name, typeSpecificData, booking } = req.body ?? {};
      if (name !== undefined || typeSpecificData !== undefined) {
        const a = element.activityDetails;
        const activityError = validateActivity(
          { ...(name !== undefined ? { name } : {}), ...(typeSpecificData ?? {}) },
          { partial: true, existing: a ?? undefined },
        );
        if (activityError) return res.status(400).json({ error: activityError });
      }
      if (booking !== undefined) {
        const current = element.bookingId ? await bookingRepository.getBookingById(element.bookingId) : null;
        if (current?.status === 'cancelled') return res.status(400).json({ error: CANCELLED_READ_ONLY });
        if (booking?.status !== undefined) return res.status(400).json({ error: 'Use the booking actions to change status' });
        const bookingError = validateBookingFields(booking);
        if (bookingError) return res.status(400).json({ error: bookingError });
        const travelerError = activityTravelersError(booking.travelerIds);
        if (travelerError) return res.status(400).json({ error: travelerError });
        const foreign = await foreignTravelerError(req.trip!.id, booking.travelerIds);
        if (foreign) return res.status(404).json({ error: foreign });
        const travelerIds = booking.travelerIds ?? current?.travelerIds ?? [];
        const prices = checkJourneyPrices(booking.journeyPrices, 'activity', [ACTIVITY_SELF, element.id], travelerIds);
        if (prices.error) return res.status(400).json({ error: prices.error });
      }
      const { booking: _ignored, firstTransaction: _notOnUpdate, ...elementUpdates } = req.body ?? {};
      const updated = await activityService.updateActivity(req.trip!.id, element.id, {
        ...elementUpdates, ...(booking !== undefined ? { booking: activityBookingInput(booking) } : {}),
      });
      return res.json(updated);
    }
```

- [ ] **Step 9: Update the per-person error message test**

In `server/__tests__/bookingStatus.routes.test.ts` (~line 65), change the expected error from `'Prices per person are only for flights'` to `'Prices per person are only for flights and activities'`.

- [ ] **Step 10: Run the tests**

Run: `npx vitest --run server/__tests__/activities.routes.test.ts server/__tests__/bookingStatus.routes.test.ts server/repositories`
Expected: PASS.

- [ ] **Step 11: Type-check and commit**

Run: `npx tsc -p server/tsconfig.json --noEmit` (expect no errors), then:

```bash
git add server/services/activityService.ts server/repositories/bookingRepository.ts server/routes/tripRoutes.ts server/__tests__/helpers/tripApp.ts server/__tests__/activities.routes.test.ts server/__tests__/bookingStatus.routes.test.ts
git commit -m "feat(server): create and update activities with their booking

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 5: Booking routes and lifecycle for activities

**Files:**
- Modify: `server/routes/tripRoutes.ts` (`BOOKING_KIND_ERROR`/`bookingKind` ~210-222; `stayBookingError` ~234-240; POST `/bookings` ~690; link element ~817; `lifecycleBookingError` ~935)
- Modify: `server/services/bookingLifecycleService.ts` (`uncancel` ~62)
- Test: `server/__tests__/activityBookings.routes.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// server/__tests__/activityBookings.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('activity bookings', () => {
  let t: TripApp;
  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });
  afterEach(async () => {
    await t.closeDb();
  });

  async function legacyActivity(): Promise<string> {
    const { TripElementRepository } = await import('../repositories/tripElementRepository');
    const el = await new TripElementRepository().createElement(t.tripId, {
      elementType: 'activity', name: 'Old', typeSpecificData: { startDate: '2027-01-01' },
    } as any);
    return el.id;
  }

  it('books one activity with no travelers', async () => {
    const id = await legacyActivity();
    const res = await t.post('/bookings', { elementIds: [id], confirmationNumber: 'R1' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ elementIds: [id], travelerIds: [], status: 'booked' });
  });

  it('accepts per-person prices for an activity booking', async () => {
    const id = await legacyActivity();
    const dad = await t.traveler('Dad');
    const res = await t.post('/bookings', { elementIds: [id], travelerIds: [dad], journeyPrices: [{ elementId: id, priceCash: 40 }] });
    expect(res.status).toBe(201);
    expect(res.body.dueAtBookingCash).toBe(40);
  });

  it('rejects a booking mixing an activity with a flight', async () => {
    const id = await legacyActivity();
    const flight = await t.flight();
    const dad = await t.traveler('Dad');
    const res = await t.post('/bookings', { elementIds: [id, flight], travelerIds: [dad] });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('A booking covers flights only, one stay, or one activity');
  });

  it('rejects a second booking for the same activity', async () => {
    const res = await t.activity();
    const second = await t.post('/bookings', { elementIds: [res.body.id] });
    expect(second.status).toBe(400);
    expect(second.body.error).toBe('This activity already has a booking');
  });

  it('rejects adding a second activity to an activity booking', async () => {
    const res = await t.activity();
    const other = await legacyActivity();
    const link = await t.post(`/bookings/${res.body.bookingId}/elements`, { elementId: other });
    expect(link.status).toBe(400);
    expect(link.body.error).toBe('A booking covers flights only, one stay, or one activity');
  });

  it('marks a planned activity booked with a first payment', async () => {
    const res = await t.activity({}, { status: 'planned', dueAtBookingCash: 120 });
    const book = await t.post(`/bookings/${res.body.bookingId}/book`, { firstTransaction: { transactionDate: '2026-12-01' } });
    expect(book.status).toBe(200);
    expect(book.body).toMatchObject({ status: 'booked', actualTotalCash: 120 });
  });

  it('allows clearing activity travelers through the lifecycle routes', async () => {
    const dad = await t.traveler('Dad');
    const res = await t.activity({}, { status: 'planned', travelerIds: [dad] });
    const book = await t.post(`/bookings/${res.body.bookingId}/book`, { travelerIds: [] });
    expect(book.status).toBe(200);
    expect(book.body.travelerIds).toEqual([]);
  });

  it('will not restore a cancelled booking when the activity has another one', async () => {
    const res = await t.activity();
    const first = res.body.bookingId;
    await t.post(`/bookings/${first}/cancel`, { cancelledAt: '2026-12-02' });
    expect((await t.post('/bookings', { elementIds: [res.body.id] })).status).toBe(201);
    const undo = await t.post(`/bookings/${first}/uncancel`);
    expect(undo.status).toBe(409);
    expect(undo.body.error).toBe('This activity already has a booking');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest --run server/__tests__/activityBookings.routes.test.ts`
Expected: FAIL (activity bookings are `invalid`; the uncancel check is hotel-only).

- [ ] **Step 3: Booking kind**

In `server/routes/tripRoutes.ts` replace `BOOKING_KIND_ERROR` and `bookingKind`:

```ts
const BOOKING_KIND_ERROR = 'A booking covers flights only, one stay, or one activity';

async function bookingKind(elementIds: string[]): Promise<'flight' | 'hotel' | 'activity' | 'invalid'> {
  const types: string[] = [];
  for (const id of new Set(elementIds)) {
    const el = await tripElementRepository.getElementById(id);
    if (!el) return 'invalid';
    types.push(el.elementType);
  }
  if (types.length > 0 && types.every(t => t === 'flight')) return 'flight';
  if (types.length === 1 && types[0] === 'hotel') return 'hotel';
  if (types.length === 1 && types[0] === 'activity') return 'activity';
  return 'invalid';
}
```

- [ ] **Step 4: One active booking per activity**

Replace `STAY_HAS_BOOKING`/`stayBookingError` with:

```ts
const STAY_HAS_BOOKING = 'This stay already has a booking';
const ACTIVITY_HAS_BOOKING = 'This activity already has a booking';

// Stays and activities own one active booking; returns an error if `elementId` is already booked by another booking.
async function stayBookingError(elementId: string, bookingId: string | null, message = STAY_HAS_BOOKING): Promise<string | null> {
  const existing = await bookingRepository.getBookingIdForElement(elementId);
  return existing && existing !== bookingId ? message : null;
}
```

In POST `/bookings`, after the `if (kind === 'hotel') { ... }` block add:

```ts
    if (kind === 'activity') {
      const activityError = await stayBookingError(elementIds[0], null, ACTIVITY_HAS_BOOKING);
      if (activityError) return res.status(400).json({ error: activityError });
    }
```

In the link-element route, replace the `if (element.elementType === 'hotel') { ... }` block with:

```ts
    if (element.elementType === 'hotel' || element.elementType === 'activity') {
      const message = element.elementType === 'hotel' ? STAY_HAS_BOOKING : ACTIVITY_HAS_BOOKING;
      const ownError = await stayBookingError(elementId, booking.id, message);
      if (ownError) return res.status(400).json({ error: ownError });
    }
```

- [ ] **Step 5: Activity travelers may be empty in lifecycle routes**

In `lifecycleBookingError`, change:

```ts
    if (body.travelerIds.length === 0) return { error: 'At least one travelerId is required' };
```

to:

```ts
    if (kind === 'flight' && body.travelerIds.length === 0) return { error: 'At least one travelerId is required' };
```

- [ ] **Step 6: Uncancel check**

In `server/services/bookingLifecycleService.ts` `uncancel`, replace the hotel check with:

```ts
      for (const elementId of booking.elementIds) {
        const element = await this.elements.getElementById(elementId);
        const type = element?.elementType;
        if ((type === 'hotel' || type === 'activity') && (await this.bookings.getBookingIdForElement(elementId))) {
          throw new BookingStateError(`This ${type === 'hotel' ? 'stay' : 'activity'} already has a booking`, 409);
        }
      }
```

- [ ] **Step 7: Run the server booking tests**

Run: `npx vitest --run server/__tests__/activityBookings.routes.test.ts server/__tests__/bookingLifecycle.routes.test.ts server/__tests__/bookingStatus.routes.test.ts server/__tests__/activities.routes.test.ts`
Expected: PASS. (`bookingLifecycle.routes.test.ts` still expects "At least one travelerId is required" for flights.)

- [ ] **Step 8: Run all server tests and type-check**

Run: `npx vitest --run server` then `npx tsc -p server/tsconfig.json --noEmit`
Expected: all pass; no type errors. If any existing test asserts the old `BOOKING_KIND_ERROR` text (`A booking covers flights only, or exactly one stay`), update it to the new text.

- [ ] **Step 9: Commit**

```bash
git add server/routes/tripRoutes.ts server/services/bookingLifecycleService.ts server/__tests__/activityBookings.routes.test.ts
git commit -m "feat(server): activity booking kind, single booking and lifecycle rules

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---
### Task 6: Client types, labels and the activity draft

**Files:**
- Modify: `client/src/types/trip.ts` (`TripElement.activityDetails` ~line 36; `ActivityDetails` ~118-125; after `StayBookingPayload` ~260)
- Modify: `client/src/api/tripApi.ts` (`TripElementWritePayload`, ~12-17)
- Create: `client/src/utils/activityLabels.ts`
- Create: `client/src/utils/activityDraft.ts`
- Test: `client/src/__tests__/activityDraft.test.ts`
- Modify: `vitest.config.ts` (include list)

- [ ] **Step 1: Types**

In `client/src/types/trip.ts`, replace the `ActivityDetails` interface with:

```ts
export type ActivityKind = 'ticket' | 'reservation' | 'tour';
export type ActivitySourceType = 'direct' | 'website' | 'app' | 'phone' | 'other';
export type DurationUnit = 'hours' | 'days';

export interface ActivityDetails {
  kind: ActivityKind;
  locationName: string | null;
  address: string | null;
  startDate: string | null;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  durationValue: number | null;
  durationUnit: DurationUnit | null;
  quantity: number | null;
  sourceType: ActivitySourceType | null;
  website: string | null;
}
```

Change `activityDetails?: ActivityDetails;` in `TripElement` to `activityDetails?: ActivityDetails | null;`.

After `export type StayBookingPayload = ...;` add:

```ts
// An activity's booking: the stay fields plus travelers and a per-person price (elementId "__self__" before it exists).
export type ActivityBookingPayload = StayBookingPayload & {
  travelerIds?: string[];
  journeyPrices?: JourneyPricePayload[];
};
```

In `client/src/api/tripApi.ts`, import `ActivityBookingPayload` (add it to the import from `../types/trip`) and change `booking?: StayBookingPayload;` in `TripElementWritePayload` to `booking?: ActivityBookingPayload;`. Remove `StayBookingPayload` from that import if it is no longer used in the file.

- [ ] **Step 2: Labels**

```ts
// client/src/utils/activityLabels.ts
import { ActivityKind, ActivitySourceType, DurationUnit } from '../types/trip';

export const ACTIVITY_KIND_OPTIONS: { value: ActivityKind; label: string }[] = [
  { value: 'ticket', label: 'Ticket' },
  { value: 'reservation', label: 'Reservation' },
  { value: 'tour', label: 'Tour' },
];

export const ACTIVITY_KIND_LABEL: Record<ActivityKind, string> = { ticket: 'Ticket', reservation: 'Reservation', tour: 'Tour' };

export const ACTIVITY_SOURCE_OPTIONS: { value: ActivitySourceType; label: string }[] = [
  { value: 'direct', label: 'Direct' },
  { value: 'website', label: 'Website' },
  { value: 'app', label: 'App' },
  { value: 'phone', label: 'Phone' },
  { value: 'other', label: 'Other' },
];

export const DURATION_UNIT_OPTIONS: { value: DurationUnit; label: string }[] = [
  { value: 'hours', label: 'Hours' },
  { value: 'days', label: 'Days' },
];

export const QUANTITY_LABEL: Record<ActivityKind, string> = { ticket: 'Tickets', reservation: 'Party size', tour: 'People' };

export const TITLE_PLACEHOLDER: Record<ActivityKind, string> = {
  ticket: 'e.g. Hamilton', reservation: 'e.g. Dinner at Tegui', tour: 'e.g. Inca Trail 4-day trek',
};

// "Due at the activity", by kind: form label and the short form used in price labels.
export const DUE_LATER_LABEL: Record<ActivityKind, string> = { ticket: 'Due at venue', reservation: 'Due on arrival', tour: 'Due on tour' };
export const DUE_LATER_SHORT: Record<ActivityKind, string> = { ticket: 'at venue', reservation: 'on arrival', tour: 'on tour' };

export function sourceLabel(value: ActivitySourceType | null | undefined): string {
  return ACTIVITY_SOURCE_OPTIONS.find(o => o.value === value)?.label ?? '';
}
```

- [ ] **Step 3: Write the failing draft tests**

```ts
// client/src/__tests__/activityDraft.test.ts
import { describe, it, expect } from 'vitest';
import { Booking, TripElement } from '../types/trip';
import {
  ACTIVITY_SELF, activityDues, activityPayload, draftFromActivity, emptyActivityDraft, setActivityKind, setActivityTravelers,
  validateActivityDraft,
} from '../utils/activityDraft';

const filled = () => ({ ...emptyActivityDraft('ticket'), name: 'Hamilton', startDate: '2027-05-08' });

const element: TripElement = {
  id: 'a1', tripId: 't', elementType: 'activity', name: 'Inca Trail', sortPosition: 0, createdAt: '', updatedAt: '', notes: 'Passport',
  bookingId: 'b1',
  activityDetails: {
    kind: 'tour', locationName: 'Cusco', address: null, startDate: '2027-05-10', startTime: '05:00', endDate: '2027-05-13', endTime: null,
    durationValue: 4, durationUnit: 'days', quantity: 2, sourceType: 'website', website: 'https://tours.example',
  },
};

const booking: Booking = {
  id: 'b1', tripId: 't', confirmationNumber: 'AE-1', advertisedPriceCash: 1600, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['a1'], travelerIds: ['dad', 'mom'], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', bookingSite: 'Alpaca', dueAtBookingCash: 1500, dueLaterCash: 100, dueLaterNotes: 'Tips',
  journeyPrices: [{ elementId: 'a1', priceCash: 750, pricePoints: null, travelerPrices: [] }],
  refundability: 'partial', cancelBy: '2027-04-01T12:00',
};

describe('activityDraft', () => {
  it('defaults the duration unit by kind', () => {
    expect(emptyActivityDraft('tour').durationUnit).toBe('days');
    expect(emptyActivityDraft('ticket').durationUnit).toBe('hours');
    expect(setActivityKind(emptyActivityDraft('ticket'), 'tour').durationUnit).toBe('days');
    const typed = { ...emptyActivityDraft('ticket'), durationValue: '3' };
    expect(setActivityKind(typed, 'tour').durationUnit).toBe('hours');
  });

  it('keeps a ticket quantity in step with travelers until it is edited', () => {
    let d = setActivityTravelers(filled(), ['dad', 'mom']);
    expect(d.quantity).toBe('2');
    d = setActivityTravelers({ ...d, quantity: '3', quantityEdited: true }, ['dad']);
    expect(d.quantity).toBe('3');
    const r = setActivityTravelers(emptyActivityDraft('reservation'), ['dad']);
    expect(r.quantity).toBe('');
    expect(d.grid.journeys.map(j => j.elementId)).toEqual([ACTIVITY_SELF]);
  });

  it.each([
    [{ name: ' ' }, 'Name is required'],
    [{ startDate: '' }, 'Start date is required'],
    [{ endDate: '2027-05-07' }, "End date can't be before the start date"],
    [{ startTime: '20:00', endTime: '19:00' }, "End time can't be before the start time"],
    [{ durationValue: '0' }, 'Duration must be more than 0'],
    [{ durationValue: '1.5', durationUnit: 'days' as const }, 'Days must be a whole number'],
    [{ quantity: '0' }, 'Quantity must be a whole number, 1 or more'],
    [{ priceCash: '-1' }, 'Amounts must be 0 or more'],
    [{ pricePoints: '1.5' }, 'Points must be a whole number, 0 or more'],
    [{ cancelTime: '12:00' }, 'Add a cancel-by date for the time'],
  ])('validates %o', (patch, message) => {
    expect(validateActivityDraft({ ...filled(), ...patch }, false)).toBe(message);
  });

  it('skips what-you-pay checks when planned', () => {
    const d = { ...filled(), price: { atBookingCash: '-5', atBookingPoints: '', atCheckInCash: '', checkInNotes: '' }, cancelTime: '12:00' };
    expect(validateActivityDraft(d, false)).toBe('Amounts must be 0 or more');
    expect(validateActivityDraft(d, true)).toBeNull();
  });

  it('builds a booked payload with one total', () => {
    const d = {
      ...setActivityTravelers(filled(), ['dad']),
      startTime: '19:30', locationName: ' Theatre ', sourceType: 'website' as const, bookingSite: 'Ticketmaster', confirmationNumber: 'TM-1',
      priceCash: '200', rateNotes: 'Row F', price: { atBookingCash: '199', atBookingPoints: '', atCheckInCash: '', checkInNotes: '' },
      notes: '',
    };
    expect(activityPayload(d, false)).toEqual({
      elementType: 'activity', name: 'Hamilton', notes: null,
      typeSpecificData: {
        kind: 'ticket', startDate: '2027-05-08', startTime: '19:30', endDate: null, endTime: null, durationValue: null, durationUnit: null,
        locationName: 'Theatre', address: null, quantity: 1, sourceType: 'website', website: null,
      },
      booking: {
        bookingSite: 'Ticketmaster', confirmationNumber: 'TM-1', siteItineraryNumber: null, advertisedPriceCash: 200,
        advertisedPricePoints: null, rateNotes: 'Row F', refundability: null, cancelBy: null, cancellationPolicy: null,
        travelerIds: ['dad'], dueAtBookingCash: 199, dueAtBookingPoints: null, dueLaterCash: null, dueLaterNotes: null, journeyPrices: [],
      },
    });
  });

  it('builds a per-person payload and derives the dues', () => {
    let d = setActivityTravelers({ ...emptyActivityDraft('tour'), name: 'Trek', startDate: '2027-05-10' }, ['dad', 'mom']);
    d = {
      ...d, pricing: 'perPerson', durationValue: '4',
      grid: { ...d.grid, journeys: [{ ...d.grid.journeys[0], price: { cash: '750', points: '' } }] },
      price: { atBookingCash: '999', atBookingPoints: '', atCheckInCash: '100', checkInNotes: 'Tips' },
    };
    expect(activityDues(d)).toEqual({ dueAtBookingCash: 1500, dueAtBookingPoints: null });
    const { booking: b, typeSpecificData } = activityPayload(d, false);
    expect(typeSpecificData).toMatchObject({ durationValue: 4, durationUnit: 'days' });
    expect(b.journeyPrices).toEqual([{ elementId: ACTIVITY_SELF, priceCash: 750, pricePoints: null }]);
    expect(b).toMatchObject({ dueLaterCash: 100, dueLaterNotes: 'Tips' });
    expect(b).not.toHaveProperty('dueAtBookingCash');
  });

  it('uses one total when per person is chosen without travelers', () => {
    const d = { ...filled(), pricing: 'perPerson' as const, price: { atBookingCash: '40', atBookingPoints: '', atCheckInCash: '', checkInNotes: '' } };
    expect(activityPayload(d, false).booking).toMatchObject({ dueAtBookingCash: 40, journeyPrices: [] });
  });

  it('omits dues and per-person prices when planned', () => {
    const b = activityPayload({ ...filled(), priceCash: '120' }, true).booking;
    expect(b).toMatchObject({ advertisedPriceCash: 120, travelerIds: [] });
    for (const key of ['dueAtBookingCash', 'dueAtBookingPoints', 'dueLaterCash', 'dueLaterNotes', 'journeyPrices']) {
      expect(b).not.toHaveProperty(key);
    }
  });

  it('round-trips an activity and its booking', () => {
    const d = draftFromActivity(element, booking);
    expect(d).toMatchObject({
      kind: 'tour', name: 'Inca Trail', startDate: '2027-05-10', startTime: '05:00', endDate: '2027-05-13', durationValue: '4',
      durationUnit: 'days', locationName: 'Cusco', quantity: '2', quantityEdited: true, travelerIds: ['dad', 'mom'],
      sourceType: 'website', bookingSite: 'Alpaca', confirmationNumber: 'AE-1', priceCash: '1600', pricing: 'perPerson',
      refundability: 'partial', cancelDate: '2027-04-01', cancelTime: '12:00', notes: 'Passport',
    });
    expect(d.grid.journeys).toEqual([{ elementId: ACTIVITY_SELF, price: { cash: '750', points: '' }, travelers: expect.any(Object) }]);
    expect(d.price).toMatchObject({ atCheckInCash: '100', checkInNotes: 'Tips' });
    const payload = activityPayload(d, false);
    expect(payload.booking.journeyPrices).toEqual([{ elementId: ACTIVITY_SELF, priceCash: 750, pricePoints: null }]);
    expect(payload.booking.cancelBy).toBe('2027-04-01T12:00');
  });

  it('starts an old activity with no details or booking', () => {
    const d = draftFromActivity({ ...element, activityDetails: null, notes: undefined }, null);
    expect(d).toMatchObject({ kind: 'ticket', startDate: '', pricing: 'total', travelerIds: [], notes: '' });
  });
});
```

- [ ] **Step 4: Register the test and run it to verify it fails**

Add to the `include` list in `vitest.config.ts` (after the lodging entries):

```ts
      'client/src/__tests__/activityDraft.test.ts', // Activity form draft and payload
```

Run: `npx vitest --run client/src/__tests__/activityDraft.test.ts`
Expected: FAIL, cannot find module `../utils/activityDraft`.

- [ ] **Step 5: Implement the draft**

```ts
// client/src/utils/activityDraft.ts
import {
  ActivityBookingPayload, ActivityKind, ActivitySourceType, Booking, DurationUnit, Refundability, TripElement,
} from '../types/trip';
import { DueAtBooking, PriceEntryValue, emptyPriceEntry, fromDues, toDues, validatePriceEntry } from './priceEntry';
import { JourneyGridValue, gridDues, gridFromBooking, gridPayload, syncGrid, validateGrid } from './journeyPrices';

// Per-person prices are keyed by the activity; a new activity has no id yet, so the server maps this placeholder.
export const ACTIVITY_SELF = '__self__';

export type ActivityPricing = 'total' | 'perPerson';

export interface ActivityDraft {
  kind: ActivityKind;
  name: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  durationValue: string;
  durationUnit: DurationUnit;
  locationName: string;
  address: string;
  quantity: string;
  /** False while a ticket's quantity still follows the number of travelers. */
  quantityEdited: boolean;
  travelerIds: string[];
  sourceType: ActivitySourceType | null;
  bookingSite: string;
  website: string;
  confirmationNumber: string;
  siteItineraryNumber: string;
  priceCash: string;
  pricePoints: string;
  rateNotes: string;
  pricing: ActivityPricing;
  /** One row (ACTIVITY_SELF); used when pricing is per person and travelers are set. */
  grid: JourneyGridValue;
  /** Due at booking (ignored when per person) and due at the activity. */
  price: PriceEntryValue;
  refundability: Refundability | null;
  cancelDate: string;
  cancelTime: string;
  cancellationPolicy: string;
  notes: string;
}

const defaultUnit = (kind: ActivityKind): DurationUnit => (kind === 'tour' ? 'days' : 'hours');
const str = (v: number | string | null | undefined) => (v == null ? '' : String(v));
const blank = (v: string) => v.trim() || null;
const numOrNull = (v: string) => (v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

export function emptyActivityDraft(kind: ActivityKind = 'ticket'): ActivityDraft {
  return {
    kind, name: '', startDate: '', startTime: '', endDate: '', endTime: '', durationValue: '', durationUnit: defaultUnit(kind),
    locationName: '', address: '', quantity: '', quantityEdited: false, travelerIds: [],
    sourceType: null, bookingSite: '', website: '', confirmationNumber: '', siteItineraryNumber: '',
    priceCash: '', pricePoints: '', rateNotes: '', pricing: 'total',
    grid: syncGrid({ journeys: [], perTraveler: false }, [ACTIVITY_SELF], []),
    price: emptyPriceEntry(), refundability: null, cancelDate: '', cancelTime: '', cancellationPolicy: '', notes: '',
  };
}

export function draftFromActivity(element: TripElement, booking: Booking | null | undefined): ActivityDraft {
  const a = element.activityDetails;
  const b = booking ?? null;
  const kind = a?.kind ?? 'ticket';
  const travelerIds = b?.travelerIds ?? [];
  const fromBooking = gridFromBooking(b, [element.id], travelerIds);
  const cancelBy = b?.cancelBy ?? '';
  return {
    kind, name: element.name ?? '',
    startDate: a?.startDate ?? '', startTime: a?.startTime ?? '', endDate: a?.endDate ?? '', endTime: a?.endTime ?? '',
    durationValue: str(a?.durationValue), durationUnit: a?.durationUnit ?? defaultUnit(kind),
    locationName: a?.locationName ?? '', address: a?.address ?? '',
    quantity: str(a?.quantity), quantityEdited: true, travelerIds,
    sourceType: a?.sourceType ?? null, bookingSite: b?.bookingSite ?? '', website: a?.website ?? '',
    confirmationNumber: b?.confirmationNumber ?? '', siteItineraryNumber: b?.siteItineraryNumber ?? '',
    priceCash: str(b?.advertisedPriceCash), pricePoints: str(b?.advertisedPricePoints), rateNotes: b?.rateNotes ?? '',
    pricing: (b?.journeyPrices?.length ?? 0) > 0 ? 'perPerson' : 'total',
    grid: { ...fromBooking, journeys: fromBooking.journeys.map(j => ({ ...j, elementId: ACTIVITY_SELF })) },
    price: b ? fromDues(b) : emptyPriceEntry(),
    refundability: b?.refundability ?? null,
    cancelDate: cancelBy.slice(0, 10), cancelTime: cancelBy.length > 10 ? cancelBy.slice(11, 16) : '',
    cancellationPolicy: b?.cancellationPolicy ?? '', notes: element.notes ?? '',
  };
}

export function setActivityKind(draft: ActivityDraft, kind: ActivityKind): ActivityDraft {
  return { ...draft, kind, durationUnit: draft.durationValue.trim() ? draft.durationUnit : defaultUnit(kind) };
}

export function setActivityTravelers(draft: ActivityDraft, travelerIds: string[]): ActivityDraft {
  const next = { ...draft, travelerIds, grid: syncGrid(draft.grid, [ACTIVITY_SELF], travelerIds) };
  if (draft.kind === 'ticket' && !draft.quantityEdited) next.quantity = travelerIds.length ? String(travelerIds.length) : '';
  return next;
}

export function usesPerPerson(draft: ActivityDraft): boolean {
  return draft.pricing === 'perPerson' && draft.travelerIds.length > 0;
}

export function activityDues(draft: ActivityDraft): DueAtBooking {
  if (usesPerPerson(draft)) return gridDues(draft.grid, draft.travelerIds);
  const { dueAtBookingCash, dueAtBookingPoints } = toDues(draft.price);
  return { dueAtBookingCash, dueAtBookingPoints };
}

// Same rules as the server (validateActivity). A planned activity hides "What you'll pay" and cancellation, so they aren't checked.
export function validateActivityDraft(draft: ActivityDraft, planned: boolean): string | null {
  if (!draft.name.trim()) return 'Name is required';
  if (!draft.startDate) return 'Start date is required';
  if (draft.endDate && draft.endDate < draft.startDate) return "End date can't be before the start date";
  if ((!draft.endDate || draft.endDate === draft.startDate) && draft.startTime && draft.endTime && draft.endTime < draft.startTime) {
    return "End time can't be before the start time";
  }
  if (draft.durationValue.trim()) {
    const n = Number(draft.durationValue);
    if (!Number.isFinite(n) || n <= 0) return 'Duration must be more than 0';
    if (draft.durationUnit === 'days' && !Number.isInteger(n)) return 'Days must be a whole number';
  }
  if (draft.quantity.trim()) {
    const n = Number(draft.quantity);
    if (!Number.isInteger(n) || n < 1) return 'Quantity must be a whole number, 1 or more';
  }
  if (draft.priceCash.trim() && !(Number(draft.priceCash) >= 0)) return 'Amounts must be 0 or more';
  if (draft.pricePoints.trim()) {
    const n = Number(draft.pricePoints);
    if (!Number.isInteger(n) || n < 0) return 'Points must be a whole number, 0 or more';
  }
  if (planned) return null;
  const priceError = (usesPerPerson(draft) ? validateGrid(draft.grid) : null) ?? validatePriceEntry(draft.price);
  if (priceError) return priceError;
  if (draft.cancelTime && !draft.cancelDate) return 'Add a cancel-by date for the time';
  return null;
}

export function isActivityDraftDirty(initial: ActivityDraft, current: ActivityDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}

// Element fields + booking fields; no status (the add dialog adds it, and PUT must not send it).
// A planned activity omits the dues and per-person prices.
export function activityPayload(draft: ActivityDraft, planned: boolean) {
  const booking: ActivityBookingPayload = {
    bookingSite: blank(draft.bookingSite),
    confirmationNumber: blank(draft.confirmationNumber),
    siteItineraryNumber: blank(draft.siteItineraryNumber),
    advertisedPriceCash: numOrNull(draft.priceCash),
    advertisedPricePoints: numOrNull(draft.pricePoints),
    rateNotes: blank(draft.rateNotes),
    refundability: draft.refundability,
    cancelBy: draft.cancelDate ? (draft.cancelTime ? `${draft.cancelDate}T${draft.cancelTime}` : draft.cancelDate) : null,
    cancellationPolicy: blank(draft.cancellationPolicy),
    travelerIds: draft.travelerIds,
  };
  if (!planned) {
    const dues = toDues(draft.price);
    if (usesPerPerson(draft)) {
      booking.dueLaterCash = dues.dueLaterCash;
      booking.dueLaterNotes = dues.dueLaterNotes;
      booking.journeyPrices = gridPayload(draft.grid);
    } else {
      Object.assign(booking, dues);
      booking.journeyPrices = [];
    }
  }
  return {
    elementType: 'activity' as const,
    name: draft.name.trim(),
    notes: blank(draft.notes),
    typeSpecificData: {
      kind: draft.kind,
      startDate: draft.startDate,
      startTime: blank(draft.startTime),
      endDate: blank(draft.endDate),
      endTime: blank(draft.endTime),
      durationValue: numOrNull(draft.durationValue),
      durationUnit: draft.durationValue.trim() ? draft.durationUnit : null,
      locationName: blank(draft.locationName),
      address: blank(draft.address),
      quantity: numOrNull(draft.quantity),
      sourceType: draft.sourceType,
      website: blank(draft.website),
    },
    booking,
  };
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest --run client/src/__tests__/activityDraft.test.ts`
Expected: PASS. If the per-person payload has an extra `travelerPrices` key, check that `perTraveler` is false in the test's grid (it is, from `emptyActivityDraft`).

- [ ] **Step 7: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit` (expect no errors), then:

```bash
git add client/src/types/trip.ts client/src/api/tripApi.ts client/src/utils/activityLabels.ts client/src/utils/activityDraft.ts client/src/__tests__/activityDraft.test.ts vitest.config.ts
git commit -m "feat(client): activity types, labels and form draft

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 7: Activity rows, labels and totals

**Files:**
- Modify: `client/src/utils/lodgingRows.ts` (`lodgingTotals`, ~119-142)
- Modify: `client/src/utils/priceEntry.ts` (`duesLine`, ~76-85)
- Create: `client/src/utils/activityRows.ts`
- Test: `client/src/__tests__/activityRows.test.ts`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// client/src/__tests__/activityRows.test.ts
import { describe, it, expect } from 'vitest';
import { ActivityDetails, Booking, TripElement, TripParticipant } from '../types/trip';
import {
  activityDuesLine, activityPriceLabel, activityTotals, activityWhenLabel, activityWhoLabel, buildActivityRows,
} from '../utils/activityRows';

const details = (over: Partial<ActivityDetails> = {}): ActivityDetails => ({
  kind: 'ticket', locationName: null, address: null, startDate: '2027-05-08', startTime: null, endDate: null, endTime: null,
  durationValue: null, durationUnit: null, quantity: null, sourceType: null, website: null, ...over,
});

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['a1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', ...over,
});

const activity = (id: string, name: string, over: Partial<ActivityDetails> = {}): TripElement => ({
  id, tripId: 't', elementType: 'activity', name, sortPosition: 0, createdAt: '', updatedAt: '', bookingId: `b-${id}`,
  activityDetails: details(over),
});

const people: TripParticipant[] = ['Dad', 'Mom', 'Ann', 'Ben'].map(n => ({ id: n.toLowerCase(), tripId: 't', displayName: n, createdAt: '' }));

describe('activityWhenLabel', () => {
  it.each([
    [{}, 'Sat, May 8'],
    [{ startTime: '19:30' }, 'Sat, May 8 · 7:30 PM'],
    [{ startTime: '10:00', endTime: '12:00' }, 'Sat, May 8 · 10:00 AM–12:00 PM'],
    [{ startTime: '10:00', endDate: '2027-05-08', endTime: '12:00' }, 'Sat, May 8 · 10:00 AM–12:00 PM'],
    [{ startDate: '2027-05-10', endDate: '2027-05-13' }, 'May 10 → May 13 · 4 days'],
    [{ startDate: '2027-05-10', startTime: '05:00', endDate: '2027-05-13', durationValue: 4, durationUnit: 'days' as const }, 'May 10 → May 13 · 4 days'],
    [{ startTime: '09:00', durationValue: 3, durationUnit: 'hours' as const }, 'Sat, May 8 · 9:00 AM · 3 hrs'],
    [{ startTime: '09:00', durationValue: 1, durationUnit: 'hours' as const }, 'Sat, May 8 · 9:00 AM · 1 hr'],
    [{ startDate: '2027-05-10', durationValue: 4, durationUnit: 'days' as const }, 'Mon, May 10 · 4 days'],
    [{ startDate: null }, ''],
  ])('%o → %s', (over, label) => {
    expect(activityWhenLabel(details(over))).toBe(label);
  });
});

describe('activityWhoLabel', () => {
  it.each([
    ['ticket', [], null, ''],
    ['ticket', ['dad', 'mom'], 2, 'Dad, Mom · 2 tickets'],
    ['ticket', ['dad'], 1, 'Dad · 1 ticket'],
    ['reservation', [], 4, 'party of 4'],
    ['tour', ['dad', 'mom', 'ann', 'ben'], 4, '4 travelers · 4 people'],
    ['tour', ['dad'], 1, 'Dad · 1 person'],
  ] as const)('%s %o %s', (kind, ids, quantity, label) => {
    expect(activityWhoLabel(kind, [...ids], people, quantity)).toBe(label);
  });
});

describe('activityPriceLabel', () => {
  it.each([
    ['per person', booking({ dueAtBookingCash: 1500, journeyPrices: [{ elementId: 'a1', priceCash: 750, pricePoints: null, travelerPrices: [] }] }), 'tour',
      '$1,500.00 total ($750.00/person)'],
    ['per person + later', booking({ dueAtBookingCash: 1500, dueLaterCash: 100, journeyPrices: [{ elementId: 'a1', priceCash: 750, pricePoints: null, travelerPrices: [] }] }), 'tour',
      '$1,500.00 total ($750.00/person) · $100.00 on tour'],
    ['both', booking({ dueAtBookingCash: 120, dueLaterCash: 60 }), 'ticket', '$180.00 total · $120.00 at booking · $60.00 at venue'],
    ['at booking', booking({ dueAtBookingCash: 120 }), 'ticket', '$120.00 total'],
    ['later only', booking({ dueLaterCash: 60 }), 'reservation', '$60.00 on arrival'],
    ['planned', booking({ status: 'planned', advertisedPriceCash: 120, dueAtBookingCash: 99 }), 'ticket', 'Quote $120'],
    ['quote', booking({ advertisedPriceCash: 120 }), 'ticket', 'Quote $120'],
    ['nothing', booking(), 'reservation', 'No prepayment'],
    ['planned nothing', booking({ status: 'planned' }), 'reservation', '—'],
  ] as const)('%s', (_name, b, kind, label) => {
    expect(activityPriceLabel(b, kind)).toBe(label);
  });

  it('shows a dash with no booking', () => {
    expect(activityPriceLabel(null, 'ticket')).toBe('—');
  });
});

describe('activityDuesLine', () => {
  it('names the later amount by kind', () => {
    expect(activityDuesLine(booking({ dueAtBookingCash: 120, dueLaterCash: 60, dueLaterNotes: 'Tips' }), 'tour'))
      .toBe('Total $180.00 · At booking $120.00 · Due on tour $60.00 (Tips)');
  });
});

describe('buildActivityRows and activityTotals', () => {
  const els = [
    activity('a1', 'Inca Trail', { kind: 'tour', startDate: '2027-05-10', locationName: 'Cusco', quantity: 2 }),
    activity('a2', 'Dinner', { kind: 'reservation', startDate: '2027-05-08', startTime: '20:00', quantity: 4 }),
    activity('a3', 'Museum', { startDate: '2027-05-08' }),
    { id: 'h1', tripId: 't', elementType: 'hotel', name: 'Hotel', sortPosition: 0, createdAt: '', updatedAt: '' } as TripElement,
  ];
  const bookings = [
    booking({
      id: 'b-a1', elementIds: ['a1'], travelerIds: ['dad', 'mom'], dueAtBookingCash: 1500, dueLaterCash: 100, actualTotalCash: 500,
      journeyPrices: [{ elementId: 'a1', priceCash: 750, pricePoints: null, travelerPrices: [] }], confirmationNumber: 'AE-1',
      refundability: 'partial', cancelBy: '2027-04-01',
    }),
    booking({ id: 'b-a2', elementIds: ['a2'], travelerIds: ['dad', 'mom'], dueAtBookingCash: 120, dueLaterCash: 60, actualTotalCash: 120 }),
    booking({ id: 'b-a3', elementIds: ['a3'], status: 'planned', advertisedPriceCash: 30 }),
  ];
  const now = new Date(2027, 0, 1);

  it('sorts by date, then time (no time first), then name, and fills the row', () => {
    const rows = buildActivityRows(els, bookings, people, now);
    expect(rows.map(r => r.name)).toEqual(['Museum', 'Dinner', 'Inca Trail']);
    const [museum, dinner, trek] = rows;
    expect(museum).toMatchObject({ status: 'planned', priceLabel: 'Quote $30', confirmation: '—', deadline: null });
    expect(dinner).toMatchObject({
      kind: 'reservation', whenLabel: 'Sat, May 8 · 8:00 PM', whoLabel: 'Dad, Mom · party of 4', paid: 'Paid $120.00',
      remaining: 'Remaining $60.00 on arrival',
    });
    expect(trek).toMatchObject({
      whenLabel: 'Mon, May 10', location: 'Cusco', confirmation: 'AE-1', priceLabel: '$1,500.00 total ($750.00/person) · $100.00 on tour',
      paid: 'Paid $500.00', remaining: 'Remaining $1,100.00 (incl. $1,000.00 due at booking)',
    });
    expect(trek.deadline?.state).toBe('ok');
  });

  it('totals booked activities and what was paid', () => {
    expect(activityTotals(els, bookings)).toMatchObject({ cash: 1780, label: '$1,780.00', paidLabel: '$620.00' });
  });
});
```

- [ ] **Step 2: Register the test and run it to verify it fails**

Add to `vitest.config.ts` `include`:

```ts
      'client/src/__tests__/activityRows.test.ts', // Activity row model, labels and totals
```

Run: `npx vitest --run client/src/__tests__/activityRows.test.ts`
Expected: FAIL, cannot find module `../utils/activityRows`.

- [ ] **Step 3: Share the section totals**

In `client/src/utils/lodgingRows.ts`, replace `lodgingTotals` with:

```ts
// Per element (each owns one booking): the amounts due if any are set, else the advertised total, else what was paid.
export function elementTotals(elements: TripElement[], bookings: Booking[], elementType: 'hotel' | 'activity'): FlightTotals {
  let cash = 0;
  let points = 0;
  for (const element of elements) {
    if (element.elementType !== elementType) continue;
    const b = stayBooking(element, bookings);
    if (!b || bookingStatus(b) !== 'booked') continue;
    const summary = paymentSummary(b);
    if (summary) {
      cash += summary.dueCash;
      points += summary.duePoints;
    } else if (b.advertisedPriceCash || b.advertisedPricePoints) {
      cash += b.advertisedPriceCash ?? 0;
      points += b.advertisedPricePoints ?? 0;
    } else {
      cash += b.actualTotalCash;
      points += b.actualTotalPoints;
    }
  }
  cash = Math.round(cash * 100) / 100;
  const ids = new Set(elements.filter(e => e.elementType === elementType).map(e => e.id));
  const paid = paidTotals(bookings, ids);
  return { cash, points, label: formatPrice(cash, points), ...paid, paidLabel: formatPaid(paid.paidCash, paid.paidPoints) };
}

export function lodgingTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  return elementTotals(elements, bookings, 'hotel');
}
```

- [ ] **Step 4: Let `duesLine` name the later amount**

In `client/src/utils/priceEntry.ts`, replace `duesLine` with:

```ts
// "Total … · At booking … · At check-in … (note)"; empty when no due field is set. Activities pass their own `laterLabel`.
export function duesLine(
  d: DueLineFields, { withTotal = false, laterLabel = 'At check-in' }: { withTotal?: boolean; laterLabel?: string } = {},
): string {
  const totals = dueTotals(d);
  if (!totals) return '';
  const atBooking = formatPrice(d.dueAtBookingCash, d.dueAtBookingPoints);
  return [
    withTotal ? `Total ${formatPrice(totals.cash, totals.points) || formatMoney(0)}` : '',
    atBooking ? `At booking ${atBooking}` : '',
    d.dueLaterCash ? `${laterLabel} ${formatMoney(d.dueLaterCash)}${d.dueLaterNotes ? ` (${d.dueLaterNotes})` : ''}` : '',
  ].filter(Boolean).join(' · ');
}
```

(Delete the old one-line comment above it so the comment is not duplicated.)

- [ ] **Step 5: Implement `activityRows.ts`**

```ts
// client/src/utils/activityRows.ts
import { ActivityDetails, ActivityKind, Booking, TripElement, TripParticipant } from '../types/trip';
import { FlightTotals, formatPrice } from './flightRows';
import { formatMoney } from './money';
import { dueTotals } from './dues';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { DeadlineState, cancelDeadlineState, cancelLabel, formatQuotePrice, formatTime, paymentSummary } from './lodging';
import { elementTotals, stayBooking } from './lodgingRows';
import { duesLine } from './priceEntry';
import { DUE_LATER_LABEL, DUE_LATER_SHORT } from './activityLabels';

export interface ActivityRow {
  id: string;
  name: string;
  kind: ActivityKind;
  startDate: string;
  startTime: string;
  whenLabel: string;
  location: string;
  whoLabel: string;
  priceLabel: string;
  confirmation: string;
  status: ElementStatus;
  deadline: { label: string; state: Exclude<DeadlineState, 'none'> } | null;
  paid: string | null;
  remaining: string | null;
}

function localDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const longDay = (ymd: string) => localDate(ymd).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const shortDay = (ymd: string) => localDate(ymd).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function inclusiveDays(start: string, end: string): number {
  const utc = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(end) - utc(start)) / 86400000) + 1;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function durationLabel(value: number | null | undefined, unit: string | null | undefined): string {
  if (!value) return '';
  return unit === 'days' ? plural(value, 'day', 'days') : plural(value, 'hr', 'hrs');
}

// "Sat, May 8 · 7:30 PM", "Sat, May 8 · 10:00 AM–12:00 PM", "May 10 → May 13 · 4 days", "Sat, May 8 · 9:00 AM · 3 hrs".
export function activityWhenLabel(a: ActivityDetails | null | undefined): string {
  if (!a?.startDate) return '';
  if (a.endDate && a.endDate !== a.startDate) {
    return `${shortDay(a.startDate)} → ${shortDay(a.endDate)} · ${plural(inclusiveDays(a.startDate, a.endDate), 'day', 'days')}`;
  }
  const start = formatTime(a.startTime);
  const end = formatTime(a.endTime);
  const time = start && end ? `${start}–${end}` : start;
  const duration = end ? '' : durationLabel(a.durationValue, a.durationUnit);
  return [longDay(a.startDate), time, duration].filter(Boolean).join(' · ');
}

const QUANTITY_TEXT: Record<ActivityKind, (n: number) => string> = {
  ticket: n => plural(n, 'ticket', 'tickets'),
  reservation: n => `party of ${n}`,
  tour: n => plural(n, 'person', 'people'),
};

// Names for 1–3 travelers, else "N travelers"; then the quantity ("2 tickets", "party of 4", "2 people").
export function activityWhoLabel(
  kind: ActivityKind, travelerIds: string[], participants: TripParticipant[], quantity: number | null | undefined,
): string {
  const names = travelerIds.map(id => participants.find(p => p.id === id)?.displayName).filter((n): n is string => Boolean(n));
  const who = travelerIds.length === 0 ? ''
    : travelerIds.length <= 3 && names.length === travelerIds.length ? names.join(', ')
      : `${travelerIds.length} travelers`;
  return [who, quantity ? QUANTITY_TEXT[kind](quantity) : ''].filter(Boolean).join(' · ');
}

// The dues if any is above 0 (a planned booking's dues are ignored), else the quote, else what was paid.
export function activityPriceLabel(b: Booking | null, kind: ActivityKind): string {
  if (!b) return '—';
  const later = DUE_LATER_SHORT[kind];
  const planned = bookingStatus(b) === 'planned';
  const totals = planned ? null : dueTotals(b);
  if (totals && (totals.cash > 0 || totals.points > 0)) {
    const atBooking = formatPrice(b.dueAtBookingCash, b.dueAtBookingPoints);
    const dueLater = b.dueLaterCash ? formatMoney(b.dueLaterCash) : '';
    const prices = b.journeyPrices ?? [];
    const single = prices.length === 1 && prices[0].travelerPrices.length === 0 ? prices[0] : null;
    const each = single ? formatPrice(single.priceCash, single.pricePoints) : '';
    if (each && atBooking) return `${atBooking} total (${each}/person)${dueLater ? ` · ${dueLater} ${later}` : ''}`;
    if (atBooking && dueLater) return `${formatPrice(totals.cash, totals.points)} total · ${atBooking} at booking · ${dueLater} ${later}`;
    if (dueLater) return `${dueLater} ${later}`;
    return `${formatPrice(totals.cash, totals.points)} total`;
  }
  const quote = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  if (quote) return `Quote ${quote}`;
  if (b.actualTotalCash || b.actualTotalPoints) return `Paid ${formatPrice(b.actualTotalCash, b.actualTotalPoints)}`;
  return planned ? '—' : 'No prepayment';
}

// "Total $180.00 · At booking $120.00 · Due at venue $60.00 (note)".
export function activityDuesLine(b: Booking, kind: ActivityKind): string {
  return duesLine(b, { withTotal: true, laterLabel: DUE_LATER_LABEL[kind] });
}

export function buildActivityRows(
  elements: TripElement[], bookings: Booking[], participants: TripParticipant[], now: Date = new Date(),
): ActivityRow[] {
  return elements
    .filter(e => e.elementType === 'activity')
    .map(element => {
      const a = element.activityDetails;
      const kind = a?.kind ?? 'ticket';
      const b = stayBooking(element, bookings);
      const booked = b !== null && bookingStatus(b) === 'booked';
      const priceLabel = activityPriceLabel(b, kind);
      const paidCash = Math.max(0, b?.actualTotalCash ?? 0);
      const paidPoints = Math.max(0, b?.actualTotalPoints ?? 0);
      const paidText = paidCash > 0 || paidPoints > 0 ? `Paid ${formatPrice(paidCash, paidPoints)}` : null;
      const state = booked ? cancelDeadlineState(b.cancelBy ?? null, now) : 'none';
      const summary = booked ? paymentSummary(b) : null;
      return {
        id: element.id,
        name: element.name,
        kind,
        startDate: a?.startDate ?? '',
        startTime: a?.startTime ?? '',
        whenLabel: activityWhenLabel(a),
        location: a?.locationName ?? '',
        whoLabel: activityWhoLabel(kind, b?.travelerIds ?? [], participants, a?.quantity),
        priceLabel,
        confirmation: b ? [b.siteItineraryNumber, b.confirmationNumber].filter(Boolean).join(' / ') || '—' : '—',
        status: elementStatus(element, bookings),
        deadline: state !== 'none' ? { label: cancelLabel(b), state } : null,
        paid: paidText && paidText !== priceLabel ? paidText : null,
        remaining: summary && (summary.remainingCash > 0 || summary.remainingPoints > 0)
          ? summary.label.replace(/ at check-in$/, ` ${DUE_LATER_SHORT[kind]}`)
          : null,
      };
    })
    .sort((x, y) => {
      if (x.startDate !== y.startDate) {
        if (!x.startDate) return 1;
        if (!y.startDate) return -1;
        return x.startDate < y.startDate ? -1 : 1;
      }
      if (x.startTime !== y.startTime) return x.startTime < y.startTime ? -1 : 1;
      return x.name.localeCompare(y.name);
    });
}

export function activityTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  return elementTotals(elements, bookings, 'activity');
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest --run client/src/__tests__/activityRows.test.ts client/src/__tests__/lodgingRows.test.ts client/src/__tests__/lodgingDrafts.test.ts`
Expected: PASS. (`'' < '20:00'` sorts rows without a time first.)

- [ ] **Step 7: Commit**

```bash
git add client/src/utils/activityRows.ts client/src/utils/lodgingRows.ts client/src/utils/priceEntry.ts client/src/__tests__/activityRows.test.ts vitest.config.ts
git commit -m "feat(client): activity rows, labels and totals

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 8: `JourneyPriceGrid` row label and `LodgingPaymentsTab` empty text

**Files:**
- Modify: `client/src/components/JourneyPriceGrid.tsx` (props ~9-20; render ~44-56)
- Modify: `client/src/components/LodgingPaymentsTab.tsx` (props ~11-22; ~23-28)
- Test: `client/src/__tests__/JourneyPriceGrid.test.tsx`, `client/src/__tests__/LodgingPaymentsTab.test.tsx`

- [ ] **Step 1: Write the failing tests**

Append inside `describe('JourneyPriceGrid', ...)` in `client/src/__tests__/JourneyPriceGrid.test.tsx`:

```tsx
  it('uses rowLabel for rows that are not flights', () => {
    const value = gridFromBooking(null, ['__self__'], ['dad']);
    renderWithMantine(<JourneyPriceGrid value={value} onChange={() => {}} flights={[]} travelers={[people[0]]} rowLabel={() => 'Per person'} />);
    expect(screen.getByText('Per person')).toBeTruthy();
    expect(screen.getByLabelText('Per person cash')).toBeTruthy();
  });
```

Append inside `describe('LodgingPaymentsTab', ...)` in `client/src/__tests__/LodgingPaymentsTab.test.tsx`:

```tsx
  it('shows custom text when there is no booking', () => {
    renderTab(null, { emptyText: 'Save the activity to start recording payments.' });
    expect(screen.getByText('Save the activity to start recording payments.')).toBeTruthy();
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest --run client/src/__tests__/JourneyPriceGrid.test.tsx client/src/__tests__/LodgingPaymentsTab.test.tsx`
Expected: FAIL (`rowLabel`/`emptyText` are ignored; TS errors are not reported by vitest, the assertions fail).

- [ ] **Step 3: Implement**

`JourneyPriceGrid.tsx` — add to `JourneyPriceGridProps`:

```ts
  /** Row label for an element; defaults to the flight's label. */
  rowLabel?: (elementId: string) => string;
```

Add `rowLabel` to the destructured props and change the label line to:

```ts
        const label = rowLabel ? rowLabel(row.elementId) : flight ? flightOptionLabel(flight) : 'Flight';
```

`LodgingPaymentsTab.tsx` — add to `LodgingPaymentsTabProps`:

```ts
  /** Shown when there is no booking yet. */
  emptyText?: string;
```

Destructure `emptyText = 'Save the stay details to start recording payments.'` and render `{emptyText}` in the `!booking` branch instead of the literal text.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest --run client/src/__tests__/JourneyPriceGrid.test.tsx client/src/__tests__/LodgingPaymentsTab.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/JourneyPriceGrid.tsx client/src/components/LodgingPaymentsTab.tsx client/src/__tests__/JourneyPriceGrid.test.tsx client/src/__tests__/LodgingPaymentsTab.test.tsx
git commit -m "feat(client): rowLabel on JourneyPriceGrid, emptyText on LodgingPaymentsTab

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---
### Task 9: `ActivityForm`

**Files:**
- Create: `client/src/components/ActivityForm.tsx`
- Test: `client/src/__tests__/ActivityForm.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

```tsx
// client/src/__tests__/ActivityForm.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ActivityForm } from '../components/ActivityForm';
import { ActivityDraft, emptyActivityDraft } from '../utils/activityDraft';
import { TripParticipant } from '../types/trip';

const people: TripParticipant[] = [
  { id: 'dad', tripId: 't', displayName: 'Dad', createdAt: '' },
  { id: 'mom', tripId: 't', displayName: 'Mom', createdAt: '' },
];

let latest: ActivityDraft;

function Harness({ planned = false, participants = people }: { planned?: boolean; participants?: TripParticipant[] }) {
  const [draft, setDraft] = useState(() => emptyActivityDraft('ticket'));
  latest = draft;
  return <ActivityForm draft={draft} onChange={setDraft} participants={participants} planned={planned} />;
}

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe('ActivityForm', { timeout: 30000 }, () => {
  afterEach(() => cleanup());

  it('changes labels and defaults with the kind', async () => {
    renderWithMantine(<Harness />);
    expect(input('Tickets')).toBeTruthy();
    expect(input('Due at venue (cash)')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Reservation' }));
    expect(input('Party size')).toBeTruthy();
    expect(screen.getByText("Leave blank if you'll pay on the day.")).toBeTruthy();
    expect(screen.queryByLabelText('Due on arrival (cash)')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Add a price' }));
    expect(input('Due on arrival (cash)')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Tour' }));
    expect(input('People')).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'Days' }) as HTMLInputElement).checked).toBe(true);
    expect(latest.kind).toBe('tour');
  });

  it('keeps the ticket count in step with travelers until it is edited', async () => {
    renderWithMantine(<Harness />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dad' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mom' }));
    expect(input('Tickets').value).toBe('2');
    expect(latest.travelerIds).toEqual(['dad', 'mom']);
    fireEvent.change(input('Tickets'), { target: { value: '3' } });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mom' }));
    expect(input('Tickets').value).toBe('3');
  });

  it('offers a per-person price once travelers are chosen', async () => {
    renderWithMantine(<Harness />);
    expect(screen.queryByRole('radio', { name: 'Per person' })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dad' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Per person' }));
    expect(input('Per person cash')).toBeTruthy();
    expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();
    expect(latest.pricing).toBe('perPerson');
  });

  it('hides what you pay and cancellation when planned', () => {
    renderWithMantine(<Harness planned />);
    expect(input('Quote total (cash)')).toBeTruthy();
    expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();
    expect(screen.queryByLabelText('Cancellation policy')).toBeNull();
  });

  it('explains where travelers come from when the trip has none', () => {
    renderWithMantine(<Harness participants={[]} />);
    expect(screen.getByText("Add travelers to the trip to choose who's going.")).toBeTruthy();
  });
});
```

- [ ] **Step 2: Register the test and run it to verify it fails**

Add to `vitest.config.ts` `include`:

```ts
      'client/src/__tests__/ActivityForm.test.tsx', // Activity form by kind, travelers and pricing
```

Run: `npx vitest --run client/src/__tests__/ActivityForm.test.tsx`
Expected: FAIL, cannot find module `../components/ActivityForm`.

- [ ] **Step 3: Implement**

```tsx
// client/src/components/ActivityForm.tsx
import { useState } from 'react';
import { Button, Checkbox, Group, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { ActivityKind, ActivitySourceType, DurationUnit, Refundability, TripParticipant } from '../types/trip';
import { ActivityDraft, ActivityPricing, setActivityKind, setActivityTravelers, usesPerPerson } from '../utils/activityDraft';
import {
  ACTIVITY_KIND_OPTIONS, ACTIVITY_SOURCE_OPTIONS, DUE_LATER_LABEL, DURATION_UNIT_OPTIONS, QUANTITY_LABEL, TITLE_PLACEHOLDER,
} from '../utils/activityLabels';
import { REFUNDABILITY_OPTIONS } from '../utils/lodging';
import { PriceEntryValue } from '../utils/priceEntry';
import { JourneyPriceGrid } from './JourneyPriceGrid';

interface ActivityFormProps {
  draft: ActivityDraft;
  onChange: (draft: ActivityDraft) => void;
  /** The trip's travelers; new ones are added in the travelers strip. */
  participants: TripParticipant[];
  /** Planned activities only have a quote: no "What you'll pay" or cancellation. */
  planned: boolean;
}

const PRICING_OPTIONS = [
  { label: 'One total', value: 'total' },
  { label: 'Per person', value: 'perPerson' },
];

function Heading({ children }: { children: string }) {
  return <Text size="xs" fw={700} c="dimmed" tt="uppercase" mt="xs">{children}</Text>;
}

function hasPrice(d: ActivityDraft): boolean {
  const p = d.price;
  const grid = d.grid.journeys.some(j => j.price.cash || j.price.points);
  return Boolean(d.priceCash || d.pricePoints || d.rateNotes || p.atBookingCash || p.atBookingPoints || p.atCheckInCash || grid);
}

export function ActivityForm({ draft, onChange, participants, planned }: ActivityFormProps) {
  const [priceOpen, setPriceOpen] = useState(false);
  const set = (patch: Partial<ActivityDraft>) => onChange({ ...draft, ...patch });
  const setPrice = (patch: Partial<PriceEntryValue>) => set({ price: { ...draft.price, ...patch } });
  const perPerson = usesPerPerson(draft);
  const selected = participants.filter(p => draft.travelerIds.includes(p.id));
  const priceHidden = draft.kind === 'reservation' && !priceOpen && !hasPrice(draft);
  const laterLabel = DUE_LATER_LABEL[draft.kind];

  const toggleTraveler = (id: string, on: boolean) => {
    const ids = participants.map(p => p.id).filter(pid => (pid === id ? on : draft.travelerIds.includes(pid)));
    onChange(setActivityTravelers(draft, ids));
  };

  return (
    <Stack gap="xs">
      <SegmentedControl
        aria-label="Kind" fullWidth size="xs" data={ACTIVITY_KIND_OPTIONS}
        value={draft.kind} onChange={v => onChange(setActivityKind(draft, v as ActivityKind))}
      />
      <TextInput label="Title" required placeholder={TITLE_PLACEHOLDER[draft.kind]} value={draft.name}
        onChange={e => set({ name: e.currentTarget.value })} />

      <Heading>When</Heading>
      <SimpleGrid cols={2} spacing="xs">
        <TextInput label="Start date" type="date" required value={draft.startDate} onChange={e => set({ startDate: e.currentTarget.value })} />
        <TextInput label="Start time" type="time" value={draft.startTime} onChange={e => set({ startTime: e.currentTarget.value })} />
        <TextInput label="End date" type="date" value={draft.endDate} onChange={e => set({ endDate: e.currentTarget.value })} />
        <TextInput label="End time" type="time" value={draft.endTime} onChange={e => set({ endTime: e.currentTarget.value })} />
      </SimpleGrid>
      <Group gap="xs" align="flex-end">
        <TextInput label="Duration" type="number" min={0} step="any" w={120} value={draft.durationValue}
          onChange={e => set({ durationValue: e.currentTarget.value })} />
        <SegmentedControl aria-label="Duration unit" size="xs" data={DURATION_UNIT_OPTIONS}
          value={draft.durationUnit} onChange={v => set({ durationUnit: v as DurationUnit })} />
      </Group>

      <Heading>Where</Heading>
      <TextInput label="Location" placeholder="Venue, restaurant or meeting point" value={draft.locationName}
        onChange={e => set({ locationName: e.currentTarget.value })} />
      <TextInput label="Address" value={draft.address} onChange={e => set({ address: e.currentTarget.value })} />

      <Heading>Who</Heading>
      {participants.length === 0 ? (
        <Text size="sm" c="dimmed">Add travelers to the trip to choose who's going.</Text>
      ) : (
        <Group gap="md">
          {participants.map(p => (
            <Checkbox key={p.id} label={p.displayName} checked={draft.travelerIds.includes(p.id)}
              onChange={e => toggleTraveler(p.id, e.currentTarget.checked)} />
          ))}
        </Group>
      )}
      <TextInput label={QUANTITY_LABEL[draft.kind]} type="number" min={1} step={1} w={140} value={draft.quantity}
        onChange={e => set({ quantity: e.currentTarget.value, quantityEdited: true })} />

      <Heading>Bought</Heading>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
        <Select label="Source" placeholder="Choose" clearable data={ACTIVITY_SOURCE_OPTIONS} value={draft.sourceType}
          onChange={v => set({ sourceType: (v as ActivitySourceType | null) ?? null })} />
        <TextInput label="Seller" placeholder="Ticketmaster, Viator, box office…" value={draft.bookingSite}
          onChange={e => set({ bookingSite: e.currentTarget.value })} />
        <TextInput label="Website" value={draft.website} onChange={e => set({ website: e.currentTarget.value })} />
      </SimpleGrid>
      <SimpleGrid cols={2} spacing="xs">
        <TextInput label="Confirmation #" value={draft.confirmationNumber} onChange={e => set({ confirmationNumber: e.currentTarget.value })} />
        <TextInput label="Itinerary #" value={draft.siteItineraryNumber} onChange={e => set({ siteItineraryNumber: e.currentTarget.value })} />
      </SimpleGrid>

      <Heading>Price</Heading>
      {draft.kind === 'reservation' && <Text size="xs" c="dimmed">Leave blank if you'll pay on the day.</Text>}
      {priceHidden ? (
        <Group>
          <Button variant="subtle" size="compact-xs" onClick={() => setPriceOpen(true)}>Add a price</Button>
        </Group>
      ) : (
        <>
          <SimpleGrid cols={2} spacing="xs">
            <TextInput label="Quote total (cash)" type="number" step="0.01" value={draft.priceCash}
              onChange={e => set({ priceCash: e.currentTarget.value })} />
            <TextInput label="Quote total (points)" type="number" step="1" value={draft.pricePoints}
              onChange={e => set({ pricePoints: e.currentTarget.value })} />
          </SimpleGrid>
          <TextInput label="Price notes" placeholder="e.g. Section 104, row F" value={draft.rateNotes}
            onChange={e => set({ rateNotes: e.currentTarget.value })} />
          {!planned && (
            <>
              <Text size="sm" fw={600} mt="xs">What you'll pay</Text>
              {draft.travelerIds.length > 0 && (
                <SegmentedControl aria-label="Pricing" size="xs" data={PRICING_OPTIONS} value={draft.pricing}
                  onChange={v => set({ pricing: v as ActivityPricing })} />
              )}
              {perPerson ? (
                <JourneyPriceGrid value={draft.grid} onChange={grid => set({ grid })} flights={[]} travelers={selected}
                  rowLabel={() => 'Per person'} />
              ) : (
                <SimpleGrid cols={2} spacing="xs">
                  <TextInput label="Due at booking (cash)" type="number" step="0.01" value={draft.price.atBookingCash}
                    onChange={e => setPrice({ atBookingCash: e.currentTarget.value })} />
                  <TextInput label="Due at booking (points)" type="number" step="1" value={draft.price.atBookingPoints}
                    onChange={e => setPrice({ atBookingPoints: e.currentTarget.value })} />
                </SimpleGrid>
              )}
              <SimpleGrid cols={2} spacing="xs">
                <TextInput label={`${laterLabel} (cash)`} type="number" step="0.01" value={draft.price.atCheckInCash}
                  onChange={e => setPrice({ atCheckInCash: e.currentTarget.value })} />
                <TextInput label={`${laterLabel} note`} placeholder="e.g. Tips not included" value={draft.price.checkInNotes}
                  onChange={e => setPrice({ checkInNotes: e.currentTarget.value })} />
              </SimpleGrid>
            </>
          )}
        </>
      )}

      {!planned && (
        <>
          <Heading>Cancellation</Heading>
          <Select label="Refundability" placeholder="Choose" clearable data={REFUNDABILITY_OPTIONS} value={draft.refundability}
            onChange={v => set({ refundability: (v as Refundability | null) ?? null })} />
          <SimpleGrid cols={2} spacing="xs">
            <TextInput label="Cancel by date" type="date" value={draft.cancelDate} onChange={e => set({ cancelDate: e.currentTarget.value })} />
            <TextInput label="Cancel by time" type="time" value={draft.cancelTime} onChange={e => set({ cancelTime: e.currentTarget.value })} />
          </SimpleGrid>
          <Textarea label="Cancellation policy" autosize minRows={2} value={draft.cancellationPolicy}
            onChange={e => set({ cancellationPolicy: e.currentTarget.value })} />
        </>
      )}

      <Textarea label="Notes" autosize minRows={2} value={draft.notes} onChange={e => set({ notes: e.currentTarget.value })} />
    </Stack>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest --run client/src/__tests__/ActivityForm.test.tsx`
Expected: PASS. If `getByLabelText('Tickets')` matches more than one element, scope it with `screen.getByRole('spinbutton', { name: 'Tickets' })`.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/ActivityForm.tsx client/src/__tests__/ActivityForm.test.tsx vitest.config.ts
git commit -m "feat(client): ActivityForm

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 10: `AddActivityDialog`

**Files:**
- Create: `client/src/components/AddActivityDialog.tsx`
- Test: `client/src/__tests__/AddActivityDialog.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

```tsx
// client/src/__tests__/AddActivityDialog.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { AddActivityDialog } from '../components/AddActivityDialog';
import { tripApi } from '../api/tripApi';

vi.mock('../api/tripApi', () => ({ tripApi: { createElement: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

const people = [{ id: 'dad', tripId: 't1', displayName: 'Dad', createdAt: '' }];

function renderDialog(onCreated = vi.fn()) {
  renderWithMantine(<AddActivityDialog tripId="t1" opened participants={people} onClose={() => {}} onCreated={onCreated} />);
  return onCreated;
}

async function fillBasics() {
  await userEvent.type(screen.getByLabelText(/^Title/), 'Hamilton');
  fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: '2027-05-08' } });
}

describe('AddActivityDialog', { timeout: 30000 }, () => {
  beforeEach(() => vi.mocked(tripApi.createElement).mockReset());
  afterEach(() => cleanup());

  it('requires a title', async () => {
    renderDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    expect(await screen.findByText('Title is required')).toBeTruthy();
    expect(tripApi.createElement).not.toHaveBeenCalled();
  });

  it('creates a booked ticket', async () => {
    const created = { id: 'a1', elementType: 'activity', name: 'Hamilton' };
    vi.mocked(tripApi.createElement).mockResolvedValue(created as any);
    const onCreated = renderDialog();
    await fillBasics();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dad' }));
    await userEvent.type(screen.getByLabelText('Due at booking (cash)'), '199');
    await userEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created));
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1];
    expect(payload).toMatchObject({
      elementType: 'activity', name: 'Hamilton',
      typeSpecificData: { kind: 'ticket', startDate: '2027-05-08', quantity: 1 },
      booking: { status: 'booked', travelerIds: ['dad'], dueAtBookingCash: 199, journeyPrices: [] },
    });
    expect(payload).not.toHaveProperty('firstTransaction');
  });

  it('records a first payment when asked', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'a1' } as any);
    renderDialog();
    await fillBasics();
    await userEvent.type(screen.getByLabelText('Due at booking (cash)'), '50');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Also record payment' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    expect(vi.mocked(tripApi.createElement).mock.calls[0][1].firstTransaction).toMatchObject({ transactionDate: expect.any(String) });
  });

  it('creates a planned reservation with only a quote', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'a2' } as any);
    renderDialog();
    await userEvent.click(screen.getByRole('radio', { name: 'Reservation' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    await fillBasics();
    await userEvent.click(screen.getByRole('button', { name: 'Add a price' }));
    await userEvent.type(screen.getByLabelText('Quote total (cash)'), '80');
    expect(screen.queryByRole('checkbox', { name: 'Also record payment' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1];
    expect(payload).toMatchObject({ typeSpecificData: { kind: 'reservation' }, booking: { status: 'planned', advertisedPriceCash: 80 } });
    expect(payload.booking).not.toHaveProperty('dueAtBookingCash');
  });
});
```

- [ ] **Step 2: Rename the client title message**

The form labels the name "Title", so in `client/src/utils/activityDraft.ts` change `return 'Name is required';` to `return 'Title is required';`, and in `client/src/__tests__/activityDraft.test.ts` change `[{ name: ' ' }, 'Name is required'],` to `[{ name: ' ' }, 'Title is required'],`.

- [ ] **Step 3: Register the test and run it to verify it fails**

Add to `vitest.config.ts` `include`:

```ts
      'client/src/__tests__/AddActivityDialog.test.tsx', // Add activity dialog payloads
```

Run: `npx vitest --run client/src/__tests__/AddActivityDialog.test.tsx`
Expected: FAIL, cannot find module `../components/AddActivityDialog`.

- [ ] **Step 4: Implement**

```tsx
// client/src/components/AddActivityDialog.tsx
import { useRef, useState } from 'react';
import { Alert, Button, Group, Modal, SegmentedControl, Stack } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { tripApi } from '../api/tripApi';
import { TripElement, TripParticipant } from '../types/trip';
import { ActivityForm } from './ActivityForm';
import { DiscardChangesModal } from './DiscardChangesModal';
import { FirstPaymentFields } from './FirstPaymentFields';
import { activityDues, activityPayload, emptyActivityDraft, isActivityDraftDirty, validateActivityDraft } from '../utils/activityDraft';
import { emptyFirstPayment, firstTransactionFor, validateFirstPayment } from '../utils/priceEntry';

type NewActivityStatus = 'planned' | 'booked';

const STATUS_OPTIONS = [
  { label: 'Planned', value: 'planned' },
  { label: 'Booked', value: 'booked' },
];

interface AddActivityDialogProps {
  tripId: string;
  opened: boolean;
  participants: TripParticipant[];
  onClose: () => void;
  onCreated: (element: TripElement) => Promise<void> | void;
}

export function AddActivityDialog({ tripId, opened, participants, onClose, onCreated }: AddActivityDialogProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState(() => emptyActivityDraft('ticket'));
  const [formKey, setFormKey] = useState(0);
  const [status, setStatus] = useState<NewActivityStatus>('booked');
  const planned = status === 'planned';
  const [firstPayment, setFirstPayment] = useState(() => emptyFirstPayment());
  const initialFirstPayment = useRef(firstPayment);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const reset = () => {
    setStatus('booked');
    setDraft(emptyActivityDraft('ticket'));
    setFormKey(k => k + 1);
    const fresh = emptyFirstPayment();
    initialFirstPayment.current = fresh;
    setFirstPayment(fresh);
    setError(null);
  };

  const closeNow = () => {
    reset();
    setConfirmingDiscard(false);
    onClose();
  };

  const handleClose = () => {
    const paymentChanged = JSON.stringify(firstPayment) !== JSON.stringify(initialFirstPayment.current);
    if (isActivityDraftDirty(emptyActivityDraft(draft.kind), draft) || paymentChanged) setConfirmingDiscard(true);
    else closeNow();
  };

  const save = async () => {
    const problem = validateActivityDraft(draft, planned) ?? (planned ? null : validateFirstPayment(firstPayment));
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const payload = activityPayload(draft, planned);
      const firstTransaction = planned ? undefined : firstTransactionFor(firstPayment, activityDues(draft));
      const created = await tripApi.createElement(tripId, {
        ...payload,
        booking: { ...payload.booking, status },
        ...(firstTransaction ? { firstTransaction } : {}),
      });
      reset();
      await onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add activity');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal opened={opened} onClose={handleClose} title="Add activity" size="lg" fullScreen={isMobile}>
        {error && <Alert color="red" mb="sm">{error}</Alert>}
        <SegmentedControl
          aria-label="Booking status" fullWidth size="xs" mb="sm" data={STATUS_OPTIONS}
          value={status} onChange={value => setStatus(value as NewActivityStatus)}
        />
        <ActivityForm key={formKey} draft={draft} onChange={setDraft} participants={participants} planned={planned} />
        {!planned && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={activityDues(draft)} />
          </Stack>
        )}
        <Group mt="md" justify="flex-end">
          <Button variant="default" onClick={handleClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>Save activity</Button>
        </Group>
      </Modal>
      <DiscardChangesModal opened={confirmingDiscard} onKeepEditing={() => setConfirmingDiscard(false)} onDiscard={closeNow} />
    </>
  );
}
```

(`formKey` remounts the form after a save so the reservation "Add a price" toggle resets. Changing only the kind on an empty form is not treated as dirty because the comparison uses an empty draft of the same kind.)

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest --run client/src/__tests__/AddActivityDialog.test.tsx client/src/__tests__/activityDraft.test.ts`
Expected: PASS. If `getByLabelText(/^Title/)` fails because Mantine appends ` *` to required labels inside the same element, it still matches the regex; if it matches two elements, use `screen.getByRole('textbox', { name: /Title/ })`.

- [ ] **Step 6: Commit**

```bash
git add client/src/components/AddActivityDialog.tsx client/src/__tests__/AddActivityDialog.test.tsx client/src/utils/activityDraft.ts client/src/__tests__/activityDraft.test.ts vitest.config.ts
git commit -m "feat(client): AddActivityDialog

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 11: `ActivityDetailsTab`

**Files:**
- Create: `client/src/components/ActivityDetailsTab.tsx`
- Test: `client/src/__tests__/ActivityDetailsTab.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

```tsx
// client/src/__tests__/ActivityDetailsTab.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ActivityDetailsTab } from '../components/ActivityDetailsTab';
import { tripApi } from '../api/tripApi';
import { Booking, TripElement } from '../types/trip';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    updateElement: vi.fn(), markBooked: vi.fn(), deleteElement: vi.fn(), dismissElement: vi.fn(), restoreElement: vi.fn(),
    uncancelBooking: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../components/CancelBookingModal', () => ({
  CancelBookingModal: ({ booking, onCancelled }: { booking: Booking; onCancelled: (b: Booking) => void }) => (
    <button type="button" onClick={() => onCancelled(booking)}>mock confirm cancel</button>
  ),
}));

const people = [
  { id: 'dad', tripId: 't1', displayName: 'Dad', createdAt: '' },
  { id: 'mom', tripId: 't1', displayName: 'Mom', createdAt: '' },
];

const element: TripElement = {
  id: 'a1', tripId: 't1', elementType: 'activity', name: 'Hamilton', sortPosition: 0, createdAt: '', updatedAt: '', bookingId: 'b1',
  activityDetails: {
    kind: 'ticket', locationName: 'Richard Rodgers Theatre', address: '226 W 46th St', startDate: '2027-05-08', startTime: '19:30',
    endDate: null, endTime: null, durationValue: null, durationUnit: null, quantity: 2, sourceType: 'website', website: 'https://hamilton.example',
  },
};

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't1', confirmationNumber: 'TM-1', advertisedPriceCash: 400, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['a1'], travelerIds: ['dad', 'mom'], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', bookingSite: 'Ticketmaster', rateNotes: 'Row F', dueAtBookingCash: 398, ...over,
});

function renderTab(b: Booking | null, onChanged = vi.fn()) {
  renderWithMantine(
    <ActivityDetailsTab tripId="t1" element={element} booking={b} participants={people} onChanged={onChanged} onDeleted={vi.fn()}
      onEditingChange={vi.fn()} onDirtyChange={vi.fn()} />,
  );
  return onChanged;
}

describe('ActivityDetailsTab', { timeout: 30000 }, () => {
  beforeEach(() => {
    for (const fn of Object.values(tripApi)) vi.mocked(fn as any).mockReset().mockResolvedValue({});
  });
  afterEach(() => cleanup());

  it('shows the activity and its booking', () => {
    renderTab(booking());
    expect(screen.getByText('Sat, May 8 · 7:30 PM')).toBeTruthy();
    expect(screen.getByText('Ticket')).toBeTruthy();
    expect(screen.getByText('Richard Rodgers Theatre')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open in Maps' })).toBeTruthy();
    expect(screen.getByText('Dad, Mom · 2 tickets')).toBeTruthy();
    expect(screen.getByText('Ticketmaster · Confirmation TM-1')).toBeTruthy();
    expect(screen.getByText('Source: Website')).toBeTruthy();
    expect(screen.getByText('Quote $400 · Row F')).toBeTruthy();
    expect(screen.getByText('Total $398.00 · At booking $398.00')).toBeTruthy();
  });

  it('edits and saves without sending a status', async () => {
    const onChanged = renderTab(booking());
    await userEvent.click(screen.getByRole('button', { name: 'Edit activity' }));
    const title = screen.getByRole('textbox', { name: /Title/ });
    await userEvent.clear(title);
    await userEvent.type(title, 'Hamilton (matinee)');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    const [tripId, id, payload] = vi.mocked(tripApi.updateElement).mock.calls[0];
    expect([tripId, id]).toEqual(['t1', 'a1']);
    expect(payload).toMatchObject({
      name: 'Hamilton (matinee)', typeSpecificData: { startTime: '19:30', quantity: 2 },
      booking: { travelerIds: ['dad', 'mom'], dueAtBookingCash: 398 },
    });
    expect(payload).not.toHaveProperty('elementType');
    expect(payload.booking).not.toHaveProperty('status');
  });

  it('marks a planned activity as booked', async () => {
    const onChanged = renderTab(booking({ status: 'planned', dueAtBookingCash: null }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    await userEvent.type(screen.getByLabelText('Due at booking (cash)'), '120');
    await userEvent.click(screen.getByRole('button', { name: 'Save as booked' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(vi.mocked(tripApi.updateElement).mock.calls[0][2].booking).toMatchObject({ dueAtBookingCash: 120 });
    expect(tripApi.markBooked).toHaveBeenCalledWith('t1', 'b1', {});
  });

  it('dismisses a planned activity', async () => {
    renderTab(booking({ status: 'planned' }));
    await userEvent.click(screen.getByRole('button', { name: 'Not booking this' }));
    await waitFor(() => expect(tripApi.dismissElement).toHaveBeenCalledWith('t1', 'a1'));
  });

  it('cancels a booked activity and undoes a cancel', async () => {
    const onChanged = renderTab(booking());
    await userEvent.click(screen.getByRole('button', { name: 'Cancel activity' }));
    await userEvent.click(screen.getByRole('button', { name: 'mock confirm cancel' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    cleanup();
    renderTab(booking({ status: 'cancelled' }));
    expect(screen.queryByRole('button', { name: 'Edit activity' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Undo cancel' }));
    await waitFor(() => expect(tripApi.uncancelBooking).toHaveBeenCalledWith('t1', 'b1'));
  });

  it('deletes after confirming', async () => {
    renderTab(booking());
    await userEvent.click(screen.getByRole('button', { name: 'Delete activity' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(tripApi.deleteElement).toHaveBeenCalledWith('t1', 'a1'));
  });
});
```

- [ ] **Step 2: Register the test and run it to verify it fails**

Add to `vitest.config.ts` `include`:

```ts
      'client/src/__tests__/ActivityDetailsTab.test.tsx', // Activity details tab and actions
```

Run: `npx vitest --run client/src/__tests__/ActivityDetailsTab.test.tsx`
Expected: FAIL, cannot find module `../components/ActivityDetailsTab`.

- [ ] **Step 3: Implement**

```tsx
// client/src/components/ActivityDetailsTab.tsx
import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Anchor, Badge, Button, Group, Stack, Text } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { ActivityForm } from './ActivityForm';
import { CancelBookingModal } from './CancelBookingModal';
import { FirstPaymentFields } from './FirstPaymentFields';
import {
  ActivityDraft, activityDues, activityPayload, draftFromActivity, isActivityDraftDirty, validateActivityDraft,
} from '../utils/activityDraft';
import { activityDuesLine, activityWhenLabel, activityWhoLabel } from '../utils/activityRows';
import { ACTIVITY_KIND_LABEL, sourceLabel } from '../utils/activityLabels';
import { cancelDeadlineState, cancelLabel, formatQuotePrice } from '../utils/lodging';
import { emptyFirstPayment, firstTransactionFor, validateFirstPayment } from '../utils/priceEntry';
import { formatPrice } from '../utils/flightRows';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, elementStatus, isArchived } from '../utils/elementStatus';
import { previousBookingLine } from '../utils/bookingChain';

interface ActivityDetailsTabProps {
  tripId: string;
  element: TripElement;
  /** The activity's active booking, or its last cancelled one (see `stayBooking`). */
  booking: Booking | null;
  participants: TripParticipant[];
  onChanged: () => Promise<void> | void;
  onDeleted: () => Promise<void> | void;
  onEditingChange: (editing: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
}

// 'book' is Mark as booked: the full form plus "Also record payment".
type Mode = 'edit' | 'book';

const DEADLINE_COLOR = { ok: 'green', soon: 'orange', passed: 'dimmed', none: undefined } as const;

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
    b.confirmationNumber ? `Confirmation ${b.confirmationNumber}` : '',
  ].filter(Boolean).join(' · ');
}

function quoteLine(b: Booking): string {
  const total = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const notes = b.rateNotes?.trim() ?? '';
  return [total ? `Quote ${total}` : '', notes].filter(Boolean).join(' · ');
}

// "$750.00/person · Mom $700.00"
function perPersonLine(b: Booking, participants: TripParticipant[]): string {
  const j = b.journeyPrices?.[0];
  if (!j) return '';
  const each = formatPrice(j.priceCash, j.pricePoints);
  const overrides = j.travelerPrices.map(t => {
    const name = participants.find(p => p.id === t.participantId)?.displayName ?? 'Traveler';
    return `${name} ${formatPrice(t.priceCash, t.pricePoints) || '$0.00'}`;
  });
  return [each ? `${each}/person` : '', ...overrides].filter(Boolean).join(' · ');
}

export function ActivityDetailsTab({
  tripId, element, booking, participants, onChanged, onDeleted, onEditingChange, onDirtyChange,
}: ActivityDetailsTabProps) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [draft, setDraft] = useState<ActivityDraft | null>(null);
  const [initialDraft, setInitialDraft] = useState<ActivityDraft | null>(null);
  const [firstPayment, setFirstPayment] = useState(() => emptyFirstPayment());
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const status = elementStatus(element, booking ? [booking] : []);
  const archived = isArchived(status);
  const editing = draft !== null || cancelling;
  const dirty = Boolean(draft && initialDraft && isActivityDraftDirty(initialDraft, draft));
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

  const a = element.activityDetails;
  const kind = a?.kind ?? 'ticket';
  const plannedForm = mode === 'edit' && status === 'planned';

  const startEdit = (next: Mode) => {
    const start = draftFromActivity(element, booking);
    setConfirmingDelete(false);
    setError(null);
    setFirstPayment(emptyFirstPayment());
    setInitialDraft(start);
    setDraft(start);
    setMode(next);
  };

  const stopEdit = () => {
    setDraft(null);
    setInitialDraft(null);
    setMode(null);
    setError(null);
  };

  const save = async () => {
    if (!draft || !mode) return;
    const problem = validateActivityDraft(draft, plannedForm) ?? (mode === 'book' ? validateFirstPayment(firstPayment) : null);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const { elementType: _type, ...payload } = activityPayload(draft, plannedForm);
      await tripApi.updateElement(tripId, element.id, payload);
      if (mode === 'book' && booking) {
        const firstTransaction = firstTransactionFor(firstPayment, activityDues(draft));
        await tripApi.markBooked(tripId, booking.id, firstTransaction ? { firstTransaction } : {});
      }
      stopEdit();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save activity');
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
      setError(err instanceof Error ? err.message : 'Failed to delete activity');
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
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(null);
    }
  };

  const dismiss = () => run('dismiss', () => tripApi.dismissElement(tripId, element.id), 'Failed to update activity');
  const restore = () => run('restore', () => tripApi.restoreElement(tripId, element.id), 'Failed to restore activity');
  const undoCancel = () => run('uncancel', async () => {
    if (booking) await tripApi.uncancelBooking(tripId, booking.id);
  }, 'Failed to undo cancel');

  if (draft) {
    return (
      <Stack gap={0}>
        {error && <Alert color="red" mb="xs">{error}</Alert>}
        <ActivityForm draft={draft} onChange={setDraft} participants={participants} planned={plannedForm} />
        {mode === 'book' && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={activityDues(draft)} />
          </Stack>
        )}
        <Group mt="sm" justify="flex-end">
          <Button variant="default" size="xs" onClick={stopEdit}>Cancel</Button>
          <Button size="xs" onClick={save} loading={saving}>{mode === 'book' ? 'Save as booked' : 'Save'}</Button>
        </Group>
      </Stack>
    );
  }

  const when = activityWhenLabel(a);
  const who = activityWhoLabel(kind, booking?.travelerIds ?? [], participants, a?.quantity);
  const refs = booking ? bookingLine(booking) : '';
  const source = sourceLabel(a?.sourceType);
  const quote = booking ? quoteLine(booking) : '';
  const perPerson = booking ? perPersonLine(booking, participants) : '';
  const payment = booking ? activityDuesLine(booking, kind) : '';
  const cancel = cancelLabel(booking);
  const deadline = status === 'booked' ? cancelDeadlineState(booking?.cancelBy ?? null) : 'none';

  return (
    <Stack gap="sm">
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Text fw={600}>{when || 'No date'}</Text>
        <Group gap={2} wrap="nowrap">
          {!archived && (
            <ActionIcon variant="subtle" size="lg" aria-label="Edit activity" onClick={() => startEdit('edit')}>
              <IconPencil size={16} />
            </ActionIcon>
          )}
          <ActionIcon variant="subtle" color="red" size="lg" aria-label="Delete activity" onClick={() => setConfirmingDelete(true)}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      </Group>

      <Group gap="xs">
        <Badge variant="light" color="grape" tt="none">{ACTIVITY_KIND_LABEL[kind]}</Badge>
        {status !== 'booked' && (
          <Badge color={ELEMENT_STATUS_COLOR[status]} variant="light" tt="none">{ELEMENT_STATUS_LABEL[status]}</Badge>
        )}
        {status === 'cancelled' && booking && <Text size="sm" c="dimmed">{previousBookingLine(booking)}</Text>}
      </Group>

      <Group gap={4}>
        {status === 'planned' && booking && (
          <Button size="compact-xs" variant="light" onClick={() => startEdit('book')}>Mark as booked</Button>
        )}
        {status === 'planned' && (
          <Button size="compact-xs" variant="light" color="gray" onClick={dismiss} loading={busy === 'dismiss'}>Not booking this</Button>
        )}
        {status === 'booked' && booking && (
          <Button size="compact-xs" variant="light" color="red" onClick={() => setCancelling(true)}>Cancel activity</Button>
        )}
        {status === 'cancelled' && booking && (
          <Button size="compact-xs" variant="light" onClick={undoCancel} loading={busy === 'uncancel'}>Undo cancel</Button>
        )}
        {status === 'dismissed' && (
          <Button size="compact-xs" variant="light" onClick={restore} loading={busy === 'restore'}>Restore</Button>
        )}
      </Group>

      {confirmingDelete && (
        <Group gap="xs">
          <Text size="sm">Delete this activity?</Text>
          <Button size="compact-xs" color="red" onClick={remove} loading={deleting}>Confirm</Button>
          <Button size="compact-xs" variant="default" onClick={() => setConfirmingDelete(false)}>Cancel</Button>
        </Group>
      )}

      <Stack gap={4}>
        {a?.locationName && <Text size="sm">{a.locationName}</Text>}
        {a?.address && (
          <div>
            <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{a.address}</Text>
            <Anchor size="sm" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.address)}`} target="_blank" rel="noopener noreferrer">
              Open in Maps
            </Anchor>
          </div>
        )}
        {a?.website && (
          <Anchor size="sm" href={a.website} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>{a.website}</Anchor>
        )}
      </Stack>

      {who && <Section title="Who"><Text size="sm">{who}</Text></Section>}
      {(refs || source) && (
        <Section title="Booking">
          {refs && <Text size="sm">{refs}</Text>}
          {source && <Text size="sm">{`Source: ${source}`}</Text>}
        </Section>
      )}
      {(quote || perPerson) && (
        <Section title="Price">
          {quote && <Text size="sm">{quote}</Text>}
          {perPerson && status !== 'planned' && <Text size="sm">{perPerson}</Text>}
        </Section>
      )}
      {payment && status !== 'planned' && <Section title="What you'll pay"><Text size="sm">{payment}</Text></Section>}
      {(cancel || booking?.cancellationPolicy) && (
        <Section title="Cancellation">
          {cancel && (
            <Text size="sm" c={DEADLINE_COLOR[deadline]} td={deadline === 'passed' ? 'line-through' : undefined}>{cancel}</Text>
          )}
          {booking?.cancellationPolicy && <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-line' }}>{booking.cancellationPolicy}</Text>}
        </Section>
      )}
      {element.notes && <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{element.notes}</Text>}

      {booking && cancelling && (
        <CancelBookingModal
          opened tripId={tripId} booking={booking} onClose={() => setCancelling(false)}
          onCancelled={async () => {
            setCancelling(false);
            await onChanged();
          }}
        />
      )}
    </Stack>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest --run client/src/__tests__/ActivityDetailsTab.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/ActivityDetailsTab.tsx client/src/__tests__/ActivityDetailsTab.test.tsx vitest.config.ts
git commit -m "feat(client): ActivityDetailsTab

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 12: `ActivitiesSection`

**Files:**
- Create: `client/src/components/ActivitiesSection.tsx` (reuses `LodgingSection.module.css`)
- Test: `client/src/__tests__/ActivitiesSection.test.tsx`
- Modify: `vitest.config.ts` (add the test to `include`)

- [ ] **Step 1: Write the failing test**

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ActivitiesSection } from '../components/ActivitiesSection';
import type { ActivityRow } from '../utils/activityRows';

const row = (over: Partial<ActivityRow> = {}): ActivityRow => ({
  id: 'a1', name: 'Hamilton', kind: 'ticket', startDate: '2027-05-08', startTime: '19:30',
  whenLabel: 'Sat, May 8 · 7:30 PM', location: 'Richard Rodgers Theatre', whoLabel: 'Dad, Mom · 2 tickets',
  priceLabel: '$300.00', confirmation: 'TM-1', status: 'booked', deadline: null, paid: null, remaining: null, ...over,
});

describe('ActivitiesSection', () => {
  afterEach(() => cleanup());

  it('shows the header, rows, kind badges and sub-line', async () => {
    const onOpen = vi.fn();
    renderWithMantine(
      <ActivitiesSection
        rows={[
          row(),
          row({ id: 'a2', name: 'Dinner at Lupa', kind: 'reservation', status: 'planned', priceLabel: '—', confirmation: '—', location: '', whoLabel: 'party of 4' }),
        ]}
        totalLabel="$300.00"
        paidLabel="$150.00"
        onOpen={onOpen}
      />,
    );
    const section = screen.getByRole('region', { name: 'Activities' });
    expect(section.textContent).toContain('Activities (2)');
    expect(screen.getByText('Total $300.00 · Paid $150.00')).toBeTruthy();
    expect(screen.getByText('Ticket')).toBeTruthy();
    expect(screen.getByText('Reservation')).toBeTruthy();
    expect(screen.getByText('Planned')).toBeTruthy();
    expect(screen.getByText('Richard Rodgers Theatre')).toBeTruthy();
    expect(screen.getByText('Dad, Mom · 2 tickets')).toBeTruthy();
    expect(screen.getByText('Sat, May 8 · 7:30 PM')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Open Dinner at Lupa' }));
    expect(onOpen).toHaveBeenCalledWith('a2');
  });

  it('shows the deadline, paid and remaining', () => {
    renderWithMantine(
      <ActivitiesSection
        rows={[row({ deadline: { label: 'Cancel by May 1', state: 'soon' }, paid: 'Paid $150.00', remaining: '$150.00 at venue' })]}
        totalLabel="" onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Cancel by May 1')).toBeTruthy();
    expect(screen.getByText('Paid $150.00')).toBeTruthy();
    expect(screen.getByText('$150.00 at venue')).toBeTruthy();
  });

  it('hides archived rows behind a toggle', async () => {
    renderWithMantine(
      <ActivitiesSection
        rows={[row(), row({ id: 'a3', name: 'Bus tour', kind: 'tour', status: 'cancelled' })]}
        totalLabel="" onOpen={vi.fn()}
      />,
    );
    expect(screen.getByRole('region', { name: 'Activities' }).textContent).toContain('Activities (1)');
    expect(screen.queryByRole('button', { name: 'Open Bus tour' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Archived (1)' }));
    expect(screen.getByRole('button', { name: 'Open Bus tour' })).toBeTruthy();
  });
});
```

Add `'client/src/__tests__/ActivitiesSection.test.tsx'` to the `include` list in `vitest.config.ts`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run client/src/__tests__/ActivitiesSection.test.tsx`
Expected: FAIL (cannot resolve `../components/ActivitiesSection`).

- [ ] **Step 3: Write the implementation**

`client/src/components/ActivitiesSection.tsx`:

```tsx
import { KeyboardEvent, useState } from 'react';
import { Badge, Button, Text } from '@mantine/core';
import { IconTicket } from '@tabler/icons-react';
import { ActivityRow } from '../utils/activityRows';
import { ACTIVITY_KIND_LABEL } from '../utils/activityLabels';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, isArchived } from '../utils/elementStatus';
import classes from './LodgingSection.module.css';

interface ActivitiesSectionProps {
  rows: ActivityRow[];
  totalLabel: string;
  /** Paid across the section's bookings; '' hides it. */
  paidLabel?: string;
  onOpen: (elementId: string) => void;
}

export function ActivitiesSection({ rows, totalLabel, paidLabel = '', onOpen }: ActivitiesSectionProps) {
  const [showArchived, setShowArchived] = useState(false);
  const active = rows.filter(row => !isArchived(row.status));
  const archived = rows.filter(row => isArchived(row.status));
  const summary = [totalLabel && `Total ${totalLabel}`, paidLabel && `Paid ${paidLabel}`].filter(Boolean).join(' · ');

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(id);
    }
  };

  const renderRow = (row: ActivityRow, index: number) => (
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
      <span className={classes.date}>{row.whenLabel}</span>
      <span className={`${classes.price} ${row.status === 'booked' ? '' : classes.muted}`}>{row.priceLabel}</span>
      <span className={classes.confirm}>{row.confirmation}</span>
      <span className={`${classes.badges} ${classes.badgeList}`}>
        <Badge size="sm" variant="light" tt="none" color="grape">{ACTIVITY_KIND_LABEL[row.kind]}</Badge>
        {row.status !== 'booked' && (
          <Badge size="sm" variant="light" tt="none" color={ELEMENT_STATUS_COLOR[row.status]}>{ELEMENT_STATUS_LABEL[row.status]}</Badge>
        )}
      </span>
      {(row.location || row.whoLabel || row.deadline || row.paid || row.remaining) && (
        <span className={classes.sub}>
          {row.location && <span>{row.location}</span>}
          {row.whoLabel && <span>{row.whoLabel}</span>}
          {row.deadline && (
            <span className={classes.deadline} data-state={row.deadline.state}>{row.deadline.label}</span>
          )}
          {row.paid && <span className={classes.paid}>{row.paid}</span>}
          {row.remaining && <span className={classes.remaining}>{row.remaining}</span>}
        </span>
      )}
    </div>
  );

  return (
    <section aria-label="Activities" className={classes.section}>
      <div className={classes.band}>
        <Text fw={700} className={classes.bandTitle}>
          <IconTicket size={16} aria-hidden /> Activities ({active.length})
        </Text>
        {summary && <Text size="sm" c="dimmed">{summary}</Text>}
      </div>

      <div className={`${classes.grid} ${classes.columns}`} aria-hidden>
        <span className={classes.name}>Activity</span>
        <span className={classes.date}>When</span>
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

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest --run client/src/__tests__/ActivitiesSection.test.tsx client/src/__tests__/LodgingSection.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/ActivitiesSection.tsx client/src/__tests__/ActivitiesSection.test.tsx vitest.config.ts
git commit -m "feat(client): ActivitiesSection

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 13: Add menu and trip page wiring

**Files:**
- Modify: `client/src/components/AddMenu.tsx`, `client/src/components/TripHeader.tsx`
- Modify: `client/src/pages/TripDetailPage.tsx`
- Test: `client/src/__tests__/AddMenu.test.tsx`, `client/src/__tests__/TripDetailPage.test.tsx`

- [ ] **Step 1: Write the failing tests**

Replace the test in `client/src/__tests__/AddMenu.test.tsx` with:

```tsx
  it('opens a menu with Flight, Lodging and Activity', async () => {
    const onAddFlight = vi.fn();
    const onAddLodging = vi.fn();
    const onAddActivity = vi.fn();
    renderWithMantine(<AddMenu onAddFlight={onAddFlight} onAddLodging={onAddLodging} onAddActivity={onAddActivity} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Lodging' }));
    expect(onAddLodging).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Flight' }));
    expect(onAddFlight).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Activity' }));
    expect(onAddActivity).toHaveBeenCalled();
  });
```

In `client/src/__tests__/TripDetailPage.test.tsx`, add this fixture after `twoLegFlight`:

```tsx
const activityEl = (over: any = {}) => ({
  id: 'a-1', tripId: 'trip-1', elementType: 'activity', name: 'Hamilton', sortPosition: 3, createdAt: '', updatedAt: '', bookingId: 'b-9',
  activityDetails: {
    kind: 'ticket', locationName: 'Richard Rodgers Theatre', address: null, startDate: '2026-09-02', startTime: '19:30',
    endDate: null, endTime: null, durationValue: null, durationUnit: null, quantity: 2, sourceType: null, website: null,
  },
  ...over,
});

const activityBooking = () => ({
  id: 'b-9', tripId: 'trip-1', confirmationNumber: 'TM-1', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['a-1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', dueAtBookingCash: 300, dueAtBookingPoints: 0, dueLaterCash: 0,
});
```

In the test `'shows a notice for hidden elements, not counting hotels'`, rename it to `'shows a notice for hidden elements, not counting hotels or activities'` and change the first `mockResolvedValue` to `[flightEl(), car, hotel, activityEl()]`; after the Lodging region assertion add:

```tsx
    expect(screen.getByRole('region', { name: 'Activities' })).toBeTruthy();
```

Change the empty-state test (the one asserting `'Add a flight'` and `'Add lodging'` buttons, ~line 183) to also assert:

```tsx
    expect(screen.getByRole('button', { name: 'Add an activity' })).toBeTruthy();
```

Add two tests at the end of the `describe`:

```tsx
  it('shows activities and opens one on Details with a Payments tab', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([activityEl()]);
    api.listBookings.mockResolvedValue([activityBooking()]);
    renderPage();
    const section = await screen.findByRole('region', { name: 'Activities' });
    expect(within(section).getByText('Richard Rodgers Theatre')).toBeTruthy();
    expect(screen.queryByText(/hidden until/)).toBeNull();
    await user.click(within(section).getByRole('button', { name: 'Open Hamilton' }));
    const dialog = await screen.findByRole('dialog', { name: 'Hamilton' });
    expect(within(dialog).getByRole('tab', { name: /Details/ })).toBeTruthy();
    await user.click(within(dialog).getByRole('tab', { name: /Payments/ }));
    expect(await within(dialog).findByText('payments tab b-9')).toBeTruthy();
  });

  it('adds a planned activity from the Add menu and opens it', async () => {
    const user = userEvent.setup();
    const created = activityEl({ id: 'a-9', name: 'Dinner at Lupa', bookingId: 'b-10' });
    api.createElement.mockResolvedValue(created);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Activity' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add activity' });
    await user.click(within(dialog).getByRole('radio', { name: 'Planned' }));
    await user.type(within(dialog).getByLabelText(/^Title/), 'Dinner at Lupa');
    fireEvent.change(within(dialog).getByLabelText(/^Start date/), { target: { value: '2026-09-02' } });
    api.listElements.mockResolvedValue([created]);
    await user.click(within(dialog).getByRole('button', { name: 'Save activity' }));
    await waitFor(() =>
      expect(api.createElement).toHaveBeenCalledWith('trip-1', expect.objectContaining({
        elementType: 'activity', name: 'Dinner at Lupa', booking: expect.objectContaining({ status: 'planned' }),
      })),
    );
    expect(await screen.findByRole('dialog', { name: 'Dinner at Lupa' })).toBeTruthy();
  }, 15000);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest --run client/src/__tests__/AddMenu.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: FAIL (no Activity menu item, no Activities region, notice counts the activity).

- [ ] **Step 3: Implement**

`client/src/components/AddMenu.tsx`:

```tsx
import { Button, Menu } from '@mantine/core';
import { IconBed, IconPlane, IconPlus, IconTicket } from '@tabler/icons-react';

interface AddMenuProps {
  onAddFlight: () => void;
  onAddLodging: () => void;
  onAddActivity: () => void;
  className?: string;
}

export function AddMenu({ onAddFlight, onAddLodging, onAddActivity, className }: AddMenuProps) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Button className={className} leftSection={<IconPlus size={16} />}>Add</Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<IconPlane size={14} />} onClick={onAddFlight}>Flight</Menu.Item>
        <Menu.Item leftSection={<IconBed size={14} />} onClick={onAddLodging}>Lodging</Menu.Item>
        <Menu.Item leftSection={<IconTicket size={14} />} onClick={onAddActivity}>Activity</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
```

`client/src/components/TripHeader.tsx`: add `onAddActivity: () => void;` to `TripHeaderProps` after `onAddLodging`, destructure it (`{ trip, onAddFlight, onAddLodging, onAddActivity }`), and pass it on:

```tsx
      <AddMenu className={classes.add} onAddFlight={onAddFlight} onAddLodging={onAddLodging} onAddActivity={onAddActivity} />
```

`client/src/pages/TripDetailPage.tsx`:

1. Imports (next to the lodging imports):

```tsx
import { activityTotals, buildActivityRows } from '../utils/activityRows';
import { ActivitiesSection } from '../components/ActivitiesSection';
import { AddActivityDialog } from '../components/AddActivityDialog';
import { ActivityDetailsTab } from '../components/ActivityDetailsTab';
```

2. State, after `const [addingLodging, setAddingLodging] = useState(false);`:

```tsx
  const [addingActivity, setAddingActivity] = useState(false);
```

3. Replace the `hiddenCount` line (109) with:

```tsx
  const activityRows = useMemo(() => buildActivityRows(elements, bookings, participants), [elements, bookings, participants]);
  const activityTotal = useMemo(() => activityTotals(elements, bookings), [elements, bookings]);
  const hiddenCount = elements.filter(e => !['flight', 'hotel', 'activity'].includes(e.elementType)).length;
```

4. After `hotelTabs`, add:

```tsx
  const activityTabs = (el: TripElement): ElementDialogTab[] => {
    const booking = stayBooking(el, bookings);
    return [
      {
        value: 'details',
        label: 'Details',
        content: (
          <ActivityDetailsTab
            key={el.id}
            tripId={tripId}
            element={el}
            booking={booking}
            participants={participants}
            onChanged={reloadAll}
            onDeleted={async () => {
              openElement(null);
              await reload();
            }}
            onEditingChange={setEditingDetails}
            onDirtyChange={setDetailsDirty}
          />
        ),
      },
      {
        value: 'payments',
        label: 'Payments',
        count: paymentCount,
        content: (
          <LodgingPaymentsTab
            key={el.id}
            tripId={tripId}
            booking={booking}
            bookings={bookings}
            elements={elements}
            refreshKey={bookingsVersion}
            onChanged={reloadBookings}
            onCountChange={setPaymentCount}
            onEditingChange={setEditingPayments}
            emptyText="Save the activity to start recording payments."
          />
        ),
      },
    ];
  };

  const tabsFor = (el: TripElement): ElementDialogTab[] => {
    if (el.elementType === 'hotel') return hotelTabs(el);
    if (el.elementType === 'activity') return activityTabs(el);
    return flightTabs(el);
  };
```

5. `TripHeader`:

```tsx
      <TripHeader
        trip={trip}
        onAddFlight={() => setAdding(true)}
        onAddLodging={() => setAddingLodging(true)}
        onAddActivity={() => setAddingActivity(true)}
      />
```

6. Replace the sections block (`{rows.length === 0 && lodgingRows.length === 0 ? ( … )}`) with:

```tsx
      {rows.length === 0 && lodgingRows.length === 0 && activityRows.length === 0 ? (
        <Group mt="md" gap="xs">
          <Button variant="light" onClick={() => setAdding(true)}>Add a flight</Button>
          <Button variant="light" onClick={() => setAddingLodging(true)}>Add lodging</Button>
          <Button variant="light" onClick={() => setAddingActivity(true)}>Add an activity</Button>
        </Group>
      ) : (
        <>
          {rows.length > 0 && (
            <FlightsSection rows={rows} totalLabel={totals.label} paidLabel={totals.paidLabel} onOpen={id => openElement(id)} />
          )}
          {lodgingRows.length > 0 && (
            <LodgingSection rows={lodgingRows} totalLabel={lodgingTotal.label} paidLabel={lodgingTotal.paidLabel} onOpen={id => openElement(id)} />
          )}
          {activityRows.length > 0 && (
            <ActivitiesSection rows={activityRows} totalLabel={activityTotal.label} paidLabel={activityTotal.paidLabel} onOpen={id => openElement(id)} />
          )}
        </>
      )}
```

7. After `<AddLodgingDialog … />` add:

```tsx
      <AddActivityDialog
        tripId={tripId}
        opened={addingActivity}
        participants={participants}
        onClose={() => setAddingActivity(false)}
        onCreated={async created => {
          setAddingActivity(false);
          await reload();
          openElement(created.id);
        }}
      />
```

8. In `<ElementDialog>`, replace the `keepMounted`, `dirty` and `tabs` props:

```tsx
          keepMounted={selected.elementType === 'hotel' || selected.elementType === 'activity'}
          dirty={
            (selected.elementType === 'hotel' && (detailsDirty || roomsDirty || editingPayments))
            || (selected.elementType === 'activity' && (detailsDirty || editingPayments))
          }
          tabs={tabsFor(selected)}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest --run client/src/__tests__/AddMenu.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: PASS.

Then: `npx tsc -p client/tsconfig.json --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/AddMenu.tsx client/src/components/TripHeader.tsx client/src/pages/TripDetailPage.tsx client/src/__tests__/AddMenu.test.tsx client/src/__tests__/TripDetailPage.test.tsx
git commit -m "feat(client): Activities section and Add > Activity on the trip page

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 14: Documentation

**Files:**
- Modify: `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md`, `docs/ServerAPIUsage.md`

- [ ] **Step 1: `client/src/APIUsage.md`**

Under `### Trip tracking`:
- In the `createElement` list add: `  - client/src/components/AddActivityDialog.tsx (activity with \`typeSpecificData\`, its \`booking\` (\`status\` planned/booked, \`travelerIds\`, \`journeyPrices\`) and optional \`firstTransaction\`)`
- In the `updateElement` / `deleteElement` list add: `  - client/src/components/ActivityDetailsTab.tsx (activity fields plus \`booking\`; no \`elementType\`, no \`booking.status\`)`
- In the `dismissElement`, `restoreElement` list add `  - client/src/components/ActivityDetailsTab.tsx`.
- Under the `markBooked` entry (~line 150) add `  - client/src/components/ActivityDetailsTab.tsx (Mark as booked, after saving the fields with \`updateElement\`)`, and under the `uncancelBooking` entry (~line 145) add `  - client/src/components/ActivityDetailsTab.tsx (Restore on a cancelled activity)`.
- In the `firstTransaction` note (~line 160) add `AddActivityDialog.tsx` and `ActivityDetailsTab.tsx` to the "see" list.

- [ ] **Step 2: `client/src/components/ComponentUsage.md`**

Add `Activity` to the `AddMenu` description ("Header "+ Add" menu with Flight, Lodging and Activity items.") and add these entries in alphabetical position:

```markdown
### ActivitiesSection
**Used in:**
  - `pages/TripDetailPage.tsx`

Activity rows on the trip page (tickets, reservations, tours), sorted by start date and time, with `Total …` and `Paid …` in the header. Each row shows the title, when (`activityWhenLabel`), price (`activityPriceLabel`), confirmation, a kind badge and a status badge when not booked; the second line shows location · who · cancel deadline · Paid · Remaining ("$60.00 on tour"). Cancelled and dismissed activities sit under a collapsed "Archived (n)" toggle. Reuses `LodgingSection.module.css`.

### ActivityDetailsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (activity dialog, Details tab)

Read view of an activity (kind, when, location, who, booking refs and source, price, what you'll pay, cancellation, notes) with Edit, Mark as booked (saves fields, then `markBooked` with an optional first payment), Cancel booking (`CancelBookingModal`), Not booking this / Restore and Delete. Reports `onEditingChange` / `onDirtyChange` to the page.

### ActivityForm
**Used in:**
  - `AddActivityDialog`
  - `ActivityDetailsTab`

Activity fields shared by add and edit: kind (Ticket / Reservation / Tour), title, schedule (start, optional end date/time or duration in hours/days), location, travelers and quantity (label by kind), booking source and references, quote, price (single total via `PriceEntry` or per person via `JourneyPriceGrid`), cancellation and notes. Reservations hide the price until "Add a price". With `planned` only the quote is shown. Drafts live in `utils/activityDraft.ts`.

### AddActivityDialog
**Used in:**
  - `pages/TripDetailPage.tsx`

"Add activity" modal: Planned / Booked switch, `ActivityForm` and (booked) `FirstPaymentFields`. Creates the activity and its booking with one `createElement` call; asks before discarding changes.
```

Also add `ActivityForm` and `ActivityDetailsTab` (and `AddActivityDialog` where relevant) to the **Used in** lists of `JourneyPriceGrid`, `PriceEntry`, `FirstPaymentFields`, `CancelBookingModal`, `DiscardChangesModal` and `LodgingPaymentsTab` (`pages/TripDetailPage.tsx` activity Payments tab, with `emptyText`) — check each entry with `grep -n "### <Name>" client/src/components/ComponentUsage.md` and only add the ones the new components actually import.

- [ ] **Step 3: `docs/ServerAPIUsage.md`**

In the `POST /trips/:tripId/elements, PUT …` entry, after the hotel description, add:

```markdown
  - For `elementType: 'activity'`, `name` is required (400 "Name is required") and `typeSpecificData` carries `kind` (`ticket | reservation | tour`, default `ticket`), `locationName`, `address`, `startDate` (required, `YYYY-MM-DD`), `startTime` (`HH:MM`), `endDate` (not before `startDate`), `endTime` (not before `startTime` on the same day), `durationValue` (> 0; whole number for days) and `durationUnit` (`hours | days`), `quantity` (whole number ≥ 1), `sourceType` (`direct | website | app | phone | other`) and `website`. Every activity has exactly one booking, created with the element in the same transaction from `booking` (the stay booking fields plus `status` `planned | booked`, `travelerIds` and `journeyPrices`). `journeyPrices` uses `"__self__"` as the `elementId` on create (the real id is also accepted on update); when present, the due at booking is computed from it and `dueLaterCash` / `dueLaterNotes` are kept; an empty array means "use the dues in the body". `firstTransaction` is accepted on create for booked activities. On update, `booking.status` is rejected (400 "Use the booking actions to change status") and `booking` is rejected on a cancelled booking. Elements return `activityDetails` and `bookingId`.
```

In the `POST /trips/:tripId/bookings, PATCH …` entry change "Bookings for flights or a hotel stay" to "Bookings for flights, a hotel stay or an activity", and add: "An activity has at most one active booking (created with the element); activity bookings may carry travelers (optional) and `journeyPrices` for the activity itself. Only flight bookings require travelers." Add to the uncancel entry: "409 when the activity has another active booking."

- [ ] **Step 4: Commit**

```bash
git add client/src/APIUsage.md client/src/components/ComponentUsage.md docs/ServerAPIUsage.md
git commit -m "docs: activities API and component usage

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 15: Full verification and browser smoke test

**Files:** none (temporary files only, deleted at the end).

- [ ] **Step 1: Full test suite and type-checks**

```bash
npx vitest --run
npx tsc -p client/tsconfig.json --noEmit
npx tsc -p server/tsconfig.json --noEmit
```

Expected: all tests pass, no type errors. Fix any failure before continuing (re-run the failing file alone first).

- [ ] **Step 2: Start the app on a copy of the database**

The real database and the migration log must not change. `run-migrations.cjs` reads `DB_FILE` but records runs in the tracked `server/migrations/migrations.json`, so restore that file afterwards.

```bash
cp data/travel-list.sqlite /tmp/activities-smoke.sqlite
DB_FILE=/tmp/activities-smoke.sqlite node server/migrations/run-migrations.cjs up
git checkout server/migrations/migrations.json
```

Expected: the migration log lists `20261201_01_activity_details.cjs`; `git status` shows `migrations.json` unchanged.

Start the server on a spare port (detached/background):

```bash
DB_FILE=/tmp/activities-smoke.sqlite PORT=3101 npx tsx server/index.ts
```

Create `client/vite.smoke.config.mjs` (temporary, not committed) so the client runs on **port 5173** and proxies to the smoke server:

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { host: true, port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:3101' } },
});
```

```bash
cd client && npx vite --config vite.smoke.config.mjs
```

Verify: `curl -s -o /dev/null -w '%{http_code}' http://localhost:5173/` → `200`.

- [ ] **Step 3: Smoke-test in the browser (Playwright)**

Log in (use an existing account in the copied DB), open a trip with travelers, and check, taking desktop (1280×800) and mobile (390×844) screenshots into the session `files/` folder:

1. **Concert ticket (booked, single total, first payment):** Add → Activity; Ticket; title "Hamilton"; start date + 7:30 PM; location; two travelers (Tickets becomes 2); source Website "Ticketmaster"; due at booking $300; "Also record payment" on. Save → the dialog opens on Details; the Activities section shows "Ticket", the time, "Dad, Mom · 2 tickets", "$300.00", and the header "Total $300.00 · Paid $300.00". Payments tab shows one payment.
2. **Dinner reservation (planned, no price):** Reservation; Planned; title "Dinner at Lupa"; party size 4; no price. Row shows "Reservation" + "Planned" badges and "—" (or the quote) for price. Open → Mark as booked without a price → saves with nothing due; Payments tab shows the empty state.
3. **4-day tour (per person, due later):** Tour; title "Inca Trail"; start date + end date 3 days later (or duration 4 days); 2 travelers; Per person $750 with a due-later amount of $60 "Tips". Row shows "May … → May … · 4 days" style label, the total and "Remaining … on tour" after a partial payment. Edit the tour and change one traveler's price; the total updates.
4. Cancel the ticket with a partial refund → it moves under "Archived (1)"; Restore/uncancel brings it back.
5. Check the trip page has no "hidden until" notice for activities and that flights and lodging are unchanged.

Record any bug found, fix it with a test in the relevant task's test file, and re-run Step 1.

- [ ] **Step 4: Clean up**

Stop the server and Vite (kill their PIDs), then:

```bash
rm client/vite.smoke.config.mjs /tmp/activities-smoke.sqlite
git status --short
```

Expected: no stray files; `server/migrations/migrations.json` and `data/` unchanged.

- [ ] **Step 5: Final commit (only if Step 3 required fixes)**

```bash
git add -A client server
git commit -m "fix: activities smoke-test fixes

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```
