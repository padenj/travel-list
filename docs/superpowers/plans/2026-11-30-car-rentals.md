# Car Rentals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Track rental cars on a trip the way stays are tracked: one booking per car, with a quote, what is due at booking and at pickup, payments, cancellation, planned alternatives and rebooking. Each car also records its class (including "Agent's choice"), the pickup and return location type (on airport / shuttle / not airport), optional drivers and the actual car received.

**Architecture:**
- **Data:** the unused `car_rental_element_details` table is rebuilt with the new columns, and a new `car_rental_drivers` table is added. Bookings get no new columns: `due_later_*` is "Due at pickup".
- **Server:** the stay service becomes a "single-booking element" service shared by `hotel` and `car_rental`. Every `elementType === 'hotel'` branch in the routes becomes a check for a single-booking type, with a validator per type.
- **Client, shared:** the stay booking draft, booking form sections, payments tab and price row label are generalized. They take a `BookingLabels` object (`STAY_LABELS` / `CAR_LABELS`), so stay text does not change.
- **Client, car-only:** helpers, a form, a details tab, an add dialog and a trip-page section.

**Tech Stack:** Express + SQLite (`sqlite`/`sqlite3`), TypeScript, React + Mantine 8, Vitest + Testing Library + supertest, Playwright (smoke only).

**Spec:** `docs/superpowers/specs/2026-11-30-car-rentals-design.md`

---

## Ground rules (read before every task)

- Run all commands from the repo root: `/config/.paseo/worktrees/0zd8zt0o/lucid-koala` (branch `build-rental-car-trip`).
- To run one test file: `npx vitest --run <path>`. Several paths can go in one call. Server tests use an in-memory DB automatically.
- **Add every new client test file to the `include` list in `vitest.config.ts`.** Vitest silently skips client test files that aren't listed. Server tests (`server/**/*.test.ts`) are already matched.
  - Add each entry just above the `'src/**/*.test.{ts,tsx}',` line, in the same style as the others: a path string, a comma, then a short `// comment`.
- How client tests are written:
  - Start the file with `/* @vitest-environment jsdom */`.
  - Render with `renderWithMantine` from `client/src/test-utils/renderWithMantine`.
  - Mock `../api/tripApi` and, when a component shows "Also record payment", `../api/paymentMethodApi`.
  - jest-dom is **not** installed. Use `toBeTruthy()`, `toBeNull()`, and `.value` / `.checked`.
- Type-check baselines before this work:
  - Client: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"` prints **93**. This count must never go up.
    - Client tests are type-checked too.
    - `noUnusedLocals` and `noUnusedParameters` are on, so remove imports that become unused.
  - Server: `npx tsc -p tsconfig.build.json --noEmit` prints nothing (0 errors).
- Commit after each task. Every commit message ends with a blank line and then:
  `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`
- Migrations:
  - They live in `server/migrations/migrations/*.cjs`; the repo is ESM, so they use `.cjs`.
  - They must be idempotent.
  - `server/db.ts` must hold the same final schema, because a fresh install marks every migration as already run.
- **Never add a `CREATE INDEX` on a new table or column to `server/db.ts`.** `initializeDatabase` runs its index list before migrations, so such an index would crash startup on existing databases. This plan adds no index.
- Errors in the UI are shown inline with `<Alert color="red">` (or a red `Text` next to the field). Forms and modals stay open on error.
- Stays must look and behave exactly as before. Every shared piece defaults to the stay wording, and the existing lodging tests must keep passing unchanged, except for the renames listed in each task.
- **The real database must not be touched.**
  - It lives at `/config/localData/travel-list/data/travel-list.sqlite`.
  - `./data/travel-list.sqlite` in this worktree is a symlink to it.
  - All manual migration and smoke runs use copies in `/tmp` (Task 22).
- Never commit screenshots, smoke scripts or scratch files.

## File map

**Server: create**
- `server/migrations/migrations/20261130_01_car_rentals.cjs`: rebuilds `car_rental_element_details` and adds `car_rental_drivers`.
- `server/__tests__/car-rentals-migration.test.ts`
- `server/utils/carRentalValidation.ts` (+ `.test.ts`): car field and driver validation.
- `server/repositories/carRentalDetails.ts` (+ `.test.ts`): read/write car details and drivers.
- `server/services/singleBookingElementService.ts` (renamed from `stayService.ts`) and its `.test.ts` (renamed from `stayService.test.ts`).
- `server/__tests__/carRentals.routes.test.ts`

**Server: modify**
- `server/db.ts`: new car tables.
- `server/repositories/tripElementRepository.ts`: car create/read/update via the new module; shared `activeBookingId`.
- `server/repositories/tripDestinationRepository.ts`, `server/services/tripListService.ts`: clear car destinations when a destination is deleted.
- `server/routes/tripRoutes.ts`: single-booking element checks.
- `server/services/bookingLifecycleService.ts`: undo cancel checks cars too.
- `server/__tests__/helpers/tripApp.ts`: `car()` helper.
- `server/__tests__/plannedElements.routes.test.ts`: new duplicate error text.
- `server/repositories/tripElementRepository.test.ts`: the two legacy car tests use the new fields.
- `docs/ServerAPIUsage.md`

**Client: create**
- `client/src/utils/bookingLabels.ts`: `BookingLabels`, `STAY_LABELS`, `CAR_LABELS`, `CAR_BOOKING_SITES`, `capitalize`.
- `client/src/utils/bookingDraft.ts`: the booking half of a stay or car form.
- `client/src/utils/bookingRows.ts`: `bookingPriceLabel`, `singleBooking`, `singleBookingTotals`, `shortDate`.
- `client/src/utils/carRental.ts`: options and labels (class, location, days, route, drivers).
- `client/src/utils/carDraft.ts`: car form draft, validation and payload.
- `client/src/utils/carRows.ts`: trip-page car rows and totals.
- `client/src/components/ElementActions.tsx`: status badge, lifecycle buttons, delete confirm and booking modals, shared by stays and cars.
- `client/src/components/CarRentalForm.tsx`, `AddCarRentalDialog.tsx`, `CarDetailsTab.tsx`, `CarRentalSection.tsx`.
- Tests in `client/src/__tests__/`:
  - `bookingLabels.test.ts`, `BookingFields.test.tsx`, `bookingDraft.test.ts`, `bookingRows.test.ts`;
  - `carRental.test.ts`, `carDraft.test.ts`, `carRows.test.ts`;
  - `ElementActions.test.tsx`, `CarRentalForm.test.tsx`, `AddCarRentalDialog.test.tsx`, `CarDetailsTab.test.tsx`, `CarRentalSection.test.tsx`;
  - `NewBookingFields.car.test.tsx`.

**Client: rename**
- `components/StayBookingFields.tsx` → `components/BookingFields.tsx`.
- `components/LodgingPaymentsTab.tsx` → `components/BookingPaymentsTab.tsx`.
- `__tests__/LodgingPaymentsTab.test.tsx` → `__tests__/BookingPaymentsTab.test.tsx`.

**Client: modify**
- Types: `types/trip.ts`.
- Utils:
  - `utils/lodging.ts`: `nightlyPrice` → `unitPrice`; `paymentSummary(…, later)`.
  - `utils/priceEntry.ts`: `duesLine(…, { later })`.
  - `utils/stayDraft.ts`: extends `BookingDraft`.
  - `utils/lodgingRows.ts`: wraps `bookingRows`.
  - `utils/newBookingDraft.ts`: `kind: 'car'`.
- Components:
  - `components/PriceEntry.tsx`: `labels`.
  - `components/LodgingStayForm.tsx`, `NewBookingFields.tsx`: renamed sections.
  - `components/LodgingDetailsTab.tsx`: uses `ElementActions` (and `__tests__/LodgingDetailsTab.test.tsx` mocks `paymentMethodApi`).
  - `components/AddMenu.tsx`, `TripHeader.tsx`: Car rental.
- Page: `pages/TripDetailPage.tsx`: Cars section, car dialog tabs, Add car rental.
- Tests:
  - `__tests__/lodging.test.ts`: `unitPrice` rename.
  - `__tests__/StayBookingFields.test.tsx`: import path.
  - `__tests__/AddMenu.test.tsx`: new prop and item.
  - `__tests__/TripDetailPage.test.tsx`: mock path, hidden-element test, car tests.
- `vitest.config.ts`
- Docs: `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md`.

---

### Task 1: Migration and fresh schema

**Files:**
- Create: `server/migrations/migrations/20261130_01_car_rentals.cjs`
- Create: `server/__tests__/car-rentals-migration.test.ts`
- Modify: `server/db.ts` (the `car_rental_element_details` block, ~lines 514–527)

- [ ] **Step 1: Write the failing migration test**

Create `server/__tests__/car-rentals-migration.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261130_01_car_rentals.cjs';

async function baseDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE trip_elements (id TEXT PRIMARY KEY);
    CREATE TABLE trip_destinations (id TEXT PRIMARY KEY);
    CREATE TABLE trip_participants (id TEXT PRIMARY KEY);
    CREATE TABLE car_rental_element_details (
      element_id TEXT PRIMARY KEY, rental_company TEXT, car_size TEXT, pickup_location TEXT, pickup_datetime TEXT,
      dropoff_location TEXT, dropoff_datetime TEXT, prepaid_price DECIMAL, at_counter_price DECIMAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO trip_elements VALUES ('e1');
    INSERT INTO trip_participants VALUES ('p1');
  `);
  return db;
}

const cols = async (db: Database, table: string) =>
  (await db.all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);
const tables = async (db: Database) =>
  (await db.all(`SELECT name FROM sqlite_master WHERE type = 'table'`)).map((r: { name: string }) => r.name);

describe('20261130_01_car_rentals migration', () => {
  let db: Database;
  beforeEach(async () => { db = await baseDb(); });

  it('replaces the legacy car table and adds the drivers table', async () => {
    await migration.up({ db });
    const car = await cols(db, 'car_rental_element_details');
    expect(car).toEqual(expect.arrayContaining([
      'car_class', 'example_model', 'pickup_date', 'pickup_time', 'pickup_location_type', 'pickup_airport_code',
      'return_same_as_pickup', 'return_location_type', 'actual_make_model', 'actual_plate', 'destination_id',
    ]));
    expect(car).not.toContain('rental_company');
    expect(await cols(db, 'car_rental_drivers')).toEqual(['element_id', 'participant_id', 'is_primary', 'position']);
    await db.run(`INSERT INTO car_rental_element_details (element_id, pickup_date) VALUES ('e1', '2027-03-01')`);
    expect(await db.get('SELECT return_same_as_pickup AS same FROM car_rental_element_details')).toEqual({ same: 1 });
  });

  it('is idempotent and keeps rows on a second run', async () => {
    await migration.up({ db });
    await db.run(`INSERT INTO car_rental_element_details (element_id, pickup_date) VALUES ('e1', '2027-03-01')`);
    await db.run(`INSERT INTO car_rental_drivers (element_id, participant_id, is_primary) VALUES ('e1', 'p1', 1)`);
    await migration.up({ db });
    expect(await db.get('SELECT pickup_date AS d FROM car_rental_element_details')).toEqual({ d: '2027-03-01' });
    expect(await db.get('SELECT COUNT(*) AS n FROM car_rental_drivers')).toEqual({ n: 1 });
  });

  it('down restores the legacy table and drops the drivers table', async () => {
    await migration.up({ db });
    await migration.down({ db });
    expect(await cols(db, 'car_rental_element_details')).toContain('rental_company');
    expect(await cols(db, 'car_rental_element_details')).not.toContain('pickup_date');
    expect(await tables(db)).not.toContain('car_rental_drivers');
    await migration.down({ db });
    expect(await cols(db, 'car_rental_element_details')).toContain('rental_company');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/__tests__/car-rentals-migration.test.ts`
Expected: FAIL (cannot find module `20261130_01_car_rentals.cjs`).

- [ ] **Step 3: Write the migration**

Create `server/migrations/migrations/20261130_01_car_rentals.cjs`:

```js
/*
  Migration: car rentals. Rebuilds car_rental_element_details with the new columns and adds car_rental_drivers.
  See docs/superpowers/specs/2026-11-30-car-rentals-design.md. The old table never had a UI and holds no rows,
  so nothing is converted. Idempotent: fresh databases already get this schema from server/db.ts.
  The runner does not wrap migrations in a transaction, so this one manages its own.
*/
'use strict';

const NEW_DETAILS = `
  CREATE TABLE car_rental_element_details (
    element_id TEXT PRIMARY KEY,
    car_class TEXT,
    example_model TEXT,
    pickup_date TEXT,
    pickup_time TEXT,
    pickup_location_type TEXT,
    pickup_airport_code TEXT,
    pickup_address TEXT,
    pickup_phone TEXT,
    return_same_as_pickup INTEGER NOT NULL DEFAULT 1,
    return_date TEXT,
    return_time TEXT,
    return_location_type TEXT,
    return_airport_code TEXT,
    return_address TEXT,
    return_phone TEXT,
    actual_make_model TEXT,
    actual_color TEXT,
    actual_plate TEXT,
    destination_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE,
    FOREIGN KEY (destination_id) REFERENCES trip_destinations(id) ON DELETE SET NULL
  )`;

const LEGACY_DETAILS = `
  CREATE TABLE car_rental_element_details (
    element_id TEXT PRIMARY KEY,
    rental_company TEXT,
    car_size TEXT,
    pickup_location TEXT,
    pickup_datetime TEXT,
    dropoff_location TEXT,
    dropoff_datetime TEXT,
    prepaid_price DECIMAL,
    at_counter_price DECIMAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE
  )`;

const DRIVERS = `
  CREATE TABLE IF NOT EXISTS car_rental_drivers (
    element_id TEXT NOT NULL,
    participant_id TEXT NOT NULL,
    is_primary INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (element_id, participant_id),
    FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE,
    FOREIGN KEY (participant_id) REFERENCES trip_participants(id) ON DELETE CASCADE
  )`;

const columns = async (db, table) => (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);

async function up({ db }) {
  await db.exec('BEGIN');
  try {
    if (!(await columns(db, 'car_rental_element_details')).includes('pickup_date')) {
      await db.exec('DROP TABLE IF EXISTS car_rental_element_details');
      await db.exec(NEW_DETAILS);
    }
    await db.exec(DRIVERS);
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

async function down({ db }) {
  await db.exec('BEGIN');
  try {
    await db.exec('DROP TABLE IF EXISTS car_rental_drivers');
    if ((await columns(db, 'car_rental_element_details')).includes('pickup_date')) {
      await db.exec('DROP TABLE car_rental_element_details');
      await db.exec(LEGACY_DETAILS);
    }
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { up, down };
```

- [ ] **Step 4: Put the same schema in `server/db.ts`**

In `server/db.ts`, replace the whole block

```sql
    CREATE TABLE IF NOT EXISTS car_rental_element_details (
      element_id TEXT PRIMARY KEY,
      rental_company TEXT,
      car_size TEXT,
      pickup_location TEXT,
      pickup_datetime TEXT,
      dropoff_location TEXT,
      dropoff_datetime TEXT,
      prepaid_price DECIMAL,
      at_counter_price DECIMAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE
    );
```

with

```sql
    CREATE TABLE IF NOT EXISTS car_rental_element_details (
      element_id TEXT PRIMARY KEY,
      car_class TEXT,
      example_model TEXT,
      pickup_date TEXT,
      pickup_time TEXT,
      pickup_location_type TEXT,
      pickup_airport_code TEXT,
      pickup_address TEXT,
      pickup_phone TEXT,
      return_same_as_pickup INTEGER NOT NULL DEFAULT 1,
      return_date TEXT,
      return_time TEXT,
      return_location_type TEXT,
      return_airport_code TEXT,
      return_address TEXT,
      return_phone TEXT,
      actual_make_model TEXT,
      actual_color TEXT,
      actual_plate TEXT,
      destination_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE,
      FOREIGN KEY (destination_id) REFERENCES trip_destinations(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS car_rental_drivers (
      element_id TEXT NOT NULL,
      participant_id TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 0,
      position INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (element_id, participant_id),
      FOREIGN KEY (element_id) REFERENCES trip_elements(id) ON DELETE CASCADE,
      FOREIGN KEY (participant_id) REFERENCES trip_participants(id) ON DELETE CASCADE
    );
```

Then check that no index in `db.ts` mentions the old columns:

Run: `grep -n "car_rental" server/db.ts`
Expected: only the two `CREATE TABLE` blocks above (no `CREATE INDEX` line).

Note: the old repository code still writes the legacy columns. It is replaced in Task 3; nothing creates cars until then, so the server tests stay green.

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run server/__tests__/car-rentals-migration.test.ts server/__tests__/trips-schema-fix-migration.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add server/migrations/migrations/20261130_01_car_rentals.cjs server/__tests__/car-rentals-migration.test.ts server/db.ts
git commit -m "feat: car rental tables

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 2: Car rental validation

**Files:**
- Create: `server/utils/carRentalValidation.ts`
- Create: `server/utils/carRentalValidation.test.ts`

- [ ] **Step 1: Write the failing test**

Create `server/utils/carRentalValidation.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { driverIds, driversError, validateCarRental } from './carRentalValidation';

const valid = { name: 'Hertz', pickupDate: '2027-03-01', returnDate: '2027-03-05' };
const create = (over: Record<string, unknown>) => validateCarRental({ ...valid, ...over }, { partial: false });

describe('validateCarRental', () => {
  it('accepts a minimal car', () => {
    expect(validateCarRental(valid, { partial: false })).toBeNull();
  });

  it('requires the company and both dates on create', () => {
    expect(create({ name: ' ' })).toBe('Rental company is required');
    expect(create({ pickupDate: '' })).toBe('Pickup date is required');
    expect(create({ returnDate: null })).toBe('Return date is required');
    expect(create({ returnDate: '03/05/2027' })).toBe('Dates must be YYYY-MM-DD');
  });

  it('requires the return after the pickup', () => {
    expect(create({ returnDate: '2027-02-28' })).toBe('Return must be after pickup');
    expect(create({ returnDate: '2027-03-01' })).toBeNull();
    expect(create({ returnDate: '2027-03-01', pickupTime: '10:30', returnTime: '10:30' })).toBe('Return must be after pickup');
    expect(create({ returnDate: '2027-03-01', pickupTime: '10:30', returnTime: '18:45' })).toBeNull();
  });

  it('checks times, class, location types, airport codes and the same-location flag', () => {
    expect(create({ pickupTime: '9:30' })).toBe('Times must be HH:mm');
    expect(create({ pickupTime: '', returnTime: null })).toBeNull();
    expect(create({ carClass: 'tank' })).toBe('Unknown car class');
    expect(create({ carClass: 'mystery' })).toBeNull();
    expect(create({ returnLocationType: 'boat' })).toBe('Unknown location type');
    expect(create({ pickupLocationType: 'shuttle', returnLocationType: null })).toBeNull();
    expect(create({ pickupAirportCode: 'MC' })).toBe('Airport codes must be 3 or 4 letters');
    expect(create({ pickupAirportCode: 'kmco', returnAirportCode: '' })).toBeNull();
    expect(create({ returnSameAsPickup: 'yes' })).toBe('returnSameAsPickup must be true or false');
  });

  it('validates partial updates against the stored dates', () => {
    const existing = { pickupDate: '2027-03-01', pickupTime: '10:30', returnDate: '2027-03-05', returnTime: null };
    expect(validateCarRental({ exampleModel: 'Corolla' }, { partial: true, existing })).toBeNull();
    expect(validateCarRental({ returnDate: '2027-02-27' }, { partial: true, existing })).toBe('Return must be after pickup');
    expect(validateCarRental({ returnDate: '2027-03-01', returnTime: '09:00' }, { partial: true, existing })).toBe('Return must be after pickup');
    expect(validateCarRental({ name: '' }, { partial: true, existing })).toBe('Rental company is required');
  });

  it('checks the drivers', () => {
    expect(create({ drivers: [{ participantId: 'a', isPrimary: true }, { participantId: 'b', isPrimary: true }] })).toBe('Only one primary driver');
  });
});

describe('driversError', () => {
  it('allows no drivers, or one primary', () => {
    expect(driversError(undefined)).toBeNull();
    expect(driversError([])).toBeNull();
    expect(driversError([{ participantId: 'a', isPrimary: true }, { participantId: 'b', isPrimary: false }])).toBeNull();
    expect(driversError([{ participantId: 'a' }])).toBeNull();
  });

  it('rejects bad lists', () => {
    expect(driversError('a')).toBe('Drivers must be an array');
    expect(driversError([{ isPrimary: true }])).toBe('Each driver needs a participantId');
    expect(driversError([{ participantId: 'a', isPrimary: 'yes' }])).toBe('isPrimary must be true or false');
    expect(driversError([{ participantId: 'a' }, { participantId: 'a' }])).toBe('A driver can only be listed once');
    expect(driversError([{ participantId: 'a', isPrimary: true }, { participantId: 'b', isPrimary: true }])).toBe('Only one primary driver');
  });

  it('lists the driver ids', () => {
    expect(driverIds([{ participantId: 'a' }, { participantId: 'b' }])).toEqual(['a', 'b']);
    expect(driverIds(undefined)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/utils/carRentalValidation.test.ts`
Expected: FAIL (cannot find module `./carRentalValidation`).

- [ ] **Step 3: Implement**

Create `server/utils/carRentalValidation.ts`:

```ts
export const CAR_CLASSES = [
  'economy', 'compact', 'midsize', 'standard', 'fullsize', 'premium', 'luxury',
  'suv_compact', 'suv_midsize', 'suv_standard', 'suv_fullsize', 'minivan', 'pickup', 'convertible', 'mystery', 'other',
] as const;

export const CAR_LOCATION_TYPES = ['on_airport', 'shuttle', 'non_airport'] as const;

export interface CarDates {
  pickupDate?: string | null;
  pickupTime?: string | null;
  returnDate?: string | null;
  returnTime?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const AIRPORT_RE = /^[A-Za-z]{3,4}$/;

const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const blank = (v: unknown) => v === undefined || v === null || v === '';

// Validates a car rental's own fields (name + typeSpecificData), not its booking.
// A partial update falls back to the stored dates (`existing`) for the fields it doesn't send.
export function validateCarRental(data: any, opts: { partial: boolean; existing?: CarDates }): string | null {
  const d = data ?? {};
  if (!opts.partial || has(d, 'name')) {
    if (typeof d.name !== 'string' || !d.name.trim()) return 'Rental company is required';
  }
  const pick = (key: keyof CarDates) => (has(d, key) ? d[key] : opts.partial ? opts.existing?.[key] : undefined);
  const pickupDate = pick('pickupDate');
  const returnDate = pick('returnDate');
  if (!pickupDate) return 'Pickup date is required';
  if (!returnDate) return 'Return date is required';
  if (typeof pickupDate !== 'string' || typeof returnDate !== 'string' || !DATE_RE.test(pickupDate) || !DATE_RE.test(returnDate)) {
    return 'Dates must be YYYY-MM-DD';
  }
  for (const key of ['pickupTime', 'returnTime']) {
    const v = d[key];
    if (!blank(v) && (typeof v !== 'string' || !TIME_RE.test(v))) return 'Times must be HH:mm';
  }
  const pickupTime = pick('pickupTime');
  const returnTime = pick('returnTime');
  if (returnDate < pickupDate) return 'Return must be after pickup';
  if (returnDate === pickupDate && pickupTime && returnTime && returnTime <= pickupTime) return 'Return must be after pickup';
  if (!blank(d.carClass) && !(CAR_CLASSES as readonly string[]).includes(d.carClass)) return 'Unknown car class';
  for (const key of ['pickupLocationType', 'returnLocationType']) {
    if (!blank(d[key]) && !(CAR_LOCATION_TYPES as readonly string[]).includes(d[key])) return 'Unknown location type';
  }
  for (const key of ['pickupAirportCode', 'returnAirportCode']) {
    const v = d[key];
    if (!blank(v) && (typeof v !== 'string' || !AIRPORT_RE.test(v.trim()))) return 'Airport codes must be 3 or 4 letters';
  }
  if (has(d, 'returnSameAsPickup') && typeof d.returnSameAsPickup !== 'boolean') return 'returnSameAsPickup must be true or false';
  return driversError(d.drivers);
}

// `drivers` is optional; when sent it is an array of { participantId, isPrimary? } with at most one primary.
export function driversError(drivers: unknown): string | null {
  if (drivers === undefined) return null;
  if (!Array.isArray(drivers)) return 'Drivers must be an array';
  const seen = new Set<string>();
  let primaries = 0;
  for (const driver of drivers) {
    if (!driver || typeof driver.participantId !== 'string' || !driver.participantId) return 'Each driver needs a participantId';
    if (driver.isPrimary !== undefined && typeof driver.isPrimary !== 'boolean') return 'isPrimary must be true or false';
    if (seen.has(driver.participantId)) return 'A driver can only be listed once';
    seen.add(driver.participantId);
    if (driver.isPrimary) primaries += 1;
  }
  return primaries > 1 ? 'Only one primary driver' : null;
}

export function driverIds(drivers: unknown): string[] {
  if (!Array.isArray(drivers)) return [];
  return drivers.map(d => d?.participantId).filter((id): id is string => typeof id === 'string');
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest --run server/utils/carRentalValidation.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/utils/carRentalValidation.ts server/utils/carRentalValidation.test.ts
git commit -m "feat: car rental validation

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---
### Task 3: Car details in the element repository

**Files:**
- Create: `server/repositories/carRentalDetails.ts`
- Create: `server/repositories/carRentalDetails.test.ts`
- Modify: `server/repositories/tripElementRepository.ts`
- Modify: `server/repositories/tripDestinationRepository.ts` (`softDelete`, ~line 257)
- Modify: `server/services/tripListService.ts` (`deleteDestinationTx`, ~line 212)

- [ ] **Step 1: Write the failing test**

Create `server/repositories/carRentalDetails.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { TripElementRepository } from './tripElementRepository';
import { TripParticipantRepository } from './tripParticipantRepository';

describe('car rental details', () => {
  let elements: TripElementRepository;
  let tripId: string;
  let jen: string;
  let mike: string;

  beforeEach(async () => {
    const db = await getDb();
    elements = new TripElementRepository();
    const familyId = uuidv4();
    tripId = uuidv4();
    await db.run(`INSERT INTO families (id, name, created_at, updated_at) VALUES (?, 'F', datetime('now'), datetime('now'))`, [familyId]);
    await db.run(
      `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
       VALUES (?, ?, 'T', '2027-03-01', '2027-03-10', datetime('now'), datetime('now'))`, [tripId, familyId]);
    const participants = new TripParticipantRepository();
    jen = (await participants.createParticipant(tripId, { displayName: 'Jen' })).id;
    mike = (await participants.createParticipant(tripId, { displayName: 'Mike' })).id;
  });

  afterEach(async () => {
    await closeDb();
  });

  const create = (data: Record<string, unknown>) =>
    elements.createElement(tripId, { elementType: 'car_rental', name: 'Hertz', typeSpecificData: data });

  it('stores and reads every car field, trimmed, with uppercase airport codes', async () => {
    const car = await create({
      carClass: 'mystery', exampleModel: ' Toyota Corolla ', pickupDate: '2027-03-01', pickupTime: '10:30',
      pickupLocationType: 'on_airport', pickupAirportCode: 'mco', pickupAddress: '1 Airport Blvd', pickupPhone: ' ',
      returnDate: '2027-03-05', returnTime: '09:00', returnLocationType: 'shuttle', returnAirportCode: 'tpa',
      drivers: [{ participantId: mike, isPrimary: false }, { participantId: jen, isPrimary: true }],
    });
    expect(car.carRentalDetails).toEqual({
      carClass: 'mystery', exampleModel: 'Toyota Corolla', pickupDate: '2027-03-01', pickupTime: '10:30',
      pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', pickupAddress: '1 Airport Blvd', pickupPhone: null,
      returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: '09:00',
      returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
      actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, destinationName: null,
      drivers: [{ participantId: mike, isPrimary: false }, { participantId: jen, isPrimary: true }],
    });
    expect(car.bookingId).toBeNull();
  });

  it('creates an empty details row when no data is sent', async () => {
    const car = await elements.createElement(tripId, { elementType: 'car_rental', name: 'Avis' });
    expect(car.carRentalDetails).toMatchObject({ pickupDate: null, returnSameAsPickup: true, drivers: [] });
  });

  it('updates only the fields sent and keeps a one-way return', async () => {
    const car = await create({ pickupDate: '2027-03-01', returnDate: '2027-03-05', drivers: [{ participantId: jen, isPrimary: true }] });
    const oneWay = await elements.updateElement(car.id, {
      typeSpecificData: { returnSameAsPickup: false, returnLocationType: 'non_airport', returnAddress: '9 Main St', actualPlate: 'abc 123' },
    } as any);
    expect(oneWay.carRentalDetails).toMatchObject({
      pickupDate: '2027-03-01', returnSameAsPickup: false, returnLocationType: 'non_airport', returnAddress: '9 Main St',
      actualPlate: 'abc 123', drivers: [{ participantId: jen, isPrimary: true }],
    });
    const back = await elements.updateElement(car.id, { typeSpecificData: { returnSameAsPickup: true, drivers: [] } } as any);
    expect(back.carRentalDetails).toMatchObject({ returnSameAsPickup: true, returnLocationType: null, returnAddress: null, drivers: [] });
  });

  it('drops a driver when the traveler is deleted', async () => {
    const car = await create({ pickupDate: '2027-03-01', returnDate: '2027-03-05', drivers: [{ participantId: jen, isPrimary: true }, { participantId: mike }] });
    await new TripParticipantRepository().deleteParticipant(mike);
    expect((await elements.getElementById(car.id))!.carRentalDetails!.drivers).toEqual([{ participantId: jen, isPrimary: true }]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/repositories/carRentalDetails.test.ts`
Expected: FAIL. The legacy insert fails on the new table (no `rental_company` column), or `carRentalDetails` does not match.

- [ ] **Step 3: Write the details module**

Create `server/repositories/carRentalDetails.ts`:

```ts
import type { Database } from 'sqlite';

export interface CarDriver {
  participantId: string;
  isPrimary: boolean;
}

export interface CarRentalDetails {
  carClass: string | null;
  exampleModel: string | null;
  pickupDate: string | null;
  pickupTime: string | null;
  pickupLocationType: string | null;
  pickupAirportCode: string | null;
  pickupAddress: string | null;
  pickupPhone: string | null;
  returnSameAsPickup: boolean;
  returnDate: string | null;
  returnTime: string | null;
  returnLocationType: string | null;
  returnAirportCode: string | null;
  returnAddress: string | null;
  returnPhone: string | null;
  actualMakeModel: string | null;
  actualColor: string | null;
  actualPlate: string | null;
  destinationId: string | null;
  destinationName: string | null;
  drivers: CarDriver[];
}

const COLUMNS: Record<string, string> = {
  carClass: 'car_class', exampleModel: 'example_model',
  pickupDate: 'pickup_date', pickupTime: 'pickup_time', pickupLocationType: 'pickup_location_type',
  pickupAirportCode: 'pickup_airport_code', pickupAddress: 'pickup_address', pickupPhone: 'pickup_phone',
  returnSameAsPickup: 'return_same_as_pickup', returnDate: 'return_date', returnTime: 'return_time',
  returnLocationType: 'return_location_type', returnAirportCode: 'return_airport_code',
  returnAddress: 'return_address', returnPhone: 'return_phone',
  actualMakeModel: 'actual_make_model', actualColor: 'actual_color', actualPlate: 'actual_plate',
  destinationId: 'destination_id',
};

function columnValue(key: string, value: unknown): unknown {
  if (key === 'returnSameAsPickup') return value === false ? 0 : 1;
  if (typeof value !== 'string') return value ?? null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return key.endsWith('AirportCode') ? trimmed.toUpperCase() : trimmed;
}

// Writes the car fields present in `data` (a partial update leaves the others alone). `drivers`, when sent,
// replaces the whole driver list in the given order. The return location is cleared while it matches the pickup.
export async function writeCarDetails(db: Database, elementId: string, data: Record<string, unknown>): Promise<void> {
  await db.run('INSERT OR IGNORE INTO car_rental_element_details (element_id) VALUES (?)', [elementId]);
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(COLUMNS)) {
    if (!(key in data)) continue;
    sets.push(`${column} = ?`);
    values.push(columnValue(key, data[key]));
  }
  if (sets.length > 0) {
    await db.run(
      `UPDATE car_rental_element_details SET ${sets.join(', ')}, updated_at = datetime('now') WHERE element_id = ?`,
      [...values, elementId],
    );
  }
  await db.run(
    `UPDATE car_rental_element_details
        SET return_location_type = NULL, return_airport_code = NULL, return_address = NULL, return_phone = NULL
      WHERE element_id = ? AND return_same_as_pickup = 1`,
    [elementId],
  );
  if (Array.isArray(data.drivers)) {
    await db.run('DELETE FROM car_rental_drivers WHERE element_id = ?', [elementId]);
    for (const [position, driver] of (data.drivers as { participantId: string; isPrimary?: boolean }[]).entries()) {
      await db.run(
        'INSERT INTO car_rental_drivers (element_id, participant_id, is_primary, position) VALUES (?, ?, ?, ?)',
        [elementId, driver.participantId, driver.isPrimary ? 1 : 0, position],
      );
    }
  }
}

export async function readCarDetails(db: Database, elementId: string): Promise<CarRentalDetails | null> {
  const row = await db.get(
    `SELECT c.*,
            CASE WHEN d.deleted_at IS NULL THEN d.id END AS live_destination_id,
            CASE WHEN d.deleted_at IS NULL THEN d.name END AS destination_name
       FROM car_rental_element_details c
       LEFT JOIN trip_destinations d ON d.id = c.destination_id
      WHERE c.element_id = ?`,
    [elementId],
  );
  if (!row) return null;
  const drivers = await db.all<{ participantId: string; isPrimary: number }[]>(
    `SELECT participant_id AS participantId, is_primary AS isPrimary
       FROM car_rental_drivers WHERE element_id = ? ORDER BY position`,
    [elementId],
  );
  const fields: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(COLUMNS)) fields[key] = row[column] ?? null;
  return {
    ...(fields as Omit<CarRentalDetails, 'returnSameAsPickup' | 'destinationName' | 'drivers'>),
    returnSameAsPickup: row.return_same_as_pickup !== 0,
    destinationId: row.live_destination_id ?? null,
    destinationName: row.destination_name ?? null,
    drivers: drivers.map(d => ({ participantId: d.participantId, isPrimary: d.isPrimary === 1 })),
  };
}
```

- [ ] **Step 4: Wire it into `tripElementRepository.ts`**

1. Add the import below the `lodgingRoomRepository` import:

```ts
import { readCarDetails, writeCarDetails, type CarRentalDetails } from './carRentalDetails';
```

2. In `interface TripElement`, add a field after `bookingId?: string | null;`:

```ts
  carRentalDetails?: CarRentalDetails | null;
```

3. Delete the old `export interface CarRentalDetails { … }` block: `elementId`, `rentalCompany`, `carSize`, `pickupLocation`, `pickupDatetime`, `returnLocation`, `returnDatetime`, `prepaidPrice`, `atCounterPrice`, `createdAt`, `updatedAt`.

Check that nothing imported it:

Run: `grep -rn "CarRentalDetails" server --include=*.ts`
Expected: only `carRentalDetails.ts`, `carRentalDetails.test.ts` and `tripElementRepository.ts`.

4. Add this function above `export class TripElementRepository`:

```ts
// The element's live booking or, when all of its bookings are cancelled, the most recently cancelled one.
async function activeBookingId(db: any, elementId: string): Promise<string | null> {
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

5. In `createElement`, replace the whole `} else if (element.elementType === 'car_rental' && element.typeSpecificData) { … }` branch (the `INSERT INTO car_rental_element_details (element_id, rental_company, …)` call) with:

```ts
    } else if (element.elementType === 'car_rental') {
      await writeCarDetails(db, id, element.typeSpecificData ?? {});
```

The `} else if (element.elementType === 'activity' …` line that follows stays as it is.

6. In `getElementById`, inside the `hotel` branch, replace the `const link = await db.get(…); (row as any).bookingId = link?.bookingId ?? null;` lines with:

```ts
      (row as any).bookingId = await activeBookingId(db, elementId);
```

7. Replace the whole `car_rental` branch of `getElementById` (the `SELECT element_id as elementId, rental_company as rentalCompany …` query) with:

```ts
    } else if (row.elementType === 'car_rental') {
      (row as any).carRentalDetails = await readCarDetails(db, elementId);
      (row as any).bookingId = await activeBookingId(db, elementId);
```

8. In `updateElement`, replace

```ts
      if (existing?.elementType === 'hotel') {
        await this.updateHotelDetails(db, elementId, updates.typeSpecificData);
      }
```

with

```ts
      if (existing?.elementType === 'hotel') {
        await this.updateHotelDetails(db, elementId, updates.typeSpecificData);
      } else if (existing?.elementType === 'car_rental') {
        await writeCarDetails(db, elementId, updates.typeSpecificData);
      }
```

- [ ] **Step 5: Update the legacy car tests in `tripElementRepository.test.ts`**

`server/repositories/tripElementRepository.test.ts` has two tests that still use the old columns:
- `'should create a car rental element with details'`, around line 113;
- `'should hydrate car rental with all optional fields'`, around line 487.

In the first test, replace the `typeSpecificData: { rentalCompany: 'Hertz', … }` object with:

```ts
        typeSpecificData: {
          carClass: 'midsize',
          pickupDate: '2026-06-01',
          pickupLocationType: 'on_airport',
          pickupAirportCode: 'LAX',
          returnDate: '2026-06-05',
        }
```

and replace `expect((element as any).carRentalDetails.rentalCompany).toBe('Hertz');` with:

```ts
      expect((element as any).carRentalDetails).toMatchObject({ carClass: 'midsize', pickupAirportCode: 'LAX', returnSameAsPickup: true });
```

Replace the whole second test with:

```ts
    it('should hydrate car rental with all optional fields', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'car_rental',
        name: 'Hertz',
        typeSpecificData: {
          carClass: 'suv_midsize',
          exampleModel: 'Ford Explorer or similar',
          pickupDate: '2026-06-01',
          pickupTime: '12:00',
          pickupLocationType: 'on_airport',
          pickupAirportCode: 'LAX',
          pickupAddress: '1 World Way',
          pickupPhone: '+1 310',
          returnSameAsPickup: false,
          returnDate: '2026-06-05',
          returnTime: '12:00',
          returnLocationType: 'shuttle',
          returnAirportCode: 'SFO',
          returnAddress: '780 McDonnell Rd',
          returnPhone: '+1 650',
          actualMakeModel: 'Ford Explorer',
          actualColor: 'White',
          actualPlate: 'ABC 123',
        }
      });

      const retrieved = await repo.getElementById(element.id);
      const details = (retrieved as any).carRentalDetails;

      expect(details).toMatchObject({
        carClass: 'suv_midsize', exampleModel: 'Ford Explorer or similar',
        pickupDate: '2026-06-01', pickupTime: '12:00', pickupLocationType: 'on_airport', pickupAirportCode: 'LAX',
        returnSameAsPickup: false, returnDate: '2026-06-05', returnLocationType: 'shuttle', returnAirportCode: 'SFO',
        actualMakeModel: 'Ford Explorer', actualColor: 'White', actualPlate: 'ABC 123', drivers: [],
      });
    });
```

Then check that nothing else uses the old names:

```bash
grep -rn "rentalCompany\|carSize\|prepaidPrice\|atCounterPrice" server --include=*.ts
```
Expected: no output.

- [ ] **Step 6: Clear car destinations when a destination is deleted**

In `server/repositories/tripDestinationRepository.ts` (`softDelete`), add a line right after the line that clears `hotel_element_details.destination_id`:

```ts
    await db.run(`UPDATE car_rental_element_details SET destination_id = NULL WHERE destination_id = ?`, [id]);
```

In `server/services/tripListService.ts` (`deleteDestinationTx`), add a line right after the line that clears `hotel_element_details.destination_id`:

```ts
  await db.run(`UPDATE car_rental_element_details SET destination_id = NULL WHERE destination_id = ?`, [destination.id]);
```

The routes test in Task 5 covers this through the API.

- [ ] **Step 7: Run the tests**

Run: `npx vitest --run server/repositories/carRentalDetails.test.ts server/repositories/tripElementRepository.test.ts server/repositories/tripElementRepository.status.test.ts server/__tests__/lodging.routes.test.ts server/__tests__/trip-destinations.routes.test.ts`
Expected: PASS.

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: no output.

- [ ] **Step 8: Commit**

```bash
git add server/repositories/carRentalDetails.ts server/repositories/carRentalDetails.test.ts server/repositories/tripElementRepository.ts server/repositories/tripElementRepository.test.ts server/repositories/tripDestinationRepository.ts server/services/tripListService.ts
git commit -m "feat: store car rental details and drivers

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 4: Single-booking element service (stays and cars)

**Files:**
- Rename: `server/services/stayService.ts` → `server/services/singleBookingElementService.ts`
- Rename: `server/services/stayService.test.ts` → `server/services/singleBookingElementService.test.ts`
- Modify: `server/routes/tripRoutes.ts` (only the import, the instance and three call sites; Task 5 does the rest)

- [ ] **Step 1: Rename the files and the existing test calls**

```bash
git mv server/services/stayService.ts server/services/singleBookingElementService.ts
git mv server/services/stayService.test.ts server/services/singleBookingElementService.test.ts
sed -i "s/createStay(tripId, /create(tripId, 'hotel', /g; s/updateStay(/update(/g; s/duplicateStay(/duplicate(/g; s/StayService/SingleBookingElementService/g; s#'./stayService'#'./singleBookingElementService'#" server/services/singleBookingElementService.test.ts
grep -n "Stay\b\|stayService\|createStay\|updateStay" server/services/singleBookingElementService.test.ts
```
Expected: the `grep` prints nothing.

- [ ] **Step 2: Add the failing car tests**

In `server/services/singleBookingElementService.test.ts`, add these imports at the top:

```ts
import { TripParticipantRepository } from '../repositories/tripParticipantRepository';
import { BookingTransactionRepository } from '../repositories/bookingTransactionRepository';
```

Then add these tests just before the final `});` of the `describe`:

```ts
  describe('car rentals', () => {
    const car = {
      name: 'Hertz', notes: 'Bring the car seat',
      typeSpecificData: {
        carClass: 'midsize', exampleModel: 'Toyota Camry', pickupDate: '2027-01-01', pickupTime: '10:30',
        returnDate: '2027-01-04', returnTime: '09:00', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO',
        actualMakeModel: 'Nissan Altima', actualColor: 'Silver', actualPlate: 'ABC 1234',
      },
    };

    it('creates the car and its booking together', async () => {
      const jen = (await new TripParticipantRepository().createParticipant(tripId, { displayName: 'Jen' })).id;
      const el = await service.create(tripId, 'car_rental', {
        ...car, typeSpecificData: { ...car.typeSpecificData, drivers: [{ participantId: jen, isPrimary: true }] },
        booking: { bookingSite: 'expedia', dueLaterCash: 380 },
      });
      expect(el).toMatchObject({ elementType: 'car_rental', name: 'Hertz' });
      expect(el.carRentalDetails).toMatchObject({ carClass: 'midsize', pickupAirportCode: 'MCO', drivers: [{ participantId: jen, isPrimary: true }] });
      expect(await bookings.getBookingById(el.bookingId!)).toMatchObject({ bookingSite: 'expedia', dueLaterCash: 380, travelerIds: [], elementIds: [el.id] });
    });

    it('rolls back the car and its details when the booking insert fails', async () => {
      const db = await getDb();
      const count = async (sql: string, params: unknown[] = []) => (await db.get<{ n: number }>(sql, params))!.n;
      const elementsSql = `SELECT COUNT(*) n FROM trip_elements WHERE trip_id = ?`;
      const detailsSql = `SELECT COUNT(*) n FROM car_rental_element_details`;
      const before = { elements: await count(elementsSql, [tripId]), details: await count(detailsSql) };
      await expect(service.create(tripId, 'car_rental', { ...car, booking: { coupons: [{ code: null as any }] } })).rejects.toThrow();
      expect({ elements: await count(elementsSql, [tripId]), details: await count(detailsSql) }).toEqual(before);
    });

    it('updates car fields and booking fields together', async () => {
      const el = await service.create(tripId, 'car_rental', car);
      const updated = await service.update(tripId, el.id, { typeSpecificData: { exampleModel: 'Kia K5' }, booking: { confirmationNumber: 'R-1' } });
      expect(updated.carRentalDetails).toMatchObject({ exampleModel: 'Kia K5', carClass: 'midsize' });
      expect(await bookings.getBookingById(updated.bookingId!)).toMatchObject({ confirmationNumber: 'R-1' });
    });

    it('duplicates as a planned car without the actual car, payments or confirmation', async () => {
      const jen = (await new TripParticipantRepository().createParticipant(tripId, { displayName: 'Jen' })).id;
      const el = await service.create(tripId, 'car_rental', {
        ...car, typeSpecificData: { ...car.typeSpecificData, drivers: [{ participantId: jen, isPrimary: true }] },
        booking: { bookingSite: 'expedia', confirmationNumber: 'R-1', dueAtBookingCash: 100, dueLaterCash: 280 },
        firstTransaction: { transactionDate: '2026-12-01', paymentMethodId: null, amountCash: 100, amountPoints: 0 },
      });
      const copy = await service.duplicate(tripId, el.id);
      expect(copy.id).not.toBe(el.id);
      expect(copy).toMatchObject({ elementType: 'car_rental', name: 'Hertz', notes: 'Bring the car seat' });
      expect(copy.carRentalDetails).toMatchObject({
        carClass: 'midsize', exampleModel: 'Toyota Camry', pickupAirportCode: 'MCO',
        actualMakeModel: null, actualColor: null, actualPlate: null, drivers: [{ participantId: jen, isPrimary: true }],
      });
      const b = await bookings.getBookingById(copy.bookingId!);
      expect(b).toMatchObject({ status: 'planned', bookingSite: 'expedia', dueAtBookingCash: 100, dueLaterCash: 280, confirmationNumber: null });
      expect(await new BookingTransactionRepository().getTransactionsForBooking(copy.bookingId!)).toEqual([]);
    });

    it('refuses to duplicate other element types', async () => {
      const db = await getDb();
      await db.run(
        `INSERT INTO trip_elements (id, trip_id, element_type, name, sort_position, created_at, updated_at)
         VALUES ('f1', ?, 'flight', 'Flight', 0, datetime('now'), datetime('now'))`, [tripId]);
      await expect(service.duplicate(tripId, 'f1')).rejects.toThrow('Element not found');
    });
  });
```

- [ ] **Step 3: Run the test to see it fail**

Run: `npx vitest --run server/services/singleBookingElementService.test.ts`
Expected: FAIL. `SingleBookingElementService` is not exported, and `create`, `update` and `duplicate` don't exist.

- [ ] **Step 4: Rewrite the service**

Replace the whole content of `server/services/singleBookingElementService.ts` with:

```ts
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { TripElement, TripElementRepository } from '../repositories/tripElementRepository';
import { Booking, BookingRepository, CreateBookingInput, UpdateBookingInput } from '../repositories/bookingRepository';
import { LodgingRoomRepository } from '../repositories/lodgingRoomRepository';
import { BookingService } from './bookingService';
import { FirstTransaction } from '../utils/firstTransaction';

// Element types that always own exactly one booking: stays and car rentals.
export type SingleBookingType = 'hotel' | 'car_rental';

export function isSingleBookingType(type: unknown): type is SingleBookingType {
  return type === 'hotel' || type === 'car_rental';
}

export interface SingleBookingInput {
  name?: string;
  notes?: string | null;
  typeSpecificData?: Record<string, unknown>;
  booking?: UpdateBookingInput & { status?: 'planned' | 'booked' };
  firstTransaction?: FirstTransaction | null;
}

// Booking fields a duplicated element keeps. Confirmation/itinerary numbers, booking notes, coupons and payments are not copied.
const DUPLICATED_BOOKING_FIELDS = [
  'advertisedPriceCash', 'advertisedPricePoints', 'loyaltyProgram', 'bookingSite', 'advertisedIncludesTaxes', 'payAt',
  'advertisedRateCash', 'advertisedRatePoints', 'dueAtBookingCash', 'dueAtBookingPoints', 'dueLaterCash', 'dueLaterNotes',
  'refundability', 'cancelBy', 'cancellationPolicy', 'rateNotes',
] as const;

// Car fields a duplicated car rental does not keep: the car actually received belongs to the original rental.
const NOT_DUPLICATED_CAR_FIELDS = new Set(['actualMakeModel', 'actualColor', 'actualPlate', 'destinationName']);

function duplicatedBookingFields(booking: Booking | null): Partial<CreateBookingInput> {
  const out: Record<string, unknown> = {};
  if (booking) for (const key of DUPLICATED_BOOKING_FIELDS) out[key] = (booking as unknown as Record<string, unknown>)[key];
  return out as Partial<CreateBookingInput>;
}

function duplicatedDetails(source: TripElement): Record<string, unknown> {
  if (source.elementType === 'car_rental') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source.carRentalDetails ?? {})) {
      if (!NOT_DUPLICATED_CAR_FIELDS.has(key)) out[key] = value;
    }
    return out;
  }
  const h = (source as any).hotelDetails ?? {};
  return {
    address: h.address, phone: h.phone, website: h.website,
    checkInDate: h.checkInDate, checkInTime: h.checkInTime, checkOutDate: h.checkOutDate, checkOutTime: h.checkOutTime,
    destinationId: h.destinationId, amenities: h.amenities, otherAmenities: h.otherAmenities,
  };
}

// A stay or car rental and its single booking are always written in one transaction.
export class SingleBookingElementService {
  private elements = new TripElementRepository();
  private bookings = new BookingRepository();
  private bookingService = new BookingService();
  private rooms = new LodgingRoomRepository();

  async create(tripId: string, elementType: SingleBookingType, input: SingleBookingInput): Promise<TripElement> {
    const db = await getDb();
    const id = await withTransaction(db, async () => {
      const element = await this.elements.createElement(tripId, {
        elementType, name: input.name, notes: input.notes ?? undefined, typeSpecificData: input.typeSpecificData,
      } as any);
      await this.bookingService.createBooking(
        tripId, { ...(input.booking ?? {}), elementIds: [element.id], travelerIds: [] } as any, input.firstTransaction ?? null,
      );
      return element.id;
    });
    return (await this.elements.getElementById(id))!;
  }

  async update(tripId: string, elementId: string, input: SingleBookingInput): Promise<TripElement> {
    const db = await getDb();
    await withTransaction(db, async () => {
      const { booking, firstTransaction: _ignored, ...elementUpdates } = input;
      if (Object.keys(elementUpdates).length > 0) {
        await this.elements.updateElement(elementId, elementUpdates as any);
      }
      if (booking !== undefined) {
        const bookingId = await this.bookings.getBookingIdForElement(elementId);
        if (bookingId) await this.bookings.updateBooking(bookingId, booking);
        else await this.bookings.createBooking(tripId, { ...booking, elementIds: [elementId], travelerIds: [] } as any);
      }
    });
    return (await this.elements.getElementById(elementId))!;
  }

  // Copies a stay or car rental as a new planned alternative with the same name, details, rooms and prices.
  async duplicate(tripId: string, elementId: string): Promise<TripElement> {
    const source = await this.elements.getElementById(elementId);
    if (!source || !isSingleBookingType(source.elementType)) throw new Error('Element not found');
    const booking = source.bookingId ? await this.bookings.getBookingById(source.bookingId) : null;
    const db = await getDb();
    const id = await withTransaction(db, async () => {
      const element = await this.elements.createElement(tripId, {
        elementType: source.elementType, name: source.name, notes: source.notes ?? undefined,
        typeSpecificData: duplicatedDetails(source),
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
}
```

- [ ] **Step 5: Keep the routes compiling**

In `server/routes/tripRoutes.ts`, make these replacements:
- `import { StayService } from '../services/stayService';` → `import { SingleBookingElementService, SingleBookingType, isSingleBookingType } from '../services/singleBookingElementService';`
- `const stayService = new StayService();` → `const singleBookingService = new SingleBookingElementService();`
- `stayService.createStay(req.trip!.id, {` → `singleBookingService.create(req.trip!.id, 'hotel', {`
- `stayService.updateStay(` → `singleBookingService.update(`
- `stayService.duplicateStay(` → `singleBookingService.duplicate(`

`SingleBookingType` and `isSingleBookingType` are used in Task 5. The server build has `noUnusedLocals: false`, so the unused import is fine until then.

- [ ] **Step 6: Run the tests**

Run: `npx vitest --run server/services/singleBookingElementService.test.ts server/__tests__/lodging.routes.test.ts server/__tests__/plannedElements.routes.test.ts`
Expected: PASS.

Run: `npx tsc -p tsconfig.build.json --noEmit && grep -rn "stayService\|StayService" server --include=*.ts`
Expected: no output.

- [ ] **Step 7: Commit**

```bash
git add -A server/services server/routes/tripRoutes.ts
git commit -m "refactor: generalize the stay service to single-booking elements

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 5: Car rental routes

**Files:**
- Modify: `server/routes/tripRoutes.ts`
- Modify: `server/services/bookingLifecycleService.ts` (`uncancel`, ~line 62)
- Modify: `server/__tests__/helpers/tripApp.ts`
- Modify: `server/__tests__/plannedElements.routes.test.ts` (~line 120)
- Create: `server/__tests__/carRentals.routes.test.ts`

- [ ] **Step 1: Add the `car()` test helper**

In `server/__tests__/helpers/tripApp.ts`, add this method right after the `stay(…)` method:

```ts
    async car(booking: Record<string, unknown> = {}, details: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
      return t.post('/elements', {
        elementType: 'car_rental', name: 'Hertz',
        typeSpecificData: {
          pickupDate: '2027-01-01', pickupTime: '10:30', returnDate: '2027-01-04', returnTime: '09:00',
          pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', ...details,
        },
        booking, ...extra,
      });
    },
```

`t.stayBooking(elementId)` finds the active booking of any element, so the car tests reuse it.

- [ ] **Step 2: Write the failing routes test**

Create `server/__tests__/carRentals.routes.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('car rental routes', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  describe('create and update', () => {
    it('creates a car with drivers, its booking and a first payment', async () => {
      const jen = await t.traveler('Jen');
      const card = await t.paymentMethod();
      const res = await t.car(
        { bookingSite: 'Expedia', siteItineraryNumber: '72', dueAtBookingCash: 100, dueLaterCash: 280 },
        { carClass: 'mystery', drivers: [{ participantId: jen, isPrimary: true }] },
        { firstTransaction: { transactionDate: '2026-12-01', paymentMethodId: card } },
      );
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        elementType: 'car_rental', name: 'Hertz',
        carRentalDetails: { carClass: 'mystery', pickupAirportCode: 'MCO', returnSameAsPickup: true, drivers: [{ participantId: jen, isPrimary: true }] },
      });
      expect(await t.stayBooking(res.body.id)).toMatchObject({
        id: res.body.bookingId, status: 'booked', bookingSite: 'Expedia', dueLaterCash: 280, actualTotalCash: 100, travelerIds: [],
      });
      const listed = (await t.get('/elements')).body.find((e: { id: string }) => e.id === res.body.id);
      expect(listed.carRentalDetails.carClass).toBe('mystery');
    });

    it('validates the car, its drivers and its destination', async () => {
      const expectError = async (res: request.Response, status: number, error: string) => {
        expect(res.status).toBe(status);
        expect(res.body.error).toBe(error);
      };
      await expectError(await t.car({}, {}, { name: '  ' }), 400, 'Rental company is required');
      await expectError(await t.car({}, { returnDate: '2026-12-31' }), 400, 'Return must be after pickup');
      await expectError(await t.car({}, { carClass: 'tank' }), 400, 'Unknown car class');
      await expectError(await t.car({}, { pickupLocationType: 'boat' }), 400, 'Unknown location type');
      await expectError(await t.car({}, { drivers: [{ participantId: 'a', isPrimary: true }, { participantId: 'b', isPrimary: true }] }), 400, 'Only one primary driver');
      await expectError(await t.car({}, { drivers: [{ participantId: 'nope' }] }), 404, 'Traveler not found');
      await expectError(await t.car({}, { destinationId: 'nope' }), 404, 'Destination not found');
    });

    it('updates against the stored dates and keeps the other fields', async () => {
      const id = (await t.car()).body.id;
      const early = await t.put(`/elements/${id}`, { typeSpecificData: { returnDate: '2026-12-30' } });
      expect(early.status).toBe(400);
      expect(early.body.error).toBe('Return must be after pickup');
      const ok = await t.put(`/elements/${id}`, {
        name: 'Avis', typeSpecificData: { exampleModel: 'Kia K5', actualPlate: 'XYZ 9' }, booking: { confirmationNumber: 'R-1' },
      });
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ name: 'Avis', carRentalDetails: { exampleModel: 'Kia K5', actualPlate: 'XYZ 9', pickupAirportCode: 'MCO' } });
      expect(await t.stayBooking(id)).toMatchObject({ confirmationNumber: 'R-1' });
      const foreign = await t.put(`/elements/${id}`, { typeSpecificData: { drivers: [{ participantId: 'nope' }] } });
      expect(foreign.status).toBe(404);
    });

    it('clears the car destination when the destination is deleted', async () => {
      const d1 = (await t.post('/destinations', { name: 'Orlando', memberIds: [t.seed.dad] })).body.id;
      await t.post('/destinations', { name: 'Tampa', memberIds: [t.seed.mom] });
      const id = (await t.car({}, { destinationId: d1 })).body.id;
      expect((await t.get(`/elements/${id}`)).body.carRentalDetails.destinationName).toBe('Orlando');
      const del = await request(t.app).delete(`/api/trips/${t.tripId}/destinations/${d1}`).set('Authorization', t.auth).send({ deleteList: true });
      expect(del.status).toBe(204);
      expect((await t.get(`/elements/${id}`)).body.carRentalDetails.destinationId).toBeNull();
    });

    it('drops a deleted traveler from the drivers', async () => {
      const jen = await t.traveler('Jen');
      const id = (await t.car({}, { drivers: [{ participantId: jen, isPrimary: true }] })).body.id;
      expect((await t.del(`/participants/${jen}`)).status).toBeLessThan(300);
      expect((await t.get(`/elements/${id}`)).body.carRentalDetails.drivers).toEqual([]);
    });
  });

  describe('bookings', () => {
    it('allows one booking per car, no travelers and no mixing with flights', async () => {
      const id = (await t.car()).body.id;
      const jen = await t.traveler('Jen');
      const flight = await t.flight();
      const second = await t.post('/bookings', { elementIds: [id] });
      expect(second.status).toBe(400);
      expect(second.body.error).toBe('This car rental already has a booking');
      const mixed = await t.post('/bookings', { elementIds: [id, flight], travelerIds: [jen] });
      expect(mixed.status).toBe(400);
      expect(mixed.body.error).toBe('A booking covers flights only, exactly one stay or exactly one car rental');
      const booking = await t.stayBooking(id);
      const travelers = await t.patch(`/bookings/${booking.id}`, { travelerIds: [jen] });
      expect(travelers.status).toBe(400);
      expect(travelers.body.error).toBe('Car drivers are set on the car rental');
    });

    it('marks a planned car booked, rebooks it and cancels it', async () => {
      const id = (await t.car({ status: 'planned', dueLaterCash: 300 })).body.id;
      const planned = await t.stayBooking(id);
      expect(planned.status).toBe('planned');
      const booked = await t.post(`/bookings/${planned.id}/book`, { confirmationNumber: 'R-1' });
      expect(booked.body).toMatchObject({ status: 'booked', confirmationNumber: 'R-1' });
      const jen = await t.traveler('Jen');
      const withTravelers = await t.post(`/bookings/${planned.id}/rebook`, { cancel: { cancelledAt: '2026-12-02' }, booking: { travelerIds: [jen] } });
      expect(withTravelers.status).toBe(400);
      expect(withTravelers.body.error).toBe('Car drivers are set on the car rental');
      const rebooked = await t.post(`/bookings/${planned.id}/rebook`, { cancel: { cancelledAt: '2026-12-02' }, booking: { confirmationNumber: 'R-2', dueLaterCash: 250 } });
      expect(rebooked.status).toBe(201);
      expect((await t.get(`/elements/${id}`)).body.bookingId).toBe(rebooked.body.id);
      const cancelled = await t.post(`/bookings/${rebooked.body.id}/cancel`, { cancelledAt: '2026-12-03' });
      expect(cancelled.body.status).toBe('cancelled');
      expect((await t.get(`/elements/${id}`)).body.bookingId).toBe(rebooked.body.id);
    });

    it('cannot restore a cancelled car booking once the car has another booking', async () => {
      const id = (await t.car()).body.id;
      const first = await t.stayBooking(id);
      await t.post(`/bookings/${first.id}/cancel`, { cancelledAt: '2026-12-02' });
      expect((await t.post('/bookings', { elementIds: [id] })).status).toBe(201);
      const restore = await t.post(`/bookings/${first.id}/uncancel`);
      expect(restore.status).toBe(409);
      expect(restore.body.error).toBe('This car rental already has a booking');
    });
  });

  it('duplicates a car as a planned alternative', async () => {
    const jen = await t.traveler('Jen');
    const id = (await t.car(
      { confirmationNumber: 'R-1', dueLaterCash: 300 },
      { actualMakeModel: 'Nissan Altima', drivers: [{ participantId: jen, isPrimary: true }] },
    )).body.id;
    const copy = await t.post(`/elements/${id}/duplicate`);
    expect(copy.status).toBe(201);
    expect(copy.body.carRentalDetails).toMatchObject({ pickupAirportCode: 'MCO', actualMakeModel: null, drivers: [{ participantId: jen, isPrimary: true }] });
    expect(await t.stayBooking(copy.body.id)).toMatchObject({ status: 'planned', dueLaterCash: 300, confirmationNumber: null });
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest --run server/__tests__/carRentals.routes.test.ts`
Expected: FAIL. Cars skip validation, get no booking (`stayBooking` is undefined), and the duplicate returns 400.

- [ ] **Step 4: Generalize the route helpers**

In `server/routes/tripRoutes.ts`:

1. Change the `TripElementRepository` import to:

```ts
import { TripElementRepository, type TripElement } from '../repositories/tripElementRepository';
```

2. Below the `lodgingValidation` import, add:

```ts
import { validateCarRental, driverIds } from '../utils/carRentalValidation';
```

3. Replace everything from `const BOOKING_KIND_ERROR = 'A booking covers flights only, or exactly one stay';` through the end of `bookingKind` with:

```ts
const BOOKING_KIND_ERROR = 'A booking covers flights only, exactly one stay or exactly one car rental';

const ELEMENT_NOUN: Record<SingleBookingType, string> = { hotel: 'stay', car_rental: 'car rental' };

const SINGLE_BOOKING_TRAVELERS_ERROR: Record<SingleBookingType, string> = {
  hotel: 'Stay travelers are set on rooms',
  car_rental: 'Car drivers are set on the car rental',
};

async function bookingKind(elementIds: string[]): Promise<'flight' | SingleBookingType | 'invalid'> {
  const types: string[] = [];
  for (const id of new Set(elementIds)) {
    const el = await tripElementRepository.getElementById(id);
    if (!el) return 'invalid';
    types.push(el.elementType);
  }
  if (types.length > 0 && types.every(t => t === 'flight')) return 'flight';
  const only = types[0];
  if (types.length === 1 && isSingleBookingType(only)) return only;
  return 'invalid';
}

// Validates a stay's or car rental's own fields. On a partial update, `element` supplies the stored dates.
function singleElementError(
  type: SingleBookingType, data: any, opts: { partial: boolean; element?: TripElement },
): string | null {
  if (type === 'hotel') {
    const h = (opts.element as any)?.hotelDetails;
    return validateStay(data, {
      partial: opts.partial,
      existing: opts.partial ? { checkInDate: h?.checkInDate ?? null, checkOutDate: h?.checkOutDate ?? null } : undefined,
    });
  }
  const c = opts.element?.carRentalDetails;
  return validateCarRental(data, {
    partial: opts.partial,
    existing: c ? { pickupDate: c.pickupDate, pickupTime: c.pickupTime, returnDate: c.returnDate, returnTime: c.returnTime } : undefined,
  });
}
```

4. Replace

```ts
const STAY_HAS_BOOKING = 'This stay already has a booking';

// Stays own exactly one booking; returns an error if `elementId` is a stay already booked by another booking.
async function stayBookingError(elementId: string, bookingId: string | null): Promise<string | null> {
  const existing = await bookingRepository.getBookingIdForElement(elementId);
  return existing && existing !== bookingId ? STAY_HAS_BOOKING : null;
}
```

with

```ts
// Stays and car rentals own exactly one active booking; returns an error if `elementId` already has another one.
async function singleBookingError(elementId: string, bookingId: string | null, type: SingleBookingType): Promise<string | null> {
  const existing = await bookingRepository.getBookingIdForElement(elementId);
  return existing && existing !== bookingId ? `This ${ELEMENT_NOUN[type]} already has a booking` : null;
}
```

- [ ] **Step 5: Generalize element create, update and duplicate**

1. In `POST /:tripId/elements`, replace these four lines:

```ts
    if (elementType === 'hotel') {
      const stayError = validateStay({ name, ...(typeSpecificData ?? {}) }, { partial: false });
      if (stayError) return res.status(400).json({ error: stayError });
      if (!(await checkStayDestination(req.trip!.id, typeSpecificData?.destinationId))) {
        return res.status(404).json({ error: 'Destination not found' });
      }
```

with:

```ts
    if (isSingleBookingType(elementType)) {
      const elementError = singleElementError(elementType, { name, ...(typeSpecificData ?? {}) }, { partial: false });
      if (elementError) return res.status(400).json({ error: elementError });
      if (!(await checkStayDestination(req.trip!.id, typeSpecificData?.destinationId))) {
        return res.status(404).json({ error: 'Destination not found' });
      }
      const driverError = await foreignTravelerError(req.trip!.id, driverIds(typeSpecificData?.drivers));
      if (driverError) return res.status(404).json({ error: driverError });
```

In the same block, replace

```ts
      const stay = await singleBookingService.create(req.trip!.id, 'hotel', {
        name, notes, typeSpecificData, booking: { ...pickBookingInput(req.body.booking ?? {}), status }, firstTransaction: first.value,
      });
      return res.status(201).json(stay);
```

with

```ts
      const created = await singleBookingService.create(req.trip!.id, elementType, {
        name, notes, typeSpecificData, booking: { ...pickBookingInput(req.body.booking ?? {}), status }, firstTransaction: first.value,
      });
      return res.status(201).json(created);
```

2. In `PUT /:tripId/elements/:elementId`, replace from `if (element.elementType === 'hotel') {` through the closing `}` of `if (name !== undefined || typeSpecificData !== undefined) { … }` with:

```ts
    if (isSingleBookingType(element.elementType)) {
      const { name, typeSpecificData, booking } = req.body ?? {};
      if (name !== undefined || typeSpecificData !== undefined) {
        const elementError = singleElementError(
          element.elementType,
          { ...(name !== undefined ? { name } : {}), ...(typeSpecificData ?? {}) },
          { partial: true, element },
        );
        if (elementError) return res.status(400).json({ error: elementError });
        if (typeSpecificData && !(await checkStayDestination(req.trip!.id, typeSpecificData.destinationId))) {
          return res.status(404).json({ error: 'Destination not found' });
        }
        const driverError = await foreignTravelerError(req.trip!.id, driverIds(typeSpecificData?.drivers));
        if (driverError) return res.status(404).json({ error: driverError });
      }
```

The `if (booking !== undefined) { … }` block and the `singleBookingService.update(…)` call that follow stay as they are.

3. In `POST /:tripId/elements/:elementId/duplicate`, replace

```ts
    if (element.elementType !== 'hotel') return res.status(400).json({ error: 'Only stays can be duplicated' });
    res.status(201).json(await singleBookingService.duplicate(req.trip!.id, element.id));
  } catch (error) {
    sendRoomError(res, error, 'Failed to duplicate stay');
```

with

```ts
    if (!isSingleBookingType(element.elementType)) return res.status(400).json({ error: 'Only stays and car rentals can be duplicated' });
    res.status(201).json(await singleBookingService.duplicate(req.trip!.id, element.id));
  } catch (error) {
    sendRoomError(res, error, 'Failed to duplicate element');
```

- [ ] **Step 6: Generalize the booking routes**

1. In `POST /:tripId/bookings`, replace

```ts
    if (kind === 'hotel') {
      if (travelerIds?.length) return res.status(400).json({ error: 'Stay travelers are set on rooms' });
      const stayError = await stayBookingError(elementIds[0], null);
      if (stayError) return res.status(400).json({ error: stayError });
    }
```

with

```ts
    if (isSingleBookingType(kind)) {
      if (travelerIds?.length) return res.status(400).json({ error: SINGLE_BOOKING_TRAVELERS_ERROR[kind] });
      const singleError = await singleBookingError(elementIds[0], null, kind);
      if (singleError) return res.status(400).json({ error: singleError });
    }
```

2. In `PATCH /:tripId/bookings/:id`, replace

```ts
    if (kind === 'hotel') {
      if (travelerIds?.length) return res.status(400).json({ error: 'Stay travelers are set on rooms' });
      if (elementIds !== undefined) {
        const stayError = await stayBookingError(elementIds[0], booking.id);
        if (stayError) return res.status(400).json({ error: stayError });
      }
    }
```

with

```ts
    if (isSingleBookingType(kind)) {
      if (travelerIds?.length) return res.status(400).json({ error: SINGLE_BOOKING_TRAVELERS_ERROR[kind] });
      if (elementIds !== undefined) {
        const singleError = await singleBookingError(elementIds[0], booking.id, kind);
        if (singleError) return res.status(400).json({ error: singleError });
      }
    }
```

3. In `POST /:tripId/bookings/:id/elements`, replace

```ts
    if (element.elementType === 'hotel') {
      const stayError = await stayBookingError(elementId, booking.id);
      if (stayError) return res.status(400).json({ error: stayError });
    }
```

with

```ts
    if (isSingleBookingType(element.elementType)) {
      const singleError = await singleBookingError(elementId, booking.id, element.elementType);
      if (singleError) return res.status(400).json({ error: singleError });
    }
```

4. In `lifecycleBookingError`, replace

```ts
  if (body.elementIds !== undefined) return { error: 'A rebooked booking keeps the same flights or stay' };
```

with

```ts
  if (body.elementIds !== undefined) return { error: 'A rebooked booking keeps the same flights, stay or car rental' };
```

and replace

```ts
    if (kind === 'hotel') return { error: 'Stay travelers are set on rooms' };
```

with

```ts
    if (isSingleBookingType(kind)) return { error: SINGLE_BOOKING_TRAVELERS_ERROR[kind] };
```

5. Check that no stay-only checks are left:

Run: `grep -n "'hotel'\|stayBookingError\|STAY_HAS_BOOKING\|validateStay(" server/routes/tripRoutes.ts`
Expected:
- the `'hotel'` key inside `ELEMENT_NOUN` / `SINGLE_BOOKING_TRAVELERS_ERROR`;
- `if (type === 'hotel')` in `singleElementError`;
- the `validateStay(` call inside `singleElementError`;
- the rooms route (`Rooms are only for stays`).

Nothing else.

- [ ] **Step 7: Undo cancel checks cars too**

In `server/services/bookingLifecycleService.ts`, add this import:

```ts
import { isSingleBookingType } from './singleBookingElementService';
```

Then in `uncancel`, replace

```ts
        if (element?.elementType === 'hotel' && (await this.bookings.getBookingIdForElement(elementId))) {
          throw new BookingStateError('This stay already has a booking', 409);
        }
```

with

```ts
        if (element && isSingleBookingType(element.elementType) && (await this.bookings.getBookingIdForElement(elementId))) {
          const noun = element.elementType === 'hotel' ? 'stay' : 'car rental';
          throw new BookingStateError(`This ${noun} already has a booking`, 409);
        }
```

- [ ] **Step 8: Update the duplicate error assertion**

In `server/__tests__/plannedElements.routes.test.ts`, replace `expect(res.body.error).toBe('Only stays can be duplicated');` with:

```ts
      expect(res.body.error).toBe('Only stays and car rentals can be duplicated');
```

Also rename that test from `'400 for non-stays'` to `'400 for flights'`.

- [ ] **Step 9: Run the tests**

Run: `npx vitest --run server/__tests__/carRentals.routes.test.ts server/__tests__/plannedElements.routes.test.ts server/__tests__/lodging.routes.test.ts server/__tests__/bookingLifecycle.routes.test.ts server/__tests__/bookingIntegrity.routes.test.ts server/__tests__/bookingStatus.routes.test.ts server/services/bookingLifecycleService.test.ts`
Expected: PASS.

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: no output.

- [ ] **Step 10: Commit**

```bash
git add server/routes/tripRoutes.ts server/services/bookingLifecycleService.ts server/__tests__/helpers/tripApp.ts server/__tests__/plannedElements.routes.test.ts server/__tests__/carRentals.routes.test.ts
git commit -m "feat: car rental element and booking routes

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 6: Server API docs

**Files:**
- Modify: `docs/ServerAPIUsage.md` (Trips section)

- [ ] **Step 1: Document car rentals**

1. In the `POST /trips/:tripId/elements, PUT /trips/:tripId/elements/:elementId` entry, add this bullet right after its `- Purpose: …` bullet (before `- Client helper:`):

```markdown
  - Car rentals (`elementType: 'car_rental'`) work like stays: one booking per car, created/updated in the same transaction (same `booking` and, on create, `firstTransaction`); `name` is the rental company. `typeSpecificData` carries `carClass` (`economy`, `compact`, `midsize`, `standard`, `fullsize`, `premium`, `luxury`, `suv_compact`, `suv_midsize`, `suv_standard`, `suv_fullsize`, `minivan`, `pickup`, `convertible`, `mystery` = agent's choice, `other`), `exampleModel`, `pickupDate` / `returnDate` (required on create, `YYYY-MM-DD`), `pickupTime` / `returnTime` (`HH:mm`), `pickupLocationType` / `returnLocationType` (`on_airport`, `shuttle`, `non_airport`), `pickupAirportCode` / `returnAirportCode` (3–4 letters, stored uppercase), `pickupAddress`, `pickupPhone`, `returnSameAsPickup` (boolean, default true; while true the return location fields are cleared), `returnAddress`, `returnPhone`, `actualMakeModel`, `actualColor`, `actualPlate`, `destinationId` (must belong to the trip, else 404) and `drivers` (`[{ participantId, isPrimary }]`, optional, at most one primary, trip travelers only (404 "Traveler not found"); when sent it replaces the list). The return must be after the pickup (400 "Return must be after pickup"); updates are checked against the stored dates. Elements return the car as `carRentalDetails` (plus `destinationName`) and `bookingId`. Deleting a traveler removes them from the drivers; deleting a destination clears `destinationId`.
```

2. In the `POST /trips/:tripId/bookings, PATCH /trips/:tripId/bookings/:id` entry, replace

```markdown
  - Purpose: Bookings for flights or a hotel stay. A booking links either flights or exactly one hotel (400 otherwise). A stay has at most one active booking (400 "This stay already has a booking") and stay bookings carry no travelers (travelers belong to rooms).
```

with

```markdown
  - Purpose: Bookings for flights, a hotel stay or a car rental. A booking links either flights, exactly one hotel or exactly one car rental (400 otherwise). A stay or car rental has at most one active booking (400 "This stay already has a booking" / "This car rental already has a booking"). Stay and car bookings carry no travelers: stay travelers belong to rooms (400 "Stay travelers are set on rooms") and car drivers to the car (400 "Car drivers are set on the car rental").
```

3. In the uncancel entry, replace `when the stay has another booking` with `when the stay or car rental has another booking`.

4. In the rebook entry, replace `(same flights/stay, `replacesBookingId`)` with `(same flights/stay/car rental, `replacesBookingId`)`.

5. In the duplicate entry, replace

```markdown
  - Purpose: Stays only (400 otherwise). Copies the name, notes, hotel details, rooms (including each room's `travelerIds`) and price fields into a new stay with a planned booking.
```

with

```markdown
  - Purpose: Stays and car rentals only (400 otherwise). Copies the name, notes, hotel details and rooms (including each room's `travelerIds`) or the car details and drivers (not the actual car: `actualMakeModel`, `actualColor`, `actualPlate`), plus the price fields, into a new element with a planned booking.
```

6. In the First payment entry, replace `Accepted on stay create (`POST /trips/:tripId/elements`)` with `Accepted on stay and car rental create (`POST /trips/:tripId/elements`)`.

Run: `grep -n "car rental" docs/ServerAPIUsage.md | wc -l`
Expected: at least `6`.

- [ ] **Step 2: Commit**

```bash
git add docs/ServerAPIUsage.md
git commit -m "docs: car rental API

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 7: Client types, booking labels and "at pickup" wording

**Files:**
- Modify: `client/src/types/trip.ts`
- Create: `client/src/utils/bookingLabels.ts`
- Create: `client/src/__tests__/bookingLabels.test.ts`
- Modify: `client/src/utils/lodging.ts` (`nightlyPrice` → `unitPrice`; `paymentSummary(…, later)`)
- Modify: `client/src/utils/lodgingRows.ts` (rename only)
- Modify: `client/src/utils/priceEntry.ts` (`duesLine(…, { later })`)
- Modify: `client/src/components/PriceEntry.tsx` (`labels` prop)
- Modify tests: `client/src/__tests__/lodging.test.ts`, `priceEntry.test.ts`, `PriceEntry.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Car types**

In `client/src/types/trip.ts`:

1. In `interface TripElement`, change `carRentalDetails?: CarRentalDetails;` to:

```ts
  carRentalDetails?: CarRentalDetails | null;
```

2. Replace the whole `export interface CarRentalDetails { elementId: string; rentalCompany?: … }` block with:

```ts
export type CarClass =
  | 'economy' | 'compact' | 'midsize' | 'standard' | 'fullsize' | 'premium' | 'luxury'
  | 'suv_compact' | 'suv_midsize' | 'suv_standard' | 'suv_fullsize' | 'minivan' | 'pickup' | 'convertible' | 'mystery' | 'other';

export type CarLocationType = 'on_airport' | 'shuttle' | 'non_airport';

export interface CarDriver {
  participantId: string;
  isPrimary: boolean;
}

export interface CarRentalDetails {
  carClass: CarClass | null;
  exampleModel: string | null;
  pickupDate: string | null;
  pickupTime: string | null;
  pickupLocationType: CarLocationType | null;
  pickupAirportCode: string | null;
  pickupAddress: string | null;
  pickupPhone: string | null;
  returnSameAsPickup: boolean;
  returnDate: string | null;
  returnTime: string | null;
  returnLocationType: CarLocationType | null;
  returnAirportCode: string | null;
  returnAddress: string | null;
  returnPhone: string | null;
  actualMakeModel: string | null;
  actualColor: string | null;
  actualPlate: string | null;
  destinationId: string | null;
  destinationName?: string | null;
  drivers: CarDriver[];
}
```

- [ ] **Step 2: Write the failing tests**

Create `client/src/__tests__/bookingLabels.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { CAR_BOOKING_SITES, CAR_LABELS, STAY_LABELS, capitalize } from '../utils/bookingLabels';
import { BOOKING_SITES } from '../utils/lodging';

describe('booking labels', () => {
  it('keeps the stay wording', () => {
    expect(STAY_LABELS).toMatchObject({
      confirmation: 'Hotel confirmation #', confirmationShort: 'Hotel', rateUnit: 'Nightly', rateSuffix: '/nt', later: 'check-in',
    });
    expect(STAY_LABELS.sites).toBe(BOOKING_SITES);
  });

  it('has the car wording', () => {
    expect(CAR_LABELS).toMatchObject({
      confirmation: 'Rental confirmation #', confirmationShort: 'Rental', rateUnit: 'Daily', rateSuffix: '/day', later: 'pickup',
      rateHelp: 'Daily is optional; shown as total ÷ days when blank.',
    });
    expect(CAR_LABELS.sites).toBe(CAR_BOOKING_SITES);
    expect(CAR_BOOKING_SITES).toEqual(['Expedia', 'Direct', 'Costco Travel', 'Priceline', 'Kayak', 'AutoSlash', 'Chase Travel', 'Amex Travel', 'Capital One Travel']);
  });

  it('capitalizes', () => {
    expect(capitalize('check-in')).toBe('Check-in');
    expect(capitalize('pickup')).toBe('Pickup');
    expect(capitalize('')).toBe('');
  });
});
```

Append to the end of `client/src/__tests__/lodging.test.ts`:

```ts
describe('paymentSummary for a car', () => {
  it('says the rest is due at pickup', () => {
    const s = paymentSummary(booking({ dueAtBookingCash: 100, dueLaterCash: 280, actualTotalCash: 100 }), 'pickup')!;
    expect(s.label).toBe('Remaining $280.00 at pickup');
  });
});
```

Append to the end of `client/src/__tests__/priceEntry.test.ts`:

```ts
describe('duesLine for a car', () => {
  it('says At pickup', () => {
    expect(duesLine({ dueAtBookingCash: 100, dueLaterCash: 280, dueLaterNotes: 'Taxes' }, { withTotal: true, later: 'pickup' }))
      .toBe('Total $380.00 · At booking $100.00 · At pickup $280.00 (Taxes)');
  });
});
```

In `client/src/__tests__/PriceEntry.test.tsx`:
- add `import { CAR_LABELS } from '../utils/bookingLabels';` to the imports;
- add this test inside the `describe('PriceEntry', …)` block, after the last `it`:

```tsx
  it('uses the car wording', () => {
    function CarHarness() {
      const [value, setValue] = useState(emptyPriceEntry);
      return <PriceEntry value={value} onChange={setValue} labels={CAR_LABELS} />;
    }
    renderWithMantine(<CarHarness />);
    type('Due at pickup (cash)', '280');
    type('Pickup note', 'Taxes at the counter');
    expect(screen.getByText('Total $280.00 · At pickup $280.00 (Taxes at the counter)')).toBeTruthy();
    expect(screen.queryByLabelText('Due at check-in (cash)')).toBeNull();
  });
```

Add to `vitest.config.ts` (above `'src/**/*.test.{ts,tsx}',`):

```ts
      'client/src/__tests__/bookingLabels.test.ts', // Stay vs car booking wording
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest --run client/src/__tests__/bookingLabels.test.ts client/src/__tests__/lodging.test.ts client/src/__tests__/priceEntry.test.ts client/src/__tests__/PriceEntry.test.tsx`
Expected: FAIL. `bookingLabels` is missing, and the car wording tests fail.

- [ ] **Step 4: Create `client/src/utils/bookingLabels.ts`**

```ts
import { BOOKING_SITES } from './lodging';

// Wording that differs between a stay's booking and a car rental's booking.
export interface BookingLabels {
  /** Booking section field: "Hotel confirmation #". */
  confirmation: string;
  /** Prefix on the details booking line: "Hotel H-1". */
  confirmationShort: string;
  /** Quote rate fields: "Nightly (cash)". */
  rateUnit: string;
  /** Rate suffix: "$95/nt". */
  rateSuffix: string;
  rateHelp: string;
  rateNotesPlaceholder: string;
  /** When the rest is paid: "Due at check-in", "Remaining $X at check-in". */
  later: string;
  laterNotePlaceholder: string;
  sites: string[];
}

export const CAR_BOOKING_SITES = [
  'Expedia', 'Direct', 'Costco Travel', 'Priceline', 'Kayak', 'AutoSlash', 'Chase Travel', 'Amex Travel', 'Capital One Travel',
];

export const STAY_LABELS: BookingLabels = {
  confirmation: 'Hotel confirmation #',
  confirmationShort: 'Hotel',
  rateUnit: 'Nightly',
  rateSuffix: '/nt',
  rateHelp: 'Nightly is optional; shown as total ÷ nights when blank.',
  rateNotesPlaceholder: 'e.g. Breakfast buffet +$18/nt · Fully refundable · Pay now',
  later: 'check-in',
  laterNotePlaceholder: 'e.g. Resort fee $10/nt or PHP 52,275.00',
  sites: BOOKING_SITES,
};

export const CAR_LABELS: BookingLabels = {
  confirmation: 'Rental confirmation #',
  confirmationShort: 'Rental',
  rateUnit: 'Daily',
  rateSuffix: '/day',
  rateHelp: 'Daily is optional; shown as total ÷ days when blank.',
  rateNotesPlaceholder: 'e.g. Unlimited miles · Pay at counter · Free cancellation',
  later: 'pickup',
  laterNotePlaceholder: 'e.g. Taxes and fees at the counter',
  sites: CAR_BOOKING_SITES,
};

export function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}
```

`lodging.ts` must **not** import `bookingLabels.ts`; that would create an import cycle.

- [ ] **Step 5: Rename `nightlyPrice` to `unitPrice` and add the `later` wording**

```bash
sed -i 's/\bnightlyPrice\b/unitPrice/g' client/src/utils/lodging.ts client/src/utils/lodgingRows.ts client/src/__tests__/lodging.test.ts
```

In `client/src/utils/lodging.ts`:

1. Change the `unitPrice` signature line to name the units generically, and add a comment above it:

```ts
// The quote's per-night (stays) or per-day (cars) rate: the advertised rate, else total ÷ units.
export function unitPrice(booking: Booking | null | undefined, units: number | null | undefined): number | null {
  if (!booking) return null;
  if (booking.advertisedRateCash != null) return booking.advertisedRateCash;
  if (booking.advertisedPriceCash != null && units && units > 0) return round2(booking.advertisedPriceCash / units);
  return null;
}
```

2. Change `paymentSummary`:
   - the comment line to `// Remaining = (due at booking + due at check-in/pickup) − paid transactions, never below zero.`
   - the signature to `export function paymentSummary(booking: Booking | null | undefined, later = 'check-in'): PaymentSummary | null {`
   - the label line to `` label = `Remaining ${formatMoney(remainingCash)} at ${later}`; ``

In `client/src/utils/priceEntry.ts`, replace `duesLine` with:

```ts
// "Total … · At booking … · At check-in … (note)"; empty when no due field is set. `later` is "check-in" or "pickup".
export function duesLine(
  d: DueLineFields, { withTotal = false, later = 'check-in' }: { withTotal?: boolean; later?: string } = {},
): string {
  const totals = dueTotals(d);
  if (!totals) return '';
  const atBooking = formatPrice(d.dueAtBookingCash, d.dueAtBookingPoints);
  return [
    withTotal ? `Total ${formatPrice(totals.cash, totals.points) || formatMoney(0)}` : '',
    atBooking ? `At booking ${atBooking}` : '',
    d.dueLaterCash ? `At ${later} ${formatMoney(d.dueLaterCash)}${d.dueLaterNotes ? ` (${d.dueLaterNotes})` : ''}` : '',
  ].filter(Boolean).join(' · ');
}
```

- [ ] **Step 6: Give `PriceEntry` labels**

Replace the whole content of `client/src/components/PriceEntry.tsx` with:

```tsx
import { useId } from 'react';
import { Group, Stack, Text, TextInput } from '@mantine/core';
import { PriceEntryValue, duesLine, toDues, validatePriceEntry } from '../utils/priceEntry';
import { BookingLabels, STAY_LABELS, capitalize } from '../utils/bookingLabels';

interface PriceEntryProps {
  value: PriceEntryValue;
  onChange: (value: PriceEntryValue) => void;
  /** Stay wording by default; cars pass CAR_LABELS ("Due at pickup"). */
  labels?: BookingLabels;
}

// "What you'll pay", as the site, hotel or rental company states it: due at booking and due at check-in/pickup.
// The total is their sum.
export function PriceEntry({ value, onChange, labels = STAY_LABELS }: PriceEntryProps) {
  const uid = useId();
  const set = <K extends keyof PriceEntryValue>(key: K, next: PriceEntryValue[K]) => onChange({ ...value, [key]: next });
  const problem = validatePriceEntry(value);
  const preview = problem ? '' : duesLine(toDues(value), { withTotal: true, later: labels.later });

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>What you'll pay</Text>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-booking-cash`} label="Due at booking (cash)" type="number" step="0.01"
          value={value.atBookingCash} onChange={e => set('atBookingCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-booking-points`} label="Due at booking (points)" type="number" step="1"
          value={value.atBookingPoints} onChange={e => set('atBookingPoints', e.currentTarget.value)} />
      </Group>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-checkin-cash`} label={`Due at ${labels.later} (cash)`} type="number" step="0.01"
          value={value.atCheckInCash} onChange={e => set('atCheckInCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-checkin-notes`} label={`${capitalize(labels.later)} note`} placeholder={labels.laterNotePlaceholder}
          value={value.checkInNotes} onChange={e => set('checkInNotes', e.currentTarget.value)} />
      </Group>
      {problem
        ? <Text size="xs" c="red">{problem}</Text>
        : preview && <Text size="xs" c="dimmed">{preview}</Text>}
    </Stack>
  );
}
```

- [ ] **Step 7: Run the tests and the type-check**

Run: `npx vitest --run client/src/__tests__/bookingLabels.test.ts client/src/__tests__/lodging.test.ts client/src/__tests__/priceEntry.test.ts client/src/__tests__/PriceEntry.test.tsx client/src/__tests__/lodgingRows.test.ts client/src/__tests__/StayBookingFields.test.tsx`
Expected: PASS.

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less.

- [ ] **Step 8: Commit**

```bash
git add client/src/types/trip.ts client/src/utils/bookingLabels.ts client/src/utils/lodging.ts client/src/utils/lodgingRows.ts client/src/utils/priceEntry.ts client/src/components/PriceEntry.tsx client/src/__tests__/bookingLabels.test.ts client/src/__tests__/lodging.test.ts client/src/__tests__/priceEntry.test.ts client/src/__tests__/PriceEntry.test.tsx vitest.config.ts
git commit -m "feat: car rental types and booking wording labels

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 8: Shared booking draft

**Files:**
- Create: `client/src/utils/bookingDraft.ts`
- Create: `client/src/__tests__/bookingDraft.test.ts`
- Modify: `client/src/utils/stayDraft.ts` (full rewrite below; behaviour unchanged)
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/bookingDraft.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { bookingDraftFrom, bookingPayload, emptyBookingDraft, validateBookingDraft } from '../utils/bookingDraft';
import { Booking } from '../types/trip';

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't1', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
  loyaltyProgram: null, notes: null, createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, ...over,
});

describe('bookingDraft', () => {
  it('round-trips a booking', () => {
    const draft = bookingDraftFrom(booking({
      bookingSite: 'Expedia', siteItineraryNumber: '72', confirmationNumber: 'R-1', loyaltyProgram: 'Gold',
      advertisedPriceCash: 380, advertisedRateCash: 95, rateNotes: 'Unlimited miles',
      dueAtBookingCash: 0, dueLaterCash: 380, dueLaterNotes: 'Taxes',
      refundability: 'free', cancelBy: '2027-02-27T10:00', cancellationPolicy: 'Free until pickup',
      coupons: [{ id: 'c1', code: 'AAA', savingsCash: 20, savingsPoints: null, notes: null }],
    }));
    expect(draft).toMatchObject({ bookingSite: 'Expedia', rateCash: '95', priceCash: '380', cancelDate: '2027-02-27', cancelTime: '10:00' });
    expect(bookingPayload(draft)).toEqual({
      bookingSite: 'Expedia', siteItineraryNumber: '72', confirmationNumber: 'R-1', loyaltyProgram: 'Gold',
      advertisedRateCash: 95, advertisedRatePoints: null, advertisedPriceCash: 380, advertisedPricePoints: null, rateNotes: 'Unlimited miles',
      dueAtBookingCash: 0, dueAtBookingPoints: null, dueLaterCash: 380, dueLaterNotes: 'Taxes',
      refundability: 'free', cancelBy: '2027-02-27T10:00', cancellationPolicy: 'Free until pickup',
      coupons: [{ code: 'AAA', savingsCash: 20, savingsPoints: null, notes: null }],
    });
  });

  it('starts empty without a booking', () => {
    expect(bookingDraftFrom(null)).toEqual(emptyBookingDraft());
  });

  it('validates amounts, dues, the cancel time and coupons', () => {
    const d = emptyBookingDraft();
    expect(validateBookingDraft(d)).toBeNull();
    expect(validateBookingDraft({ ...d, priceCash: '-1' })).toBe('Amounts must be 0 or more');
    expect(validateBookingDraft({ ...d, ratePoints: '1.5' })).toBe('Points must be a whole number, 0 or more');
    const badDue = { ...d, price: { ...d.price, atBookingCash: '-5' } };
    expect(validateBookingDraft(badDue)).toBe('Amounts must be 0 or more');
    expect(validateBookingDraft(badDue, 'planned')).toBeNull();
    expect(validateBookingDraft({ ...d, cancelTime: '10:00' })).toBe('Add a cancel-by date for the time');
    expect(validateBookingDraft({ ...d, coupons: [{ code: ' ', savingsCash: '', savingsPoints: '', notes: '' }] })).toBe('Coupon code is required');
  });

  it('drops the booking, cancellation and dues fields when planned', () => {
    const draft = bookingDraftFrom(booking({ bookingSite: 'Expedia', confirmationNumber: 'R-1', advertisedPriceCash: 380, dueLaterCash: 380, refundability: 'free' }));
    const planned = bookingPayload(draft, 'planned');
    expect(planned).toMatchObject({ status: 'planned', bookingSite: null, confirmationNumber: null, refundability: null, advertisedPriceCash: 380 });
    expect(planned).not.toHaveProperty('dueLaterCash');
    expect(bookingPayload(draft)).not.toHaveProperty('status');
    expect(bookingPayload(draft, 'booked')).toMatchObject({ status: 'booked', dueLaterCash: 380 });
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/bookingDraft.test.ts', // Booking half of the stay and car forms
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/bookingDraft.test.ts`
Expected: FAIL (cannot find `../utils/bookingDraft`).

- [ ] **Step 3: Create `client/src/utils/bookingDraft.ts`**

```ts
import { Booking, Refundability, StayBookingPayload } from '../types/trip';
import { PriceEntryValue, emptyPriceEntry, fromDues, toDues, validatePriceEntry } from './priceEntry';

export interface CouponDraft { code: string; savingsCash: string; savingsPoints: string; notes: string }

// The booking half of a stay or car rental form: where it was booked, the quote, what you'll pay and cancellation.
export interface BookingDraft {
  bookingSite: string;
  siteItineraryNumber: string;
  confirmationNumber: string;
  loyaltyProgram: string;
  rateCash: string;
  ratePoints: string;
  priceCash: string;
  pricePoints: string;
  rateNotes: string;
  price: PriceEntryValue;
  refundability: Refundability | null;
  cancelDate: string;
  cancelTime: string;
  cancellationPolicy: string;
  coupons: CouponDraft[];
}

export function emptyBookingDraft(): BookingDraft {
  return {
    bookingSite: '', siteItineraryNumber: '', confirmationNumber: '', loyaltyProgram: '',
    rateCash: '', ratePoints: '', priceCash: '', pricePoints: '', rateNotes: '',
    price: emptyPriceEntry(),
    refundability: null, cancelDate: '', cancelTime: '', cancellationPolicy: '', coupons: [],
  };
}

const str = (v: number | string | null | undefined) => (v == null ? '' : String(v));

export function bookingDraftFrom(booking: Booking | null | undefined): BookingDraft {
  const b = booking ?? null;
  const cancelBy = b?.cancelBy ?? '';
  return {
    bookingSite: b?.bookingSite ?? '', siteItineraryNumber: b?.siteItineraryNumber ?? '',
    confirmationNumber: b?.confirmationNumber ?? '', loyaltyProgram: b?.loyaltyProgram ?? '',
    rateCash: str(b?.advertisedRateCash), ratePoints: str(b?.advertisedRatePoints),
    priceCash: str(b?.advertisedPriceCash), pricePoints: str(b?.advertisedPricePoints),
    rateNotes: b?.rateNotes ?? '',
    price: b ? fromDues(b) : emptyPriceEntry(),
    refundability: b?.refundability ?? null,
    cancelDate: cancelBy.slice(0, 10), cancelTime: cancelBy.length > 10 ? cancelBy.slice(11, 16) : '',
    cancellationPolicy: b?.cancellationPolicy ?? '',
    coupons: (b?.coupons ?? []).map(c => ({ code: c.code, savingsCash: str(c.savingsCash), savingsPoints: str(c.savingsPoints), notes: c.notes ?? '' })),
  };
}

function num(v: string): number | null | 'invalid' {
  if (!v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 'invalid';
}

const badPoints = (v: string) => {
  const n = num(v);
  return n === 'invalid' || (typeof n === 'number' && !Number.isInteger(n));
};

// A planned element hides "What you'll pay" and the cancellation fields, so they aren't validated.
export function validateBookingDraft(draft: BookingDraft, status?: 'planned' | 'booked'): string | null {
  for (const v of [draft.rateCash, draft.priceCash]) {
    if (num(v) === 'invalid') return 'Amounts must be 0 or more';
  }
  for (const v of [draft.ratePoints, draft.pricePoints]) {
    if (badPoints(v)) return 'Points must be a whole number, 0 or more';
  }
  if (status !== 'planned') {
    const priceProblem = validatePriceEntry(draft.price);
    if (priceProblem) return priceProblem;
  }
  if (status !== 'planned' && draft.cancelTime && !draft.cancelDate) return 'Add a cancel-by date for the time';
  for (const c of draft.coupons) {
    if (!c.code.trim()) return 'Coupon code is required';
    if (num(c.savingsCash) === 'invalid') return 'Coupon savings must be a number';
    if (badPoints(c.savingsPoints)) return 'Coupon points must be a whole number';
  }
  return null;
}

/** Trimmed text, or null when blank. */
export const textOrNull = (v: string) => (v.trim() ? v.trim() : null);
const numOrNull = (v: string) => { const n = num(v); return typeof n === 'number' ? n : null; };

// `status` is only sent when given; a planned element drops the fields its form hides.
export function bookingPayload(draft: BookingDraft, status?: 'planned' | 'booked'): StayBookingPayload {
  const booking: StayBookingPayload = {
    bookingSite: textOrNull(draft.bookingSite),
    siteItineraryNumber: textOrNull(draft.siteItineraryNumber),
    confirmationNumber: textOrNull(draft.confirmationNumber),
    loyaltyProgram: textOrNull(draft.loyaltyProgram),
    advertisedRateCash: numOrNull(draft.rateCash),
    advertisedRatePoints: numOrNull(draft.ratePoints),
    advertisedPriceCash: numOrNull(draft.priceCash),
    advertisedPricePoints: numOrNull(draft.pricePoints),
    rateNotes: textOrNull(draft.rateNotes),
    ...toDues(draft.price),
    refundability: draft.refundability,
    cancelBy: draft.cancelDate ? (draft.cancelTime ? `${draft.cancelDate}T${draft.cancelTime}` : draft.cancelDate) : null,
    cancellationPolicy: textOrNull(draft.cancellationPolicy),
    coupons: draft.coupons.map(c => ({
      code: c.code.trim(), savingsCash: numOrNull(c.savingsCash), savingsPoints: numOrNull(c.savingsPoints), notes: textOrNull(c.notes),
    })),
  };
  if (status === 'planned') {
    Object.assign(booking, {
      bookingSite: null, siteItineraryNumber: null, confirmationNumber: null, loyaltyProgram: null,
      refundability: null, cancelBy: null, cancellationPolicy: null,
    });
    // "What you'll pay" is not shown for a planned element; leave any stored dues untouched.
    delete booking.dueAtBookingCash;
    delete booking.dueAtBookingPoints;
    delete booking.dueLaterCash;
    delete booking.dueLaterNotes;
  }
  if (status) booking.status = status;
  return booking;
}
```

- [ ] **Step 4: Rebuild `stayDraft.ts` on top of it**

Replace the whole content of `client/src/utils/stayDraft.ts` with:

```ts
import { Booking, PropertyAmenity, TripElement } from '../types/trip';
import {
  BookingDraft, bookingDraftFrom, bookingPayload, emptyBookingDraft, textOrNull as blank, validateBookingDraft,
} from './bookingDraft';

export type { CouponDraft } from './bookingDraft';

export interface StayDraft extends BookingDraft {
  name: string;
  address: string;
  phone: string;
  website: string;
  checkInDate: string;
  checkInTime: string;
  checkOutDate: string;
  checkOutTime: string;
  destinationId: string | null;
  amenities: PropertyAmenity[];
  otherAmenities: string;
  notes: string;
}

export function emptyStayDraft(): StayDraft {
  return {
    name: '', address: '', phone: '', website: '', checkInDate: '', checkInTime: '', checkOutDate: '', checkOutTime: '',
    destinationId: null, amenities: [], otherAmenities: '', notes: '',
    ...emptyBookingDraft(),
  };
}

export function stayDraftFromElement(element: TripElement, booking: Booking | null | undefined): StayDraft {
  const h = element.hotelDetails;
  return {
    name: element.name ?? '', notes: element.notes ?? '',
    address: h?.address ?? '', phone: h?.phone ?? '', website: h?.website ?? '',
    checkInDate: h?.checkInDate ?? '', checkInTime: h?.checkInTime ?? '',
    checkOutDate: h?.checkOutDate ?? '', checkOutTime: h?.checkOutTime ?? '',
    destinationId: h?.destinationId ?? null,
    amenities: h?.amenities ?? [], otherAmenities: h?.otherAmenities ?? '',
    ...bookingDraftFrom(booking),
  };
}

export function isStayDraftDirty(initial: StayDraft, current: StayDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// A planned stay hides the cancellation fields and "What you'll pay", so they aren't validated.
export function validateStayDraft(draft: StayDraft, status?: 'planned' | 'booked'): string | null {
  if (!draft.name.trim()) return 'Hotel name is required';
  if (!draft.checkInDate) return 'Check-in date is required';
  if (!draft.checkOutDate) return 'Check-out date is required';
  if (!DATE_RE.test(draft.checkInDate) || !DATE_RE.test(draft.checkOutDate)) return 'Dates must be YYYY-MM-DD';
  if (draft.checkOutDate <= draft.checkInDate) return 'Check-out must be after check-in';
  return validateBookingDraft(draft, status);
}

// `status` is only sent when given; a planned stay drops the fields its form hides.
export function stayPayload(draft: StayDraft, status?: 'planned' | 'booked') {
  return {
    elementType: 'hotel' as const,
    name: draft.name.trim(),
    notes: blank(draft.notes),
    typeSpecificData: {
      address: blank(draft.address), phone: blank(draft.phone), website: blank(draft.website),
      checkInDate: draft.checkInDate, checkInTime: blank(draft.checkInTime),
      checkOutDate: draft.checkOutDate, checkOutTime: blank(draft.checkOutTime),
      destinationId: draft.destinationId || null,
      amenities: draft.amenities, otherAmenities: blank(draft.otherAmenities),
    },
    booking: bookingPayload(draft, status),
  };
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/bookingDraft.test.ts client/src/__tests__/lodgingDrafts.test.ts client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/MarkBookedModal.test.tsx client/src/__tests__/RebookModal.test.tsx`
Expected: PASS. The existing stay tests do not change.

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less.

- [ ] **Step 6: Commit**

```bash
git add client/src/utils/bookingDraft.ts client/src/utils/stayDraft.ts client/src/__tests__/bookingDraft.test.ts vitest.config.ts
git commit -m "refactor: extract the shared booking draft from the stay draft

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 9: Shared booking form sections

**Files:**
- Rename: `client/src/components/StayBookingFields.tsx` → `client/src/components/BookingFields.tsx`
- Modify: `client/src/components/LodgingStayForm.tsx`, `client/src/components/NewBookingFields.tsx`
- Modify: `client/src/__tests__/StayBookingFields.test.tsx` (import only)
- Create: `client/src/__tests__/BookingFields.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Rename and update the callers**

```bash
git mv client/src/components/StayBookingFields.tsx client/src/components/BookingFields.tsx
sed -i "s/StayBookingSection/BookingSection/g; s/StayPriceSection/PriceSection/g; s/StayCancellationSection/CancellationSection/g; s#'./StayBookingFields'#'./BookingFields'#" client/src/components/LodgingStayForm.tsx client/src/components/NewBookingFields.tsx
sed -i "s#import { StayPriceSection } from '../components/StayBookingFields';#import { PriceSection as StayPriceSection } from '../components/BookingFields';#" client/src/__tests__/StayBookingFields.test.tsx
grep -rn "StayBookingFields'\|StayBookingSection\|StayCancellationSection" client/src
```
Expected: the `grep` prints nothing.

- [ ] **Step 2: Write the failing test**

Create `client/src/__tests__/BookingFields.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { BookingSection, CancellationSection, PriceSection } from '../components/BookingFields';
import { BookingDraft, emptyBookingDraft } from '../utils/bookingDraft';
import { BookingLabels, CAR_LABELS } from '../utils/bookingLabels';

function Harness({ labels, planned }: { labels?: BookingLabels; planned?: boolean }) {
  const [draft, setDraft] = useState<BookingDraft>(emptyBookingDraft);
  return (
    <>
      <BookingSection draft={draft} onChange={setDraft} labels={labels} />
      <PriceSection draft={draft} onChange={setDraft} labels={labels} planned={planned} />
      <CancellationSection draft={draft} onChange={setDraft} />
    </>
  );
}

describe('BookingFields', () => {
  afterEach(() => cleanup());

  it('uses the stay wording by default', () => {
    renderWithMantine(<Harness />);
    expect(screen.getByLabelText('Hotel confirmation #')).toBeTruthy();
    expect(screen.getByLabelText('Nightly (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Due at check-in (cash)')).toBeTruthy();
  });

  it('uses the car wording with CAR_LABELS', () => {
    renderWithMantine(<Harness labels={CAR_LABELS} />);
    expect(screen.getByLabelText('Rental confirmation #')).toBeTruthy();
    expect(screen.queryByLabelText('Hotel confirmation #')).toBeNull();
    expect(screen.getByLabelText('Daily (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Daily (points)')).toBeTruthy();
    expect(screen.getByText('Daily is optional; shown as total ÷ days when blank.')).toBeTruthy();
    expect(screen.getByLabelText('Due at pickup (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Pickup note')).toBeTruthy();
    expect(screen.getByLabelText('Cancel by date')).toBeTruthy();
  });

  it('hides what you will pay when planned', () => {
    renderWithMantine(<Harness labels={CAR_LABELS} planned />);
    expect(screen.queryByText("What you'll pay")).toBeNull();
    expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/BookingFields.test.tsx', // Shared booking/price/cancellation sections, stay and car wording
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/BookingFields.test.tsx`
Expected: FAIL (`BookingSection` is not exported).

- [ ] **Step 4: Make the sections generic**

Replace the whole content of `client/src/components/BookingFields.tsx` with:

```tsx
import { ReactNode, useId } from 'react';
import { Autocomplete, Group, SegmentedControl, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { Refundability } from '../types/trip';
import { BookingDraft } from '../utils/bookingDraft';
import { REFUNDABILITY_OPTIONS } from '../utils/lodging';
import { BookingLabels, STAY_LABELS } from '../utils/bookingLabels';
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

// Shared by stays and car rentals: `draft` is the whole form draft, these sections only touch its booking fields.
interface SectionProps<D extends BookingDraft> {
  draft: D;
  onChange: (draft: D) => void;
  /** Stay wording by default. */
  labels?: BookingLabels;
}

function useSetter<D extends BookingDraft>({ draft, onChange }: SectionProps<D>) {
  return <K extends keyof BookingDraft>(key: K, value: BookingDraft[K]) => onChange({ ...draft, [key]: value });
}

export function BookingSection<D extends BookingDraft>(props: SectionProps<D>) {
  const { draft, labels = STAY_LABELS } = props;
  const uid = useId();
  const set = useSetter(props);
  return (
    <FormSection title="Booking">
      <Autocomplete id={`${uid}-site`} label="Booking site" data={labels.sites} value={draft.bookingSite} onChange={value => set('bookingSite', value)} />
      <TextInput id={`${uid}-itin`} label="Site itinerary #" value={draft.siteItineraryNumber} onChange={e => set('siteItineraryNumber', e.currentTarget.value)} />
      <TextInput id={`${uid}-conf`} label={labels.confirmation} value={draft.confirmationNumber} onChange={e => set('confirmationNumber', e.currentTarget.value)} />
      <TextInput id={`${uid}-loyalty`} label="Loyalty program" value={draft.loyaltyProgram} onChange={e => set('loyaltyProgram', e.currentTarget.value)} />
    </FormSection>
  );
}

// The quote as the booking site shows it, then what is actually paid. A planned element shows only the quote.
export function PriceSection<D extends BookingDraft>(props: SectionProps<D> & { planned?: boolean }) {
  const { draft, planned = false, labels = STAY_LABELS } = props;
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
        <TextInput id={`${uid}-rate-cash`} label={`${labels.rateUnit} (cash)`} type="number" step="0.01" value={draft.rateCash} onChange={e => set('rateCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-rate-points`} label={`${labels.rateUnit} (points)`} type="number" step="1" value={draft.ratePoints} onChange={e => set('ratePoints', e.currentTarget.value)} />
      </Group>
      <Text size="xs" c="dimmed">{labels.rateHelp}</Text>
      <TextInput id={`${uid}-rate-notes`} label="Rate options" placeholder={labels.rateNotesPlaceholder}
        value={draft.rateNotes} onChange={e => set('rateNotes', e.currentTarget.value)} />
      <Text size="sm" fw={600} mt={4}>Coupons</Text>
      <CouponsEditor coupons={draft.coupons} onChange={coupons => set('coupons', coupons)} />
      {!planned && <PriceEntry value={draft.price} onChange={price => set('price', price)} labels={labels} />}
    </FormSection>
  );
}

export function CancellationSection<D extends BookingDraft>(props: SectionProps<D>) {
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

If TypeScript rejects `onChange({ ...draft, [key]: value })` as not assignable to `D`, write `onChange({ ...draft, [key]: value } as D)`.

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/BookingFields.test.tsx client/src/__tests__/StayBookingFields.test.tsx client/src/__tests__/LodgingStayForm.test.tsx client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/MarkBookedModal.test.tsx client/src/__tests__/RebookModal.test.tsx`
Expected: PASS.

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less.

- [ ] **Step 6: Commit**

```bash
git add -A client/src/components/BookingFields.tsx client/src/components/StayBookingFields.tsx client/src/components/LodgingStayForm.tsx client/src/components/NewBookingFields.tsx client/src/__tests__/StayBookingFields.test.tsx client/src/__tests__/BookingFields.test.tsx vitest.config.ts
git commit -m "refactor: share the booking form sections between stays and cars

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 10: Shared booking rows and payments tab

**Files:**
- Create: `client/src/utils/bookingRows.ts`
- Create: `client/src/__tests__/bookingRows.test.ts`
- Modify: `client/src/utils/lodgingRows.ts` (full rewrite below; behaviour unchanged)
- Rename: `client/src/components/LodgingPaymentsTab.tsx` → `BookingPaymentsTab.tsx`
- Rename: `client/src/__tests__/LodgingPaymentsTab.test.tsx` → `BookingPaymentsTab.test.tsx`
- Modify: `client/src/pages/TripDetailPage.tsx`, `client/src/__tests__/TripDetailPage.test.tsx` (renames only)
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/bookingRows.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { bookingPriceLabel, shortDate, singleBooking, singleBookingTotals } from '../utils/bookingRows';
import { CAR_LABELS } from '../utils/bookingLabels';
import { Booking, TripElement } from '../types/trip';

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't1', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
  loyaltyProgram: null, notes: null, createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, ...over,
});
const element = (id: string, elementType: TripElement['elementType'], over: Partial<TripElement> = {}): TripElement => ({
  id, tripId: 't1', elementType, name: id, sortPosition: 0, createdAt: '', updatedAt: '', ...over,
});

describe('bookingPriceLabel', () => {
  it('shows the dues per day and at pickup for a car', () => {
    expect(bookingPriceLabel(booking({ dueAtBookingCash: 350, dueLaterCash: 62 }), 4, CAR_LABELS))
      .toBe('$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)');
    expect(bookingPriceLabel(booking({ dueLaterCash: 380 }), 4, CAR_LABELS)).toBe('$380.00 total · at pickup ($95.00/day)');
  });

  it('shows the quote per day for a car', () => {
    expect(bookingPriceLabel(booking({ advertisedPriceCash: 380 }), 4, CAR_LABELS)).toBe('Quote $380 ($95/day)');
    expect(bookingPriceLabel(booking({ advertisedRateCash: 95 }), null, CAR_LABELS)).toBe('Quote $95/day');
  });

  it('keeps the stay wording by default', () => {
    expect(bookingPriceLabel(booking({ dueAtBookingCash: 746.58, dueLaterCash: 100 }), 2))
      .toBe('$846.58 total · $746.58 at booking · $100.00 at check-in ($423.29/nt)');
    expect(bookingPriceLabel(null, 2)).toBe('—');
  });
});

describe('singleBooking and singleBookingTotals', () => {
  it('finds the element booking and totals one element type', () => {
    const car = element('c1', 'car_rental', { bookingId: 'b1' });
    const car2 = element('c2', 'car_rental');
    const hotel = element('h1', 'hotel');
    const bookings = [
      booking({ id: 'b1', elementIds: ['c1'], dueAtBookingCash: 100, dueLaterCash: 280, actualTotalCash: 100 }),
      booking({ id: 'b2', elementIds: ['c2'], advertisedPriceCash: 300 }),
      booking({ id: 'b3', elementIds: ['h1'], dueAtBookingCash: 999, actualTotalCash: 999 }),
    ];
    expect(singleBooking(car, bookings)?.id).toBe('b1');
    expect(singleBooking(car2, bookings)?.id).toBe('b2');
    expect(singleBookingTotals([car, car2, hotel], bookings, 'car_rental'))
      .toMatchObject({ cash: 680, points: 0, label: '$680.00', paidCash: 100, paidLabel: '$100.00' });
  });

  it('formats short dates', () => {
    expect(shortDate('2027-03-01')).toBe('Mar 1');
    expect(shortDate(null)).toBe('');
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/bookingRows.test.ts', // Price label, booking lookup and totals shared by stays and cars
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/bookingRows.test.ts`
Expected: FAIL (cannot find `../utils/bookingRows`).

- [ ] **Step 3: Create `client/src/utils/bookingRows.ts`**

```ts
import { Booking, TripElement } from '../types/trip';
import { FlightTotals, formatPaid, formatPrice } from './flightRows';
import { formatMoney } from './money';
import { dueTotals, paidTotals } from './dues';
import { bookingStatus } from './elementStatus';
import { formatQuoteMoney, formatQuotePrice, paymentSummary, unitPrice } from './lodging';
import { BookingLabels, STAY_LABELS } from './bookingLabels';

export function shortDate(ymd: string | null | undefined): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// A row's price: the dues when any is above 0, else the quote, else what was paid. `units` is nights (stays) or
// days (cars). A planned element only has a quote, so its dues (copied from a duplicated one) are ignored.
export function bookingPriceLabel(b: Booking | null, units: number | null, labels: BookingLabels = STAY_LABELS): string {
  if (!b) return '—';
  const totals = bookingStatus(b) === 'planned' ? null : dueTotals(b);
  if (totals && (totals.cash > 0 || totals.points > 0)) {
    let label = `${formatPrice(totals.cash, totals.points)} total`;
    const atBooking = formatPrice(b.dueAtBookingCash, b.dueAtBookingPoints);
    const later = b.dueLaterCash ? formatMoney(b.dueLaterCash) : '';
    if (atBooking && later) label += ` · ${atBooking} at booking · ${later} at ${labels.later}`;
    else if (later) label += ` · at ${labels.later}`;
    if (totals.points === 0 && units && units > 0) label += ` (${formatMoney(round2(totals.cash / units))}${labels.rateSuffix})`;
    return label;
  }
  const quote = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const rate = unitPrice(b, units);
  if (quote) return `Quote ${quote}${rate ? ` (${formatQuoteMoney(rate)}${labels.rateSuffix})` : ''}`;
  if (rate) return `Quote ${formatQuoteMoney(rate)}${labels.rateSuffix}`;
  if (b.actualTotalCash || b.actualTotalPoints) return `Paid ${formatPrice(b.actualTotalCash, b.actualTotalPoints)}`;
  return '—';
}

// A stay's or car's booking: by bookingId (the server's active booking), else the non-cancelled one linking only
// this element, else the last cancelled one (an archived element).
export function singleBooking(element: TripElement, bookings: Booking[]): Booking | null {
  if (element.bookingId) {
    const byId = bookings.find(b => b.id === element.bookingId);
    if (byId) return byId;
  }
  const linked = bookings.filter(b => b.elementIds.length === 1 && b.elementIds[0] === element.id);
  return linked.find(b => bookingStatus(b) !== 'cancelled') ?? linked[linked.length - 1] ?? null;
}

// Per element of `type` with a booked booking: the amounts due if any are set, else the advertised total, else what
// was paid. Paid covers every booking of those elements.
export function singleBookingTotals(elements: TripElement[], bookings: Booking[], type: TripElement['elementType']): FlightTotals {
  let cash = 0;
  let points = 0;
  const ofType = elements.filter(e => e.elementType === type);
  for (const element of ofType) {
    const b = singleBooking(element, bookings);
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
  cash = round2(cash);
  const paid = paidTotals(bookings, new Set(ofType.map(e => e.id)));
  return { cash, points, label: formatPrice(cash, points), ...paid, paidLabel: formatPaid(paid.paidCash, paid.paidPoints) };
}
```

- [ ] **Step 4: Rebuild `lodgingRows.ts` on top of it**

In `client/src/utils/lodgingRows.ts`:

1. Replace the import lines at the top with:

```ts
import { Booking, TripDestination, TripElement } from '../types/trip';
import { FlightTotals, formatPrice } from './flightRows';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { nightsBetween } from './tripDates';
import { DeadlineState, cancelDeadlineState, cancelLabel, paymentSummary } from './lodging';
import { bookingPriceLabel, shortDate, singleBooking, singleBookingTotals } from './bookingRows';
```

2. Delete the local `function shortDate(…) { … }` and the `const round2 = …` line.

3. Replace the whole `stayPriceLabel` function (and its two comment lines) with:

```ts
// The row's price; see bookingPriceLabel.
export function stayPriceLabel(b: Booking | null, nights: number | null): string {
  return bookingPriceLabel(b, nights);
}
```

4. Replace the whole `stayBooking` function (and its two comment lines) with:

```ts
// The stay's booking; see singleBooking.
export const stayBooking = singleBooking;
```

5. Replace the whole `lodgingTotals` function (and its comment line) with:

```ts
// Per stay: the amounts due if any are set, else the advertised total, else what was paid.
export function lodgingTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  return singleBookingTotals(elements, bookings, 'hotel');
}
```

`buildLodgingRows` and `interface LodgingRow` stay as they are.

- [ ] **Step 5: Rename the payments tab**

```bash
git mv client/src/components/LodgingPaymentsTab.tsx client/src/components/BookingPaymentsTab.tsx
git mv client/src/__tests__/LodgingPaymentsTab.test.tsx client/src/__tests__/BookingPaymentsTab.test.tsx
sed -i 's/LodgingPaymentsTab/BookingPaymentsTab/g' client/src/components/BookingPaymentsTab.tsx client/src/__tests__/BookingPaymentsTab.test.tsx client/src/pages/TripDetailPage.tsx client/src/__tests__/TripDetailPage.test.tsx vitest.config.ts
grep -rn "LodgingPaymentsTab" client/src vitest.config.ts --include=*.ts --include=*.tsx
```
Expected: the `grep` prints nothing.

In `vitest.config.ts`, change that entry's comment to `// Payments tab summary (stays and cars)`.

In `client/src/components/BookingPaymentsTab.tsx`:

1. Add the import:

```ts
import { BookingLabels, STAY_LABELS } from '../utils/bookingLabels';
```

2. Add two props to `interface BookingPaymentsTabProps` (after `onEditingChange`):

```ts
  /** Stay wording by default ("Remaining $X at check-in"). */
  labels?: BookingLabels;
  /** "stay" or "car rental". */
  noun?: string;
```

3. Add `labels = STAY_LABELS, noun = 'stay'` to the destructured props.

4. Replace `<Text size="sm" c="dimmed">Save the stay details to start recording payments.</Text>` with:

```tsx
    return <Text size="sm" c="dimmed">{`Save the ${noun} details to start recording payments.`}</Text>;
```

(keep the `return` that is already there; only the `Text` content changes).

5. Replace `const summary = status === 'booked' ? paymentSummary(booking) : null;` with:

```ts
  const summary = status === 'booked' ? paymentSummary(booking, labels.later) : null;
```

- [ ] **Step 6: Add the car payments test**

In `client/src/__tests__/BookingPaymentsTab.test.tsx`:
- add `import { CAR_LABELS } from '../utils/bookingLabels';` to the imports;
- add this test at the end of the `describe`:

```tsx
  it('uses the car wording', () => {
    renderTab(booking({ dueAtBookingCash: 100, dueLaterCash: 280, actualTotalCash: 100 }), { labels: CAR_LABELS, noun: 'car rental' });
    expect(screen.getByText('Remaining $280.00 at pickup')).toBeTruthy();
    cleanup();
    renderTab(null, { labels: CAR_LABELS, noun: 'car rental' });
    expect(screen.getByText('Save the car rental details to start recording payments.')).toBeTruthy();
  });
```

- [ ] **Step 7: Run the tests**

Run: `npx vitest --run client/src/__tests__/bookingRows.test.ts client/src/__tests__/lodgingRows.test.ts client/src/__tests__/BookingPaymentsTab.test.tsx client/src/__tests__/TripDetailPage.test.tsx client/src/__tests__/LodgingSection.test.tsx`
Expected: PASS.

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less.

- [ ] **Step 8: Commit**

```bash
git add -A client/src/utils/bookingRows.ts client/src/utils/lodgingRows.ts client/src/components/BookingPaymentsTab.tsx client/src/components/LodgingPaymentsTab.tsx client/src/__tests__/bookingRows.test.ts client/src/__tests__/BookingPaymentsTab.test.tsx client/src/__tests__/LodgingPaymentsTab.test.tsx client/src/pages/TripDetailPage.tsx client/src/__tests__/TripDetailPage.test.tsx vitest.config.ts
git commit -m "refactor: share booking rows and the payments tab between stays and cars

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 11: Car helpers

**Files:**
- Create: `client/src/utils/carRental.ts`
- Create: `client/src/__tests__/carRental.test.ts`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/carRental.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  CAR_CLASS_OPTIONS, CAR_LOCATION_TYPE_OPTIONS, RENTAL_COMPANIES, actualCarLabel, carClassLabel, carLine, carTitle,
  driversLabel, locationLabel, rentalDays, routeLabel,
} from '../utils/carRental';
import { CarRentalDetails, TripElement, TripParticipant } from '../types/trip';

function carDetails(over: Partial<CarRentalDetails> = {}): CarRentalDetails {
  return {
    carClass: null, exampleModel: null,
    pickupDate: '2027-03-01', pickupTime: null, pickupLocationType: null, pickupAirportCode: null, pickupAddress: null, pickupPhone: null,
    returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: null,
    returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
    actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, drivers: [], ...over,
  };
}

const person = (id: string, displayName: string): TripParticipant => ({ id, tripId: 't1', displayName, createdAt: '' });

describe('options', () => {
  it('lists the classes, location types and companies', () => {
    expect(CAR_CLASS_OPTIONS.map(o => o.label)).toEqual([
      'Economy', 'Compact', 'Midsize', 'Standard', 'Full size', 'Premium', 'Luxury',
      'Compact SUV', 'Midsize SUV', 'Standard SUV', 'Full-size SUV', 'Minivan', 'Pickup', 'Convertible', "Agent's choice", 'Other',
    ]);
    expect(CAR_LOCATION_TYPE_OPTIONS).toEqual([
      { value: 'on_airport', label: 'On airport' }, { value: 'shuttle', label: 'Shuttle' }, { value: 'non_airport', label: 'Not airport' },
    ]);
    expect(RENTAL_COMPANIES).toEqual(['Alamo', 'Avis', 'Budget', 'Dollar', 'Enterprise', 'Hertz', 'National', 'Sixt', 'Thrifty', 'Fox', 'Payless', 'Turo']);
    expect(carClassLabel('mystery')).toBe("Agent's choice");
    expect(carClassLabel(null)).toBe('');
  });
});

describe('rentalDays', () => {
  it('counts started 24-hour periods when both times are set', () => {
    expect(rentalDays(carDetails({ pickupTime: '10:30', returnTime: '09:00' }))).toBe(4);
    expect(rentalDays(carDetails({ pickupTime: '10:30', returnTime: '11:00' }))).toBe(5);
  });

  it('uses the date difference otherwise, at least one day', () => {
    expect(rentalDays(carDetails())).toBe(4);
    expect(rentalDays(carDetails({ returnDate: '2027-03-01' }))).toBe(1);
    expect(rentalDays(carDetails({ returnDate: '2027-03-01', pickupTime: '08:00', returnTime: '17:00' }))).toBe(1);
    expect(rentalDays(carDetails({ returnDate: null }))).toBeNull();
    expect(rentalDays(null)).toBeNull();
  });
});

describe('location labels', () => {
  it('describes one end', () => {
    expect(locationLabel('on_airport', 'MCO', null)).toBe('MCO · On airport');
    expect(locationLabel('shuttle', 'mco', null)).toBe('MCO · Shuttle');
    expect(locationLabel('non_airport', null, '12 Main St\nOrlando, FL')).toBe('12 Main St · Not airport');
    expect(locationLabel('non_airport', null, null)).toBe('Not airport');
    expect(locationLabel(null, null, null)).toBe('');
  });

  it('describes the route', () => {
    expect(routeLabel(carDetails({ pickupLocationType: 'on_airport', pickupAirportCode: 'MCO' }))).toBe('MCO · On airport');
    const oneWay = carDetails({
      pickupLocationType: 'shuttle', pickupAirportCode: 'MCO', returnSameAsPickup: false, returnLocationType: 'on_airport', returnAirportCode: 'TPA',
    });
    expect(routeLabel(oneWay)).toBe('MCO → TPA · Shuttle');
    expect(routeLabel(carDetails({ returnSameAsPickup: false, pickupAirportCode: 'MCO', returnAddress: '5 Beach Rd' }))).toBe('MCO → 5 Beach Rd');
    expect(routeLabel(carDetails())).toBe('');
    expect(routeLabel(null)).toBe('');
  });
});

describe('car text', () => {
  it('builds the title, car line, actual car and drivers', () => {
    const element = { name: 'Hertz', carRentalDetails: carDetails({ carClass: 'midsize', exampleModel: 'Toyota Corolla or similar' }) } as TripElement;
    expect(carTitle(element)).toBe('Hertz · Midsize');
    expect(carTitle({ name: 'Hertz', carRentalDetails: null } as TripElement)).toBe('Hertz');
    expect(carLine(element.carRentalDetails)).toBe('Midsize · Toyota Corolla or similar');
    expect(actualCarLabel(carDetails({ actualMakeModel: 'Toyota Camry', actualColor: 'Silver', actualPlate: 'ABC 1234' }))).toBe('Silver Toyota Camry · ABC 1234');
    expect(actualCarLabel(carDetails())).toBe('');
    const people = [person('p1', 'Jen'), person('p2', 'Mike')];
    expect(driversLabel([{ participantId: 'p2', isPrimary: false }, { participantId: 'p1', isPrimary: true }, { participantId: 'gone', isPrimary: false }], people))
      .toBe('Mike, Jen (primary)');
    expect(driversLabel([], people)).toBe('');
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/carRental.test.ts', // Car class/location options, rental days and labels
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/carRental.test.ts`
Expected: FAIL (cannot find `../utils/carRental`).

- [ ] **Step 3: Create `client/src/utils/carRental.ts`**

```ts
import { CarClass, CarDriver, CarLocationType, CarRentalDetails, TripElement, TripParticipant } from '../types/trip';

export const CAR_CLASS_OPTIONS: { value: CarClass; label: string }[] = [
  { value: 'economy', label: 'Economy' },
  { value: 'compact', label: 'Compact' },
  { value: 'midsize', label: 'Midsize' },
  { value: 'standard', label: 'Standard' },
  { value: 'fullsize', label: 'Full size' },
  { value: 'premium', label: 'Premium' },
  { value: 'luxury', label: 'Luxury' },
  { value: 'suv_compact', label: 'Compact SUV' },
  { value: 'suv_midsize', label: 'Midsize SUV' },
  { value: 'suv_standard', label: 'Standard SUV' },
  { value: 'suv_fullsize', label: 'Full-size SUV' },
  { value: 'minivan', label: 'Minivan' },
  { value: 'pickup', label: 'Pickup' },
  { value: 'convertible', label: 'Convertible' },
  { value: 'mystery', label: "Agent's choice" },
  { value: 'other', label: 'Other' },
];

export const CAR_LOCATION_TYPE_OPTIONS: { value: CarLocationType; label: string }[] = [
  { value: 'on_airport', label: 'On airport' },
  { value: 'shuttle', label: 'Shuttle' },
  { value: 'non_airport', label: 'Not airport' },
];

export const RENTAL_COMPANIES = ['Alamo', 'Avis', 'Budget', 'Dollar', 'Enterprise', 'Hertz', 'National', 'Sixt', 'Thrifty', 'Fox', 'Payless', 'Turo'];

export function carClassLabel(value: CarClass | null | undefined): string {
  return CAR_CLASS_OPTIONS.find(o => o.value === value)?.label ?? '';
}

export function locationTypeLabel(value: CarLocationType | null | undefined): string {
  return CAR_LOCATION_TYPE_OPTIONS.find(o => o.value === value)?.label ?? '';
}

type RentalTimes = Pick<CarRentalDetails, 'pickupDate' | 'pickupTime' | 'returnDate' | 'returnTime'>;

const ymd = (v: string) => v.split('-').map(Number);
const hm = (v: string) => v.split(':').map(Number);

// Rental companies bill per started 24 hours: with both times, ceil(hours ÷ 24); otherwise the date difference.
// At least one day; null without both dates.
export function rentalDays(d: RentalTimes | null | undefined): number | null {
  if (!d?.pickupDate || !d.returnDate) return null;
  const [py, pm, pd] = ymd(d.pickupDate);
  const [ry, rm, rd] = ymd(d.returnDate);
  if (d.pickupTime && d.returnTime) {
    const [ph, pmin] = hm(d.pickupTime);
    const [rh, rmin] = hm(d.returnTime);
    const hours = (Date.UTC(ry, rm - 1, rd, rh, rmin) - Date.UTC(py, pm - 1, pd, ph, pmin)) / 3600000;
    return Number.isFinite(hours) ? Math.max(1, Math.ceil(hours / 24)) : null;
  }
  const days = Math.round((Date.UTC(ry, rm - 1, rd) - Date.UTC(py, pm - 1, pd)) / 86400000);
  return Number.isFinite(days) ? Math.max(1, days) : null;
}

const firstLine = (text: string | null | undefined) => text?.split('\n')[0].trim() ?? '';

// Where one end is: the airport code, else the address's first line.
function place(code: string | null | undefined, address: string | null | undefined): string {
  return code?.trim().toUpperCase() || firstLine(address);
}

// "MCO · On airport", "MCO · Shuttle", "12 Main St · Not airport".
export function locationLabel(type: CarLocationType | null | undefined, code: string | null | undefined, address: string | null | undefined): string {
  return [place(code, address), locationTypeLabel(type)].filter(Boolean).join(' · ');
}

// The row's location: the pickup when returning there, else "MCO → TPA" (plus " · Shuttle" for a shuttle pickup).
export function routeLabel(d: CarRentalDetails | null | undefined): string {
  if (!d) return '';
  if (d.returnSameAsPickup) return locationLabel(d.pickupLocationType, d.pickupAirportCode, d.pickupAddress);
  const from = place(d.pickupAirportCode, d.pickupAddress);
  const to = place(d.returnAirportCode, d.returnAddress);
  if (!from && !to) return '';
  return `${from || '—'} → ${to || '—'}${d.pickupLocationType === 'shuttle' ? ' · Shuttle' : ''}`;
}

// "Hertz · Midsize".
export function carTitle(element: Pick<TripElement, 'name' | 'carRentalDetails'>): string {
  return [element.name, carClassLabel(element.carRentalDetails?.carClass)].filter(Boolean).join(' · ');
}

// "Midsize · Toyota Corolla or similar".
export function carLine(d: CarRentalDetails | null | undefined): string {
  return [carClassLabel(d?.carClass), d?.exampleModel?.trim() ?? ''].filter(Boolean).join(' · ');
}

// "Silver Toyota Camry · ABC 1234".
export function actualCarLabel(d: CarRentalDetails | null | undefined): string {
  const car = [d?.actualColor?.trim(), d?.actualMakeModel?.trim()].filter(Boolean).join(' ');
  return [car, d?.actualPlate?.trim() ?? ''].filter(Boolean).join(' · ');
}

// "Jen (primary), Mike"; drivers no longer on the trip are skipped.
export function driversLabel(drivers: CarDriver[] | null | undefined, participants: TripParticipant[]): string {
  return (drivers ?? [])
    .map(d => {
      const name = participants.find(p => p.id === d.participantId)?.displayName;
      return name ? `${name}${d.isPrimary ? ' (primary)' : ''}` : '';
    })
    .filter(Boolean)
    .join(', ');
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest --run client/src/__tests__/carRental.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add client/src/utils/carRental.ts client/src/__tests__/carRental.test.ts vitest.config.ts
git commit -m "feat: car rental options and labels

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 12: Car draft

**Files:**
- Create: `client/src/utils/carDraft.ts`
- Create: `client/src/__tests__/carDraft.test.ts`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/carDraft.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  carDraftFromElement, carPayload, emptyCarDraft, isCarDraftDirty, setPrimaryDriver, toggleDriver, validateCarDraft,
  withPickupDate, withReturnSameAsPickup,
} from '../utils/carDraft';
import { Booking, CarRentalDetails, TripElement } from '../types/trip';

const details = (over: Partial<CarRentalDetails> = {}): CarRentalDetails => ({
  carClass: 'mystery', exampleModel: null,
  pickupDate: '2027-03-01', pickupTime: '10:30', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', pickupAddress: null, pickupPhone: null,
  returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: '09:00',
  returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
  actualMakeModel: 'Kia K5', actualColor: 'Gray', actualPlate: null, destinationId: 'd1',
  drivers: [{ participantId: 'p1', isPrimary: true }], ...over,
});
const car = (over: Partial<TripElement> = {}): TripElement => ({
  id: 'c1', tripId: 't1', elementType: 'car_rental', name: 'Hertz', notes: 'Gold aisle', sortPosition: 0, createdAt: '', updatedAt: '',
  carRentalDetails: details(), bookingId: 'b1', ...over,
});
const booking: Booking = {
  id: 'b1', tripId: 't1', confirmationNumber: 'R-1', advertisedPriceCash: 380, advertisedPricePoints: null, loyaltyProgram: null, notes: null,
  createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, bookingSite: 'Expedia', dueLaterCash: 380,
};
const valid = () => ({ ...emptyCarDraft(), name: 'Hertz', pickupDate: '2027-03-01', returnDate: '2027-03-05' });

describe('carDraft', () => {
  it('round-trips an element and its booking', () => {
    const draft = carDraftFromElement(car(), booking);
    expect(draft).toMatchObject({
      name: 'Hertz', notes: 'Gold aisle', carClass: 'mystery', pickupTime: '10:30', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO',
      returnSameAsPickup: true, actualMakeModel: 'Kia K5', destinationId: 'd1', drivers: [{ participantId: 'p1', isPrimary: true }],
      bookingSite: 'Expedia', confirmationNumber: 'R-1', priceCash: '380',
    });
    const payload = carPayload(draft);
    expect(payload).toMatchObject({ elementType: 'car_rental', name: 'Hertz', notes: 'Gold aisle' });
    expect(payload.typeSpecificData).toEqual({
      carClass: 'mystery', exampleModel: null,
      pickupDate: '2027-03-01', pickupTime: '10:30', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', pickupAddress: null, pickupPhone: null,
      returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: '09:00',
      returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
      actualMakeModel: 'Kia K5', actualColor: 'Gray', actualPlate: null, destinationId: 'd1',
      drivers: [{ participantId: 'p1', isPrimary: true }],
    });
    expect(payload.booking).toMatchObject({ bookingSite: 'Expedia', confirmationNumber: 'R-1', dueLaterCash: 380 });
    expect(isCarDraftDirty(draft, carDraftFromElement(car(), booking))).toBe(false);
    expect(isCarDraftDirty(draft, { ...draft, name: 'Avis' })).toBe(true);
  });

  it('reads an element without details', () => {
    expect(carDraftFromElement(car({ carRentalDetails: null, notes: undefined }), null)).toEqual({ ...emptyCarDraft(), name: 'Hertz' });
  });

  it('uppercases airport codes and drops codes for non-airport ends', () => {
    const d = { ...valid(), pickupLocationType: 'shuttle' as const, pickupAirportCode: ' mco ', returnSameAsPickup: false,
      returnLocationType: 'non_airport' as const, returnAirportCode: 'TPA', returnAddress: '5 Beach Rd' };
    expect(carPayload(d).typeSpecificData).toMatchObject({
      pickupAirportCode: 'MCO', returnLocationType: 'non_airport', returnAirportCode: null, returnAddress: '5 Beach Rd',
    });
  });

  it('nulls the return location when returning to the pickup', () => {
    const d = { ...valid(), returnLocationType: 'on_airport' as const, returnAirportCode: 'TPA', returnAddress: 'x', returnPhone: '1' };
    expect(carPayload(d).typeSpecificData).toMatchObject({
      returnSameAsPickup: true, returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
    });
  });

  it('validates', () => {
    expect(validateCarDraft(valid())).toBeNull();
    expect(validateCarDraft({ ...valid(), name: ' ' })).toBe('Rental company is required');
    expect(validateCarDraft({ ...valid(), pickupDate: '' })).toBe('Pickup date is required');
    expect(validateCarDraft({ ...valid(), returnDate: '' })).toBe('Return date is required');
    expect(validateCarDraft({ ...valid(), returnDate: '2027-02-28' })).toBe('Return must be after pickup');
    expect(validateCarDraft({ ...valid(), returnDate: '2027-03-01', pickupTime: '10:00', returnTime: '09:00' })).toBe('Return must be after pickup');
    expect(validateCarDraft({ ...valid(), returnDate: '2027-03-01', pickupTime: '10:00', returnTime: '18:00' })).toBeNull();
    expect(validateCarDraft({ ...valid(), pickupLocationType: 'on_airport', pickupAirportCode: 'M1' })).toBe('Airport codes must be 3 or 4 letters');
    expect(validateCarDraft({ ...valid(), returnSameAsPickup: false, returnLocationType: 'shuttle', returnAirportCode: 'TOOLONG' }))
      .toBe('Airport codes must be 3 or 4 letters');
    expect(validateCarDraft({ ...valid(), drivers: [{ participantId: 'p1', isPrimary: true }, { participantId: 'p2', isPrimary: true }] }))
      .toBe('Only one primary driver');
    expect(validateCarDraft({ ...valid(), priceCash: '-1' })).toBe('Amounts must be 0 or more');
  });

  it('drops the booking fields when planned', () => {
    const payload = carPayload(carDraftFromElement(car(), booking), 'planned');
    expect(payload.booking).toMatchObject({ status: 'planned', bookingSite: null, confirmationNumber: null, advertisedPriceCash: 380 });
    expect(payload.booking).not.toHaveProperty('dueLaterCash');
  });
});

describe('draft edits', () => {
  it('defaults the return date to the day after pickup', () => {
    expect(withPickupDate(emptyCarDraft(), '2027-03-01')).toMatchObject({ pickupDate: '2027-03-01', returnDate: '2027-03-02' });
    expect(withPickupDate({ ...emptyCarDraft(), returnDate: '2027-03-09' }, '2027-03-01').returnDate).toBe('2027-03-09');
    expect(withPickupDate(emptyCarDraft(), '').returnDate).toBe('');
  });

  it('starts the return location empty for a one-way rental', () => {
    const d = { ...emptyCarDraft(), returnLocationType: 'on_airport' as const, returnAirportCode: 'TPA', returnAddress: 'x', returnPhone: '1' };
    expect(withReturnSameAsPickup(d, false)).toMatchObject({
      returnSameAsPickup: false, returnLocationType: null, returnAirportCode: '', returnAddress: '', returnPhone: '',
    });
    expect(withReturnSameAsPickup(d, true).returnSameAsPickup).toBe(true);
  });

  it('makes the first driver primary and keeps one primary', () => {
    let drivers = toggleDriver([], 'p1', true);
    expect(drivers).toEqual([{ participantId: 'p1', isPrimary: true }]);
    drivers = toggleDriver(drivers, 'p2', true);
    expect(drivers).toEqual([{ participantId: 'p1', isPrimary: true }, { participantId: 'p2', isPrimary: false }]);
    drivers = setPrimaryDriver(drivers, 'p2');
    expect(drivers).toEqual([{ participantId: 'p1', isPrimary: false }, { participantId: 'p2', isPrimary: true }]);
    drivers = toggleDriver(drivers, 'p2', false);
    expect(drivers).toEqual([{ participantId: 'p1', isPrimary: true }]);
    expect(toggleDriver(drivers, 'p1', true)).toBe(drivers);
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/carDraft.test.ts', // Car form draft, validation and payload
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/carDraft.test.ts`
Expected: FAIL (cannot find `../utils/carDraft`).

- [ ] **Step 3: Create `client/src/utils/carDraft.ts`**

```ts
import { Booking, CarClass, CarDriver, CarLocationType, TripElement } from '../types/trip';
import {
  BookingDraft, bookingDraftFrom, bookingPayload, emptyBookingDraft, textOrNull, validateBookingDraft,
} from './bookingDraft';
import { addDays } from './stayDraft';

export interface CarDraft extends BookingDraft {
  name: string;
  notes: string;
  carClass: CarClass | null;
  exampleModel: string;
  pickupDate: string;
  pickupTime: string;
  pickupLocationType: CarLocationType | null;
  pickupAirportCode: string;
  pickupAddress: string;
  pickupPhone: string;
  returnSameAsPickup: boolean;
  returnDate: string;
  returnTime: string;
  returnLocationType: CarLocationType | null;
  returnAirportCode: string;
  returnAddress: string;
  returnPhone: string;
  actualMakeModel: string;
  actualColor: string;
  actualPlate: string;
  destinationId: string | null;
  drivers: CarDriver[];
}

export function emptyCarDraft(): CarDraft {
  return {
    name: '', notes: '', carClass: null, exampleModel: '',
    pickupDate: '', pickupTime: '', pickupLocationType: null, pickupAirportCode: '', pickupAddress: '', pickupPhone: '',
    returnSameAsPickup: true, returnDate: '', returnTime: '',
    returnLocationType: null, returnAirportCode: '', returnAddress: '', returnPhone: '',
    actualMakeModel: '', actualColor: '', actualPlate: '', destinationId: null, drivers: [],
    ...emptyBookingDraft(),
  };
}

export function carDraftFromElement(element: TripElement, booking: Booking | null | undefined): CarDraft {
  const c = element.carRentalDetails;
  return {
    name: element.name ?? '', notes: element.notes ?? '',
    carClass: c?.carClass ?? null, exampleModel: c?.exampleModel ?? '',
    pickupDate: c?.pickupDate ?? '', pickupTime: c?.pickupTime ?? '',
    pickupLocationType: c?.pickupLocationType ?? null, pickupAirportCode: c?.pickupAirportCode ?? '',
    pickupAddress: c?.pickupAddress ?? '', pickupPhone: c?.pickupPhone ?? '',
    returnSameAsPickup: c?.returnSameAsPickup ?? true,
    returnDate: c?.returnDate ?? '', returnTime: c?.returnTime ?? '',
    returnLocationType: c?.returnLocationType ?? null, returnAirportCode: c?.returnAirportCode ?? '',
    returnAddress: c?.returnAddress ?? '', returnPhone: c?.returnPhone ?? '',
    actualMakeModel: c?.actualMakeModel ?? '', actualColor: c?.actualColor ?? '', actualPlate: c?.actualPlate ?? '',
    destinationId: c?.destinationId ?? null,
    drivers: (c?.drivers ?? []).map(d => ({ participantId: d.participantId, isPrimary: d.isPrimary })),
    ...bookingDraftFrom(booking),
  };
}

export function isCarDraftDirty(initial: CarDraft, current: CarDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}

// Picking the pickup date fills an empty return date with the next day.
export function withPickupDate(draft: CarDraft, pickupDate: string): CarDraft {
  const returnDate = !draft.returnDate && DATE_RE.test(pickupDate) ? addDays(pickupDate, 1) : draft.returnDate;
  return { ...draft, pickupDate, returnDate };
}

// Unchecking "Return to the same location" starts the return location empty.
export function withReturnSameAsPickup(draft: CarDraft, same: boolean): CarDraft {
  return same
    ? { ...draft, returnSameAsPickup: true }
    : { ...draft, returnSameAsPickup: false, returnLocationType: null, returnAirportCode: '', returnAddress: '', returnPhone: '' };
}

// Checking the first driver makes them primary; unchecking the primary passes it to the next driver.
export function toggleDriver(drivers: CarDriver[], participantId: string, checked: boolean): CarDriver[] {
  const has = drivers.some(d => d.participantId === participantId);
  if (checked) {
    if (has) return drivers;
    return [...drivers, { participantId, isPrimary: !drivers.some(d => d.isPrimary) }];
  }
  const rest = drivers.filter(d => d.participantId !== participantId);
  if (rest.length > 0 && !rest.some(d => d.isPrimary)) return rest.map((d, i) => ({ ...d, isPrimary: i === 0 }));
  return rest;
}

export function setPrimaryDriver(drivers: CarDriver[], participantId: string): CarDriver[] {
  return drivers.map(d => ({ ...d, isPrimary: d.participantId === participantId }));
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const AIRPORT_RE = /^[A-Za-z]{3,4}$/;

const hasAirport = (type: CarLocationType | null) => type === 'on_airport' || type === 'shuttle';

// Mirrors server/utils/carRentalValidation.ts. A planned car hides the cancellation fields and "What you'll pay".
export function validateCarDraft(draft: CarDraft, status?: 'planned' | 'booked'): string | null {
  if (!draft.name.trim()) return 'Rental company is required';
  if (!draft.pickupDate) return 'Pickup date is required';
  if (!draft.returnDate) return 'Return date is required';
  if (!DATE_RE.test(draft.pickupDate) || !DATE_RE.test(draft.returnDate)) return 'Dates must be YYYY-MM-DD';
  if (draft.returnDate < draft.pickupDate) return 'Return must be after pickup';
  if (draft.returnDate === draft.pickupDate && draft.pickupTime && draft.returnTime && draft.returnTime <= draft.pickupTime) {
    return 'Return must be after pickup';
  }
  const codes = [hasAirport(draft.pickupLocationType) ? draft.pickupAirportCode : ''];
  if (!draft.returnSameAsPickup && hasAirport(draft.returnLocationType)) codes.push(draft.returnAirportCode);
  for (const value of codes) {
    if (value.trim() && !AIRPORT_RE.test(value.trim())) return 'Airport codes must be 3 or 4 letters';
  }
  if (draft.drivers.filter(d => d.isPrimary).length > 1) return 'Only one primary driver';
  return validateBookingDraft(draft, status);
}

const airportCode = (type: CarLocationType | null, value: string) => (hasAirport(type) && value.trim() ? value.trim().toUpperCase() : null);

// `status` is only sent when given; a planned car drops the fields its form hides.
export function carPayload(draft: CarDraft, status?: 'planned' | 'booked') {
  const same = draft.returnSameAsPickup;
  return {
    elementType: 'car_rental' as const,
    name: draft.name.trim(),
    notes: textOrNull(draft.notes),
    typeSpecificData: {
      carClass: draft.carClass,
      exampleModel: textOrNull(draft.exampleModel),
      pickupDate: draft.pickupDate,
      pickupTime: textOrNull(draft.pickupTime),
      pickupLocationType: draft.pickupLocationType,
      pickupAirportCode: airportCode(draft.pickupLocationType, draft.pickupAirportCode),
      pickupAddress: textOrNull(draft.pickupAddress),
      pickupPhone: textOrNull(draft.pickupPhone),
      returnSameAsPickup: same,
      returnDate: draft.returnDate,
      returnTime: textOrNull(draft.returnTime),
      returnLocationType: same ? null : draft.returnLocationType,
      returnAirportCode: same ? null : airportCode(draft.returnLocationType, draft.returnAirportCode),
      returnAddress: same ? null : textOrNull(draft.returnAddress),
      returnPhone: same ? null : textOrNull(draft.returnPhone),
      actualMakeModel: textOrNull(draft.actualMakeModel),
      actualColor: textOrNull(draft.actualColor),
      actualPlate: textOrNull(draft.actualPlate),
      destinationId: draft.destinationId || null,
      drivers: draft.drivers.map(d => ({ participantId: d.participantId, isPrimary: d.isPrimary })),
    },
    booking: bookingPayload(draft, status),
  };
}
```

`DATE_RE` is a `const` declared after `withPickupDate`. That is fine, because the function only reads it when called.

- [ ] **Step 4: Run the test and the type-check**

Run: `npx vitest --run client/src/__tests__/carDraft.test.ts`
Expected: PASS.

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less.

- [ ] **Step 5: Commit**

```bash
git add client/src/utils/carDraft.ts client/src/__tests__/carDraft.test.ts vitest.config.ts
git commit -m "feat: car rental form draft, validation and payload

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 13: Car rows and totals

**Files:**
- Create: `client/src/utils/carRows.ts`
- Create: `client/src/__tests__/carRows.test.ts`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/carRows.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { buildCarRows, carTotals } from '../utils/carRows';
import { Booking, CarRentalDetails, TripDestination, TripElement } from '../types/trip';

const now = new Date(2027, 1, 20, 12, 0);

const details = (over: Partial<CarRentalDetails> = {}): CarRentalDetails => ({
  carClass: 'midsize', exampleModel: null,
  pickupDate: '2027-03-01', pickupTime: null, pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', pickupAddress: null, pickupPhone: null,
  returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: null,
  returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
  actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, drivers: [], ...over,
});
const car = (id: string, name: string, over: Partial<CarRentalDetails> = {}, el: Partial<TripElement> = {}): TripElement => ({
  id, tripId: 't1', elementType: 'car_rental', name, sortPosition: 0, createdAt: '', updatedAt: '',
  carRentalDetails: details(over), bookingId: `b-${id}`, ...el,
});
const booking = (elementId: string, over: Partial<Booking> = {}): Booking => ({
  id: `b-${elementId}`, tripId: 't1', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
  loyaltyProgram: null, notes: null, createdAt: '', updatedAt: '', elementIds: [elementId], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, ...over,
});
const orlando: TripDestination = { id: 'd1', tripId: 't1', name: 'Orlando', color: '#f00', position: 0, packingListId: 'l1', memberIds: [] };

describe('buildCarRows', () => {
  it('builds a booked car paid at pickup', () => {
    const el = car('c1', 'Hertz', { destinationId: 'd1' });
    const b = booking('c1', {
      siteItineraryNumber: '72', confirmationNumber: 'R-1', dueAtBookingCash: 350, dueLaterCash: 62, actualTotalCash: 350,
      refundability: 'free', cancelBy: '2027-02-27',
    });
    const [row] = buildCarRows([el], [b], [orlando], now);
    expect(row).toMatchObject({
      id: 'c1', name: 'Hertz · Midsize', dateLabel: 'Mar 1 → Mar 5 · 4 days', days: 4, locationLabel: 'MCO · On airport',
      priceLabel: '$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)',
      confirmation: '72 / R-1', status: 'booked', destination: { name: 'Orlando', color: '#f00' },
      paid: 'Paid $350.00', remaining: 'Remaining $62.00 at pickup',
    });
    expect(row.deadline).toEqual({ label: 'Free cancel until Feb 27', state: 'soon' });
  });

  it('shows the quote, a one-way shuttle route and a single day', () => {
    const el = car('c1', 'Fox', {
      carClass: null, pickupLocationType: 'shuttle', returnSameAsPickup: false, returnLocationType: 'on_airport', returnAirportCode: 'TPA',
      returnDate: '2027-03-02',
    });
    const [row] = buildCarRows([el], [booking('c1', { status: 'planned', advertisedPriceCash: 95 })], [], now);
    expect(row).toMatchObject({
      name: 'Fox', dateLabel: 'Mar 1 → Mar 2 · 1 day', locationLabel: 'MCO → TPA · Shuttle', priceLabel: 'Quote $95 ($95/day)',
      confirmation: '—', status: 'planned', deadline: null, paid: null, remaining: null,
    });
  });

  it('sorts by pickup date then name and skips other elements', () => {
    const rows = buildCarRows([
      car('c1', 'Sixt', { pickupDate: '2027-03-04', returnDate: '2027-03-06' }),
      car('c2', 'Avis'),
      car('c3', 'Alamo', { pickupDate: '2027-03-04', returnDate: '2027-03-06' }),
      { id: 'h1', tripId: 't1', elementType: 'hotel', name: 'Inn', sortPosition: 0, createdAt: '', updatedAt: '' },
    ], [], [], now);
    expect(rows.map(r => r.id)).toEqual(['c2', 'c3', 'c1']);
  });
});

describe('carTotals', () => {
  it('totals booked cars only', () => {
    const totals = carTotals(
      [car('c1', 'Hertz'), car('c2', 'Avis'), { id: 'h1', tripId: 't1', elementType: 'hotel', name: 'Inn', sortPosition: 0, createdAt: '', updatedAt: '', bookingId: 'b-h1' }],
      [
        booking('c1', { dueAtBookingCash: 350, dueLaterCash: 62, actualTotalCash: 350 }),
        booking('c2', { status: 'planned', advertisedPriceCash: 500 }),
        booking('h1', { advertisedPriceCash: 900 }),
      ],
    );
    expect(totals).toMatchObject({ cash: 412, label: '$412.00', paidCash: 350, paidLabel: '$350.00' });
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/carRows.test.ts', // Trip page car rows and totals
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/carRows.test.ts`
Expected: FAIL (cannot find `../utils/carRows`).

- [ ] **Step 3: Create `client/src/utils/carRows.ts`**

```ts
import { Booking, TripDestination, TripElement } from '../types/trip';
import { FlightTotals, formatPrice } from './flightRows';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { DeadlineState, cancelDeadlineState, cancelLabel, paymentSummary } from './lodging';
import { bookingPriceLabel, shortDate, singleBooking, singleBookingTotals } from './bookingRows';
import { CAR_LABELS } from './bookingLabels';
import { carTitle, rentalDays, routeLabel } from './carRental';

export interface CarRow {
  id: string;
  /** "Hertz · Midsize". */
  name: string;
  pickupDate: string;
  dateLabel: string;
  days: number | null;
  locationLabel: string;
  priceLabel: string;
  confirmation: string;
  status: ElementStatus;
  destination: { name: string; color: string | null } | null;
  deadline: { label: string; state: Exclude<DeadlineState, 'none'> } | null;
  /** "Paid $350.00" when the booking has net payments; null when none or when the price label already says it. */
  paid: string | null;
  remaining: string | null;
}

export function buildCarRows(elements: TripElement[], bookings: Booking[], destinations: TripDestination[], now: Date = new Date()): CarRow[] {
  return elements
    .filter(e => e.elementType === 'car_rental')
    .map(element => {
      const c = element.carRentalDetails;
      const b = singleBooking(element, bookings);
      const booked = b !== null && bookingStatus(b) === 'booked';
      const days = rentalDays(c);
      const dateLabel = c?.pickupDate && c?.returnDate
        ? `${shortDate(c.pickupDate)} → ${shortDate(c.returnDate)}${days ? ` · ${days} day${days === 1 ? '' : 's'}` : ''}`
        : '';

      const priceLabel = bookingPriceLabel(b, days, CAR_LABELS);
      const paidCash = Math.max(0, b?.actualTotalCash ?? 0);
      const paidPoints = Math.max(0, b?.actualTotalPoints ?? 0);
      const paidText = paidCash > 0 || paidPoints > 0 ? `Paid ${formatPrice(paidCash, paidPoints)}` : null;

      const state = booked ? cancelDeadlineState(b.cancelBy ?? null, now) : 'none';
      const summary = booked ? paymentSummary(b, CAR_LABELS.later) : null;
      const dest = c?.destinationId ? destinations.find(d => d.id === c.destinationId) : undefined;

      return {
        id: element.id,
        name: carTitle(element),
        pickupDate: c?.pickupDate ?? '',
        dateLabel,
        days,
        locationLabel: routeLabel(c),
        priceLabel,
        confirmation: b ? [b.siteItineraryNumber, b.confirmationNumber].filter(Boolean).join(' / ') || '—' : '—',
        status: elementStatus(element, bookings),
        destination: dest ? { name: dest.name, color: dest.color } : null,
        deadline: state !== 'none' ? { label: cancelLabel(b), state } : null,
        paid: paidText && paidText !== priceLabel ? paidText : null,
        remaining: summary && (summary.remainingCash > 0 || summary.remainingPoints > 0) ? summary.label : null,
      };
    })
    .sort((a, b) => {
      if (a.pickupDate !== b.pickupDate) {
        if (!a.pickupDate) return 1;
        if (!b.pickupDate) return -1;
        return a.pickupDate < b.pickupDate ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
}

// Per booked car: the amounts due if any are set, else the advertised total, else what was paid.
export function carTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  return singleBookingTotals(elements, bookings, 'car_rental');
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest --run client/src/__tests__/carRows.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add client/src/utils/carRows.ts client/src/__tests__/carRows.test.ts vitest.config.ts
git commit -m "feat: trip page car rows and totals

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 14: Shared element actions

The lifecycle buttons, delete confirmation and booking modals move from `LodgingDetailsTab` into `ElementActions`, so the car details tab can reuse them. The stay texts do not change; the existing `LodgingDetailsTab` tests are the regression check.

**Files:**
- Create: `client/src/components/ElementActions.tsx`
- Create: `client/src/__tests__/ElementActions.test.tsx`
- Modify: `client/src/components/LodgingDetailsTab.tsx` (full rewrite below)
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/ElementActions.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ElementActions } from '../components/ElementActions';
import { tripApi } from '../api/tripApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import { Booking, TripElement } from '../types/trip';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    deleteElement: vi.fn(), dismissElement: vi.fn(), restoreElement: vi.fn(), duplicateElement: vi.fn(),
    uncancelBooking: vi.fn(), cancelBooking: vi.fn(), rebookBooking: vi.fn(), markBooked: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

const element: TripElement = { id: 'c1', tripId: 't1', elementType: 'car_rental', name: 'Hertz', sortPosition: 0, createdAt: '', updatedAt: '' };
const booking: Booking = {
  id: 'b1', tripId: 't1', confirmationNumber: 'R-1', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgram: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
};

function renderActions(props: Partial<React.ComponentProps<typeof ElementActions>> = {}) {
  return renderWithMantine(
    <ElementActions
      tripId="t1" element={element} booking={booking} participants={[]} noun="car rental" cancelLabel="Cancel rental"
      confirmingDelete={false} onConfirmingDeleteChange={() => {}} onError={() => {}} onDialogChange={() => {}}
      onChanged={() => {}} onDeleted={() => {}} {...props}
    />,
  );
}

describe('ElementActions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(paymentMethodApi.list).mockResolvedValue([]);
  });
  afterEach(() => cleanup());

  it('uses the noun in the buttons, the delete prompt and the errors', async () => {
    vi.mocked(tripApi.deleteElement).mockRejectedValue('nope');
    const onError = vi.fn();
    const onConfirmingDeleteChange = vi.fn();
    renderActions({ confirmingDelete: true, onError, onConfirmingDeleteChange });
    expect(screen.getByRole('button', { name: 'Cancel rental' })).toBeTruthy();
    expect(screen.getByText('Delete this car rental?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onError).toHaveBeenLastCalledWith('Failed to delete car rental'));
    expect(onConfirmingDeleteChange).toHaveBeenCalledWith(false);
  });

  it('reports an open booking dialog', async () => {
    const onDialogChange = vi.fn();
    renderActions({ onDialogChange });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel rental' }));
    expect(await screen.findByRole('dialog', { name: 'Cancel booking R-1' })).toBeTruthy();
    expect(onDialogChange).toHaveBeenLastCalledWith(true);
  });

  it('duplicates and dismisses', async () => {
    const copy = { ...element, id: 'c2' };
    vi.mocked(tripApi.duplicateElement).mockResolvedValue(copy);
    vi.mocked(tripApi.dismissElement).mockResolvedValue({} as any);
    const onDuplicated = vi.fn();
    const onChanged = vi.fn();
    renderActions({ booking: { ...booking, status: 'planned' }, onDuplicated, onChanged });
    expect(screen.getByText('Planned')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(onDuplicated).toHaveBeenCalledWith(copy));
    await userEvent.click(screen.getByRole('button', { name: 'Not booking this' }));
    await waitFor(() => expect(tripApi.dismissElement).toHaveBeenCalledWith('t1', 'c1'));
    expect(onChanged).toHaveBeenCalled();
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/ElementActions.test.tsx', // Lifecycle buttons, delete confirm and booking modals (stays and cars)
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/ElementActions.test.tsx`
Expected: FAIL (cannot find `../components/ElementActions`).

- [ ] **Step 3: Create `client/src/components/ElementActions.tsx`**

```tsx
import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Group, Text } from '@mantine/core';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CancelBookingModal } from './CancelBookingModal';
import { MarkBookedModal } from './MarkBookedModal';
import { RebookModal } from './RebookModal';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, elementStatus } from '../utils/elementStatus';
import { previousBookingLine } from '../utils/bookingChain';

interface ElementActionsProps {
  tripId: string;
  /** A stay or car rental. */
  element: TripElement;
  booking: Booking | null;
  participants: TripParticipant[];
  /** "stay" or "car rental": "Delete this stay?", "Failed to duplicate stay". */
  noun: string;
  /** "Cancel stay" or "Cancel rental". */
  cancelLabel: string;
  /** The parent's trash icon opens the inline delete confirmation. */
  confirmingDelete: boolean;
  onConfirmingDeleteChange: (confirming: boolean) => void;
  /** The parent shows errors inline; null clears them. */
  onError: (message: string | null) => void;
  /** True while the cancel, rebook or mark booked dialog is open. */
  onDialogChange: (open: boolean) => void;
  onChanged: () => Promise<void> | void;
  onDeleted: () => Promise<void> | void;
  onDuplicated?: (created: TripElement) => Promise<void> | void;
}

type Dialog = 'cancel' | 'rebook' | 'book' | null;

// The status badge, lifecycle buttons, delete confirmation and booking dialogs of a single-booking element.
export function ElementActions({
  tripId, element, booking, participants, noun, cancelLabel, confirmingDelete, onConfirmingDeleteChange, onError, onDialogChange,
  onChanged, onDeleted, onDuplicated,
}: ElementActionsProps) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const onDialogChangeRef = useRef(onDialogChange);
  onDialogChangeRef.current = onDialogChange;
  useEffect(() => {
    onDialogChangeRef.current(dialog !== null);
  }, [dialog]);

  const status = elementStatus(element, booking ? [booking] : []);
  const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

  const remove = async () => {
    try {
      setDeleting(true);
      onError(null);
      await tripApi.deleteElement(tripId, element.id);
      await onDeleted();
    } catch (err) {
      onConfirmingDeleteChange(false);
      onError(message(err, `Failed to delete ${noun}`));
    } finally {
      setDeleting(false);
    }
  };

  // Runs one lifecycle action, showing its error inline.
  const run = async (name: string, action: () => Promise<unknown>, fallback: string) => {
    try {
      setBusy(name);
      onError(null);
      onConfirmingDeleteChange(false);
      await action();
    } catch (err) {
      onError(message(err, fallback));
    } finally {
      setBusy(null);
    }
  };

  const dismiss = () => run('dismiss', async () => {
    await tripApi.dismissElement(tripId, element.id);
    await onChanged();
  }, `Failed to update ${noun}`);

  const restore = () => run('restore', async () => {
    await tripApi.restoreElement(tripId, element.id);
    await onChanged();
  }, `Failed to restore ${noun}`);

  const undoCancel = () => run('uncancel', async () => {
    if (!booking) return;
    await tripApi.uncancelBooking(tripId, booking.id);
    await onChanged();
  }, 'Failed to undo cancel');

  const duplicate = () => run('duplicate', async () => {
    const created = await tripApi.duplicateElement(tripId, element.id);
    await onDuplicated?.(created);
  }, `Failed to duplicate ${noun}`);

  const dialogDone = async () => {
    setDialog(null);
    await onChanged();
  };

  return (
    <>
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
            <Button size="compact-xs" variant="light" color="red" onClick={() => setDialog('cancel')}>{cancelLabel}</Button>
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
          <Text size="sm">{`Delete this ${noun}?`}</Text>
          <Button size="compact-xs" color="red" onClick={remove} loading={deleting}>Confirm</Button>
          <Button size="compact-xs" variant="default" onClick={() => onConfirmingDeleteChange(false)}>Cancel</Button>
        </Group>
      )}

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
    </>
  );
}
```

- [ ] **Step 4: Run the new test**

Run: `npx vitest --run client/src/__tests__/ElementActions.test.tsx`
Expected: PASS.

- [ ] **Step 5: Use it in `LodgingDetailsTab`**

Replace the whole content of `client/src/components/LodgingDetailsTab.tsx` with:

```tsx
import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Anchor, Button, Group, Stack, Text } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { Booking, TripDestination, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { LodgingStayForm } from './LodgingStayForm';
import { ElementActions } from './ElementActions';
import { StayDraft, isStayDraftDirty, stayDraftFromElement, stayPayload, validateStayDraft } from '../utils/stayDraft';
import { amenitiesLabel, cancelDeadlineState, cancelLabel, couponsLabel, formatQuotePrice, formatTime } from '../utils/lodging';
import { duesLine } from '../utils/priceEntry';
import { formatNights, nightsBetween } from '../utils/tripDates';
import { elementStatus, isArchived } from '../utils/elementStatus';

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

// "Quote $747 total · $111/nt · <rate options>"; '' when no quote part is set.
function priceLine(b: Booking): string {
  const total = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const nightly = formatQuotePrice(b.advertisedRateCash, b.advertisedRatePoints);
  const parts = [total ? `${total} total` : '', nightly ? `${nightly}/nt` : '', b.rateNotes?.trim() ?? ''].filter(Boolean);
  return parts.length ? `Quote ${parts.join(' · ')}` : '';
}

export function LodgingDetailsTab({
  tripId, element, booking, destinations, participants = [], onChanged, onDeleted, onDuplicated, onEditingChange, onDirtyChange,
}: LodgingDetailsTabProps) {
  const [draft, setDraft] = useState<StayDraft | null>(null);
  const [initialDraft, setInitialDraft] = useState<StayDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const status = elementStatus(element, booking ? [booking] : []);
  const archived = isArchived(status);
  const editing = draft !== null || dialogOpen;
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

      <ElementActions
        tripId={tripId} element={element} booking={booking} participants={participants} noun="stay" cancelLabel="Cancel stay"
        confirmingDelete={confirmingDelete} onConfirmingDeleteChange={setConfirmingDelete} onError={setError} onDialogChange={setDialogOpen}
        onChanged={onChanged} onDeleted={onDeleted} onDuplicated={onDuplicated}
      />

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
      {payment && status !== 'planned' && <Section title="What you'll pay"><Text size="sm">{payment}</Text></Section>}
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
    </Stack>
  );
}
```

The only behaviour moved is the `ElementActions` block; the modals now render right after the buttons rather than at the end. They are portals, so nothing moves on screen.

- [ ] **Step 6: Run the stay tests**

Run: `npx vitest --run client/src/__tests__/ElementActions.test.tsx client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: PASS, with no changes to `LodgingDetailsTab.test.tsx`.

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less.

- [ ] **Step 7: Commit**

```bash
git add client/src/components/ElementActions.tsx client/src/components/LodgingDetailsTab.tsx client/src/__tests__/ElementActions.test.tsx vitest.config.ts
git commit -m "refactor: move stay lifecycle actions into a shared ElementActions

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 15: Car rental form

**Files:**
- Create: `client/src/components/CarRentalForm.tsx`
- Create: `client/src/__tests__/CarRentalForm.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/CarRentalForm.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { CarRentalForm } from '../components/CarRentalForm';
import { tripApi } from '../api/tripApi';
import { CarDraft, emptyCarDraft } from '../utils/carDraft';
import { TripDestination, TripParticipant } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { createParticipant: vi.fn() } }));

const person = (id: string, displayName: string): TripParticipant => ({ id, tripId: 't1', displayName, createdAt: '' });
const travelers = [person('p1', 'Mom'), person('p2', 'Dad')];
const orlando: TripDestination = { id: 'd1', tripId: 't1', name: 'Orlando', color: null, position: 0, packingListId: 'l1', memberIds: [] };

let latest: CarDraft;
function Harness({ planned, showActualCar, destinations = [] }: { planned?: boolean; showActualCar?: boolean; destinations?: TripDestination[] }) {
  const [draft, setDraft] = useState<CarDraft>(emptyCarDraft);
  const [people, setPeople] = useState(travelers);
  latest = draft;
  return (
    <CarRentalForm
      tripId="t1" draft={draft} onChange={setDraft} destinations={destinations} participants={people} onParticipantsChanged={setPeople}
      planned={planned} showActualCar={showActualCar}
    />
  );
}

const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;

describe('CarRentalForm', { timeout: 30000 }, () => {
  beforeEach(() => vi.mocked(tripApi.createParticipant).mockReset());
  afterEach(() => cleanup());

  it('picks a class, drivers and a primary driver', async () => {
    renderWithMantine(<Harness />);
    await userEvent.click(radio("Agent's choice"));
    expect(latest.carClass).toBe('mystery');

    expect(screen.queryByRole('radio', { name: 'Primary driver: Mom' })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mom' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dad' }));
    expect(radio('Primary driver: Mom').checked).toBe(true);
    expect(radio('Primary driver: Dad').checked).toBe(false);
    await userEvent.click(radio('Primary driver: Dad'));
    expect(latest.drivers).toEqual([{ participantId: 'p1', isPrimary: false }, { participantId: 'p2', isPrimary: true }]);
  });

  it('adds a new traveler as a driver, reusing a matching name', async () => {
    vi.mocked(tripApi.createParticipant).mockResolvedValue(person('p3', 'Grandma'));
    renderWithMantine(<Harness />);
    await userEvent.type(screen.getByLabelText('+ New traveler'), 'Grandma');
    await userEvent.click(screen.getByRole('button', { name: 'Add driver' }));
    await waitFor(() => expect(tripApi.createParticipant).toHaveBeenCalledWith('t1', { displayName: 'Grandma' }));
    expect((await screen.findByRole('checkbox', { name: 'Grandma' }) as HTMLInputElement).checked).toBe(true);
    expect(latest.drivers).toEqual([{ participantId: 'p3', isPrimary: true }]);
    expect((screen.getByLabelText('+ New traveler') as HTMLInputElement).value).toBe('');

    await userEvent.type(screen.getByLabelText('+ New traveler'), ' mom ');
    await userEvent.click(screen.getByRole('button', { name: 'Add driver' }));
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Mom' }) as HTMLInputElement).checked).toBe(true));
    expect(tripApi.createParticipant).toHaveBeenCalledTimes(1);
  });

  it('shows the airport code for airport locations only', async () => {
    renderWithMantine(<Harness />);
    expect(screen.queryByLabelText('Pickup airport')).toBeNull();
    await userEvent.click(radio('On airport'));
    await userEvent.type(screen.getByLabelText('Pickup airport'), 'mco');
    expect(latest).toMatchObject({ pickupLocationType: 'on_airport', pickupAirportCode: 'MCO' });
    await userEvent.click(radio('Shuttle'));
    expect(screen.getByLabelText('Pickup airport')).toBeTruthy();
    await userEvent.click(radio('Not airport'));
    expect(screen.queryByLabelText('Pickup airport')).toBeNull();
  });

  it('defaults the return date and shows return fields for a one-way rental', async () => {
    renderWithMantine(<Harness />);
    fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: '2027-03-01' } });
    expect((screen.getByLabelText('Return date') as HTMLInputElement).value).toBe('2027-03-02');
    expect(screen.queryByLabelText('Return address')).toBeNull();
    const same = screen.getByRole('checkbox', { name: 'Return to the same location' }) as HTMLInputElement;
    expect(same.checked).toBe(true);
    await userEvent.click(same);
    expect(screen.getByLabelText('Return address')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Return location' })).toBeTruthy();
    expect(latest.returnSameAsPickup).toBe(false);
  });

  it('uses the car booking wording, and hides booking and cancellation when planned', () => {
    renderWithMantine(<Harness />);
    expect(screen.getByLabelText('Rental confirmation #')).toBeTruthy();
    expect(screen.getByLabelText('Daily (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Due at pickup (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Cancel by date')).toBeTruthy();
    expect(screen.queryByLabelText('Actual make and model')).toBeNull();
    cleanup();
    renderWithMantine(<Harness planned />);
    expect(screen.queryByLabelText('Rental confirmation #')).toBeNull();
    expect(screen.queryByLabelText('Cancel by date')).toBeNull();
    expect(screen.queryByText("What you'll pay")).toBeNull();
    expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
  });

  it('shows the actual car and the destination when asked', () => {
    renderWithMantine(<Harness showActualCar destinations={[orlando]} />);
    expect(screen.getByLabelText('Actual make and model')).toBeTruthy();
    expect(screen.getByLabelText('Color')).toBeTruthy();
    expect(screen.getByLabelText('Plate')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Destination' })).toBeTruthy();
    cleanup();
    renderWithMantine(<Harness />);
    expect(screen.queryByRole('textbox', { name: 'Destination' })).toBeNull();
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/CarRentalForm.test.tsx', // Car form: class, drivers, locations, one-way, planned
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/CarRentalForm.test.tsx`
Expected: FAIL (cannot find `../components/CarRentalForm`).

- [ ] **Step 3: Create `client/src/components/CarRentalForm.tsx`**

```tsx
import { useId, useState } from 'react';
import {
  Autocomplete, Button, Checkbox, Chip, Group, Radio, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput, Textarea,
} from '@mantine/core';
import { CarClass, CarLocationType, TripDestination, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CarDraft, setPrimaryDriver, toggleDriver, withPickupDate, withReturnSameAsPickup } from '../utils/carDraft';
import { CAR_CLASS_OPTIONS, CAR_LOCATION_TYPE_OPTIONS, RENTAL_COMPANIES } from '../utils/carRental';
import { CAR_LABELS } from '../utils/bookingLabels';
import { BookingSection, CancellationSection, FormSection as Section, PriceSection } from './BookingFields';

interface CarRentalFormProps {
  tripId: string;
  draft: CarDraft;
  onChange: (draft: CarDraft) => void;
  destinations: TripDestination[];
  participants: TripParticipant[];
  /** Called after "+ New traveler" adds someone to the trip. */
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  /** A car being considered: no booking or cancellation fields, and only the quote part of the price. */
  planned?: boolean;
  /** The car actually received; shown when editing, not when adding. */
  showActualCar?: boolean;
}

const LOCATION_OPTIONS = [...CAR_LOCATION_TYPE_OPTIONS, { value: '', label: 'Unset' }];

export function CarRentalForm({
  tripId, draft, onChange, destinations, participants, onParticipantsChanged, planned = false, showActualCar = false,
}: CarRentalFormProps) {
  const uid = useId();
  const [newDriver, setNewDriver] = useState('');
  const [addingDriver, setAddingDriver] = useState(false);
  const [driverError, setDriverError] = useState<string | null>(null);
  const set = <K extends keyof CarDraft>(key: K, value: CarDraft[K]) => onChange({ ...draft, [key]: value });

  // Adds a trip traveler (or reuses one with the same name) and checks them as a driver.
  const addDriver = async () => {
    const name = newDriver.trim();
    if (!name) return;
    const existing = participants.find(p => p.displayName.trim().toLowerCase() === name.toLowerCase());
    try {
      setAddingDriver(true);
      setDriverError(null);
      const person = existing ?? await tripApi.createParticipant(tripId, { displayName: name });
      if (!existing) onParticipantsChanged([...participants, person]);
      onChange({ ...draft, drivers: toggleDriver(draft.drivers, person.id, true) });
      setNewDriver('');
    } catch (err) {
      setDriverError(err instanceof Error ? err.message : 'Failed to add traveler');
    } finally {
      setAddingDriver(false);
    }
  };

  const location = (side: 'pickup' | 'return') => {
    const label = side === 'pickup' ? 'Pickup' : 'Return';
    const typeKey = `${side}LocationType` as const;
    const codeKey = `${side}AirportCode` as const;
    const addressKey = `${side}Address` as const;
    const phoneKey = `${side}Phone` as const;
    const type = draft[typeKey];
    return (
      <>
        <SegmentedControl
          aria-label={`${label} location`} fullWidth size="xs" data={LOCATION_OPTIONS}
          value={type ?? ''} onChange={value => set(typeKey, (value || null) as CarLocationType | null)}
        />
        {(type === 'on_airport' || type === 'shuttle') && (
          <TextInput id={`${uid}-${side}-airport`} label={`${label} airport`} placeholder="e.g. MCO" maxLength={4}
            value={draft[codeKey]} onChange={e => set(codeKey, e.currentTarget.value.toUpperCase())} />
        )}
        <Textarea id={`${uid}-${side}-address`} label={`${label} address`} autosize minRows={1}
          value={draft[addressKey]} onChange={e => set(addressKey, e.currentTarget.value)} />
        <TextInput id={`${uid}-${side}-phone`} label={`${label} phone`} type="tel"
          value={draft[phoneKey]} onChange={e => set(phoneKey, e.currentTarget.value)} />
      </>
    );
  };

  return (
    <>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        <div>
          <Section title="Car">
            <Autocomplete id={`${uid}-company`} label="Rental company" data={RENTAL_COMPANIES}
              value={draft.name} onChange={value => set('name', value)} />
            <div>
              <Text size="sm" fw={500} mb={4}>Car class</Text>
              <Chip.Group value={draft.carClass ?? ''} onChange={value => set('carClass', (value || null) as CarClass | null)}>
                <Group gap={6}>
                  {CAR_CLASS_OPTIONS.map(o => <Chip key={o.value} value={o.value} size="xs">{o.label}</Chip>)}
                </Group>
              </Chip.Group>
            </div>
            <TextInput id={`${uid}-model`} label="Example model" placeholder="e.g. Toyota Corolla or similar"
              value={draft.exampleModel} onChange={e => set('exampleModel', e.currentTarget.value)} />
            <div>
              <Text size="sm" fw={500} mb={4}>Drivers</Text>
              <Stack gap={4}>
                {participants.map(p => {
                  const driver = draft.drivers.find(d => d.participantId === p.id);
                  return (
                    <Group key={p.id} gap="md" wrap="nowrap">
                      <Checkbox label={p.displayName} checked={Boolean(driver)}
                        onChange={e => set('drivers', toggleDriver(draft.drivers, p.id, e.currentTarget.checked))} />
                      {driver && (
                        <Radio size="xs" label="Primary" aria-label={`Primary driver: ${p.displayName}`} checked={driver.isPrimary}
                          onChange={() => set('drivers', setPrimaryDriver(draft.drivers, p.id))} />
                      )}
                    </Group>
                  );
                })}
              </Stack>
              <Group gap="xs" mt="xs" align="flex-end" wrap="nowrap">
                <TextInput id={`${uid}-new-driver`} label="+ New traveler" placeholder="Name" style={{ flex: 1 }} value={newDriver}
                  onChange={e => setNewDriver(e.currentTarget.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void addDriver();
                    }
                  }} />
                <Button size="xs" variant="light" onClick={addDriver} loading={addingDriver} disabled={!newDriver.trim()}>Add driver</Button>
              </Group>
              {driverError && <Text size="xs" c="red" mt={4}>{driverError}</Text>}
            </div>
            {destinations.length > 0 && (
              <Select
                id={`${uid}-destination`} label="Destination" placeholder="None" clearable
                data={destinations.map(d => ({ value: d.id, label: d.name }))}
                value={draft.destinationId} onChange={value => set('destinationId', value)}
              />
            )}
          </Section>

          <Section title="Pickup">
            <Group grow gap="xs" align="flex-start">
              <TextInput id={`${uid}-pickup-date`} label="Pickup date" type="date" value={draft.pickupDate}
                onChange={e => onChange(withPickupDate(draft, e.currentTarget.value))} />
              <TextInput id={`${uid}-pickup-time`} label="Pickup time" type="time" value={draft.pickupTime}
                onChange={e => set('pickupTime', e.currentTarget.value)} />
            </Group>
            {location('pickup')}
          </Section>

          <Section title="Return">
            <Group grow gap="xs" align="flex-start">
              <TextInput id={`${uid}-return-date`} label="Return date" type="date" value={draft.returnDate}
                onChange={e => set('returnDate', e.currentTarget.value)} />
              <TextInput id={`${uid}-return-time`} label="Return time" type="time" value={draft.returnTime}
                onChange={e => set('returnTime', e.currentTarget.value)} />
            </Group>
            <Checkbox label="Return to the same location" checked={draft.returnSameAsPickup}
              onChange={e => onChange(withReturnSameAsPickup(draft, e.currentTarget.checked))} />
            {!draft.returnSameAsPickup && location('return')}
          </Section>
        </div>

        <div>
          {!planned && <BookingSection draft={draft} onChange={onChange} labels={CAR_LABELS} />}
          <PriceSection draft={draft} onChange={onChange} labels={CAR_LABELS} planned={planned} />
          {!planned && <CancellationSection draft={draft} onChange={onChange} labels={CAR_LABELS} />}
          {showActualCar && (
            <Section title="Actual car">
              <TextInput id={`${uid}-actual-model`} label="Actual make and model" value={draft.actualMakeModel}
                onChange={e => set('actualMakeModel', e.currentTarget.value)} />
              <Group grow gap="xs" align="flex-start">
                <TextInput id={`${uid}-actual-color`} label="Color" value={draft.actualColor} onChange={e => set('actualColor', e.currentTarget.value)} />
                <TextInput id={`${uid}-actual-plate`} label="Plate" value={draft.actualPlate} onChange={e => set('actualPlate', e.currentTarget.value)} />
              </Group>
            </Section>
          )}
        </div>
      </SimpleGrid>

      <Textarea id={`${uid}-notes`} mt="sm" label="Notes" autosize minRows={1} value={draft.notes} onChange={e => set('notes', e.currentTarget.value)} />
    </>
  );
}
```

- [ ] **Step 4: Run the test and the type-check**

Run: `npx vitest --run client/src/__tests__/CarRentalForm.test.tsx`
Expected: PASS.

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/CarRentalForm.tsx client/src/__tests__/CarRentalForm.test.tsx vitest.config.ts
git commit -m "feat: car rental form

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 16: Add car rental dialog

**Files:**
- Create: `client/src/components/AddCarRentalDialog.tsx`
- Create: `client/src/__tests__/AddCarRentalDialog.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/AddCarRentalDialog.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { AddCarRentalDialog } from '../components/AddCarRentalDialog';
import { tripApi } from '../api/tripApi';
import { TripParticipant } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { createElement: vi.fn(), createParticipant: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

const mom: TripParticipant = { id: 'p1', tripId: 't1', displayName: 'Mom', createdAt: '' };

function renderDialog(props: Partial<React.ComponentProps<typeof AddCarRentalDialog>> = {}) {
  return renderWithMantine(
    <AddCarRentalDialog tripId="t1" opened destinations={[]} participants={[mom]} onParticipantsChanged={() => {}}
      onClose={() => {}} onCreated={() => {}} {...props} />,
  );
}

const fill = async () => {
  await userEvent.type(screen.getByLabelText('Rental company'), 'Hertz');
  fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: '2027-03-01' } });
};

describe('AddCarRentalDialog', { timeout: 30000 }, () => {
  beforeEach(() => vi.mocked(tripApi.createElement).mockReset());
  afterEach(() => cleanup());

  it('requires a rental company', async () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Add car rental' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save car rental' }));
    expect(await screen.findByText('Rental company is required')).toBeTruthy();
    expect(tripApi.createElement).not.toHaveBeenCalled();
  });

  it('creates a booked Expedia car paid at pickup, without a payment', async () => {
    const created = { id: 'c1', elementType: 'car_rental', name: 'Hertz' };
    vi.mocked(tripApi.createElement).mockResolvedValue(created as any);
    const onCreated = vi.fn();
    renderDialog({ onCreated });
    await fill();
    await userEvent.click(screen.getByRole('radio', { name: "Agent's choice" }));
    await userEvent.click(screen.getByRole('radio', { name: 'On airport' }));
    await userEvent.type(screen.getByLabelText('Pickup airport'), 'MCO');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mom' }));
    await userEvent.type(screen.getByLabelText('Booking site'), 'Expedia');
    fireEvent.change(screen.getByLabelText('Due at pickup (cash)'), { target: { value: '380' } });
    expect(screen.queryByLabelText('Actual make and model')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save car rental' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created));
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload).toMatchObject({
      elementType: 'car_rental', name: 'Hertz',
      typeSpecificData: {
        carClass: 'mystery', pickupDate: '2027-03-01', returnDate: '2027-03-02', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO',
        returnSameAsPickup: true, drivers: [{ participantId: 'p1', isPrimary: true }],
      },
      booking: { bookingSite: 'Expedia', dueLaterCash: 380 },
    });
    expect(payload.booking).not.toHaveProperty('status');
    expect(payload.firstTransaction).toBeUndefined();
  });

  it('creates a planned car with only the quote', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'c1' } as any);
    renderDialog();
    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    expect(screen.queryByLabelText('Rental confirmation #')).toBeNull();
    await fill();
    fireEvent.change(screen.getByLabelText('Total (cash)'), { target: { value: '380' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save car rental' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.booking).toMatchObject({ status: 'planned', bookingSite: null, confirmationNumber: null, advertisedPriceCash: 380 });
    expect(payload.firstTransaction).toBeUndefined();
  });

  it('asks before discarding typed values', async () => {
    const onClose = vi.fn();
    renderDialog({ onClose });
    await userEvent.type(screen.getByLabelText('Rental company'), 'Avis');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows server errors inline', async () => {
    vi.mocked(tripApi.createElement).mockRejectedValue(new Error('Traveler not found'));
    renderDialog();
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Save car rental' }));
    expect(await screen.findByText('Traveler not found')).toBeTruthy();
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/AddCarRentalDialog.test.tsx', // Add car rental: booked/planned, payload, discard guard
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/AddCarRentalDialog.test.tsx`
Expected: FAIL (cannot find `../components/AddCarRentalDialog`).

- [ ] **Step 3: Create `client/src/components/AddCarRentalDialog.tsx`**

```tsx
import { useRef, useState } from 'react';
import { Alert, Button, Group, Modal, SegmentedControl, Stack } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { tripApi } from '../api/tripApi';
import { TripDestination, TripElement, TripParticipant } from '../types/trip';
import { CarRentalForm } from './CarRentalForm';
import { carPayload, emptyCarDraft, isCarDraftDirty, validateCarDraft } from '../utils/carDraft';
import { DiscardChangesModal } from './DiscardChangesModal';
import { FirstPaymentFields } from './FirstPaymentFields';
import { emptyFirstPayment, firstTransactionFor, toDues, validateFirstPayment } from '../utils/priceEntry';

type NewCarStatus = 'planned' | 'booked';

const STATUS_OPTIONS = [
  { label: 'Planned', value: 'planned' },
  { label: 'Booked', value: 'booked' },
];

interface AddCarRentalDialogProps {
  tripId: string;
  opened: boolean;
  destinations: TripDestination[];
  participants: TripParticipant[];
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  onClose: () => void;
  onCreated: (element: TripElement) => Promise<void> | void;
}

export function AddCarRentalDialog({
  tripId, opened, destinations, participants, onParticipantsChanged, onClose, onCreated,
}: AddCarRentalDialogProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState(emptyCarDraft);
  const [status, setStatus] = useState<NewCarStatus>('booked');
  const planned = status === 'planned';
  const [firstPayment, setFirstPayment] = useState(() => emptyFirstPayment());
  const initialFirstPayment = useRef(firstPayment);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const reset = () => {
    setStatus('booked');
    setDraft(emptyCarDraft());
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
    if (isCarDraftDirty(emptyCarDraft(), draft) || paymentChanged) setConfirmingDiscard(true);
    else closeNow();
  };

  const save = async () => {
    const problem = validateCarDraft(draft, status) ?? (planned ? null : validateFirstPayment(firstPayment));
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const firstTransaction = planned ? undefined : firstTransactionFor(firstPayment, toDues(draft.price));
      const created = await tripApi.createElement(tripId, {
        ...(planned ? carPayload(draft, 'planned') : carPayload(draft)),
        ...(firstTransaction ? { firstTransaction } : {}),
      });
      reset();
      await onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add car rental');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal opened={opened} onClose={handleClose} title="Add car rental" size="lg" fullScreen={isMobile}>
        {error && <Alert color="red" mb="sm">{error}</Alert>}
        <SegmentedControl
          aria-label="Booking status" fullWidth size="xs" mb="sm" data={STATUS_OPTIONS}
          value={status} onChange={value => setStatus(value as NewCarStatus)}
        />
        <CarRentalForm
          tripId={tripId} draft={draft} onChange={setDraft} destinations={destinations}
          participants={participants} onParticipantsChanged={onParticipantsChanged} planned={planned}
        />
        {!planned && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={toDues(draft.price)} />
          </Stack>
        )}
        <Group mt="md" justify="flex-end">
          <Button variant="default" onClick={handleClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>Save car rental</Button>
        </Group>
      </Modal>
      <DiscardChangesModal opened={confirmingDiscard} onKeepEditing={() => setConfirmingDiscard(false)} onDiscard={closeNow} />
    </>
  );
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest --run client/src/__tests__/AddCarRentalDialog.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/AddCarRentalDialog.tsx client/src/__tests__/AddCarRentalDialog.test.tsx vitest.config.ts
git commit -m "feat: add car rental dialog

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 17: Car details tab

**Files:**
- Create: `client/src/components/CarDetailsTab.tsx`
- Create: `client/src/__tests__/CarDetailsTab.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/CarDetailsTab.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { CarDetailsTab } from '../components/CarDetailsTab';
import { tripApi } from '../api/tripApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import { Booking, CarRentalDetails, TripElement, TripParticipant } from '../types/trip';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    updateElement: vi.fn(), deleteElement: vi.fn(), dismissElement: vi.fn(), restoreElement: vi.fn(), duplicateElement: vi.fn(),
    uncancelBooking: vi.fn(), cancelBooking: vi.fn(), rebookBooking: vi.fn(), markBooked: vi.fn(), createParticipant: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

const details: CarRentalDetails = {
  carClass: 'midsize', exampleModel: 'Toyota Corolla or similar',
  pickupDate: '2027-03-01', pickupTime: '10:30', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO',
  pickupAddress: '1 Airport Blvd\nOrlando, FL', pickupPhone: '+1 407',
  returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: '09:00',
  returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
  actualMakeModel: 'Toyota Camry', actualColor: 'Silver', actualPlate: 'ABC 1234',
  destinationId: 'd1', destinationName: 'Orlando',
  drivers: [{ participantId: 'p1', isPrimary: true }, { participantId: 'p2', isPrimary: false }],
};
const element: TripElement = {
  id: 'c1', tripId: 't1', elementType: 'car_rental', name: 'Hertz', sortPosition: 0, createdAt: '', updatedAt: '', notes: 'Gold counter',
  carRentalDetails: details, bookingId: 'b1',
};
const booking: Booking = {
  id: 'b1', tripId: 't1', confirmationNumber: 'R-1', advertisedPriceCash: 380, advertisedPricePoints: null, loyaltyProgram: 'Gold Plus',
  notes: null, createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
  bookingSite: 'Expedia', siteItineraryNumber: '72', advertisedRateCash: 95, rateNotes: 'Unlimited miles',
  dueLaterCash: 380, dueLaterNotes: 'Taxes at the counter', refundability: 'free', cancelBy: '2027-02-27',
};
const people: TripParticipant[] = [
  { id: 'p1', tripId: 't1', displayName: 'Jen', createdAt: '' },
  { id: 'p2', tripId: 't1', displayName: 'Mike', createdAt: '' },
];

function renderTab(props: Partial<React.ComponentProps<typeof CarDetailsTab>> = {}) {
  return renderWithMantine(
    <CarDetailsTab tripId="t1" element={element} booking={booking} destinations={[]} participants={people} onParticipantsChanged={() => {}}
      onChanged={() => {}} onDeleted={() => {}} onEditingChange={() => {}} onDirtyChange={() => {}} {...props} />,
  );
}

describe('CarDetailsTab', { timeout: 30000 }, () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(paymentMethodApi.list).mockResolvedValue([]);
  });
  afterEach(() => cleanup());

  it('shows the car, drivers, pickup and return', () => {
    renderTab();
    expect(screen.getByText('Mar 1 → Mar 5 · 4 days')).toBeTruthy();
    expect(screen.getByText('Midsize · Toyota Corolla or similar')).toBeTruthy();
    expect(screen.getByText('Drivers: Jen (primary), Mike')).toBeTruthy();
    expect(screen.getByText('Orlando')).toBeTruthy();
    expect(screen.getByText('Mon, Mar 1 · 10:30 AM')).toBeTruthy();
    expect(screen.getByText('MCO · On airport')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open in Maps' }).getAttribute('href')).toContain(encodeURIComponent('1 Airport Blvd'));
    expect(screen.getByRole('link', { name: '+1 407' }).getAttribute('href')).toBe('tel:+1 407');
    expect(screen.getByText('Fri, Mar 5 · 9:00 AM')).toBeTruthy();
    expect(screen.getByText('Same location')).toBeTruthy();
    expect(screen.getByText('Silver Toyota Camry · ABC 1234')).toBeTruthy();
    expect(screen.getByText('Gold counter')).toBeTruthy();
  });

  it('shows the booking with the car wording', () => {
    renderTab();
    expect(screen.getByText('Expedia 72 · Rental R-1')).toBeTruthy();
    expect(screen.getByText('Loyalty: Gold Plus')).toBeTruthy();
    expect(screen.getByText('Quote $380 total · $95/day · Unlimited miles')).toBeTruthy();
    expect(screen.getByText('Total $380.00 · At pickup $380.00 (Taxes at the counter)')).toBeTruthy();
    expect(screen.getByText('Free cancel until Feb 27')).toBeTruthy();
  });

  it('shows a one-way return location', () => {
    renderTab({ element: { ...element, carRentalDetails: { ...details, returnSameAsPickup: false, returnLocationType: 'shuttle', returnAirportCode: 'TPA' } } });
    expect(screen.queryByText('Same location')).toBeNull();
    expect(screen.getByText('TPA · Shuttle')).toBeTruthy();
  });

  it('edits and saves', async () => {
    vi.mocked(tripApi.updateElement).mockResolvedValue({} as any);
    const onChanged = vi.fn();
    const onDirtyChange = vi.fn();
    renderTab({ onChanged, onDirtyChange });
    await userEvent.click(screen.getByRole('button', { name: 'Edit car rental' }));
    expect((screen.getByLabelText('Actual make and model') as HTMLInputElement).value).toBe('Toyota Camry');
    await userEvent.clear(screen.getByLabelText('Plate'));
    await userEvent.type(screen.getByLabelText('Plate'), 'XYZ 9');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.updateElement).mock.calls[0][2] as any;
    expect(payload).not.toHaveProperty('elementType');
    expect(payload.typeSpecificData).toMatchObject({ actualPlate: 'XYZ 9', drivers: details.drivers });
    expect(payload.booking).toMatchObject({ confirmationNumber: 'R-1', dueLaterCash: 380 });
    expect(onChanged).toHaveBeenCalled();
  });

  it('confirms before deleting', async () => {
    vi.mocked(tripApi.deleteElement).mockResolvedValue(undefined as any);
    const onDeleted = vi.fn();
    renderTab({ onDeleted });
    await userEvent.click(screen.getByRole('button', { name: 'Delete car rental' }));
    expect(screen.getByText('Delete this car rental?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });

  it('booked car: Rebook and Cancel rental', async () => {
    renderTab();
    expect(screen.getByRole('button', { name: 'Rebook' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel rental' }));
    expect(await screen.findByRole('dialog', { name: 'Cancel booking R-1' })).toBeTruthy();
  });

  it('planned car: Mark as booked, and the edit form has no booking fields', async () => {
    renderTab({ booking: { ...booking, status: 'planned', confirmationNumber: null } });
    expect(screen.getByText('Planned')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark as booked' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel rental' })).toBeNull();
    expect(screen.queryByText("What you'll pay")).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Edit car rental' }));
    expect(screen.queryByLabelText('Rental confirmation #')).toBeNull();
    expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/CarDetailsTab.test.tsx', // Car details read view, edit, delete and lifecycle actions
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/CarDetailsTab.test.tsx`
Expected: FAIL (cannot find `../components/CarDetailsTab`).

- [ ] **Step 3: Create `client/src/components/CarDetailsTab.tsx`**

```tsx
import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Anchor, Button, Group, Stack, Text } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { Booking, CarLocationType, TripDestination, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CarRentalForm } from './CarRentalForm';
import { ElementActions } from './ElementActions';
import { CarDraft, carDraftFromElement, carPayload, isCarDraftDirty, validateCarDraft } from '../utils/carDraft';
import { actualCarLabel, carLine, driversLabel, locationLabel, rentalDays } from '../utils/carRental';
import { cancelDeadlineState, cancelLabel, couponsLabel, formatQuotePrice, formatTime } from '../utils/lodging';
import { duesLine } from '../utils/priceEntry';
import { shortDate } from '../utils/bookingRows';
import { CAR_LABELS } from '../utils/bookingLabels';
import { elementStatus, isArchived } from '../utils/elementStatus';

interface CarDetailsTabProps {
  tripId: string;
  element: TripElement;
  /** The car's active booking, or its last cancelled one (see `singleBooking`). */
  booking: Booking | null;
  destinations: TripDestination[];
  participants: TripParticipant[];
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  onChanged: () => Promise<void> | void;
  onDeleted: () => Promise<void> | void;
  onDuplicated?: (created: TripElement) => Promise<void> | void;
  onEditingChange: (editing: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
}

const DEADLINE_COLOR = { ok: 'green', soon: 'orange', passed: 'dimmed', none: undefined } as const;

// "Mon, Mar 1 · 10:30 AM".
function whenLabel(ymd: string | null | undefined, time: string | null | undefined): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const t = formatTime(time);
  return t ? `${date} · ${t}` : date;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase">{title}</Text>
      {children}
    </div>
  );
}

function Location({ type, code, address, phone }: {
  type: CarLocationType | null; code: string | null; address: string | null; phone: string | null;
}) {
  const label = locationLabel(type, code, null);
  return (
    <>
      {label && <Text size="sm">{label}</Text>}
      {address && (
        <div>
          <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{address}</Text>
          <Anchor size="sm" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noopener noreferrer">
            Open in Maps
          </Anchor>
        </div>
      )}
      {phone && <div><Anchor size="sm" href={`tel:${phone}`}>{phone}</Anchor></div>}
    </>
  );
}

function bookingLine(b: Booking): string {
  return [
    [b.bookingSite, b.siteItineraryNumber].filter(Boolean).join(' '),
    b.confirmationNumber ? `${CAR_LABELS.confirmationShort} ${b.confirmationNumber}` : '',
  ].filter(Boolean).join(' · ');
}

// "Quote $380 total · $95/day · <rate options>"; '' when no quote part is set.
function priceLine(b: Booking): string {
  const total = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const daily = formatQuotePrice(b.advertisedRateCash, b.advertisedRatePoints);
  const parts = [total ? `${total} total` : '', daily ? `${daily}${CAR_LABELS.rateSuffix}` : '', b.rateNotes?.trim() ?? ''].filter(Boolean);
  return parts.length ? `Quote ${parts.join(' · ')}` : '';
}

export function CarDetailsTab({
  tripId, element, booking, destinations, participants, onParticipantsChanged, onChanged, onDeleted, onDuplicated,
  onEditingChange, onDirtyChange,
}: CarDetailsTabProps) {
  const [draft, setDraft] = useState<CarDraft | null>(null);
  const [initialDraft, setInitialDraft] = useState<CarDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const status = elementStatus(element, booking ? [booking] : []);
  const archived = isArchived(status);
  const editing = draft !== null || dialogOpen;
  const dirty = Boolean(draft && initialDraft && isCarDraftDirty(initialDraft, draft));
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

  const c = element.carRentalDetails ?? null;

  const startEdit = () => {
    const start = carDraftFromElement(element, booking);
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
    const problem = validateCarDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const { elementType: _type, ...payload } = carPayload(draft);
      await tripApi.updateElement(tripId, element.id, payload);
      stopEdit();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save car rental');
    } finally {
      setSaving(false);
    }
  };

  if (draft) {
    return (
      <Stack gap={0}>
        {error && <Alert color="red" mb="xs">{error}</Alert>}
        <CarRentalForm
          tripId={tripId} draft={draft} onChange={setDraft} destinations={destinations}
          participants={participants} onParticipantsChanged={onParticipantsChanged} planned={status === 'planned'} showActualCar
        />
        <Group mt="sm" justify="flex-end">
          <Button variant="default" size="xs" onClick={stopEdit}>Cancel</Button>
          <Button size="xs" onClick={save} loading={saving}>Save</Button>
        </Group>
      </Stack>
    );
  }

  const days = rentalDays(c);
  const range = c?.pickupDate && c?.returnDate ? `${shortDate(c.pickupDate)} → ${shortDate(c.returnDate)}` : '';
  const car = carLine(c);
  const drivers = driversLabel(c?.drivers, participants);
  const destinationName = c?.destinationName ?? destinations.find(d => d.id === c?.destinationId)?.name ?? null;
  const actual = actualCarLabel(c);
  const refs = booking ? bookingLine(booking) : '';
  const price = booking ? priceLine(booking) : '';
  const payment = booking ? duesLine(booking, { withTotal: true, later: CAR_LABELS.later }) : '';
  const cancel = cancelLabel(booking);
  const deadline = status === 'booked' ? cancelDeadlineState(booking?.cancelBy ?? null) : 'none';
  const coupons = couponsLabel(booking?.coupons);

  return (
    <Stack gap="sm">
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Text fw={600}>{range}{days ? ` · ${days} day${days === 1 ? '' : 's'}` : ''}</Text>
        <Group gap={2} wrap="nowrap">
          {!archived && (
            <ActionIcon variant="subtle" size="lg" aria-label="Edit car rental" onClick={startEdit}>
              <IconPencil size={16} />
            </ActionIcon>
          )}
          <ActionIcon variant="subtle" color="red" size="lg" aria-label="Delete car rental" onClick={() => setConfirmingDelete(true)}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      </Group>

      <ElementActions
        tripId={tripId} element={element} booking={booking} participants={participants} noun="car rental" cancelLabel="Cancel rental"
        confirmingDelete={confirmingDelete} onConfirmingDeleteChange={setConfirmingDelete} onError={setError} onDialogChange={setDialogOpen}
        onChanged={onChanged} onDeleted={onDeleted} onDuplicated={onDuplicated}
      />

      {(car || drivers || destinationName) && (
        <Section title="Car">
          {car && <Text size="sm">{car}</Text>}
          {drivers && <Text size="sm">{`Drivers: ${drivers}`}</Text>}
          {destinationName && <Text size="sm"><Text span c="dimmed">Destination: </Text>{destinationName}</Text>}
        </Section>
      )}
      {c && (
        <Section title="Pickup">
          {c.pickupDate && <Text size="sm">{whenLabel(c.pickupDate, c.pickupTime)}</Text>}
          <Location type={c.pickupLocationType} code={c.pickupAirportCode} address={c.pickupAddress} phone={c.pickupPhone} />
        </Section>
      )}
      {c && (
        <Section title="Return">
          {c.returnDate && <Text size="sm">{whenLabel(c.returnDate, c.returnTime)}</Text>}
          {c.returnSameAsPickup
            ? <Text size="sm" c="dimmed">Same location</Text>
            : <Location type={c.returnLocationType} code={c.returnAirportCode} address={c.returnAddress} phone={c.returnPhone} />}
        </Section>
      )}
      {actual && <Section title="Actual car"><Text size="sm">{actual}</Text></Section>}

      {(refs || booking?.loyaltyProgram) && (
        <Section title="Booking">
          {refs && <Text size="sm">{refs}</Text>}
          {booking?.loyaltyProgram && <Text size="sm">{`Loyalty: ${booking.loyaltyProgram}`}</Text>}
        </Section>
      )}
      {price && <Section title="Price"><Text size="sm">{price}</Text></Section>}
      {payment && status !== 'planned' && <Section title="What you'll pay"><Text size="sm">{payment}</Text></Section>}
      {(cancel || booking?.cancellationPolicy) && (
        <Section title="Cancellation">
          {cancel && (
            <Text size="sm" c={DEADLINE_COLOR[deadline]} td={deadline === 'passed' ? 'line-through' : undefined}>{cancel}</Text>
          )}
          {booking?.cancellationPolicy && <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-line' }}>{booking.cancellationPolicy}</Text>}
        </Section>
      )}
      {coupons && <Text size="sm">{coupons}</Text>}
      {element.notes && <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{element.notes}</Text>}
    </Stack>
  );
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest --run client/src/__tests__/CarDetailsTab.test.tsx`
Expected: PASS. (The Mark as booked dialog's car fields are covered in Task 19.)

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/CarDetailsTab.tsx client/src/__tests__/CarDetailsTab.test.tsx vitest.config.ts
git commit -m "feat: car rental details tab

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 18: Cars section on the trip page

**Files:**
- Create: `client/src/components/CarRentalSection.tsx` (reuses `LodgingSection.module.css`)
- Create: `client/src/__tests__/CarRentalSection.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/CarRentalSection.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { CarRentalSection } from '../components/CarRentalSection';
import { CarRow } from '../utils/carRows';

const rows: CarRow[] = [
  { id: 'c1', name: 'Hertz · Midsize', pickupDate: '2027-03-01', dateLabel: 'Mar 1 → Mar 5 · 4 days', days: 4, locationLabel: 'MCO · On airport',
    priceLabel: '$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)', confirmation: '72 / R-1', status: 'booked',
    destination: { name: 'Orlando', color: '#ff8800' }, deadline: { label: 'Free cancel until Feb 27', state: 'soon' },
    paid: 'Paid $350.00', remaining: 'Remaining $62.00 at pickup' },
  { id: 'c2', name: 'Fox', pickupDate: '2027-03-05', dateLabel: 'Mar 5 → Mar 6 · 1 day', days: 1, locationLabel: 'MCO → TPA · Shuttle',
    priceLabel: 'Quote $95 ($95/day)', confirmation: '—', status: 'planned', destination: null, deadline: null, paid: null, remaining: null },
  { id: 'c3', name: 'Avis', pickupDate: '2027-03-07', dateLabel: '', days: null, locationLabel: '',
    priceLabel: '—', confirmation: '—', status: 'cancelled', destination: null, deadline: null, paid: null, remaining: null },
];

describe('CarRentalSection', () => {
  afterEach(() => cleanup());

  it('renders the band, rows and sub-lines', () => {
    renderWithMantine(<CarRentalSection rows={rows} totalLabel="$412.00" paidLabel="$350.00" onOpen={() => {}} />);
    const section = screen.getByRole('region', { name: 'Cars' });
    expect(within(section).getByText(/Cars \(2\)/)).toBeTruthy();
    expect(within(section).getByText('Total $412.00 · Paid $350.00')).toBeTruthy();
    const first = within(section).getByRole('button', { name: 'Open Hertz · Midsize' });
    expect(within(first).getByText('Mar 1 → Mar 5 · 4 days')).toBeTruthy();
    expect(within(first).getByText('$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)')).toBeTruthy();
    expect(within(first).getByText('72 / R-1')).toBeTruthy();
    expect(within(first).getByText('MCO · On airport')).toBeTruthy();
    expect(within(first).getByText('Orlando')).toBeTruthy();
    expect(within(first).getByText('Free cancel until Feb 27').getAttribute('data-state')).toBe('soon');
    expect(within(first).getByText('Paid $350.00')).toBeTruthy();
    expect(within(first).getByText('Remaining $62.00 at pickup')).toBeTruthy();
    const second = within(section).getByRole('button', { name: 'Open Fox' });
    expect(within(second).getByText('Planned')).toBeTruthy();
    expect(within(second).getByText('MCO → TPA · Shuttle')).toBeTruthy();
  });

  it('hides archived cars until asked', () => {
    renderWithMantine(<CarRentalSection rows={rows} totalLabel="" onOpen={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Open Avis' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }));
    expect(screen.getByRole('button', { name: 'Open Avis' })).toBeTruthy();
  });

  it('opens on click and Enter', () => {
    const onOpen = vi.fn();
    renderWithMantine(<CarRentalSection rows={rows} totalLabel="" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Hertz · Midsize' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open Fox' }), { key: 'Enter' });
    expect(onOpen.mock.calls).toEqual([['c1'], ['c2']]);
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/CarRentalSection.test.tsx', // Trip page Cars section
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/CarRentalSection.test.tsx`
Expected: FAIL (cannot find `../components/CarRentalSection`).

- [ ] **Step 3: Create `client/src/components/CarRentalSection.tsx`**

```tsx
import { KeyboardEvent, useState } from 'react';
import { Badge, Button, Text } from '@mantine/core';
import { IconCar } from '@tabler/icons-react';
import { CarRow } from '../utils/carRows';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, isArchived } from '../utils/elementStatus';
import classes from './LodgingSection.module.css';

interface CarRentalSectionProps {
  rows: CarRow[];
  totalLabel: string;
  /** Paid across the section's bookings; '' hides it. */
  paidLabel?: string;
  onOpen: (elementId: string) => void;
}

// The trip page's Cars section; same layout as Lodging, with the pickup location on the sub-line.
export function CarRentalSection({ rows, totalLabel, paidLabel = '', onOpen }: CarRentalSectionProps) {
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

  const renderRow = (row: CarRow, index: number) => (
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
      </span>
      {(row.locationLabel || row.destination || row.deadline || row.paid || row.remaining) && (
        <span className={classes.sub}>
          {row.locationLabel && <span>{row.locationLabel}</span>}
          {row.destination && (
            <Badge size="sm" variant="light" tt="none" color={row.destination.color ?? 'gray'}>{row.destination.name}</Badge>
          )}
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
    <section aria-label="Cars" className={classes.section}>
      <div className={classes.band}>
        <Text fw={700} className={classes.bandTitle}>
          <IconCar size={16} aria-hidden /> Cars ({active.length})
        </Text>
        {summary && <Text size="sm" c="dimmed">{summary}</Text>}
      </div>

      <div className={`${classes.grid} ${classes.columns}`} aria-hidden>
        <span className={classes.name}>Car</span>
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

- [ ] **Step 4: Run the test**

Run: `npx vitest --run client/src/__tests__/CarRentalSection.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add client/src/components/CarRentalSection.tsx client/src/__tests__/CarRentalSection.test.tsx vitest.config.ts
git commit -m "feat: trip page Cars section

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 19: Mark booked and rebook for cars

**Files:**
- Modify: `client/src/utils/newBookingDraft.ts`
- Modify: `client/src/components/NewBookingFields.tsx`
- Create: `client/src/__tests__/NewBookingFields.car.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

Create `client/src/__tests__/NewBookingFields.car.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { Booking, TripElement } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { markBooked: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { tripApi } from '../api/tripApi';
import { MarkBookedModal } from '../components/MarkBookedModal';
import { newBookingDraft, newBookingPayload, validateNewBooking } from '../utils/newBookingDraft';

const car = {
  id: 'c1', tripId: 'trip-1', elementType: 'car_rental', name: 'Fox', sortPosition: 0, createdAt: '', updatedAt: '',
  carRentalDetails: {
    carClass: 'compact', exampleModel: null, pickupDate: '2027-03-01', pickupTime: null, pickupLocationType: 'shuttle', pickupAirportCode: 'MCO',
    pickupAddress: null, pickupPhone: null, returnSameAsPickup: true, returnDate: '2027-03-04', returnTime: null,
    returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
    actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, drivers: [],
  },
} as TripElement;
const planned: Booking = {
  id: 'b1', tripId: 'trip-1', confirmationNumber: 'OLD', advertisedPriceCash: 285, advertisedPricePoints: null, loyaltyProgram: null, notes: null,
  createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, status: 'planned',
  siteItineraryNumber: '72',
};

describe('new booking draft for a car', () => {
  it('uses the car draft, blanking the numbers when rebooking', () => {
    const kept = newBookingDraft(planned, [car], { fresh: false });
    expect(kept.kind).toBe('car');
    if (kept.kind !== 'car') return;
    expect(kept.car).toMatchObject({ name: 'Fox', priceCash: '285', confirmationNumber: 'OLD', siteItineraryNumber: '72' });
    const fresh = newBookingDraft(planned, [car], { fresh: true });
    if (fresh.kind !== 'car') throw new Error('expected a car draft');
    expect(fresh.car).toMatchObject({ confirmationNumber: '', siteItineraryNumber: '' });
    expect(validateNewBooking({ ...fresh, car: { ...fresh.car, priceCash: '-1' } })).toBe('Amounts must be 0 or more');
    const payload = newBookingPayload({ ...kept, car: { ...kept.car, price: { ...kept.car.price, atCheckInCash: '285' } } });
    expect(payload).toMatchObject({ confirmationNumber: 'OLD', advertisedPriceCash: 285, dueLaterCash: 285 });
    expect(payload).not.toHaveProperty('firstTransaction');
  });
});

describe('MarkBookedModal for a car', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('shows the car booking wording and sends the booking', async () => {
    vi.mocked(tripApi.markBooked).mockResolvedValue({ id: 'b1', status: 'booked' } as Booking);
    renderWithMantine(
      <MarkBookedModal opened tripId="trip-1" booking={planned} elements={[car]} participants={[]} onClose={() => {}} onBooked={() => {}} />,
    );
    expect(await screen.findByLabelText('Rental confirmation #')).toBeTruthy();
    expect(screen.getByLabelText('Daily (cash)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Rental confirmation #'), { target: { value: 'R-9' } });
    fireEvent.change(screen.getByLabelText('Due at pickup (cash)'), { target: { value: '285' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    await waitFor(() => expect(tripApi.markBooked).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.markBooked).mock.calls[0][2];
    expect(payload).toMatchObject({ confirmationNumber: 'R-9', dueLaterCash: 285, advertisedPriceCash: 285 });
    expect(payload).not.toHaveProperty('firstTransaction');
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/NewBookingFields.car.test.tsx', // Mark booked / rebook a car: car wording and payload
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/NewBookingFields.car.test.tsx`
Expected: FAIL (`kept.kind` is `'flight'`).

- [ ] **Step 3: Add the car branch to `newBookingDraft.ts`**

In `client/src/utils/newBookingDraft.ts`:

1. Add the import:

```ts
import { CarDraft, carDraftFromElement, carPayload, validateCarDraft } from './carDraft';
```

2. After `interface StayBookingDraft { … }` add:

```ts
export interface CarBookingDraft {
  kind: 'car';
  car: CarDraft;
  first: FirstPaymentDraft;
}
```

and change the union to:

```ts
export type NewBookingDraft = FlightBookingDraft | StayBookingDraft | CarBookingDraft;
```

3. In `newBookingDraft`, after the `if (stay) { … }` block, add:

```ts
  const car = elements.find(e => e.elementType === 'car_rental' && booking.elementIds.includes(e.id));
  if (car) {
    const draft = carDraftFromElement(car, booking);
    return { kind: 'car', car: fresh ? { ...draft, confirmationNumber: '', siteItineraryNumber: '' } : draft, first: emptyFirstPayment() };
  }
```

4. In `newBookingDues`, replace the `if (d.kind === 'stay') { … }` block with:

```ts
  if (d.kind === 'stay' || d.kind === 'car') {
    const { dueAtBookingCash, dueAtBookingPoints } = toDues(d.kind === 'stay' ? d.stay.price : d.car.price);
    return { dueAtBookingCash, dueAtBookingPoints };
  }
```

5. In `validateNewBooking`, after the `if (d.kind === 'stay') return …;` line, add:

```ts
  if (d.kind === 'car') return validateCarDraft(d.car) ?? validateFirstPayment(d.first);
```

6. In `newBookingPayload`, after the `if (d.kind === 'stay') { … }` block, add:

```ts
  if (d.kind === 'car') {
    return { ...carPayload(d.car).booking, ...(firstTransaction ? { firstTransaction } : {}) };
  }
```

- [ ] **Step 4: Add the car branch to `NewBookingFields.tsx`**

In `client/src/components/NewBookingFields.tsx`:

1. Add the imports:

```ts
import { CarDraft } from '../utils/carDraft';
import { CAR_LABELS } from '../utils/bookingLabels';
```

2. After the `if (value.kind === 'stay') { … }` block, add:

```tsx
  if (value.kind === 'car') {
    const current = value;
    const setCar = (car: CarDraft) => onChange({ ...current, car });
    return (
      <Stack gap={0}>
        <BookingSection draft={current.car} onChange={setCar} labels={CAR_LABELS} />
        <PriceSection draft={current.car} onChange={setCar} labels={CAR_LABELS} />
        <CancellationSection draft={current.car} onChange={setCar} labels={CAR_LABELS} />
        <Box mt="sm">{payment}</Box>
      </Stack>
    );
  }
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/NewBookingFields.car.test.tsx client/src/__tests__/MarkBookedModal.test.tsx client/src/__tests__/RebookModal.test.tsx client/src/__tests__/CarDetailsTab.test.tsx`
Expected: PASS.

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less. If a `switch`/`if` on `NewBookingDraft['kind']` elsewhere now reports a missing `'car'` case, search with `grep -rn "kind === 'stay'" client/src` and add the car case the same way as above.

- [ ] **Step 6: Commit**

```bash
git add client/src/utils/newBookingDraft.ts client/src/components/NewBookingFields.tsx client/src/__tests__/NewBookingFields.car.test.tsx vitest.config.ts
git commit -m "feat: mark booked and rebook car rentals

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 20: Add menu and trip page wiring

**Files:**
- Modify: `client/src/components/AddMenu.tsx`, `client/src/components/TripHeader.tsx`
- Modify: `client/src/__tests__/AddMenu.test.tsx`
- Modify: `client/src/pages/TripDetailPage.tsx`
- Modify: `client/src/__tests__/TripDetailPage.test.tsx`

- [ ] **Step 1: Write the failing AddMenu test**

Replace the `it(...)` in `client/src/__tests__/AddMenu.test.tsx` with:

```tsx
  it('opens a menu with Flight, Lodging and Car rental', async () => {
    const onAddFlight = vi.fn();
    const onAddLodging = vi.fn();
    const onAddCarRental = vi.fn();
    renderWithMantine(<AddMenu onAddFlight={onAddFlight} onAddLodging={onAddLodging} onAddCarRental={onAddCarRental} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Lodging' }));
    expect(onAddLodging).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Flight' }));
    expect(onAddFlight).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Car rental' }));
    expect(onAddCarRental).toHaveBeenCalled();
  });
```

- [ ] **Step 2: Write the failing page tests**

In `client/src/__tests__/TripDetailPage.test.tsx`:

1. Add `createParticipant: vi.fn(),` to the `tripApi` mock object (after `uncancelBooking: vi.fn(),`).

2. Replace the test `'shows add-flight and add-lodging buttons when there are no elements'` with:

```tsx
  it('shows add buttons for flights, lodging and cars when there are no elements', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: 'Add a flight' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add lodging' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add car rental' }));
    expect(await screen.findByRole('dialog', { name: 'Add car rental' })).toBeTruthy();
  });
```

3. Replace the test `'shows a notice for hidden elements, not counting hotels'` with:

```tsx
  it('shows a notice for hidden elements, not counting hotels or cars', async () => {
    const activity = { id: 'a-1', tripId: 'trip-1', elementType: 'activity', name: 'Snorkel', sortPosition: 1, createdAt: '', updatedAt: '' };
    const hotel = { id: 'h-1', tripId: 'trip-1', elementType: 'hotel', name: 'Resort', sortPosition: 2, createdAt: '', updatedAt: '',
      hotelDetails: { address: null, phone: null, website: null, checkInDate: '2026-09-01', checkInTime: null, checkOutDate: '2026-09-03', checkOutTime: null, destinationId: null } };
    api.listElements.mockResolvedValue([flightEl(), activity, hotel, carEl()]);
    renderPage();
    expect(await screen.findByText('1 other element hidden until its section is built')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Lodging' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Cars' })).toBeTruthy();
    cleanup();
    api.listElements.mockResolvedValue([flightEl(), activity, { ...activity, id: 'a-2' }]);
    renderPage();
    expect(await screen.findByText('2 other elements hidden until their sections are built')).toBeTruthy();
  });
```

4. Add a car fixture after `twoLegFlight` (before `function renderPage()`):

```tsx
const carEl = (over: any = {}) => ({
  id: 'c-1', tripId: 'trip-1', elementType: 'car_rental', name: 'Hertz', sortPosition: 3, createdAt: '', updatedAt: '', bookingId: 'b-c',
  carRentalDetails: {
    carClass: 'midsize', exampleModel: null, pickupDate: '2026-09-01', pickupTime: null, pickupLocationType: 'on_airport', pickupAirportCode: 'SJD',
    pickupAddress: null, pickupPhone: null, returnSameAsPickup: true, returnDate: '2026-09-05', returnTime: null,
    returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
    actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, drivers: [],
  },
  ...over,
});
const carBooking = {
  id: 'b-c', tripId: 'trip-1', elementIds: ['c-1'], travelerIds: [], confirmationNumber: 'R-1', advertisedPriceCash: null, advertisedPricePoints: null,
  loyaltyProgram: null, notes: null, createdAt: '', updatedAt: '', actualTotalCash: 0, actualTotalPoints: 0,
  bookingSite: 'Expedia', siteItineraryNumber: '72', dueLaterCash: 380,
};
```

5. Add these tests before the final `});` of the `describe`:

```tsx
  it('shows cars in their own section with totals', async () => {
    api.listElements.mockResolvedValue([carEl()]);
    api.listBookings.mockResolvedValue([carBooking]);
    renderPage();
    const cars = await screen.findByRole('region', { name: 'Cars' });
    expect(within(cars).getByText('Total $380.00')).toBeTruthy();
    const row = within(cars).getByRole('button', { name: 'Open Hertz · Midsize' });
    expect(within(row).getByText('Sep 1 → Sep 5 · 4 days')).toBeTruthy();
    expect(within(row).getByText('SJD · On airport')).toBeTruthy();
    expect(within(row).getByText('72 / R-1')).toBeTruthy();
    expect(within(row).getByText('Remaining $380.00 at pickup')).toBeTruthy();
  });

  it('opens a car with Details and Payments tabs', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([carEl()]);
    api.listBookings.mockResolvedValue([carBooking]);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Hertz · Midsize' }));
    const dialog = await screen.findByRole('dialog', { name: 'Hertz · Midsize' });
    expect(within(dialog).getByRole('tab', { name: /Details/ })).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: /Payments/ })).toBeTruthy();
    expect(within(dialog).queryByRole('tab', { name: /Rooms/ })).toBeNull();
    expect(within(dialog).queryByRole('tab', { name: /Seats/ })).toBeNull();
    expect(within(dialog).getByText('Expedia 72 · Rental R-1')).toBeTruthy();
    expect(within(dialog).getByText('payments tab b-c')).toBeTruthy();
  });

  it('asks before closing a car with unsaved edits', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([carEl()]);
    api.listBookings.mockResolvedValue([carBooking]);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Hertz · Midsize' }));
    const dialog = await screen.findByRole('dialog', { name: 'Hertz · Midsize' });
    await user.click(within(dialog).getByRole('button', { name: 'Edit car rental' }));
    await user.type(within(dialog).getByLabelText('Example model'), 'Kia K5');
    await user.click(dialog.querySelector('.mantine-Modal-close') as HTMLElement);
    expect(await screen.findByText('Discard unsaved changes?')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Hertz · Midsize' })).toBeNull());
  }, 15000);

  it('adds a car rental from the Add menu and opens it', async () => {
    const user = userEvent.setup();
    const created = carEl({ id: 'c-9', bookingId: null, carRentalDetails: { ...carEl().carRentalDetails, carClass: null } });
    api.createElement.mockResolvedValue(created);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Car rental' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add car rental' });
    await user.type(within(dialog).getByLabelText('Rental company'), 'Hertz');
    fireEvent.change(within(dialog).getByLabelText('Pickup date'), { target: { value: '2026-09-01' } });
    api.listElements.mockResolvedValue([created]);
    await user.click(within(dialog).getByRole('button', { name: 'Save car rental' }));
    await waitFor(() => expect(api.createElement).toHaveBeenCalled());
    expect(api.createElement.mock.calls[0][1]).toMatchObject({ elementType: 'car_rental', name: 'Hertz' });
    expect(await screen.findByRole('dialog', { name: 'Hertz' })).toBeTruthy();
  }, 15000);
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `npx vitest --run client/src/__tests__/AddMenu.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: FAIL. There is no "Car rental" menu item, no "Add car rental" button and no Cars region.

- [ ] **Step 4: Add "Car rental" to `AddMenu.tsx` and `TripHeader.tsx`**

Replace `client/src/components/AddMenu.tsx` with:

```tsx
import { Button, Menu } from '@mantine/core';
import { IconBed, IconCar, IconPlane, IconPlus } from '@tabler/icons-react';

interface AddMenuProps {
  onAddFlight: () => void;
  onAddLodging: () => void;
  onAddCarRental: () => void;
  className?: string;
}

export function AddMenu({ onAddFlight, onAddLodging, onAddCarRental, className }: AddMenuProps) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Button className={className} leftSection={<IconPlus size={16} />}>Add</Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<IconPlane size={14} />} onClick={onAddFlight}>Flight</Menu.Item>
        <Menu.Item leftSection={<IconBed size={14} />} onClick={onAddLodging}>Lodging</Menu.Item>
        <Menu.Item leftSection={<IconCar size={14} />} onClick={onAddCarRental}>Car rental</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
```

In `client/src/components/TripHeader.tsx`:

- Add `onAddCarRental: () => void;` to `TripHeaderProps` after `onAddLodging`.
- Change the signature to `export function TripHeader({ trip, onAddFlight, onAddLodging, onAddCarRental }: TripHeaderProps) {`.
- Change the AddMenu line to:

```tsx
      <AddMenu className={classes.add} onAddFlight={onAddFlight} onAddLodging={onAddLodging} onAddCarRental={onAddCarRental} />
```

Check for other callers: `grep -rn "<TripHeader\|<AddMenu" client/src`. The expected callers are `TripDetailPage.tsx`, `TripHeader.tsx` and `AddMenu.test.tsx`. If a `TripHeader` test exists, pass `onAddCarRental={() => {}}` there too.

- [ ] **Step 5: Wire cars into `TripDetailPage.tsx`**

In `client/src/pages/TripDetailPage.tsx`:

1. Add these imports after the `BookingPaymentsTab` import:

```tsx
import { CarRentalSection } from '../components/CarRentalSection';
import { AddCarRentalDialog } from '../components/AddCarRentalDialog';
import { CarDetailsTab } from '../components/CarDetailsTab';
import { buildCarRows, carTotals } from '../utils/carRows';
import { carTitle } from '../utils/carRental';
import { singleBooking } from '../utils/bookingRows';
import { CAR_LABELS } from '../utils/bookingLabels';
```

2. After `const [addingLodging, setAddingLodging] = useState(false);` add:

```tsx
  const [addingCar, setAddingCar] = useState(false);
```

3. Replace the `lodgingTotal` and `hiddenCount` lines with:

```tsx
  const lodgingTotal = useMemo(() => lodgingTotals(elements, bookings), [elements, bookings]);
  const carRows = useMemo(() => buildCarRows(elements, bookings, destinations), [elements, bookings, destinations]);
  const carTotal = useMemo(() => carTotals(elements, bookings), [elements, bookings]);
  const hiddenCount = elements.filter(e => !['flight', 'hotel', 'car_rental'].includes(e.elementType)).length;
```

4. After the `hotelTabs` function (before `return (`), add:

```tsx
  const carTabs = (el: TripElement): ElementDialogTab[] => {
    const booking = singleBooking(el, bookings);
    return [
      {
        value: 'details',
        label: 'Details',
        content: (
          <CarDetailsTab
            key={el.id}
            tripId={tripId}
            element={el}
            booking={booking}
            destinations={destinations}
            participants={participants}
            onParticipantsChanged={handleParticipantsFromBooking}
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
        ),
      },
      {
        value: 'payments',
        label: 'Payments',
        count: paymentCount,
        content: (
          <BookingPaymentsTab
            key={el.id}
            tripId={tripId}
            booking={booking}
            bookings={bookings}
            elements={elements}
            refreshKey={bookingsVersion}
            onChanged={reloadBookings}
            onCountChange={setPaymentCount}
            onEditingChange={setEditingPayments}
            labels={CAR_LABELS}
            noun="car rental"
          />
        ),
      },
    ];
  };

  const tabsFor = (el: TripElement): ElementDialogTab[] => {
    if (el.elementType === 'hotel') return hotelTabs(el);
    if (el.elementType === 'car_rental') return carTabs(el);
    return flightTabs(el);
  };
  const singleBookingType = (el: TripElement) => el.elementType === 'hotel' || el.elementType === 'car_rental';
```

5. Change the `TripHeader` line to:

```tsx
      <TripHeader trip={trip} onAddFlight={() => setAdding(true)} onAddLodging={() => setAddingLodging(true)} onAddCarRental={() => setAddingCar(true)} />
```

6. Replace the empty-state/sections block (`{rows.length === 0 && lodgingRows.length === 0 ? ( … )}`) with:

```tsx
      {rows.length === 0 && lodgingRows.length === 0 && carRows.length === 0 ? (
        <Group mt="md" gap="xs">
          <Button variant="light" onClick={() => setAdding(true)}>Add a flight</Button>
          <Button variant="light" onClick={() => setAddingLodging(true)}>Add lodging</Button>
          <Button variant="light" onClick={() => setAddingCar(true)}>Add car rental</Button>
        </Group>
      ) : (
        <>
          {rows.length > 0 && (
            <FlightsSection rows={rows} totalLabel={totals.label} paidLabel={totals.paidLabel} onOpen={id => openElement(id)} />
          )}
          {lodgingRows.length > 0 && (
            <LodgingSection rows={lodgingRows} totalLabel={lodgingTotal.label} paidLabel={lodgingTotal.paidLabel} onOpen={id => openElement(id)} />
          )}
          {carRows.length > 0 && (
            <CarRentalSection rows={carRows} totalLabel={carTotal.label} paidLabel={carTotal.paidLabel} onOpen={id => openElement(id)} />
          )}
        </>
      )}
```

7. After the `<AddLodgingDialog … />` element, add:

```tsx
      <AddCarRentalDialog
        tripId={tripId}
        opened={addingCar}
        destinations={destinations}
        participants={participants}
        onParticipantsChanged={handleParticipantsFromBooking}
        onClose={() => setAddingCar(false)}
        onCreated={async created => {
          setAddingCar(false);
          await reload();
          openElement(created.id);
        }}
      />
```

8. Replace the `<ElementDialog … />` props from `title` through `tabs` with:

```tsx
          title={selected.elementType === 'car_rental' ? carTitle(selected) : selected.name}
          swipeEnabled={!editingDetails && !editingBookings && !editingPayments}
          initialTab={selected.elementType === 'hotel' && openRoomForm ? 'rooms' : undefined}
          keepMounted={singleBookingType(selected)}
          dirty={singleBookingType(selected) && (detailsDirty || roomsDirty || editingPayments)}
          tabs={tabsFor(selected)}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest --run client/src/__tests__/AddMenu.test.tsx client/src/__tests__/TripDetailPage.test.tsx`
Expected: PASS, including the existing flight and stay tests.

Run: `npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"`
Expected: `93` or less.

- [ ] **Step 7: Commit**

```bash
git add client/src/components/AddMenu.tsx client/src/components/TripHeader.tsx client/src/__tests__/AddMenu.test.tsx client/src/pages/TripDetailPage.tsx client/src/__tests__/TripDetailPage.test.tsx
git commit -m "feat: add car rentals to the trip page

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 21: Client docs

**Files:**
- Modify: `client/src/APIUsage.md`
- Modify: `client/src/components/ComponentUsage.md`

- [ ] **Step 1: Update `client/src/APIUsage.md`**

Make these edits:

1. Under `- \`createElement\`:`, after the `AddLodgingDialog.tsx` line, add:

```md
  - client/src/components/AddCarRentalDialog.tsx (car rental with `typeSpecificData` (incl. `drivers`) and the car's `booking`; `carPayload` in `utils/carDraft.ts`)
```

2. In the `updateElement` / `deleteElement` list, the `dismissElement` / `restoreElement` list and the `duplicateElement` list, add this line after each `LodgingDetailsTab.tsx` line:

```md
  - client/src/components/CarDetailsTab.tsx
```

Then change `- \`duplicateElement\` (copies a stay with a planned booking; the page opens the copy):` to:

```md
- `duplicateElement` (copies a stay or car with a planned booking; a car copy drops the actual-car fields; the page opens the copy):
```

The `updateElement` and `deleteElement` calls are made inside `ElementActions.tsx` for stays and cars, so also add after those `CarDetailsTab.tsx` lines:

```md
  - client/src/components/ElementActions.tsx (shared delete / dismiss / restore / duplicate for stays and cars)
```

3. Under `- \`createParticipant\`, \`deleteParticipant\`:`, add:

```md
  - client/src/components/CarRentalForm.tsx ("+ New traveler" under Drivers)
```

4. Change the `listBookings` line for `TripDetailPage.tsx` to:

```md
  - client/src/pages/TripDetailPage.tsx (trip-wide list passed to `BookingCard`; the stay's or car's booking via `singleBooking` for the Details and Payments tabs)
```

5. In the CancelBookingModal, RebookModal and MarkBookedModal lines, change `opened from \`BookingBlock.tsx\` and \`LodgingDetailsTab.tsx\`` to `opened from \`BookingBlock.tsx\` and \`ElementActions.tsx\` (stays and cars)`.

6. In the `BookingTransactionList.tsx` line, change `LodgingPaymentsTab.tsx` to `BookingPaymentsTab.tsx`.

7. After the "Stay payloads" line, add:

```md
- Car payloads (`carPayload` in `utils/carDraft.ts`) send the car fields in `typeSpecificData` (airport codes only for on-airport/shuttle locations; return fields null when returning to the pickup location; `drivers` as `{ participantId, isPrimary }`) and the booking from `bookingPayload` in `utils/bookingDraft.ts`. A planned car's payload leaves the dues out.
```

- [ ] **Step 2: Update `client/src/components/ComponentUsage.md`**

1. Change the AddMenu description to:

```md
Header "+ Add" menu with Flight, Lodging and Car rental items.
```

2. After the `### LodgingSection` entry, add:

```md
### CarRentalSection
**Used in:**
  - `pages/TripDetailPage.tsx`

Car rows on the trip page (styles shared with `LodgingSection.module.css`), with `Total …` and `Paid …` in the header from `carTotals`. Name "Hertz · Midsize"; dates "Mar 1 → Mar 5 · 4 days"; price from `bookingPriceLabel` with `CAR_LABELS` ("$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)" or "Quote $380 ($95/day)"). The second line shows location ("MCO · On airport", one-way "MCO → TPA · Shuttle") · destination · cancel deadline · Paid · Remaining. Planned cars are dimmed with a Planned badge; cancelled and dismissed cars sit under "Archived (n)".

### CarRentalForm
**Used in:**
  - `AddCarRentalDialog`
  - `CarDetailsTab`

Car fields shared by add and edit: rental company (with suggestions), car class chips (incl. "Agent's choice"), example model, drivers (trip travelers, one primary, inline "+ New traveler"), destination, pickup and return (date, time, On airport / Shuttle / Not airport, airport code for the first two, address, phone; "Return to the same location" hides the return location), the booking, price and cancellation sections from `BookingFields` with `CAR_LABELS`, the actual car (`showActualCar`, edit only) and notes. With `planned` the booking and cancellation sections and "What you'll pay" are hidden.

### AddCarRentalDialog
**Used in:**
  - `pages/TripDetailPage.tsx`

Creates a car rental with its booking: Planned | Booked, optionally its first payment, and asks before discarding typed values. The page then opens it.

### CarDetailsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (passed into `ElementDialog`)

Car read view: "Mar 1 → Mar 5 · 4 days", car class and model, drivers, destination, pickup and return (when, location, Maps link, phone), the actual car, booking references ("Expedia 72 · Rental R-1"), quote ("… · $95/day"), "What you'll pay" (… at pickup; hidden for planned cars), cancellation, coupons and notes. Edit swaps to `CarRentalForm` and reports dirty state; the status and actions come from `ElementActions`.

### ElementActions
**Used in:**
  - `LodgingDetailsTab`
  - `CarDetailsTab`

Status badge and actions for single-booking elements: Mark as booked / Not booking this (planned), Rebook / Cancel (booked; `cancelLabel`), Undo cancel (cancelled), Restore (dismissed), Duplicate, and the inline delete confirm "Delete this <noun>?". Opens `MarkBookedModal`, `RebookModal` and `CancelBookingModal`.
```

3. Rename the `### LodgingPaymentsTab` entry to `### BookingPaymentsTab`, and replace its text with:

```md
### BookingPaymentsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (stays and cars, passed into `ElementDialog`)

Due / paid / remaining summary for a booked stay or car (paid / refunded / cancelled line for a cancelled one), `BookingHistory`, and `BookingTransactionList` (refunds by default once cancelled). `labels` (default `STAY_LABELS`) and `noun` set the "at check-in" / "at pickup" wording.
```

Also change every remaining `LodgingPaymentsTab` in the file (under BookingHistory and BookingTransactionList) to `BookingPaymentsTab`.

4. Rename the `### StayBookingFields` entry to `### BookingFields`, and replace its text with:

```md
### BookingFields
**Used in:**
  - `LodgingStayForm`
  - `CarRentalForm`
  - `NewBookingFields` (stays and cars)

Exports `FormSection`, `BookingSection` (site, itinerary, confirmation, loyalty), `PriceSection` (Quote: total and per-night/per-day cash/points, rate options, coupons; then `PriceEntry` unless `planned`) and `CancellationSection`. Generic over `BookingDraft`; `labels` (default `STAY_LABELS`) sets the wording, e.g. "Rental confirmation #", "Daily (cash)", "Due at pickup (cash)".
```

Also change `StayBookingFields` to `BookingFields` (and `StayPriceSection` to `PriceSection`) in the `PriceEntry` "Used in" line, and add `CarRentalForm` to the `PriceEntry` and `FirstPaymentFields` entries:
- `PriceEntry`: `  - \`BookingFields\` (\`PriceSection\`, booked stays and cars only)`
- `FirstPaymentFields`: `  - \`AddCarRentalDialog\` (booked cars)`

5. In the `LodgingStayForm` entry, change "come from `StayBookingFields`" to "come from `BookingFields`".

6. In the `LodgingDetailsTab` entry, change "Shows the stay's status and its actions" to "Shows the stay's status and its actions (via `ElementActions`)".

7. In the `CancelBookingModal`, `RebookModal` and `MarkBookedModal` "Used in" lists, replace `  - \`LodgingDetailsTab\`` with `  - \`ElementActions\` (stays and cars)`.

8. In the `NewBookingFields` entry, change "or the stay booking sections for stays" to "or the booking sections for stays and cars (`CAR_LABELS` for cars)".

- [ ] **Step 3: Check that no stale names are left**

```bash
grep -n "LodgingPaymentsTab\|StayBookingFields\|StayPriceSection\|StayBookingSection\|StayCancellationSection" client/src/APIUsage.md client/src/components/ComponentUsage.md
grep -c "CarRentalSection\|CarRentalForm\|AddCarRentalDialog\|CarDetailsTab\|ElementActions" client/src/components/ComponentUsage.md
```
Expected:
- The first command prints nothing.
- The second prints 10 or more.

- [ ] **Step 4: Commit**

```bash
git add client/src/APIUsage.md client/src/components/ComponentUsage.md
git commit -m "docs: car rental components and API usage

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 22: Full verification, migration on a copy of the real DB, UI smoke

**Files:**
- No repository changes unless a check fails. If one fails, fix it in the task that owns the code, re-run that task's tests, and commit the fix with a `fix:` message.
- Scratch files, all outside the repo:
  - `/tmp/car-mig/` and `/tmp/car-smoke/` (DB copies);
  - `/config/workspace/shots/car-lib.cjs` and `/config/workspace/shots/car-smoke.cjs` (smoke scripts);
  - `/config/workspace/shots/car-*.png` (screenshots).

> ⚠️ `data/travel-list.sqlite` in the worktree is a symlink to the REAL DB (`/config/localData/travel-list/data/travel-list.sqlite`). A dev server may be running on ports 3000/3001 against it. Do not stop it, restart it, or point anything at that file; use only copies, and use port **3101** for the smoke. Do not run `node server/migrations/run-migrations.cjs` against the real DB or a copy of it.

- [ ] **Step 1: Type-check both projects**

```bash
npx tsc -p tsconfig.build.json --noEmit
npx tsc -p client/tsconfig.json --noEmit | grep -c "error TS"
```
Expected:
- The server prints nothing.
- The client prints `93` or less.

If the client count is higher, run `npx tsc -p client/tsconfig.json --noEmit | grep "error TS"`. Fix every error in a file this plan touched (see the File map).

- [ ] **Step 2: Full test suite**

Run: `npx vitest --run`
Expected: every test file passes. If a test times out only in the full run, give it an explicit timeout (15000–30000) instead of changing behaviour.

- [ ] **Step 3: Scan for leftovers of the renames**

```bash
grep -rln "LodgingPaymentsTab\|StayBookingFields\|StayBookingSection\|StayPriceSection\|StayCancellationSection\|StayService\|stayService" client/src server --include=*.ts --include=*.tsx
grep -rn "carSize\|car_size\|rentalCompany\|rental_company\|dropoff" client/src server --include=*.ts --include=*.tsx
```
Expected:
- The first command lists only `client/src/__tests__/StayBookingFields.test.tsx`. That test keeps the `PriceSection as StayPriceSection` import alias and its `describe('StayPriceSection', …)`.
- The second prints nothing. The legacy column names only remain in the migration's `down`, which is a `.cjs` file and not matched.

- [ ] **Step 4: Migration up/down on a copy of the real DB**

The real DB is migrated through `20261129_01` and has the legacy, empty `car_rental_element_details` table. Run the migration module directly against a copy:

```bash
rm -rf /tmp/car-mig && mkdir -p /tmp/car-mig
cp /config/localData/travel-list/data/travel-list.sqlite /tmp/car-mig/
node -e "
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const m = require('./server/migrations/migrations/20261130_01_car_rentals.cjs');
(async () => {
  const db = await open({ filename: '/tmp/car-mig/travel-list.sqlite', driver: sqlite3.Database });
  await db.exec('PRAGMA foreign_keys = ON');
  const cols = async t => (await db.all('PRAGMA table_info(' + t + ')')).map(c => c.name);
  const has = async t => Boolean(await db.get(\"SELECT name FROM sqlite_master WHERE type='table' AND name=?\", t));
  const count = async () => (await db.get('SELECT COUNT(*) n FROM trip_elements')).n;
  const before = await count();
  console.log('before: pickup_date?', (await cols('car_rental_element_details')).includes('pickup_date'), 'drivers?', await has('car_rental_drivers'), 'elements', before);
  await m.up({ db }); await m.up({ db });
  console.log('after up x2: pickup_date?', (await cols('car_rental_element_details')).includes('pickup_date'), 'drivers?', await has('car_rental_drivers'), 'elements', await count());
  await m.down({ db });
  console.log('after down: rental_company?', (await cols('car_rental_element_details')).includes('rental_company'), 'drivers?', await has('car_rental_drivers'), 'elements', await count());
  console.log('fk problems', (await db.all('PRAGMA foreign_key_check')).length);
  await m.up({ db });
  console.log('after up again: pickup_date?', (await cols('car_rental_element_details')).includes('pickup_date'));
  await db.close();
})().catch(e => { console.error(e); process.exit(1); });
"
rm -rf /tmp/car-mig
```
Expected output:
```
before: pickup_date? false drivers? false elements <N>
after up x2: pickup_date? true drivers? true elements <N>
after down: rental_company? true drivers? false elements <N>
fk problems 0
after up again: pickup_date? true
```
`<N>` is the same number on every line.

- [ ] **Step 5: Start a smoke server on port 3101 against a DB copy**

```bash
npm --prefix client run build
rm -rf /tmp/car-smoke && mkdir -p /tmp/car-smoke
cp /config/localData/travel-list/data/travel-list.sqlite /config/localData/travel-list/data/migrations.json /tmp/car-smoke/
```

Start the server detached, from the repo root (with the bash tool use `mode="async"`, `detach: true`):
```bash
PORT=3101 DB_FILE=/tmp/car-smoke/travel-list.sqlite npx tsx server/index.ts > /tmp/car-smoke/server.log 2>&1
```

Then check it:
```bash
sleep 8
grep -n "migrations.json\|20261130_01" /tmp/car-smoke/server.log
grep -c "20261130_01_car_rentals" /tmp/car-smoke/migrations.json
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3101/
git status --porcelain
```
Expected:
- The log says `Using migration storage at /tmp/car-smoke/migrations.json` and that it applied `20261130_01_car_rentals.cjs`.
- The `grep -c` prints `1`.
- `curl` prints `200`.
- `git status --porcelain` prints nothing.

- [ ] **Step 6: Write the smoke scripts**

`/config/workspace/shots/cr-lib.cjs` loads Playwright from a worktree that no longer exists, so make a copy that uses this worktree's Playwright:

```bash
sed 's#/config/.paseo/worktrees/0zd8zt0o/flawless-peacock/node_modules/playwright#/config/.paseo/worktrees/0zd8zt0o/lucid-koala/node_modules/playwright#' \
  /config/workspace/shots/cr-lib.cjs > /config/workspace/shots/car-lib.cjs
grep -c "lucid-koala/node_modules/playwright" /config/workspace/shots/car-lib.cjs
```
Expected: `1`.

`car-lib.cjs` exports:
- `api(method, path, body)`, `login()`, `mkCheck(results)`, `openBrowser(viewport)` (returns `{ b, p }`), and `B = 'http://localhost:3101'`;
- `seed(name)`: creates a trip 2027-03-10 → 2027-03-17 with three flights, travelers Mom/Dad/Kid (`S.people`) and the "Smoke Visa" card (`S.card`), and returns `{ tripId, people, card, … }`.

Create `/config/workspace/shots/car-smoke.cjs`:

```js
const { login, seed, mkCheck, openBrowser, api, B } = require('./car-lib.cjs');
const OUT = '/config/workspace/shots';
const results = [];
const check = mkCheck(results);

async function run(label, viewport) {
  await login();
  const S = await seed(`Car Smoke ${label}`);
  const { b, p } = await openBrowser(viewport);
  const shot = (n) => p.screenshot({ path: `${OUT}/car-${label}-${n}.png` });
  const overflow = async (where) => {
    const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    const d = await p.evaluate(() => { const el = [...document.querySelectorAll('[role=dialog]')].pop(); return el ? { sw: el.scrollWidth, cw: el.clientWidth } : null; });
    check(`${label}: no page overflow (${where})`, o.sw <= o.iw, JSON.stringify(o));
    if (d) check(`${label}: no dialog overflow (${where})`, d.sw <= d.cw, JSON.stringify(d));
  };
  const text = async (loc) => (await loc.innerText().catch(() => '')).replace(/\n+/g, ' | ');
  const closeDialog = async () => {
    await p.locator('.mantine-Modal-close').last().click();
    await p.waitForTimeout(500);
    if (await p.getByText('Discard unsaved changes?').count()) await p.getByRole('button', { name: 'Discard', exact: true }).click();
    await p.waitForTimeout(500);
  };
  const cars = p.getByRole('region', { name: 'Cars' });
  const row = (name) => p.getByRole('button', { name: `Open ${name}` }).first();

  await p.goto(`${B}/trips/${S.tripId}`);
  await p.getByText('MCI → SAN').first().waitFor();

  async function openAdd() {
    await p.getByRole('button', { name: 'Add', exact: true }).click();
    await p.getByRole('menuitem', { name: 'Car rental' }).click();
    const add = p.getByRole('dialog', { name: 'Add car rental' });
    await add.waitFor();
    return add;
  }
  const pickLocation = (add, side, option) =>
    add.getByRole('radiogroup', { name: `${side} location` }).getByText(option, { exact: true }).click();

  // 1. Booked on Expedia: agent's choice, on airport at MCO, all $380 paid at pickup; Mom drives.
  {
    const add = await openAdd();
    await add.getByLabel('Rental company').fill('Hertz');
    await add.getByLabel('Example model').click();
    await add.getByText("Agent's choice", { exact: true }).click();
    await add.getByLabel('Mom', { exact: true }).check();
    await add.getByLabel('Primary driver: Mom').check();
    await add.getByLabel('Pickup date').fill('2027-03-10');
    await add.getByLabel('Pickup time').fill('10:30');
    await pickLocation(add, 'Pickup', 'On airport');
    await add.getByLabel('Pickup airport').fill('mco');
    await add.getByLabel('Return date').fill('2027-03-14');
    await add.getByLabel('Return time').fill('10:00');
    await add.getByLabel('Booking site').fill('Expedia');
    await add.getByLabel('Site itinerary #').click();
    await add.getByLabel('Site itinerary #').fill('72');
    await add.getByLabel('Rental confirmation #').fill('R-1');
    await add.getByLabel('Total (cash)', { exact: true }).fill('380');
    await add.getByLabel('Daily (cash)', { exact: true }).fill('95');
    await add.getByLabel('Due at pickup (cash)', { exact: true }).fill('380');
    const at = add.getByLabel('Amount (cash)', { exact: true });
    check(`${label}: no first payment amount when nothing is due at booking`, (await at.inputValue()) === '', await at.inputValue());
    const at2 = await text(add);
    check(`${label}: pickup airport upper-cased`, (await add.getByLabel('Pickup airport').inputValue()) === 'MCO');
    check(`${label}: preview line uses pickup wording`, at2.includes('At pickup $380.00'), at2);
    await shot('1a-add-booked');
    await overflow('add booked');
    await add.getByRole('button', { name: 'Save car rental' }).click();
    const name = "Hertz · Agent's choice";
    const dialog = p.getByRole('dialog', { name });
    await dialog.waitFor();
    await p.waitForTimeout(600);
    const dt = await text(dialog);
    console.log(label, 'booked details:', dt);
    check(`${label}: details dates`, dt.includes('Mar 10 → Mar 14 · 4 days'), dt);
    check(`${label}: details location`, dt.includes('MCO · On airport'), dt);
    check(`${label}: details drivers`, dt.includes('Drivers: Mom (primary)'), dt);
    check(`${label}: details booking line`, dt.includes('Expedia 72 · Rental R-1'), dt);
    check(`${label}: details quote`, dt.includes('Quote $380 total · $95/day'), dt);
    check(`${label}: details dues`, dt.includes('Total $380.00 · At pickup $380.00'), dt);
    await shot('1b-details-booked');
    await overflow('details booked');
    await closeDialog();

    // Record a $100 payment through the API, then reload.
    const elements = await api('GET', `/trips/${S.tripId}/elements`);
    const car = elements.find(e => e.elementType === 'car_rental' && e.name === 'Hertz');
    check(`${label}: car saved with its booking`, Boolean(car && car.bookingId), JSON.stringify(car));
    check(`${label}: car saved with Mom as primary driver`,
      JSON.stringify(car.carRentalDetails.drivers) === JSON.stringify([{ participantId: S.people.Mom, isPrimary: true }]), JSON.stringify(car.carRentalDetails));
    await api('POST', `/trips/${S.tripId}/bookings/${car.bookingId}/transactions`, { amountCash: 100, transactionDate: '2027-01-05', paymentMethodId: S.card });
    await p.reload();
    await cars.waitFor();
    const rt = await text(row(name));
    console.log(label, 'booked row:', rt);
    check(`${label}: row dates`, rt.includes('Mar 10 → Mar 14 · 4 days'), rt);
    check(`${label}: row price`, rt.includes('$380.00 total · at pickup ($95.00/day)'), rt);
    check(`${label}: row confirmation`, rt.includes('72 / R-1'), rt);
    check(`${label}: row location`, rt.includes('MCO · On airport'), rt);
    check(`${label}: row paid`, rt.includes('Paid $100.00'), rt);
    check(`${label}: row remaining at pickup`, rt.includes('Remaining $280.00 at pickup'), rt);
    const ct = await text(cars);
    check(`${label}: Cars header`, ct.includes('Cars (1)') && ct.includes('Total $380.00 · Paid $100.00'), ct);
    await shot('1c-row-booked');
    await overflow('row booked');

    await row(name).click();
    await dialog.waitFor();
    await dialog.getByRole('tab', { name: /Payments/ }).click();
    await p.waitForTimeout(600);
    const pt = await text(dialog);
    check(`${label}: payments tab shows remaining at pickup`, pt.includes('Remaining $280.00 at pickup'), pt);
    await shot('1d-payments');
    await overflow('payments');
    await closeDialog();
  }

  // 2. Planned one-way: Fox compact, shuttle from SAN, return at LAX; then mark it booked.
  {
    const add = await openAdd();
    await add.getByText('Planned', { exact: true }).click();
    await add.getByLabel('Rental company').fill('Fox');
    await add.getByLabel('Example model').click();
    await add.getByText('Compact', { exact: true }).click();
    await add.getByLabel('Pickup date').fill('2027-03-12');
    await pickLocation(add, 'Pickup', 'Shuttle');
    await add.getByLabel('Pickup airport').fill('SAN');
    await add.getByLabel('Return date').fill('2027-03-15');
    await add.getByLabel('Return to the same location').uncheck();
    await pickLocation(add, 'Return', 'On airport');
    await add.getByLabel('Return airport').fill('LAX');
    await add.getByLabel('Total (cash)', { exact: true }).fill('285');
    await add.getByLabel('Daily (cash)', { exact: true }).fill('95');
    const dt = await text(add);
    check(`${label}: planned hides booking and payments`, !dt.includes('Rental confirmation #') && !dt.includes("What you'll pay") && !dt.includes('Also record payment'), dt);
    await shot('2a-add-planned');
    await overflow('add planned');
    await add.getByRole('button', { name: 'Save car rental' }).click();
    const name = 'Fox · Compact';
    const dialog = p.getByRole('dialog', { name });
    await dialog.waitFor();
    await p.waitForTimeout(600);
    await closeDialog();
    const rt = await text(row(name));
    console.log(label, 'planned row:', rt);
    check(`${label}: planned row route`, rt.includes('SAN → LAX · Shuttle'), rt);
    check(`${label}: planned row quote`, rt.includes('Quote $285 ($95/day)'), rt);
    check(`${label}: planned row badge`, rt.includes('Planned'), rt);
    const ct = await text(cars);
    check(`${label}: planned car left out of the total`, ct.includes('Cars (2)') && ct.includes('Total $380.00 · Paid $100.00'), ct);
    await shot('2b-rows-with-planned');
    await overflow('rows with planned');

    await row(name).click();
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Mark as booked' }).click();
    const modal = p.getByRole('dialog', { name: 'Mark as booked' });
    await modal.waitFor();
    await modal.getByLabel('Rental confirmation #').fill('F-1');
    await modal.getByLabel('Due at pickup (cash)', { exact: true }).fill('285');
    await shot('2c-mark-booked');
    await overflow('mark booked');
    await modal.getByRole('button', { name: 'Mark as booked' }).click();
    await modal.waitFor({ state: 'hidden' });
    await p.waitForTimeout(600);
    await closeDialog();
    const bt = await text(row(name));
    console.log(label, 'marked booked row:', bt);
    check(`${label}: marked booked row price`, bt.includes('$285.00 total · at pickup ($95.00/day)'), bt);
    check(`${label}: marked booked row has no Planned badge`, !bt.includes('Planned'), bt);
    check(`${label}: marked booked row confirmation`, bt.includes('F-1'), bt);
    const ct2 = await text(cars);
    check(`${label}: Cars header after mark booked`, ct2.includes('Total $665.00 · Paid $100.00'), ct2);
    await shot('2d-rows-booked');
    await overflow('rows booked');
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

Run: `cd /config/workspace/shots && node car-smoke.cjs`
Expected: `N/N checks passed`, no `PAGEERROR` lines, exit code 0.

If a check fails, decide from the logged text whether the app or the script is wrong. The script is wrong if, for example, a Playwright label is ambiguous; fix it with `{ exact: true }` or a narrower locator. If the app is wrong, fix it in the owning task.

Open each `car-desktop-*.png` and `car-mobile-*.png` and confirm:
- The Add car rental dialog shows two columns on desktop (Car / Pickup / Return | Booking / Quote / What you'll pay / Cancellation) and one column on mobile, with nothing cut off.
- The class chips wrap without overflowing at 390 px.
- The Cars section sits below Lodging (or below Flights when there is no lodging). Its rows line up with the Lodging columns, and the planned row is dimmed with a Planned badge.
- The Payments tab says "at pickup", not "at check-in".

- [ ] **Step 8: Stop the smoke server and clean up**

Stop the server by its PID: `kill <pid>`, using the PID the async bash call printed, or `lsof -ti tcp:3101`. Do not use `pkill` or `killall`.

```bash
rm -rf /tmp/car-smoke
git status --porcelain
```
Expected: `git status --porcelain` prints nothing. The screenshots and the smoke scripts stay in `/config/workspace/shots` for the review.

- [ ] **Step 9: Report**

Summarise for the user:
- the tsc results and the client error count;
- the vitest file and test counts;
- the migration output;
- the smoke check count;
- anything that needed a `fix:` commit.
