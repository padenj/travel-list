# Trip Expenses Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Expenses tab per trip that lists every booking payment/refund plus manual in-trip expenses and ATM withdrawals, totals them by category in USD, totals points per loyalty program, and records optional foreign-currency details (amount, rate, FX fee, other fees) with automatic calculation.

**Architecture:** A single `transactions` table replaces `booking_transactions` (booking rows keep `booking_id`; manual rows have `item` + `category_id`). Family-managed `expense_categories` (with four locked built-ins) and `loyalty_programs` tables are added; bookings reference a loyalty program by id. The server derives each row's label, category and cost; the client adds a tabbed trip page with an Expenses tab, a type-to-create picker shared by payment methods and loyalty programs, and a reworked `TransactionFormModal` with a collapsible foreign-currency panel.

**Tech Stack:** Node/Express + SQLite (`sqlite`/`sqlite3`), TypeScript, Vitest + supertest (server), React 18 + Mantine 8 + Testing Library (client).

**Spec:** `docs/superpowers/specs/2026-12-01-trip-expenses-design.md` (read it before starting).

---

## Conventions used by every task

- Repo root: the worktree of branch `add-trip-transactions`. All commands run from the repo root.
- `package.json` has `"type": "module"`, so migrations are **`.cjs`** files.
- Run one test file: `npx vitest --run <path>`. Run everything: `npm test`.
- **Client test files must be added to the explicit `include` list in `vitest.config.ts`** (root) or they will not run. Server tests (`server/**/*.test.ts`) are picked up automatically.
- Type-check: `npx tsc -p tsconfig.build.json --noEmit` (server; there is no `server/tsconfig.json`; 0 errors at baseline) and `npx tsc -p client/tsconfig.json --noEmit` (includes test files, so fixtures must type-check too). The client check has **93 pre-existing errors** in unrelated files (`sw.ts`, `FamilyAdminPage.tsx`, `ManagePackingLists.tsx`, …), saved in `/tmp/te-baseline-client.txt`. "Expected: PASS" for the client check means **no new errors**: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep 'error TS' | diff /tmp/te-baseline-client.txt - ` shows nothing new (if a file you edited already had a baseline error, e.g. `SplitRailLayout.tsx`, its line number may shift — compare the messages, not the line numbers).
- **Form selects use `ResponsiveSelect`** (`client/src/components/ResponsiveSelect.tsx`, on `main` since the merge): Mantine `Select` on desktop, a native `<select>` on phones (≤ 48em). New single-value pickers inside forms (`ExpenseCategorySelect`, the currency picker) use it; toolbar filters and `MultiSelect` stay Mantine. Task 17 extends its props. Tests render with `renderWithMantine` (desktop by default; `setMobileViewport(true)` for the phone branch).
- Server route tests use `makeTripApp()` from `server/__tests__/helpers/tripApp.ts`; call `vi.resetModules()` first and close the DB in `afterEach`.
- Client component tests use `renderWithMantine` from `client/src/test-utils/renderWithMantine.tsx` and `vi.mock('../api/...')`.
- Every commit message ends with the trailer:

  ```
  Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>
  ```

  (Shown once here; add it to every `git commit` below, e.g. `git commit -m "feat: x" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"`.)
- Names from the car-rental and activities branches (`singleBookingElementService`, `ActivityService`, `ActivityForm`, `activityDraft.ts`, `BookingFields.tsx`, …) are as they exist on those branches. If the Phase 0 merge renamed anything, use the merged name; behaviour stays as written here.

## Phase order

| Phase | Tasks | Result |
|---|---|---|
| 0 | 0 | Car rentals + activities merged, green baseline |
| 1 | 1–8 | Server: schema, migration, repositories, create-on-save, trip transactions API, settings APIs |
| 2 | 9–14 | Pickers (`CreatableAutocomplete`), loyalty programs end to end, Settings pages for loyalty programs and Cash |
| 3 | 15–17 | Activity booking categories (server), Expense categories Settings page, activity category picker |
| 4 | 18–24 | Client transaction types/math, reworked transaction form (USD, withdrawals), Expenses tab (ledger + summary), trip page tabs |
| 5 | 25–27 | Foreign currency & fees panel, cash rate default, docs, full verification |

(The spec lists withdrawals in phase 5; they are built with the form in phase 4 to avoid rewriting the form twice. The foreign/fee *fields* exist from phase 1 on the server and in the form's data model from phase 4; phase 5 adds their UI.)

## File map

**Server — create**
- `server/migrations/migrations/20261201_02_trip_transactions.cjs` — the migration.
- `server/utils/transactionRules.ts` — kinds, rounding, money-field validation, cost.
- `server/utils/refs.ts` — `paymentMethodId|Name` / `loyaltyProgramId|Name` parsing and create-on-save resolution.
- `server/utils/httpErrors.ts` — maps known error classes to HTTP status.
- `server/repositories/transactionRepository.ts` — replaces `bookingTransactionRepository.ts`.
- `server/repositories/expenseCategoryRepository.ts`, `server/repositories/loyaltyProgramRepository.ts`.
- `server/routes/tripTransactionRoutes.ts`, `server/routes/expenseCategoryRoutes.ts`, `server/routes/loyaltyProgramRoutes.ts`.
- Tests: `server/__tests__/trip-transactions-migration.test.ts`, `server/__tests__/trip-transactions-schema.test.ts`, `server/utils/transactionRules.test.ts`, `server/utils/refs.test.ts`, `server/repositories/loyaltyProgramRepository.test.ts`, `server/repositories/expenseCategoryRepository.test.ts`, `server/repositories/transactionRepository.test.ts` (moved from `bookingTransactionRepository.test.ts`), `server/__tests__/tripTransactions.routes.test.ts`, `server/__tests__/expenseSettings.routes.test.ts`, `server/__tests__/bookingLoyalty.routes.test.ts`, `server/__tests__/bookingCategory.routes.test.ts`.

**Server — modify**
- `server/db.ts` (fresh schema), `server/routes.ts` (mount routers), `server/routes/tripRoutes.ts`, `server/repositories/bookingRepository.ts`, `server/repositories/paymentMethodRepository.ts`, `server/services/bookingService.ts`, `server/services/bookingLifecycleService.ts`, `server/services/singleBookingElementService.ts`, activity create path (`server/services/activityService.ts`), `server/utils/firstTransaction.ts`, `server/utils/cancelInput.ts`, `server/__tests__/helpers/tripApp.ts`.
- Delete: `server/repositories/bookingTransactionRepository.ts`.

**Client — create**
- `client/src/utils/pickerValue.ts`, `transactionMath.ts`, `moneyDraft.ts`, `transactionDraft.ts`, `expenseSummary.ts`, `expenseFormat.ts`, `currencies.ts`.
- `client/src/api/expenseCategoryApi.ts`, `client/src/api/loyaltyProgramApi.ts`.
- `client/src/components/CreatableAutocomplete.tsx`, `LoyaltyProgramSelect.tsx`, `ForeignCurrencyFields.tsx`, `ExpensesTab.tsx`, `ExpenseLedger.tsx`, `ExpenseSummary.tsx`, `SettingsLoyaltyPrograms.tsx`, `SettingsExpenseCategories.tsx`.
- `client/src/test-utils/transactions.ts` (fixture factory).
- Tests under `client/src/__tests__/` named after each unit.

**Client — modify**
- `client/src/types/trip.ts`, `client/src/api/tripApi.ts`, `client/src/api/paymentMethodApi.ts` (types only), `PaymentMethodSelect.tsx`, `TransactionFormModal.tsx`, `BookingTransactionList.tsx`, `FirstPaymentFields.tsx`, `CancelFields.tsx`, `utils/priceEntry.ts`, `utils/cancelDraft.ts`, `utils/bookingDraft.ts`, `utils/newBookingDraft.ts`, `BookingFields.tsx`, `NewBookingFields.tsx`, `BookingForm.tsx`, `LodgingDetailsTab.tsx`, `CarDetailsTab.tsx`, `utils/activityDraft.ts`, `ActivityForm.tsx`, `SettingsPaymentMethods.tsx`, `SplitRailLayout.tsx`, `AppRoutes.tsx`, `pages/TripDetailPage.tsx`, `vitest.config.ts`.
- Docs: `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md`, `docs/ServerAPIUsage.md`, the spec (small reconciliations in Task 27).

---

## Phase 0 — Prerequisites

### Task 0: Merge car rentals and activities, establish a green baseline

> **Done (2026-12-01):** PRs #34 and #35 are merged to `main`; this branch was rebased onto `origin/main` (a3a8d14). Baseline: `npm test` 163 files / 1522 tests pass; server type-check clean; client type-check 93 pre-existing errors (see Conventions). Merged names match this plan. `main` also added `ResponsiveSelect` (native picker on phones) and switched `PaymentMethodSelect` to it; Task 11 replaces that component's body anyway.

**Files:** whatever the merges touch.

- [ ] **Step 1: Confirm both prerequisite branches are ready**

```bash
gh pr view 34 --json state,mergedAt,title
git fetch origin
git --no-pager log --oneline -1 origin/main
git --no-pager branch -a --list '*add-tickets-reservations-activities*'
```

Expected: PR #34 (`build-rental-car-trip`) is `MERGED`, and the activities work is either merged to `main` or available as branch `add-tickets-reservations-activities`. **If either is still in progress, stop and ask the user** — this plan depends on both.

- [ ] **Step 2: Merge**

```bash
git merge origin/main
# only if activities are not on main yet:
git merge add-tickets-reservations-activities
```

Resolve conflicts keeping both features. Known overlap (seen in a trial merge): `server/routes/tripRoutes.ts` (`bookingKind` must return `'flight' | 'hotel' | 'car_rental' | 'activity' | 'invalid'`), `server/db.ts`, `server/repositories/bookingRepository.ts`, `client/src/pages/TripDetailPage.tsx` (render Flights, Lodging, Car rentals **and** Activities sections; `hiddenCount` excludes `activity` too), `client/src/types/trip.ts`, `client/src/components/TripHeader.tsx`/`AddMenu.tsx`, `vitest.config.ts` (union of both include lists), docs usage maps.

- [ ] **Step 3: Install and run the whole suite**

```bash
npm ci
npm test 2>&1 | tail -20
npx tsc -p tsconfig.build.json --noEmit 2>&1 | tail -5
npx tsc -p client/tsconfig.json --noEmit 2>&1 | tail -5
```

Expected: all tests pass; note any pre-existing type errors in `docs/superpowers/plans/baseline.txt`-style scratch notes **outside the repo** (e.g. `/tmp/te-baseline.txt`) so later tasks only need "no new errors".

- [ ] **Step 4: Record merged names**

```bash
grep -n "async function bookingKind" -A12 server/routes/tripRoutes.ts
ls server/services | grep -i -E "single|stay|activity"
ls client/src/components | grep -i -E "activity|bookingfields|payments"
```

If anything differs from the names in this plan, use the merged names throughout.

- [ ] **Step 5: Commit the merge** (if not already committed by `git merge`)

```bash
git commit -m "chore: merge car rentals and activities into trip expenses" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Phase 1 — Server data layer

### Task 1: Money rules (pure)

**Files:**
- Create: `server/utils/transactionRules.ts`
- Test: `server/utils/transactionRules.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/utils/transactionRules.test.ts
import { describe, it, expect } from 'vitest';
import { MoneyFields, costOf, moneyError, round2, round6 } from './transactionRules';

const base: MoneyFields = {
  kind: 'expense', amountCash: 10, amountPoints: 0,
  foreignCurrency: null, foreignAmount: null, exchangeRate: null,
  fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null, withdrawalMode: null,
};

describe('round helpers', () => {
  it('rounds to 2 and 6 places', () => {
    expect(round2(1.005 + 0.0001)).toBe(1.01);
    expect(round6(1.08243219)).toBe(1.082432);
  });
});

describe('moneyError', () => {
  it('accepts a plain USD expense', () => {
    expect(moneyError(base)).toBeNull();
  });

  it('requires a non-zero amount', () => {
    expect(moneyError({ ...base, amountCash: 0 })).toBe('Transaction must have a non-zero amountCash or amountPoints');
  });

  it('rejects negative expense and refund amounts but allows negative payments', () => {
    expect(moneyError({ ...base, amountCash: -1 })).toBe('Amounts must be 0 or more');
    expect(moneyError({ ...base, kind: 'refund', amountCash: -1 })).toBe('Refund amounts must be 0 or more');
    expect(moneyError({ ...base, kind: 'payment', amountCash: -1 })).toBeNull();
  });

  it('requires whole points', () => {
    expect(moneyError({ ...base, amountPoints: 1.5 })).toBe('Points must be a whole number');
  });

  it('applies withdrawal rules', () => {
    const w: MoneyFields = { ...base, kind: 'withdrawal', withdrawalMode: 'track' };
    expect(moneyError(w)).toBeNull();
    expect(moneyError({ ...w, amountPoints: 5 })).toBe('A cash withdrawal has no points');
    expect(moneyError({ ...w, amountCash: 0 })).toBe('Enter the amount withdrawn');
    expect(moneyError({ ...w, withdrawalMode: null })).toBe("withdrawalMode must be 'track' or 'spend'");
    expect(moneyError({ ...base, withdrawalMode: 'track' })).toBe('Only a cash withdrawal has a withdrawal mode');
  });

  it('checks fees and the fee label', () => {
    expect(moneyError({ ...base, fxFeeCash: -0.01 })).toBe('Fees must be 0 or more');
    expect(moneyError({ ...base, otherFeesCash: -1 })).toBe('Fees must be 0 or more');
    expect(moneyError({ ...base, otherFeesLabel: 'x'.repeat(61) })).toBe('Fee label must be 60 characters or fewer');
  });

  it('requires the foreign triple all-or-none and consistent', () => {
    const f = { ...base, amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824 };
    expect(moneyError(f)).toBeNull();
    expect(moneyError({ ...f, exchangeRate: null })).toBe('Enter the foreign currency, amount and exchange rate together');
    expect(moneyError({ ...f, foreignCurrency: 'eur' })).toBe('Currency must be a 3-letter code');
    expect(moneyError({ ...f, foreignAmount: 0 })).toBe('Foreign amount must be more than 0');
    expect(moneyError({ ...f, exchangeRate: -1 })).toBe('Exchange rate must be more than 0');
    expect(moneyError({ ...f, amountCash: 13.6 })).toBe('The USD amount does not match the foreign amount × exchange rate');
  });

  it('compares refunds by absolute amount', () => {
    expect(moneyError({ ...base, kind: 'refund', amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824 })).toBeNull();
  });
});

describe('costOf', () => {
  it('adds fees to the stored cash amount', () => {
    expect(costOf('expense', 13.53, 0.41, 5, null)).toBe(18.94);
    expect(costOf('refund', -20, 0, 0, null)).toBe(-20);
  });

  it('counts only fees for a tracked withdrawal', () => {
    expect(costOf('withdrawal', 200, 1.5, 5, 'track')).toBe(6.5);
    expect(costOf('withdrawal', 200, 1.5, 5, 'spend')).toBe(206.5);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/utils/transactionRules.test.ts`
Expected: FAIL — cannot find module `./transactionRules`.

- [ ] **Step 3: Implement**

```ts
// server/utils/transactionRules.ts
export type TransactionKind = 'payment' | 'refund' | 'expense' | 'withdrawal';
export type WithdrawalMode = 'track' | 'spend';

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

// A transaction's money fields as the user sees them (refund amounts positive).
export interface MoneyFields {
  kind: TransactionKind;
  amountCash: number;
  amountPoints: number;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
  withdrawalMode: WithdrawalMode | null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// Returns an error message, or null when the fields are consistent (spec §1.1).
export function moneyError(m: MoneyFields): string | null {
  if (!isNum(m.amountCash)) return 'Amount must be a number';
  if (!Number.isInteger(m.amountPoints)) return 'Points must be a whole number';
  if (m.kind === 'refund' && (m.amountCash < 0 || m.amountPoints < 0)) return 'Refund amounts must be 0 or more';
  if ((m.kind === 'expense' || m.kind === 'withdrawal') && (m.amountCash < 0 || m.amountPoints < 0)) return 'Amounts must be 0 or more';
  if (m.kind === 'withdrawal') {
    if (m.amountPoints !== 0) return 'A cash withdrawal has no points';
    if (!(m.amountCash > 0)) return 'Enter the amount withdrawn';
    if (m.withdrawalMode !== 'track' && m.withdrawalMode !== 'spend') return "withdrawalMode must be 'track' or 'spend'";
  } else {
    if (m.withdrawalMode !== null) return 'Only a cash withdrawal has a withdrawal mode';
    if (m.amountCash === 0 && m.amountPoints === 0) return 'Transaction must have a non-zero amountCash or amountPoints';
  }
  if (!isNum(m.fxFeeCash) || m.fxFeeCash < 0 || !isNum(m.otherFeesCash) || m.otherFeesCash < 0) return 'Fees must be 0 or more';
  if (m.otherFeesLabel !== null && m.otherFeesLabel.length > 60) return 'Fee label must be 60 characters or fewer';

  const setCount = [m.foreignCurrency, m.foreignAmount, m.exchangeRate].filter(v => v !== null).length;
  if (setCount === 0) return null;
  if (setCount !== 3) return 'Enter the foreign currency, amount and exchange rate together';
  if (!/^[A-Z]{3}$/.test(m.foreignCurrency!)) return 'Currency must be a 3-letter code';
  if (!isNum(m.foreignAmount) || m.foreignAmount <= 0) return 'Foreign amount must be more than 0';
  if (!isNum(m.exchangeRate) || m.exchangeRate <= 0) return 'Exchange rate must be more than 0';
  const tolerance = 0.01 + m.foreignAmount * 0.000001 + 0.005 * m.exchangeRate;
  if (Math.abs(Math.abs(m.amountCash) - m.foreignAmount * m.exchangeRate) > tolerance) {
    return 'The USD amount does not match the foreign amount × exchange rate';
  }
  return null;
}

// Signed USD cost (spec §1.5). `storedCash` is as stored: refunds negative.
export function costOf(
  kind: TransactionKind, storedCash: number, fxFeeCash: number, otherFeesCash: number, withdrawalMode: WithdrawalMode | null,
): number {
  const base = kind === 'withdrawal' && withdrawalMode === 'track' ? 0 : storedCash;
  return round2(base + fxFeeCash + otherFeesCash);
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest --run server/utils/transactionRules.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/utils/transactionRules.ts server/utils/transactionRules.test.ts
git commit -m "feat(expenses): transaction money rules" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 2: Migration `20261201_02_trip_transactions.cjs`

**Files:**
- Create: `server/migrations/migrations/20261201_02_trip_transactions.cjs`
- Test: `server/__tests__/trip-transactions-migration.test.ts`

Down-migration note (differs slightly from spec §1.1 step 4, reconciled in Task 27): SQLite cannot drop a foreign-key column without rebuilding `bookings`, so `down` clears `bookings.loyalty_program_id`/`category_id` and **keeps** the `loyalty_programs` and `expense_categories` tables they reference.

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/__tests__/trip-transactions-migration.test.ts`
Expected: FAIL — cannot find the migration module.

- [ ] **Step 3: Implement the migration**

```js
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
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest --run server/__tests__/trip-transactions-migration.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add server/migrations/migrations/20261201_02_trip_transactions.cjs server/__tests__/trip-transactions-migration.test.ts
git commit -m "feat(expenses): migration for transactions, categories and loyalty programs" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 3: Fresh schema — new tables and columns (additive)

This task only **adds** to `server/db.ts`. `booking_transactions` and `bookings.loyalty_program` are removed later (Tasks 6 and 12) together with the code that uses them, so the suite stays green after every task.

**Files:**
- Modify: `server/db.ts` (trips schema string: `bookings` ~line 356, `payment_methods` ~line 426, after `booking_transactions` ~line 436, indexes ~line 582)
- Test: `server/__tests__/trip-transactions-schema.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/__tests__/trip-transactions-schema.test.ts
import { describe, it, expect, afterEach } from 'vitest';
import { getDb, closeDb } from '../db';

const cols = async (table: string) => (await (await getDb()).all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);

describe('fresh schema for trip expenses', () => {
  afterEach(async () => { await closeDb(); });

  it('has the new tables', async () => {
    expect(await cols('loyalty_programs')).toEqual(['id', 'family_id', 'name', 'archived_at', 'created_at', 'updated_at']);
    expect(await cols('expense_categories')).toEqual(['id', 'family_id', 'name', 'position', 'system_key', 'archived_at', 'created_at', 'updated_at']);
    expect(await cols('transactions')).toEqual([
      'id', 'trip_id', 'booking_id', 'kind', 'item', 'category_id', 'amount_cash', 'amount_points', 'loyalty_program_id',
      'transaction_date', 'notes', 'payment_method_id', 'foreign_currency', 'foreign_amount', 'exchange_rate',
      'fx_fee_cash', 'other_fees_cash', 'other_fees_label', 'withdrawal_mode', 'created_at', 'updated_at',
    ]);
  });

  it('has the new columns on bookings and payment_methods', async () => {
    expect(await cols('bookings')).toEqual(expect.arrayContaining(['loyalty_program_id', 'category_id']));
    expect(await cols('payment_methods')).toContain('is_cash');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/__tests__/trip-transactions-schema.test.ts`
Expected: FAIL — `loyalty_programs` has no columns (`[]`).

- [ ] **Step 3: Edit `server/db.ts`**

In the `bookings` CREATE TABLE, after the line `loyalty_program TEXT,` add:

```sql
      loyalty_program_id TEXT REFERENCES loyalty_programs(id),
      category_id TEXT REFERENCES expense_categories(id),
```

In `payment_methods`, after `archived_at TEXT,` add:

```sql
      is_cash INTEGER NOT NULL DEFAULT 0,
```

Directly **after** the `booking_transactions` CREATE TABLE statement add:

```sql
    CREATE TABLE IF NOT EXISTS loyalty_programs (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      name TEXT NOT NULL,
      archived_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expense_categories (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      name TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      system_key TEXT CHECK (system_key IN ('flight','lodging','transit','cash_withdrawal')),
      archived_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      booking_id TEXT,
      kind TEXT NOT NULL CHECK (kind IN ('payment','refund','expense','withdrawal')),
      item TEXT,
      category_id TEXT,
      amount_cash DECIMAL NOT NULL DEFAULT 0,
      amount_points INTEGER NOT NULL DEFAULT 0,
      loyalty_program_id TEXT,
      transaction_date TEXT NOT NULL,
      notes TEXT,
      payment_method_id TEXT,
      foreign_currency TEXT,
      foreign_amount DECIMAL,
      exchange_rate DECIMAL,
      fx_fee_cash DECIMAL NOT NULL DEFAULT 0,
      other_fees_cash DECIMAL NOT NULL DEFAULT 0,
      other_fees_label TEXT,
      withdrawal_mode TEXT CHECK (withdrawal_mode IN ('track','spend')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES expense_categories(id),
      FOREIGN KEY (loyalty_program_id) REFERENCES loyalty_programs(id),
      FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id)
    );
```

In the index block, after `idx_payment_methods_family`, add (indexes only on the **new tables** — on a legacy DB `db.ts` runs before the migration, so an index on a not-yet-added `bookings` column would crash startup):

```sql
    CREATE INDEX IF NOT EXISTS idx_loyalty_programs_family ON loyalty_programs(family_id);
    CREATE INDEX IF NOT EXISTS idx_expense_categories_family ON expense_categories(family_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_expense_categories_system ON expense_categories(family_id, system_key) WHERE system_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_transactions_trip ON transactions(trip_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_booking ON transactions(booking_id);
```

- [ ] **Step 4: Run the new test and the full server suite**

Run: `npx vitest --run server/__tests__/trip-transactions-schema.test.ts && npx vitest --run server`
Expected: PASS everywhere.

- [ ] **Step 5: Commit**

```bash
git add server/db.ts server/__tests__/trip-transactions-schema.test.ts
git commit -m "feat(expenses): fresh schema for transactions, categories, loyalty programs" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 4: Loyalty program repository, Cash payment method, create-on-save refs

**Files:**
- Create: `server/repositories/loyaltyProgramRepository.ts`, `server/utils/refs.ts`
- Modify: `server/repositories/paymentMethodRepository.ts`
- Test: `server/repositories/loyaltyProgramRepository.test.ts`, `server/utils/refs.test.ts`, `server/__tests__/paymentMethods.routes.test.ts`

- [ ] **Step 1: Write the failing loyalty program test**

```ts
// server/repositories/loyaltyProgramRepository.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { LoyaltyProgramRepository } from './loyaltyProgramRepository';

describe('LoyaltyProgramRepository', () => {
  let repo: LoyaltyProgramRepository;
  let familyId: string;

  beforeEach(async () => {
    const db = await getDb();
    familyId = uuidv4();
    await db.run(`INSERT INTO families (id, name) VALUES (?, 'Fam')`, [familyId]);
    repo = new LoyaltyProgramRepository();
  });
  afterEach(async () => { await closeDb(); });

  it('creates trimmed names and lists active programs by name', async () => {
    await repo.create(familyId, '  World of Hyatt ');
    await repo.create(familyId, 'Delta SkyMiles');
    const list = await repo.list(familyId);
    expect(list.map(p => p.name)).toEqual(['Delta SkyMiles', 'World of Hyatt']);
    expect(list[0]).toMatchObject({ archived: false, usageCount: 0 });
  });

  it('rejects blank, too-long and duplicate names', async () => {
    await expect(repo.create(familyId, '  ')).rejects.toMatchObject({ status: 400, message: 'Name must be 1–60 characters' });
    await expect(repo.create(familyId, 'x'.repeat(61))).rejects.toMatchObject({ status: 400 });
    await repo.create(familyId, 'Hilton Honors');
    await expect(repo.create(familyId, 'hilton honors')).rejects.toMatchObject({ status: 409, message: 'A loyalty program with that name already exists' });
  });

  it('findOrCreate reuses an active program case-insensitively, else creates one', async () => {
    const a = await repo.findOrCreate(familyId, 'Marriott Bonvoy');
    const b = await repo.findOrCreate(familyId, ' marriott bonvoy ');
    expect(b.id).toBe(a.id);
    await repo.update(familyId, a.id, { archived: true });
    const c = await repo.findOrCreate(familyId, 'Marriott Bonvoy');
    expect(c.id).not.toBe(a.id);
  });

  it('renames, archives and unarchives', async () => {
    const p = await repo.create(familyId, 'Hyatt');
    expect((await repo.update(familyId, p.id, { name: 'World of Hyatt' })).name).toBe('World of Hyatt');
    expect((await repo.update(familyId, p.id, { archived: true })).archived).toBe(true);
    expect(await repo.list(familyId)).toEqual([]);
    expect((await repo.list(familyId, true)).length).toBe(1);
    expect((await repo.update(familyId, p.id, { archived: false })).archived).toBe(false);
  });

  it('refuses to delete a program used by a booking or transaction', async () => {
    const db = await getDb();
    const p = await repo.create(familyId, 'Hyatt');
    const tripId = uuidv4();
    await db.run(`INSERT INTO trips (id, family_id, name) VALUES (?, ?, 'T')`, [tripId, familyId]);
    await db.run(`INSERT INTO bookings (id, trip_id, loyalty_program_id) VALUES (?, ?, ?)`, [uuidv4(), tripId, p.id]);
    await expect(repo.remove(familyId, p.id)).rejects.toMatchObject({ status: 409, message: 'Loyalty program is used 1 time. Archive it instead.' });
    const unused = await repo.create(familyId, 'Other');
    await repo.remove(familyId, unused.id);
    expect(await repo.getById(familyId, unused.id)).toBeNull();
  });

  it('scopes everything to the family', async () => {
    const p = await repo.create(familyId, 'Hyatt');
    expect(await repo.getById(uuidv4(), p.id)).toBeNull();
    await expect(repo.update(uuidv4(), p.id, { name: 'X' })).rejects.toMatchObject({ status: 404 });
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/repositories/loyaltyProgramRepository.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the repository**

```ts
// server/repositories/loyaltyProgramRepository.ts
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';

export interface LoyaltyProgram {
  id: string;
  name: string;
  archived: boolean;
  /** Bookings plus transactions that reference the program. */
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export class LoyaltyProgramError extends Error {
  constructor(message: string, public status: 400 | 404 | 409) {
    super(message);
    this.name = 'LoyaltyProgramError';
  }
}

const SELECT = `
  SELECT lp.id, lp.name, lp.archived_at AS archivedAt, lp.created_at AS createdAt, lp.updated_at AS updatedAt,
         (SELECT COUNT(*) FROM bookings b WHERE b.loyalty_program_id = lp.id)
         + (SELECT COUNT(*) FROM transactions t WHERE t.loyalty_program_id = lp.id) AS usageCount
  FROM loyalty_programs lp`;

function hydrate(row: any): LoyaltyProgram {
  return {
    id: row.id, name: row.name, archived: row.archivedAt != null,
    usageCount: Number(row.usageCount ?? 0), createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export function normalizeProgramName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 1 || name.length > 60) throw new LoyaltyProgramError('Name must be 1–60 characters', 400);
  return name;
}

export class LoyaltyProgramRepository {
  private db = getDb();

  async list(familyId: string, includeArchived = false): Promise<LoyaltyProgram[]> {
    const db = await this.db;
    const rows = await db.all(
      `${SELECT} WHERE lp.family_id = ? ${includeArchived ? '' : 'AND lp.archived_at IS NULL'}
       ORDER BY (lp.archived_at IS NOT NULL), lower(lp.name)`,
      [familyId]
    );
    return rows.map(hydrate);
  }

  async getById(familyId: string, id: string): Promise<LoyaltyProgram | null> {
    const db = await this.db;
    const row = await db.get(`${SELECT} WHERE lp.family_id = ? AND lp.id = ?`, [familyId, id]);
    return row ? hydrate(row) : null;
  }

  async create(familyId: string, rawName: unknown): Promise<LoyaltyProgram> {
    const name = normalizeProgramName(rawName);
    await this.assertUnique(familyId, name, null);
    const id = uuidv4();
    const db = await this.db;
    await db.run(`INSERT INTO loyalty_programs (id, family_id, name) VALUES (?, ?, ?)`, [id, familyId, name]);
    return (await this.getById(familyId, id))!;
  }

  // Used by create-on-save: an active program with this name (any case), or a new one.
  async findOrCreate(familyId: string, rawName: unknown): Promise<LoyaltyProgram> {
    const name = normalizeProgramName(rawName);
    const db = await this.db;
    const row = await db.get(
      `SELECT id FROM loyalty_programs WHERE family_id = ? AND archived_at IS NULL AND lower(name) = lower(?)`, [familyId, name]);
    return row ? (await this.getById(familyId, row.id))! : this.create(familyId, name);
  }

  async update(familyId: string, id: string, updates: { name?: unknown; archived?: unknown }): Promise<LoyaltyProgram> {
    const existing = await this.getById(familyId, id);
    if (!existing) throw new LoyaltyProgramError('Loyalty program not found', 404);
    const name = updates.name !== undefined ? normalizeProgramName(updates.name) : existing.name;
    const archived = updates.archived !== undefined ? Boolean(updates.archived) : existing.archived;
    if (!archived) await this.assertUnique(familyId, name, id);
    const db = await this.db;
    await db.run(
      `UPDATE loyalty_programs
       SET name = ?, archived_at = CASE WHEN ? THEN COALESCE(archived_at, datetime('now')) ELSE NULL END,
           updated_at = datetime('now')
       WHERE id = ? AND family_id = ?`,
      [name, archived ? 1 : 0, id, familyId]
    );
    return (await this.getById(familyId, id))!;
  }

  async remove(familyId: string, id: string): Promise<void> {
    const existing = await this.getById(familyId, id);
    if (!existing) throw new LoyaltyProgramError('Loyalty program not found', 404);
    if (existing.usageCount > 0) {
      const n = existing.usageCount;
      throw new LoyaltyProgramError(`Loyalty program is used ${n} time${n === 1 ? '' : 's'}. Archive it instead.`, 409);
    }
    const db = await this.db;
    await db.run(`DELETE FROM loyalty_programs WHERE id = ? AND family_id = ?`, [id, familyId]);
  }

  private async assertUnique(familyId: string, name: string, exceptId: string | null): Promise<void> {
    const db = await this.db;
    const clash = await db.get(
      `SELECT id FROM loyalty_programs WHERE family_id = ? AND archived_at IS NULL AND lower(name) = lower(?) AND id != ?`,
      [familyId, name, exceptId ?? '']
    );
    if (clash) throw new LoyaltyProgramError('A loyalty program with that name already exists', 409);
  }
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest --run server/repositories/loyaltyProgramRepository.test.ts`
Expected: PASS.

- [ ] **Step 5: Add Cash + findOrCreate to `paymentMethodRepository.ts`**

Add the import `import { withTransaction } from '../utils/transaction';`. Change the interface, `SELECT` and `hydrate`:

```ts
export interface PaymentMethod {
  id: string;
  nickname: string;
  archived: boolean;
  /** The family's built-in "Cash" method. */
  isCash: boolean;
  transactionCount: number;
  createdAt: string;
  updatedAt: string;
}

const SELECT = `
  SELECT pm.id, pm.nickname, pm.archived_at as archivedAt, pm.is_cash as isCash, pm.created_at as createdAt, pm.updated_at as updatedAt,
         (SELECT COUNT(*) FROM booking_transactions t WHERE t.payment_method_id = pm.id) as transactionCount
  FROM payment_methods pm`;

function hydrate(row: any): PaymentMethod {
  return {
    id: row.id, nickname: row.nickname, archived: row.archivedAt != null, isCash: Boolean(row.isCash),
    transactionCount: Number(row.transactionCount ?? 0), createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

const CASH_LOCKED = "The Cash payment method can't be changed";
```

(`booking_transactions` in the count becomes `transactions` in Task 6.)

At the top of `list()` add `await this.ensureCash(familyId);`. At the top of `update()` (after the not-found check) add:

```ts
    if (existing.isCash && (updates.nickname !== undefined || updates.archived !== undefined)) {
      throw new PaymentMethodError(CASH_LOCKED, 400);
    }
```

At the top of `remove()` (after the not-found check) add:

```ts
    if (existing.isCash) throw new PaymentMethodError(CASH_LOCKED, 400);
```

Add these methods to the class:

```ts
  // Flags an active method named "Cash" (any case), or creates one. Called lazily from list().
  async ensureCash(familyId: string): Promise<void> {
    const db = await this.db;
    const flagged = () => db.get(`SELECT id FROM payment_methods WHERE family_id = ? AND is_cash = 1`, [familyId]);
    if (await flagged()) return;
    await withTransaction(db, async () => {
      if (await flagged()) return;
      const named = await db.get(
        `SELECT id FROM payment_methods WHERE family_id = ? AND archived_at IS NULL AND lower(nickname) = 'cash'`, [familyId]);
      if (named) await db.run(`UPDATE payment_methods SET is_cash = 1 WHERE id = ?`, [named.id]);
      else await db.run(`INSERT INTO payment_methods (id, family_id, nickname, is_cash) VALUES (?, ?, 'Cash', 1)`, [uuidv4(), familyId]);
    });
  }

  // Used by create-on-save: an active method with this nickname (any case), or a new one.
  async findOrCreate(familyId: string, rawNickname: unknown): Promise<PaymentMethod> {
    const nickname = normalizeNickname(rawNickname);
    const db = await this.db;
    const row = await db.get(
      `SELECT id FROM payment_methods WHERE family_id = ? AND archived_at IS NULL AND lower(nickname) = lower(?)`, [familyId, nickname]);
    return row ? (await this.getById(familyId, row.id))! : this.create(familyId, nickname);
  }
```

- [ ] **Step 6: Add Cash route tests to `server/__tests__/paymentMethods.routes.test.ts`**

Append inside the `describe`:

```ts
  it('lists the family Cash method once, flagged isCash', async () => {
    const first = await pm.list();
    const cash = first.body.filter((m: { isCash: boolean }) => m.isCash);
    expect(cash).toEqual([expect.objectContaining({ nickname: 'Cash', isCash: true, archived: false })]);
    const again = await pm.list();
    expect(again.body.filter((m: { isCash: boolean }) => m.isCash).length).toBe(1);
  });

  it('flags an existing "cash" method instead of creating another', async () => {
    const own = await pm.create({ nickname: 'cash' });
    const list = await pm.list();
    expect(list.body.filter((m: { nickname: string }) => m.nickname.toLowerCase() === 'cash')).toEqual([
      expect.objectContaining({ id: own.body.id, isCash: true }),
    ]);
  });

  it("can't rename, archive or delete Cash", async () => {
    const cash = (await pm.list()).body.find((m: { isCash: boolean }) => m.isCash);
    for (const res of [await pm.update(cash.id, { nickname: 'Money' }), await pm.update(cash.id, { archived: true }), await pm.remove(cash.id)]) {
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("The Cash payment method can't be changed");
    }
  });
```

Then run `npx vitest --run server/__tests__/paymentMethods.routes.test.ts`. Existing tests that compare whole lists now also see `Cash` (sorted by nickname, e.g. `['Amex - 9', 'Cash', 'Visa - 1234']`) and `isCash: false` on other methods; update those expectations accordingly. Expected after the update: PASS.

- [ ] **Step 7: Write the failing refs test**

```ts
// server/utils/refs.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { RefError, readRef, resolveLoyaltyProgram, resolvePaymentMethod } from './refs';
import { PaymentMethodRepository } from '../repositories/paymentMethodRepository';
import { LoyaltyProgramRepository } from '../repositories/loyaltyProgramRepository';

describe('readRef', () => {
  it('reads an id, a name, or nothing', () => {
    expect(readRef({ paymentMethodId: 'a' }, 'paymentMethod')).toEqual({ ref: { id: 'a' } });
    expect(readRef({ paymentMethodId: null }, 'paymentMethod')).toEqual({ ref: { id: null } });
    expect(readRef({ loyaltyProgramName: '  Hyatt ' }, 'loyaltyProgram')).toEqual({ ref: { name: 'Hyatt' } });
    expect(readRef({}, 'paymentMethod')).toEqual({});
    expect(readRef({ paymentMethodId: undefined }, 'paymentMethod')).toEqual({});
  });

  it('rejects both, bad ids and blank names', () => {
    expect(readRef({ paymentMethodId: 'a', paymentMethodName: 'b' }, 'paymentMethod').error).toBe('Send paymentMethodId or paymentMethodName, not both');
    expect(readRef({ paymentMethodId: 5 }, 'paymentMethod').error).toBe('Unknown payment method');
    expect(readRef({ loyaltyProgramName: '  ' }, 'loyaltyProgram').error).toBe('Enter a loyalty program name');
  });
});

describe('resolve*', () => {
  let familyId: string;
  beforeEach(async () => {
    const db = await getDb();
    familyId = uuidv4();
    await db.run(`INSERT INTO families (id, name) VALUES (?, 'Fam')`, [familyId]);
  });
  afterEach(async () => { await closeDb(); });

  it('returns undefined when nothing was sent and null for a cleared id', async () => {
    expect(await resolvePaymentMethod(familyId, undefined, null)).toBeUndefined();
    expect(await resolvePaymentMethod(familyId, { id: null }, 'x')).toBeNull();
  });

  it('creates a payment method from a new name and reuses a matching one', async () => {
    const id = await resolvePaymentMethod(familyId, { name: 'Visa 2003' }, null);
    expect(await resolvePaymentMethod(familyId, { name: 'visa 2003' }, null)).toBe(id);
    expect((await new PaymentMethodRepository().getById(familyId, id!))!.nickname).toBe('Visa 2003');
  });

  it('rejects unknown ids, other families and newly chosen archived ids', async () => {
    const repo = new PaymentMethodRepository();
    const m = await repo.create(familyId, 'Old');
    await repo.update(familyId, m.id, { archived: true });
    await expect(resolvePaymentMethod(familyId, { id: 'nope' }, null)).rejects.toEqual(new RefError('Unknown payment method'));
    await expect(resolvePaymentMethod(uuidv4(), { id: m.id }, null)).rejects.toEqual(new RefError('Unknown payment method'));
    await expect(resolvePaymentMethod(familyId, { id: m.id }, null)).rejects.toEqual(new RefError('Payment method is archived'));
    expect(await resolvePaymentMethod(familyId, { id: m.id }, m.id)).toBe(m.id);
  });

  it('resolves loyalty programs the same way', async () => {
    const id = await resolveLoyaltyProgram(familyId, { name: 'World of Hyatt' }, null);
    expect((await new LoyaltyProgramRepository().getById(familyId, id!))!.name).toBe('World of Hyatt');
    await expect(resolveLoyaltyProgram(familyId, { id: 'nope' }, null)).rejects.toEqual(new RefError('Unknown loyalty program'));
  });
});
```

- [ ] **Step 8: Run it to see it fail**

Run: `npx vitest --run server/utils/refs.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 9: Implement `server/utils/refs.ts`**

```ts
// server/utils/refs.ts
// Create-on-save references: a body names a payment method or loyalty program by `<key>Id` or `<key>Name`.
import { PaymentMethodRepository } from '../repositories/paymentMethodRepository';
import { LoyaltyProgramRepository } from '../repositories/loyaltyProgramRepository';

export type RefKey = 'paymentMethod' | 'loyaltyProgram';
export type Ref = { id: string | null } | { name: string };

export class RefError extends Error {
  status = 400 as const;
  constructor(message: string) {
    super(message);
    this.name = 'RefError';
  }
}

const LABEL: Record<RefKey, string> = { paymentMethod: 'payment method', loyaltyProgram: 'loyalty program' };

// `ref` is undefined when the body sends neither key.
export function readRef(body: object, key: RefKey): { ref?: Ref; error?: string } {
  const b = body as Record<string, unknown>;
  const id = b[`${key}Id`];
  const name = b[`${key}Name`];
  if (id !== undefined && name !== undefined) return { error: `Send ${key}Id or ${key}Name, not both` };
  if (id !== undefined) {
    if (id !== null && typeof id !== 'string') return { error: `Unknown ${LABEL[key]}` };
    return { ref: { id: (id as string | null) || null } };
  }
  if (name !== undefined) {
    if (typeof name !== 'string' || !name.trim()) return { error: `Enter a ${LABEL[key]} name` };
    return { ref: { name: name.trim() } };
  }
  return {};
}

// Repositories are created per call so tests that reopen the database never hold a closed handle.
// Returns undefined when `ref` is undefined (leave unchanged). An archived id is only accepted when it is `current`.
export async function resolvePaymentMethod(familyId: string, ref: Ref | undefined, current: string | null): Promise<string | null | undefined> {
  if (ref === undefined) return undefined;
  const repo = new PaymentMethodRepository();
  if ('name' in ref) return (await repo.findOrCreate(familyId, ref.name)).id;
  if (ref.id === null) return null;
  const method = await repo.getById(familyId, ref.id);
  if (!method) throw new RefError('Unknown payment method');
  if (method.archived && ref.id !== current) throw new RefError('Payment method is archived');
  return ref.id;
}

export async function resolveLoyaltyProgram(familyId: string, ref: Ref | undefined, current: string | null): Promise<string | null | undefined> {
  if (ref === undefined) return undefined;
  const repo = new LoyaltyProgramRepository();
  if ('name' in ref) return (await repo.findOrCreate(familyId, ref.name)).id;
  if (ref.id === null) return null;
  const program = await repo.getById(familyId, ref.id);
  if (!program) throw new RefError('Unknown loyalty program');
  if (program.archived && ref.id !== current) throw new RefError('Loyalty program is archived');
  return ref.id;
}
```

- [ ] **Step 10: Run the tests**

Run: `npx vitest --run server/utils/refs.test.ts server/repositories/loyaltyProgramRepository.test.ts server/__tests__/paymentMethods.routes.test.ts`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add server/repositories/loyaltyProgramRepository.ts server/repositories/loyaltyProgramRepository.test.ts \
  server/repositories/paymentMethodRepository.ts server/utils/refs.ts server/utils/refs.test.ts server/__tests__/paymentMethods.routes.test.ts
git commit -m "feat(expenses): loyalty programs, Cash payment method, create-on-save refs" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 5: Expense category repository

**Files:**
- Create: `server/repositories/expenseCategoryRepository.ts`
- Test: `server/repositories/expenseCategoryRepository.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/repositories/expenseCategoryRepository.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { ExpenseCategoryRepository } from './expenseCategoryRepository';

const DEFAULT_NAMES = [
  'Flight', 'Lodging', 'Transit', 'Food', 'Parking', 'Gas', 'Activities / Entertainment', 'Tickets', 'Gifts / Shopping', 'Fees', 'Cash withdrawal', 'Other',
];

describe('ExpenseCategoryRepository', () => {
  let repo: ExpenseCategoryRepository;
  let familyId: string;

  beforeEach(async () => {
    const db = await getDb();
    familyId = uuidv4();
    await db.run(`INSERT INTO families (id, name) VALUES (?, 'Fam')`, [familyId]);
    repo = new ExpenseCategoryRepository();
  });
  afterEach(async () => { await closeDb(); });

  it('seeds the defaults lazily, once', async () => {
    const list = await repo.list(familyId);
    expect(list.map(c => c.name)).toEqual(DEFAULT_NAMES);
    expect(list.filter(c => c.systemKey).map(c => c.systemKey)).toEqual(['flight', 'lodging', 'transit', 'cash_withdrawal']);
    await repo.list(familyId);
    expect((await repo.list(familyId, true)).length).toBe(12);
  });

  it('adds a missing built-in without touching the rest', async () => {
    await repo.list(familyId);
    const db = await getDb();
    await db.run(`DELETE FROM expense_categories WHERE family_id = ? AND system_key = 'transit'`, [familyId]);
    const list = await repo.list(familyId);
    expect(list.length).toBe(12);
    expect(list[list.length - 1]).toMatchObject({ name: 'Transit', systemKey: 'transit' });
  });

  it('creates at the end, trims and rejects duplicates (including built-in names)', async () => {
    const c = await repo.create(familyId, '  Laundry ');
    expect(c).toMatchObject({ name: 'Laundry', position: 12, systemKey: null, archived: false, transactionCount: 0 });
    await expect(repo.create(familyId, 'laundry')).rejects.toMatchObject({ status: 409, message: 'A category with that name already exists' });
    await expect(repo.create(familyId, 'flight')).rejects.toMatchObject({ status: 409 });
    await expect(repo.create(familyId, 'x'.repeat(41))).rejects.toMatchObject({ status: 400, message: 'Name must be 1–40 characters' });
  });

  it('locks built-ins except for reordering', async () => {
    const flight = (await repo.list(familyId)).find(c => c.systemKey === 'flight')!;
    await expect(repo.update(familyId, flight.id, { name: 'Air' })).rejects.toMatchObject({ status: 400, message: "Built-in categories can't be changed" });
    await expect(repo.update(familyId, flight.id, { archived: true })).rejects.toMatchObject({ status: 400 });
    await expect(repo.remove(familyId, flight.id)).rejects.toMatchObject({ status: 400 });
    const moved = await repo.update(familyId, flight.id, { position: 3 });
    expect(moved.position).toBe(3);
    expect((await repo.list(familyId)).map(c => c.name).slice(0, 4)).toEqual(['Lodging', 'Transit', 'Food', 'Flight']);
  });

  it('renames, archives and deletes unused custom categories', async () => {
    const food = (await repo.list(familyId)).find(c => c.name === 'Food')!;
    expect((await repo.update(familyId, food.id, { name: 'Meals' })).name).toBe('Meals');
    expect((await repo.update(familyId, food.id, { archived: true })).archived).toBe(true);
    expect((await repo.list(familyId)).some(c => c.id === food.id)).toBe(false);
    await repo.remove(familyId, food.id);
    expect(await repo.getById(familyId, food.id)).toBeNull();
  });

  it('refuses to delete a category used by a booking', async () => {
    const db = await getDb();
    const tickets = (await repo.list(familyId)).find(c => c.name === 'Tickets')!;
    const tripId = uuidv4();
    await db.run(`INSERT INTO trips (id, family_id, name) VALUES (?, ?, 'T')`, [tripId, familyId]);
    await db.run(`INSERT INTO bookings (id, trip_id, category_id) VALUES (?, ?, ?)`, [uuidv4(), tripId, tickets.id]);
    await expect(repo.remove(familyId, tickets.id)).rejects.toMatchObject({ status: 409, message: 'Category is used by 1 transaction. Archive it instead.' });
  });

  it('finds built-ins and activity defaults', async () => {
    expect((await repo.getBySystemKey(familyId, 'cash_withdrawal')).name).toBe('Cash withdrawal');
    const list = await repo.list(familyId);
    expect(await repo.defaultForActivity(familyId, 'ticket')).toBe(list.find(c => c.name === 'Tickets')!.id);
    expect(await repo.defaultForActivity(familyId, 'tour')).toBe(list.find(c => c.name === 'Activities / Entertainment')!.id);
    expect(await repo.defaultForActivity(familyId, 'reservation')).toBe(list.find(c => c.name === 'Food')!.id);
    await repo.update(familyId, list.find(c => c.name === 'Food')!.id, { name: 'Meals' });
    expect(await repo.defaultForActivity(familyId, 'reservation')).toBeNull();
  });

  it('usableId accepts active non-withdrawal categories only', async () => {
    const list = await repo.list(familyId);
    const transit = list.find(c => c.systemKey === 'transit')!;
    const cash = list.find(c => c.systemKey === 'cash_withdrawal')!;
    const gas = list.find(c => c.name === 'Gas')!;
    expect(await repo.usableId(familyId, transit.id, null)).toBe(transit.id);
    await expect(repo.usableId(familyId, cash.id, null)).rejects.toMatchObject({ status: 400, message: 'Unknown category' });
    await expect(repo.usableId(familyId, 'nope', null)).rejects.toMatchObject({ status: 400 });
    await repo.update(familyId, gas.id, { archived: true });
    await expect(repo.usableId(familyId, gas.id, null)).rejects.toMatchObject({ status: 400 });
    expect(await repo.usableId(familyId, gas.id, gas.id)).toBe(gas.id);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/repositories/expenseCategoryRepository.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// server/repositories/expenseCategoryRepository.ts
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';

export type SystemCategoryKey = 'flight' | 'lodging' | 'transit' | 'cash_withdrawal';

export interface ExpenseCategory {
  id: string;
  name: string;
  position: number;
  systemKey: SystemCategoryKey | null;
  archived: boolean;
  /** Transactions plus bookings that use the category. */
  transactionCount: number;
  createdAt: string;
  updatedAt: string;
}

export class ExpenseCategoryError extends Error {
  constructor(message: string, public status: 400 | 404 | 409) {
    super(message);
    this.name = 'ExpenseCategoryError';
  }
}

export const DEFAULT_CATEGORIES: Array<{ name: string; systemKey: SystemCategoryKey | null }> = [
  { name: 'Flight', systemKey: 'flight' },
  { name: 'Lodging', systemKey: 'lodging' },
  { name: 'Transit', systemKey: 'transit' },
  { name: 'Food', systemKey: null },
  { name: 'Parking', systemKey: null },
  { name: 'Gas', systemKey: null },
  { name: 'Activities / Entertainment', systemKey: null },
  { name: 'Tickets', systemKey: null },
  { name: 'Gifts / Shopping', systemKey: null },
  { name: 'Fees', systemKey: null },
  { name: 'Cash withdrawal', systemKey: 'cash_withdrawal' },
  { name: 'Other', systemKey: null },
];

// Matched by name among the family's active custom categories; a renamed/archived default gives null.
export const ACTIVITY_DEFAULT_CATEGORY: Record<string, string> = {
  ticket: 'Tickets', tour: 'Activities / Entertainment', reservation: 'Food',
};

const SYSTEM_KEYS = DEFAULT_CATEGORIES.flatMap(c => (c.systemKey ? [c.systemKey] : []));
const LOCKED = "Built-in categories can't be changed";
const INSERT = `INSERT INTO expense_categories (id, family_id, name, position, system_key) VALUES (?, ?, ?, ?, ?)`;

const SELECT = `
  SELECT c.id, c.name, c.position, c.system_key AS systemKey, c.archived_at AS archivedAt,
         c.created_at AS createdAt, c.updated_at AS updatedAt,
         (SELECT COUNT(*) FROM transactions t WHERE t.category_id = c.id)
         + (SELECT COUNT(*) FROM bookings b WHERE b.category_id = c.id) AS transactionCount
  FROM expense_categories c`;

function hydrate(row: any): ExpenseCategory {
  return {
    id: row.id, name: row.name, position: Number(row.position), systemKey: row.systemKey ?? null,
    archived: row.archivedAt != null, transactionCount: Number(row.transactionCount ?? 0),
    createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export function normalizeCategoryName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 1 || name.length > 40) throw new ExpenseCategoryError('Name must be 1–40 characters', 400);
  return name;
}

export class ExpenseCategoryRepository {
  private db = getDb();

  // Inserts all defaults for a family with none, and any missing built-in otherwise.
  async ensureSeeded(familyId: string): Promise<void> {
    const db = await this.db;
    const keys = async (): Promise<Array<string | null>> =>
      (await db.all(`SELECT system_key AS k FROM expense_categories WHERE family_id = ?`, [familyId])).map((r: any) => r.k);
    const complete = (ks: Array<string | null>) => ks.length > 0 && SYSTEM_KEYS.every(k => ks.includes(k));
    if (complete(await keys())) return;
    await withTransaction(db, async () => {
      const existing = await keys();
      if (complete(existing)) return;
      if (existing.length === 0) {
        for (const [i, c] of DEFAULT_CATEGORIES.entries()) await db.run(INSERT, [uuidv4(), familyId, c.name, i, c.systemKey]);
        return;
      }
      let { maxPos } = await db.get(
        `SELECT COALESCE(MAX(position), -1) AS maxPos FROM expense_categories WHERE family_id = ?`, [familyId]);
      for (const c of DEFAULT_CATEGORIES) {
        if (c.systemKey && !existing.includes(c.systemKey)) await db.run(INSERT, [uuidv4(), familyId, c.name, ++maxPos, c.systemKey]);
      }
    });
  }

  async list(familyId: string, includeArchived = false): Promise<ExpenseCategory[]> {
    await this.ensureSeeded(familyId);
    const db = await this.db;
    const rows = await db.all(
      `${SELECT} WHERE c.family_id = ? ${includeArchived ? '' : 'AND c.archived_at IS NULL'} ORDER BY c.position, lower(c.name)`,
      [familyId]
    );
    return rows.map(hydrate);
  }

  async getById(familyId: string, id: string): Promise<ExpenseCategory | null> {
    const db = await this.db;
    const row = await db.get(`${SELECT} WHERE c.family_id = ? AND c.id = ?`, [familyId, id]);
    return row ? hydrate(row) : null;
  }

  async getBySystemKey(familyId: string, key: SystemCategoryKey): Promise<ExpenseCategory> {
    await this.ensureSeeded(familyId);
    const db = await this.db;
    return hydrate(await db.get(`${SELECT} WHERE c.family_id = ? AND c.system_key = ?`, [familyId, key]));
  }

  async defaultForActivity(familyId: string, kind: string): Promise<string | null> {
    const name = ACTIVITY_DEFAULT_CATEGORY[kind];
    if (!name) return null;
    await this.ensureSeeded(familyId);
    const db = await this.db;
    const row = await db.get(
      `SELECT id FROM expense_categories
       WHERE family_id = ? AND archived_at IS NULL AND system_key IS NULL AND lower(name) = lower(?)`,
      [familyId, name]
    );
    return row?.id ?? null;
  }

  // An expense (or activity booking) may use any active category except Cash withdrawal;
  // an archived one only when it is already the stored value (`current`).
  async usableId(familyId: string, id: string, current: string | null): Promise<string> {
    const c = await this.getById(familyId, id);
    if (!c || c.systemKey === 'cash_withdrawal' || (c.archived && id !== current)) {
      throw new ExpenseCategoryError('Unknown category', 400);
    }
    return id;
  }

  async create(familyId: string, rawName: unknown): Promise<ExpenseCategory> {
    const name = normalizeCategoryName(rawName);
    await this.ensureSeeded(familyId);
    await this.assertUnique(familyId, name, null);
    const db = await this.db;
    const { maxPos } = await db.get(
      `SELECT COALESCE(MAX(position), -1) AS maxPos FROM expense_categories WHERE family_id = ?`, [familyId]);
    const id = uuidv4();
    await db.run(INSERT, [id, familyId, name, maxPos + 1, null]);
    return (await this.getById(familyId, id))!;
  }

  // `position` is the 0-based index in the full list (archived included).
  async update(familyId: string, id: string, updates: { name?: unknown; archived?: unknown; position?: unknown }): Promise<ExpenseCategory> {
    const existing = await this.getById(familyId, id);
    if (!existing) throw new ExpenseCategoryError('Category not found', 404);
    if (existing.systemKey && (updates.name !== undefined || updates.archived !== undefined)) {
      throw new ExpenseCategoryError(LOCKED, 400);
    }
    const name = updates.name !== undefined ? normalizeCategoryName(updates.name) : existing.name;
    const archived = updates.archived !== undefined ? Boolean(updates.archived) : existing.archived;
    if (!archived) await this.assertUnique(familyId, name, id);
    if (updates.position !== undefined && (typeof updates.position !== 'number' || !Number.isInteger(updates.position))) {
      throw new ExpenseCategoryError('position must be a whole number', 400);
    }
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(
        `UPDATE expense_categories
         SET name = ?, archived_at = CASE WHEN ? THEN COALESCE(archived_at, datetime('now')) ELSE NULL END,
             updated_at = datetime('now')
         WHERE id = ? AND family_id = ?`,
        [name, archived ? 1 : 0, id, familyId]
      );
      if (updates.position !== undefined) {
        const ids: string[] = (await db.all(
          `SELECT id FROM expense_categories WHERE family_id = ? ORDER BY position, lower(name)`, [familyId],
        )).map((r: any) => r.id).filter((x: string) => x !== id);
        ids.splice(Math.max(0, Math.min(updates.position as number, ids.length)), 0, id);
        for (const [i, cid] of ids.entries()) await db.run(`UPDATE expense_categories SET position = ? WHERE id = ?`, [i, cid]);
      }
    });
    return (await this.getById(familyId, id))!;
  }

  async remove(familyId: string, id: string): Promise<void> {
    const existing = await this.getById(familyId, id);
    if (!existing) throw new ExpenseCategoryError('Category not found', 404);
    if (existing.systemKey) throw new ExpenseCategoryError(LOCKED, 400);
    if (existing.transactionCount > 0) {
      const n = existing.transactionCount;
      throw new ExpenseCategoryError(`Category is used by ${n} transaction${n === 1 ? '' : 's'}. Archive it instead.`, 409);
    }
    const db = await this.db;
    await db.run(`DELETE FROM expense_categories WHERE id = ? AND family_id = ?`, [id, familyId]);
  }

  private async assertUnique(familyId: string, name: string, exceptId: string | null): Promise<void> {
    const db = await this.db;
    const clash = await db.get(
      `SELECT id FROM expense_categories WHERE family_id = ? AND archived_at IS NULL AND lower(name) = lower(?) AND id != ?`,
      [familyId, name, exceptId ?? '']
    );
    if (clash) throw new ExpenseCategoryError('A category with that name already exists', 409);
  }
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest --run server/repositories/expenseCategoryRepository.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/repositories/expenseCategoryRepository.ts server/repositories/expenseCategoryRepository.test.ts
git commit -m "feat(expenses): family expense categories with built-ins" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 6: `TransactionRepository` replaces `BookingTransactionRepository`

One repository writes every transaction row. Booking rows keep the old method names (`addTransaction`, `getTransactionsForBooking`, `updateTransaction`, `deleteTransaction`, `getTransactionById`) so callers only change their import; trip rows add `addTripTransaction` and `getTransactionsForTrip`. Every write runs in one DB transaction, so a payment method or loyalty program created from a typed name disappears again if anything later fails.

Rules the save applies (spec §1.1, §2.1, §2.2):
- Input is merged over the stored row: a key that is present (even `null`) replaces the stored value; a missing key keeps it.
- Manual rows (`expense`, `withdrawal`) need `item` (trimmed, 1–120 chars). An expense needs `categoryId` (any active family category except Cash withdrawal, checked by `ExpenseCategoryRepository.usableId`); a withdrawal always gets the built-in Cash withdrawal category.
- Booking rows (`payment`, `refund`) reject `item` and `categoryId`.
- `kind` never changes on update.
- Money fields are checked by `moneyError` (Task 1). `foreignCurrency` is upper-cased; `exchangeRate` is rounded to 6 places.
- The loyalty program only matters when points ≠ 0 (otherwise it is stored null). Manual rows with points need one. Booking rows default to the booking's program and may stay null ("Unknown program").
- Refunds are stored negative and returned positive (as before).

The read side derives `label`, `categoryId`/`categoryName`/`categorySource`, `elementId` and `cost` for every row.

**Files:**
- Create: `server/repositories/transactionRepository.ts`
- Move: `server/repositories/bookingTransactionRepository.test.ts` → `server/repositories/transactionRepository.test.ts` (then extend)
- Delete: `server/repositories/bookingTransactionRepository.ts`
- Modify: `server/services/bookingService.ts`, `server/services/bookingLifecycleService.ts`, `server/routes/tripRoutes.ts` (imports + the four `/bookings/:bookingId/transactions` routes), `server/repositories/bookingRepository.ts` (`deleteBooking`, `hydrate` totals), `server/repositories/paymentMethodRepository.ts` (usage count), `server/db.ts` (drop `booking_transactions`)
- Modify tests that name the old class/table: `server/services/singleBookingElementService.test.ts`, `server/services/bookingLifecycleService.test.ts`, `server/repositories/bookingRepository.lifecycle.test.ts`, `server/repositories/bookingRepository.test.ts`, `server/__tests__/priceEntry.routes.test.ts`
- Create: `server/utils/httpErrors.ts`

- [ ] **Step 1: Move the old test file and point it at the new class**

```bash
git mv server/repositories/bookingTransactionRepository.test.ts server/repositories/transactionRepository.test.ts
sed -i "s/BookingTransactionRepository/TransactionRepository/g; s#'./bookingTransactionRepository'#'./transactionRepository'#; s/booking_transactions/transactions/g" server/repositories/transactionRepository.test.ts
```

- [ ] **Step 2: Append the trip-ledger tests**

Add these imports at the top of `server/repositories/transactionRepository.test.ts` (next to the existing ones):

```ts
import { ExpenseCategoryRepository } from './expenseCategoryRepository';
import { LoyaltyProgramRepository } from './loyaltyProgramRepository';
import { PaymentMethodRepository } from './paymentMethodRepository';
```

Append at the end of the file:

```ts
describe('TransactionRepository — trip ledger', () => {
  let repo: TransactionRepository;
  let familyId: string;
  let tripId: string;
  let hotelId: string;
  let hotelBooking: string;
  let food: string;

  const element = async (type: string, name: string) => {
    const id = uuidv4();
    await (await getDb()).run(
      `INSERT INTO trip_elements (id, trip_id, element_type, name, created_at, updated_at) VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [id, tripId, type, name]
    );
    return id;
  };
  const booking = async (elementIds: string[], confirmationNumber?: string) =>
    (await new BookingRepository().createBooking(tripId, { elementIds, travelerIds: [], confirmationNumber })).id;
  const expense = (extra: Record<string, unknown> = {}) =>
    repo.addTripTransaction(tripId, { kind: 'expense', item: 'Tacos', categoryId: food, amountCash: 10, ...extra });

  beforeEach(async () => {
    const db = await getDb();
    repo = new TransactionRepository();
    familyId = uuidv4();
    tripId = uuidv4();
    await db.run(`INSERT INTO families (id, name, created_at, updated_at) VALUES (?, 'F', datetime('now'), datetime('now'))`, [familyId]);
    await db.run(
      `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
       VALUES (?, ?, 'T', '2027-01-01', '2027-01-09', datetime('now'), datetime('now'))`,
      [tripId, familyId]
    );
    hotelId = await element('hotel', 'Casa');
    hotelBooking = await booking([hotelId], 'H1');
    food = (await new ExpenseCategoryRepository().list(familyId)).find(c => c.name === 'Food')!.id;
  });

  afterEach(async () => {
    await closeDb();
  });

  it('adds a manual expense with its category and cost', async () => {
    const t = await expense({ item: ' Tacos ', amountCash: 42.5, transactionDate: '2027-01-02', fxFeeCash: 1.25 });
    expect(t).toMatchObject({
      tripId, bookingId: null, elementId: null, kind: 'expense', item: 'Tacos', label: 'Tacos',
      categoryId: food, categoryName: 'Food', categorySource: 'custom', amountCash: 42.5, fxFeeCash: 1.25, cost: 43.75,
      transactionDate: '2027-01-02', withdrawalMode: null, paymentMethodIsCash: false,
    });
  });

  it('requires an item, a kind for the trip and a usable category', async () => {
    await expect(expense({ item: '  ' })).rejects.toThrow('Item must be 1–120 characters');
    await expect(expense({ categoryId: undefined })).rejects.toThrow('Choose a category');
    const cash = (await new ExpenseCategoryRepository().getBySystemKey(familyId, 'cash_withdrawal')).id;
    await expect(expense({ categoryId: cash })).rejects.toThrow('Unknown category');
    await expect(expense({ kind: 'payment' })).rejects.toThrow("kind must be 'expense' or 'withdrawal'");
  });

  it('files withdrawals under Cash withdrawal; a tracked one costs only its fees', async () => {
    const t = await repo.addTripTransaction(tripId, {
      kind: 'withdrawal', item: 'ATM', amountCash: 100, withdrawalMode: 'track', otherFeesCash: 3.5, otherFeesLabel: 'ATM fee',
    });
    expect(t).toMatchObject({ categoryName: 'Cash withdrawal', categorySource: 'custom', withdrawalMode: 'track', cost: 3.5 });
    await expect(repo.addTripTransaction(tripId, { kind: 'withdrawal', item: 'ATM', amountCash: 100 }))
      .rejects.toThrow("withdrawalMode must be 'track' or 'spend'");
  });

  it('needs a loyalty program for manual points and creates one from a name', async () => {
    await expect(expense({ amountCash: 0, amountPoints: 500 })).rejects.toThrow('Choose a loyalty program for the points');
    const t = await expense({ amountCash: 0, amountPoints: 500, loyaltyProgramName: 'Amex MR' });
    expect(t.loyaltyProgramName).toBe('Amex MR');
    expect((await new LoyaltyProgramRepository().list(familyId)).map(p => p.name)).toEqual(['Amex MR']);
  });

  it('ignores a loyalty program when there are no points', async () => {
    const t = await expense({ loyaltyProgramName: 'Amex MR' });
    expect(t.loyaltyProgramId).toBeNull();
    expect(await new LoyaltyProgramRepository().list(familyId)).toEqual([]);
  });

  it('keeps a typed payment method only when the save succeeds', async () => {
    await expect(expense({ amountCash: 0, amountPoints: 5, paymentMethodName: 'Chase' })).rejects.toThrow('Choose a loyalty program');
    expect((await new PaymentMethodRepository().list(familyId)).map(m => m.nickname)).not.toContain('Chase');
    const t = await expense({ paymentMethodName: 'Chase' });
    expect(t.paymentMethodNickname).toBe('Chase');
  });

  it('labels booking rows from the booking and fixes their category', async () => {
    const pay = await repo.addTransaction(hotelBooking, { amountCash: 300, transactionDate: '2027-01-01' });
    expect(pay).toMatchObject({
      bookingId: hotelBooking, tripId, elementId: hotelId, item: null, label: 'Casa', categoryName: 'Lodging', categorySource: 'booking', cost: 300,
    });
    const refund = await repo.addTransaction(hotelBooking, { kind: 'refund', amountCash: 50 });
    expect(refund).toMatchObject({ kind: 'refund', amountCash: 50, cost: -50 });
    await expect(repo.addTransaction(hotelBooking, { amountCash: 1, item: 'x' }))
      .rejects.toThrow('Booking transactions take their name and category from the booking');
    await expect(repo.updateTransaction(pay.id, { categoryId: food }))
      .rejects.toThrow('Booking transactions take their name and category from the booking');
  });

  it('derives categories for flight, car and activity bookings', async () => {
    const flight = await booking([await element('flight', 'SEA → SJD')]);
    const car = await booking([await element('car_rental', 'Hertz')]);
    const tour = await booking([await element('activity', 'Snorkel')]);
    const empty = await booking([], 'ZZ9');
    await (await getDb()).run(`UPDATE bookings SET category_id = ? WHERE id = ?`, [food, tour]);
    const bare = await booking([await element('activity', 'Museum')]);
    const names = async (id: string) => {
      const t = await repo.addTransaction(id, { amountCash: 1 });
      return [t.label, t.categoryName, t.categorySource];
    };
    expect(await names(flight)).toEqual(['SEA → SJD', 'Flight', 'booking']);
    expect(await names(car)).toEqual(['Hertz', 'Transit', 'booking']);
    expect(await names(tour)).toEqual(['Snorkel', 'Food', 'booking']);
    expect(await names(bare)).toEqual(['Museum', 'Uncategorized', 'booking']);
    expect(await names(empty)).toEqual(['Booking ZZ9', 'Uncategorized', 'booking']);
  });

  it("gives booking points the booking's loyalty program, else none", async () => {
    expect((await repo.addTransaction(hotelBooking, { amountPoints: 1000 })).loyaltyProgramId).toBeNull();
    const hyatt = await new LoyaltyProgramRepository().create(familyId, 'Hyatt');
    await (await getDb()).run(`UPDATE bookings SET loyalty_program_id = ? WHERE id = ?`, [hyatt.id, hotelBooking]);
    expect((await repo.addTransaction(hotelBooking, { amountPoints: 20000 })).loyaltyProgramName).toBe('Hyatt');
  });

  it('validates foreign details, upper-cases the currency and rounds the rate', async () => {
    const t = await expense({ amountCash: 21.5, foreignCurrency: 'mxn', foreignAmount: 400, exchangeRate: 0.0537501234 });
    expect(t).toMatchObject({ foreignCurrency: 'MXN', foreignAmount: 400, exchangeRate: 0.05375 });
    await expect(expense({ amountCash: 21.5, foreignCurrency: 'MXN', foreignAmount: 400, exchangeRate: 0.06 }))
      .rejects.toThrow('The USD amount does not match the foreign amount × exchange rate');
    await expect(expense({ foreignCurrency: 'EUR' })).rejects.toThrow('Enter the foreign currency, amount and exchange rate together');
  });

  it('updates in place, keeps the kind and clears foreign details with nulls', async () => {
    const t = await expense({ amountCash: 21.5, foreignCurrency: 'MXN', foreignAmount: 400, exchangeRate: 0.05375 });
    const u = await repo.updateTransaction(t.id, { foreignCurrency: null, foreignAmount: null, exchangeRate: null, amountCash: 22 });
    expect(u).toMatchObject({ id: t.id, item: 'Tacos', foreignCurrency: null, foreignAmount: null, exchangeRate: null, amountCash: 22 });
    await expect(repo.updateTransaction(t.id, { kind: 'withdrawal' })).rejects.toThrow("A transaction's kind can't change");
    await expect(repo.updateTransaction('nope', {})).rejects.toMatchObject({ status: 404 });
  });

  it('lists the trip ledger by date, then entry order', async () => {
    await expense({ item: 'B', transactionDate: '2027-01-03' });
    await repo.addTransaction(hotelBooking, { amountCash: 300, transactionDate: '2027-01-01' });
    await expense({ item: 'C', transactionDate: '2027-01-03' });
    expect((await repo.getTransactionsForTrip(tripId)).map(t => t.label)).toEqual(['Casa', 'B', 'C']);
  });
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `npx vitest --run server/repositories/transactionRepository.test.ts`
Expected: FAIL — `Cannot find module './transactionRepository'`.

- [ ] **Step 4: Write `server/repositories/transactionRepository.ts`**

```ts
// server/repositories/transactionRepository.ts
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { readRef, resolveLoyaltyProgram, resolvePaymentMethod } from '../utils/refs';
import { costOf, moneyError, round6, TransactionKind, WithdrawalMode } from '../utils/transactionRules';
import { ExpenseCategory, ExpenseCategoryRepository } from './expenseCategoryRepository';

export type { TransactionKind, WithdrawalMode } from '../utils/transactionRules';

// Amounts are as the user sees them: refunds are positive here and stored negative.
export interface TripTransaction {
  id: string;
  tripId: string;
  bookingId: string | null;
  elementId: string | null;
  kind: TransactionKind;
  item: string | null;
  label: string;
  categoryId: string | null;
  categoryName: string;
  categorySource: 'booking' | 'custom';
  amountCash: number;
  amountPoints: number;
  loyaltyProgramId: string | null;
  loyaltyProgramName: string | null;
  transactionDate: string;
  notes: string | null;
  paymentMethodId: string | null;
  paymentMethodNickname: string | null;
  paymentMethodIsCash: boolean;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
  withdrawalMode: WithdrawalMode | null;
  cost: number;
  createdAt: string;
  updatedAt: string;
}

export const TRANSACTION_INPUT_KEYS = [
  'kind', 'item', 'categoryId', 'amountCash', 'amountPoints', 'transactionDate', 'notes',
  'paymentMethodId', 'paymentMethodName', 'loyaltyProgramId', 'loyaltyProgramName',
  'foreignCurrency', 'foreignAmount', 'exchangeRate', 'fxFeeCash', 'otherFeesCash', 'otherFeesLabel', 'withdrawalMode',
] as const;

// Request bodies are passed through as-is; the repository validates every value.
export type TransactionInput = Partial<Record<(typeof TRANSACTION_INPUT_KEYS)[number], unknown>>;

// Copies only the keys present in `body`, so a PATCH stays partial.
export function pickTransactionInput(body: unknown): TransactionInput {
  const out: TransactionInput = {};
  if (!body || typeof body !== 'object') return out;
  for (const key of TRANSACTION_INPUT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(body, key)) out[key] = (body as Record<string, unknown>)[key];
  }
  return out;
}

export class TransactionError extends Error {
  constructor(message: string, public status: 400 | 404 = 400) {
    super(message);
    this.name = 'TransactionError';
  }
}

type Row = Record<string, any>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const todayIsoDate = () => new Date().toISOString().slice(0, 10);
const sign = (kind: TransactionKind) => (kind === 'refund' ? -1 : 1);
const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const ELEMENT_NOUN: Record<string, string> = { flight: 'Flight', hotel: 'Stay', car_rental: 'Car rental', activity: 'Activity' };

const SELECT = `
  SELECT t.*, pm.nickname AS pm_nickname, pm.is_cash AS pm_is_cash, lp.name AS lp_name
  FROM transactions t
  LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id
  LEFT JOIN loyalty_programs lp ON lp.id = t.loyalty_program_id`;
const ORDER = `ORDER BY t.transaction_date ASC, t.created_at ASC, t.rowid ASC`;

function number(v: unknown, message: string): number {
  if (v === undefined || v === null || v === '') return 0;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TransactionError(message);
  return v;
}

function numberOrNull(v: unknown, message: string): number | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TransactionError(message);
  return v;
}

function textOrNull(v: unknown, message: string): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new TransactionError(message);
  return v.trim() || null;
}

interface BookingContext { label: string; categoryId: string | null; elementId: string | null }

// Label, category and first element of every booking on the trip (spec §2.1).
async function bookingContexts(db: any, tripId: string, categories: ExpenseCategory[]): Promise<Map<string, BookingContext>> {
  const bookings = await db.all(
    `SELECT id, confirmation_number AS conf, category_id AS categoryId FROM bookings WHERE trip_id = ?`, [tripId]);
  const links = await db.all(
    `SELECT bl.booking_id AS bookingId, e.id, e.name, e.element_type AS type
     FROM booking_links bl JOIN trip_elements e ON e.id = bl.element_id
     WHERE e.trip_id = ? AND e.deleted_at IS NULL
     ORDER BY e.sort_position IS NULL, e.sort_position, e.created_at, e.rowid`,
    [tripId]
  );
  const system = (key: string) => categories.find(c => c.systemKey === key)?.id ?? null;
  const out = new Map<string, BookingContext>();
  for (const b of bookings) {
    const elements = links.filter((l: Row) => l.bookingId === b.id);
    const types = new Set(elements.map((e: Row) => e.type));
    const categoryId = types.has('flight') ? system('flight')
      : types.has('hotel') ? system('lodging')
        : types.has('car_rental') ? system('transit')
          : b.categoryId ?? null;
    const names = elements.map((e: Row) => (e.name ?? '').trim() || ELEMENT_NOUN[e.type] || 'Booking');
    const label = names.length > 0 ? names.join(' + ') : b.conf ? `Booking ${b.conf}` : 'Booking';
    out.set(b.id, { label, categoryId, elementId: elements[0]?.id ?? null });
  }
  return out;
}

// `|| 0` turns -0 into 0.
function fromRow(r: Row, booking: BookingContext | undefined, categories: Map<string, ExpenseCategory>): TripTransaction {
  const kind = r.kind as TransactionKind;
  const s = sign(kind);
  const categoryId = r.booking_id ? booking?.categoryId ?? null : r.category_id ?? null;
  return {
    id: r.id,
    tripId: r.trip_id,
    bookingId: r.booking_id ?? null,
    elementId: booking?.elementId ?? null,
    kind,
    item: r.item ?? null,
    label: r.booking_id ? booking?.label ?? 'Booking' : r.item,
    categoryId,
    categoryName: (categoryId && categories.get(categoryId)?.name) || 'Uncategorized',
    categorySource: r.booking_id ? 'booking' : 'custom',
    amountCash: s * (r.amount_cash ?? 0) || 0,
    amountPoints: s * (r.amount_points ?? 0) || 0,
    loyaltyProgramId: r.loyalty_program_id ?? null,
    loyaltyProgramName: r.lp_name ?? null,
    transactionDate: r.transaction_date,
    notes: r.notes ?? null,
    paymentMethodId: r.payment_method_id ?? null,
    paymentMethodNickname: r.pm_nickname ?? null,
    paymentMethodIsCash: Boolean(r.pm_is_cash),
    foreignCurrency: r.foreign_currency ?? null,
    foreignAmount: r.foreign_amount ?? null,
    exchangeRate: r.exchange_rate ?? null,
    fxFeeCash: r.fx_fee_cash ?? 0,
    otherFeesCash: r.other_fees_cash ?? 0,
    otherFeesLabel: r.other_fees_label ?? null,
    withdrawalMode: r.withdrawal_mode ?? null,
    cost: costOf(kind, r.amount_cash ?? 0, r.fx_fee_cash ?? 0, r.other_fees_cash ?? 0, r.withdrawal_mode ?? null),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

interface Target { tripId: string; bookingId: string | null; kind: TransactionKind }

export class TransactionRepository {
  private db = getDb();
  private categories = new ExpenseCategoryRepository();

  // A payment or refund on a booking.
  async addTransaction(bookingId: string, input: TransactionInput): Promise<TripTransaction> {
    const kind = input.kind ?? 'payment';
    if (kind !== 'payment' && kind !== 'refund') throw new TransactionError("kind must be 'payment' or 'refund'");
    const db = await this.db;
    const booking = await db.get(`SELECT trip_id AS tripId FROM bookings WHERE id = ?`, [bookingId]);
    if (!booking) throw new TransactionError('Booking not found', 404);
    const id = await this.save(null, { tripId: booking.tripId, bookingId, kind }, input);
    return (await this.getTransactionById(id))!;
  }

  // A manual expense or cash withdrawal on a trip.
  async addTripTransaction(tripId: string, input: TransactionInput): Promise<TripTransaction> {
    const kind = input.kind;
    if (kind !== 'expense' && kind !== 'withdrawal') throw new TransactionError("kind must be 'expense' or 'withdrawal'");
    const id = await this.save(null, { tripId, bookingId: null, kind }, input);
    return (await this.getTransactionById(id))!;
  }

  async updateTransaction(id: string, input: TransactionInput): Promise<TripTransaction> {
    const db = await this.db;
    const current = await db.get(`SELECT * FROM transactions WHERE id = ?`, [id]);
    if (!current) throw new TransactionError('Transaction not found', 404);
    if (input.kind !== undefined && input.kind !== current.kind) throw new TransactionError("A transaction's kind can't change");
    await this.save(current, { tripId: current.trip_id, bookingId: current.booking_id ?? null, kind: current.kind }, input);
    return (await this.getTransactionById(id))!;
  }

  async deleteTransaction(id: string): Promise<void> {
    const db = await this.db;
    await db.run(`DELETE FROM transactions WHERE id = ?`, [id]);
  }

  async getTransactionById(id: string): Promise<TripTransaction | null> {
    const db = await this.db;
    const row = await db.get(`${SELECT} WHERE t.id = ?`, [id]);
    return row ? (await this.hydrate(row.trip_id, [row]))[0] : null;
  }

  async getTransactionsForBooking(bookingId: string): Promise<TripTransaction[]> {
    const db = await this.db;
    const rows = await db.all(`${SELECT} WHERE t.booking_id = ? ${ORDER}`, [bookingId]);
    return rows.length ? this.hydrate(rows[0].trip_id, rows) : [];
  }

  async getTransactionsForTrip(tripId: string): Promise<TripTransaction[]> {
    const db = await this.db;
    return this.hydrate(tripId, await db.all(`${SELECT} WHERE t.trip_id = ? ${ORDER}`, [tripId]));
  }

  private async hydrate(tripId: string, rows: Row[]): Promise<TripTransaction[]> {
    if (rows.length === 0) return [];
    const db = await this.db;
    const trip = await db.get(`SELECT family_id AS familyId FROM trips WHERE id = ?`, [tripId]);
    const categories = trip ? await this.categories.list(trip.familyId, true) : [];
    const byId = new Map(categories.map(c => [c.id, c]));
    const contexts = rows.some(r => r.booking_id) ? await bookingContexts(db, tripId, categories) : new Map<string, BookingContext>();
    return rows.map(r => fromRow(r, r.booking_id ? contexts.get(r.booking_id) : undefined, byId));
  }

  // Validates `input` merged over `current` (null when adding) and writes the row. Returns its id.
  private async save(current: Row | null, target: Target, input: TransactionInput): Promise<string> {
    const db = await this.db;
    return withTransaction(db, async () => {
      const { tripId, bookingId, kind } = target;
      const trip = await db.get(`SELECT family_id AS familyId FROM trips WHERE id = ?`, [tripId]);
      if (!trip) throw new TransactionError('Trip not found', 404);
      const familyId: string = trip.familyId;
      const pick = (key: keyof TransactionInput, stored: unknown) => (has(input, key) ? input[key] : stored);
      const s = sign(kind);

      let item: string | null = null;
      let categoryId: string | null = null;
      if (bookingId) {
        if (has(input, 'item') || has(input, 'categoryId')) {
          throw new TransactionError('Booking transactions take their name and category from the booking');
        }
      } else {
        const rawItem = pick('item', current?.item);
        item = typeof rawItem === 'string' ? rawItem.trim() : '';
        if (item.length < 1 || item.length > 120) throw new TransactionError('Item must be 1–120 characters');
        if (kind === 'withdrawal') {
          categoryId = (await this.categories.getBySystemKey(familyId, 'cash_withdrawal')).id;
        } else {
          const rawCategory = pick('categoryId', current?.category_id);
          if (typeof rawCategory !== 'string' || !rawCategory) throw new TransactionError('Choose a category');
          categoryId = await this.categories.usableId(familyId, rawCategory, current?.category_id ?? null);
        }
      }

      const amountCash = number(pick('amountCash', current ? s * current.amount_cash : 0), 'Amount must be a number');
      const amountPoints = number(pick('amountPoints', current ? s * current.amount_points : 0), 'Points must be a whole number');
      const foreignCurrency = textOrNull(pick('foreignCurrency', current?.foreign_currency), 'Currency must be a 3-letter code')?.toUpperCase() ?? null;
      const foreignAmount = numberOrNull(pick('foreignAmount', current?.foreign_amount), 'Foreign amount must be more than 0');
      const rawRate = numberOrNull(pick('exchangeRate', current?.exchange_rate), 'Exchange rate must be more than 0');
      const exchangeRate = rawRate === null ? null : round6(rawRate);
      const fxFeeCash = number(pick('fxFeeCash', current?.fx_fee_cash), 'Fees must be 0 or more');
      const otherFeesCash = number(pick('otherFeesCash', current?.other_fees_cash), 'Fees must be 0 or more');
      const otherFeesLabel = textOrNull(pick('otherFeesLabel', current?.other_fees_label), 'Fee label must be text');
      const withdrawalMode = (pick('withdrawalMode', current?.withdrawal_mode) ?? null) as WithdrawalMode | null;
      const problem = moneyError({
        kind, amountCash, amountPoints, foreignCurrency, foreignAmount, exchangeRate, fxFeeCash, otherFeesCash, otherFeesLabel, withdrawalMode,
      });
      if (problem) throw new TransactionError(problem);

      const rawDate = pick('transactionDate', current?.transaction_date);
      const transactionDate = rawDate === undefined || rawDate === null || rawDate === '' ? todayIsoDate() : rawDate;
      if (typeof transactionDate !== 'string' || !DATE_RE.test(transactionDate)) throw new TransactionError('Date must be YYYY-MM-DD');
      const rawNotes = pick('notes', current?.notes);
      if (rawNotes !== undefined && rawNotes !== null && typeof rawNotes !== 'string') throw new TransactionError('notes must be a string');
      const notes = (rawNotes as string | null | undefined) || null;

      const pm = readRef(input, 'paymentMethod');
      if (pm.error) throw new TransactionError(pm.error);
      const pmId = await resolvePaymentMethod(familyId, pm.ref, current?.payment_method_id ?? null);
      const paymentMethodId = pmId === undefined ? current?.payment_method_id ?? null : pmId;

      const lp = readRef(input, 'loyaltyProgram');
      if (lp.error) throw new TransactionError(lp.error);
      let loyaltyProgramId: string | null = null;
      if (amountPoints !== 0) {
        const lpId = await resolveLoyaltyProgram(familyId, lp.ref, current?.loyalty_program_id ?? null);
        loyaltyProgramId = lpId === undefined ? current?.loyalty_program_id ?? null : lpId;
        if (!loyaltyProgramId && bookingId) {
          loyaltyProgramId = (await db.get(`SELECT loyalty_program_id AS id FROM bookings WHERE id = ?`, [bookingId]))?.id ?? null;
        }
        if (!loyaltyProgramId && !bookingId) throw new TransactionError('Choose a loyalty program for the points');
      }

      const values: Record<string, unknown> = {
        item,
        category_id: categoryId,
        amount_cash: s * amountCash,
        amount_points: s * amountPoints,
        loyalty_program_id: loyaltyProgramId,
        transaction_date: transactionDate,
        notes,
        payment_method_id: paymentMethodId,
        foreign_currency: foreignCurrency,
        foreign_amount: foreignAmount,
        exchange_rate: exchangeRate,
        fx_fee_cash: fxFeeCash,
        other_fees_cash: otherFeesCash,
        other_fees_label: otherFeesLabel,
        withdrawal_mode: kind === 'withdrawal' ? withdrawalMode : null,
      };
      if (current) {
        const sets = Object.keys(values).map(k => `${k} = ?`).join(', ');
        await db.run(`UPDATE transactions SET ${sets}, updated_at = datetime('now') WHERE id = ?`, [...Object.values(values), current.id]);
        return current.id as string;
      }
      const id = uuidv4();
      const cols = ['id', 'trip_id', 'booking_id', 'kind', ...Object.keys(values)];
      await db.run(
        `INSERT INTO transactions (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        [id, tripId, bookingId, kind, ...Object.values(values)]
      );
      return id;
    });
  }
}
```

- [ ] **Step 5: Write `server/utils/httpErrors.ts`**

```ts
// server/utils/httpErrors.ts
import { RefError } from './refs';
import { TransactionError } from '../repositories/transactionRepository';
import { PaymentMethodError } from '../repositories/paymentMethodRepository';
import { LoyaltyProgramError } from '../repositories/loyaltyProgramRepository';
import { ExpenseCategoryError } from '../repositories/expenseCategoryRepository';

// The HTTP status of an error whose message is meant for the user, else null.
export function knownErrorStatus(error: unknown): number | null {
  if (
    error instanceof RefError || error instanceof TransactionError || error instanceof PaymentMethodError
    || error instanceof LoyaltyProgramError || error instanceof ExpenseCategoryError
  ) {
    return error.status;
  }
  return null;
}
```

(Check `PaymentMethodError` and `LoyaltyProgramError` both have a numeric `status` property; Task 4 defines them that way.)

- [ ] **Step 6: Switch the callers**

`server/services/bookingService.ts` and `server/services/bookingLifecycleService.ts` — replace the import and field type:

```ts
import { TransactionRepository } from '../repositories/transactionRepository';
// ...
  private transactions = new TransactionRepository();
```

`server/routes/tripRoutes.ts`:

1. Replace the import `import { BookingTransactionRepository } from '../repositories/bookingTransactionRepository';` with

```ts
import { pickTransactionInput, TransactionRepository } from '../repositories/transactionRepository';
import { knownErrorStatus } from '../utils/httpErrors';
```

2. Replace `const bookingTransactionRepository = new BookingTransactionRepository();` with `const transactionRepository = new TransactionRepository();` and rename every `bookingTransactionRepository.` to `transactionRepository.`.

3. Delete the now-unused `const TRANSACTION_UPDATE_KEYS = [...] as const;` line.

4. Replace the POST and PATCH booking-transaction routes with:

```ts
// Sends a known error's message with its status, else 400 with the message (unchanged behaviour for these routes).
function sendTransactionError(res: Response, error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  return res.status(knownErrorStatus(error) ?? 400).json({ error: message });
}

tripRouter.post('/:tripId/bookings/:bookingId/transactions', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.bookingId);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const transaction = await transactionRepository.addTransaction(req.params.bookingId, pickTransactionInput(req.body));
    res.status(201).json(transaction);
  } catch (error) {
    sendTransactionError(res, error, 'Failed to add transaction');
  }
});

tripRouter.patch('/:tripId/bookings/:bookingId/transactions/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.bookingId);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const existing = await transactionRepository.getTransactionById(req.params.id);
    if (!existing || existing.bookingId !== req.params.bookingId) {
      return res.status(404).json({ error: 'Transaction not found' });
    }
    res.json(await transactionRepository.updateTransaction(req.params.id, pickTransactionInput(req.body)));
  } catch (error) {
    sendTransactionError(res, error, 'Failed to update transaction');
  }
});
```

The payment method is now checked inside the repository (`resolvePaymentMethod`), with the same messages ("Unknown payment method", "Payment method is archived").

`server/repositories/bookingRepository.ts`: in `deleteBooking` change `DELETE FROM booking_transactions WHERE booking_id = ?` to `DELETE FROM transactions WHERE booking_id = ?`; in `hydrate` change `FROM booking_transactions WHERE booking_id = ?` to `FROM transactions WHERE booking_id = ?`.

`server/repositories/paymentMethodRepository.ts`: in the list query change `(SELECT COUNT(*) FROM booking_transactions t WHERE t.payment_method_id = pm.id)` to `(SELECT COUNT(*) FROM transactions t WHERE t.payment_method_id = pm.id)`.

`server/db.ts`: delete the whole `CREATE TABLE IF NOT EXISTS booking_transactions (...)` statement and the line `CREATE INDEX IF NOT EXISTS idx_booking_transactions_booking ON booking_transactions(booking_id);`.

Delete the old repository:

```bash
git rm server/repositories/bookingTransactionRepository.ts
```

- [ ] **Step 7: Update the other tests**

- `server/services/singleBookingElementService.test.ts`, `server/services/bookingLifecycleService.test.ts`, `server/repositories/bookingRepository.lifecycle.test.ts`, `server/__tests__/priceEntry.routes.test.ts`:

```bash
sed -i "s/BookingTransactionRepository/TransactionRepository/g; s#/bookingTransactionRepository'#/transactionRepository'#g" \
  server/services/singleBookingElementService.test.ts server/services/bookingLifecycleService.test.ts \
  server/repositories/bookingRepository.lifecycle.test.ts server/__tests__/priceEntry.routes.test.ts
```

- `server/repositories/bookingRepository.test.ts` inserts raw rows; `transactions` needs `trip_id` and `kind`. Change the three inserts to the form below (the test already has `tripId` in scope) and the count query's table name:

```ts
await db.run(
  `INSERT INTO transactions (id, trip_id, booking_id, kind, amount_cash, transaction_date, created_at)
   VALUES (?, ?, ?, 'payment', ?, ?, datetime('now'))`,
  [uuidv4(), tripId, booking.id, 79, '2026-01-01']
);
// ...
const txnCount = await db.get(`SELECT COUNT(*) as count FROM transactions WHERE booking_id = ?`, [booking.id]);
```

In the `sums transactions` test the `-20` row is a refund — insert it with kind `'refund'` (`[uuidv4(), tripId, booking.id, -20, '2026-02-01']` with `'refund'` in the SQL), and the `158` row with `'payment'`; keep their `created_at` expressions.

- [ ] **Step 8: Find anything left**

Run: `grep -rn "booking_transactions\|BookingTransactionRepository\|bookingTransactionRepository" server --include=*.ts | grep -v "server/migrations/\|migration.test.ts"`
Expected: no output.

- [ ] **Step 9: Run the server tests and type-check**

Run: `npx vitest --run server && npx tsc -p tsconfig.build.json --noEmit`
Expected: all PASS, no type errors. If an older route test asserted a precise 400 message for an unknown payment method on a booking transaction, it still passes — the messages are unchanged. If a test compares a whole transaction object with `toEqual` and fails only because of the new fields (`label`, `cost`, …), change it to `toMatchObject`.

- [ ] **Step 10: Commit**

```bash
git add -A server
git commit -m "feat(expenses): one transactions repository for bookings and trips" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 7: Create-on-save payment methods in booking writes

`firstTransaction` (booking create, single-booking element create, mark-as-booked, rebook) and the cancellation `refund` accept `paymentMethodName` as an alternative to `paymentMethodId`. The route-level `paymentMethodError` pre-checks are removed: the repository resolves the reference inside the same DB transaction, so a failure anywhere rolls back the new payment method too. Routes map the known error classes to their status.

**Files:**
- Modify: `server/utils/firstTransaction.ts`, `server/utils/cancelInput.ts`, `server/services/bookingService.ts`, `server/services/bookingLifecycleService.ts`, `server/routes/tripRoutes.ts`
- Test: `server/utils/firstTransaction.test.ts` (append), `server/__tests__/paymentMethodNames.routes.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to the existing `server/utils/firstTransaction.test.ts` (and add `import { parseCancelInput } from './cancelInput';` under its imports):

```ts

describe('payment method names on first payments and refunds', () => {
  it('accepts a name instead of an id', () => {
    expect(parseFirstTransaction({ transactionDate: '2027-01-01', paymentMethodName: ' Chase ', amountCash: 5 }, {}).value)
      .toEqual({ transactionDate: '2027-01-01', paymentMethodId: null, paymentMethodName: 'Chase', amountCash: 5, amountPoints: 0 });
  });

  it('rejects both, or a blank name', () => {
    expect(parseFirstTransaction({ transactionDate: '2027-01-01', paymentMethodId: 'a', paymentMethodName: 'b', amountCash: 5 }, {}).error)
      .toBe('Send paymentMethodId or paymentMethodName, not both');
    expect(parseFirstTransaction({ transactionDate: '2027-01-01', paymentMethodName: ' ', amountCash: 5 }, {}).error)
      .toBe('Enter a payment method name');
  });

  it('carries a refund name through', () => {
    expect(parseCancelInput({ cancelledAt: '2027-01-02', refund: { amountCash: 5, paymentMethodName: 'Chase' } }).value?.refund)
      .toMatchObject({ paymentMethodId: null, paymentMethodName: 'Chase' });
    expect(parseCancelInput({ cancelledAt: '2027-01-02', refund: { amountCash: 5, paymentMethodId: 'a', paymentMethodName: 'b' } }).error)
      .toBe('Send paymentMethodId or paymentMethodName, not both');
  });
});
```

Create `server/__tests__/paymentMethodNames.routes.test.ts`:

```ts
// server/__tests__/paymentMethodNames.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('payment method names on booking writes', () => {
  let t: TripApp;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });

  afterEach(async () => { await t.closeDb(); });

  const nicknames = async () =>
    (await request(t.app).get('/api/payment-methods').set('Authorization', t.auth)).body.map((m: { nickname: string }) => m.nickname);

  it('creates a payment method typed on the first payment', async () => {
    const ok = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], dueAtBookingCash: 100,
      firstTransaction: { transactionDate: '2027-01-01', paymentMethodName: 'Chase Sapphire' },
    });
    expect(ok.status).toBe(201);
    const txns = await t.get(`/bookings/${ok.body.id}/transactions`);
    expect(txns.body[0].paymentMethodNickname).toBe('Chase Sapphire');
    expect(await nicknames()).toContain('Chase Sapphire');
  });

  it('creates nothing when the request is rejected', async () => {
    const bad = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], dueAtBookingCash: 100,
      firstTransaction: { transactionDate: '2027-01-01', paymentMethodName: 'Amex Gold', amountCash: -1 },
    });
    expect(bad.status).toBe(400);
    expect(await nicknames()).not.toContain('Amex Gold');
  });

  it('rejects an unknown payment method id with 400', async () => {
    const res = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], dueAtBookingCash: 100,
      firstTransaction: { transactionDate: '2027-01-01', paymentMethodId: 'nope' },
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Unknown payment method');
  });

  it('takes a typed payment method on a cancellation refund', async () => {
    const booking = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], dueAtBookingCash: 100,
      firstTransaction: { transactionDate: '2027-01-01' },
    });
    const res = await t.post(`/bookings/${booking.body.id}/cancel`, {
      cancelledAt: '2027-01-02', refund: { amountCash: 40, paymentMethodName: 'Store credit' },
    });
    expect(res.status).toBe(200);
    const txns = await t.get(`/bookings/${booking.body.id}/transactions`);
    expect(txns.body.find((x: { kind: string }) => x.kind === 'refund').paymentMethodNickname).toBe('Store credit');
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest --run server/utils/firstTransaction.test.ts server/__tests__/paymentMethodNames.routes.test.ts`
Expected: FAIL — `paymentMethodName` is ignored / not in the parsed value.

- [ ] **Step 3: Update `server/utils/firstTransaction.ts`**

```ts
import { readRef } from './refs';

export interface FirstTransaction {
  transactionDate: string;
  paymentMethodId: string | null;
  paymentMethodName?: string;
  amountCash: number;
  amountPoints: number;
}
```

Replace the `paymentMethodId` checks inside `parseFirstTransaction` (from `if (paymentMethodId !== undefined ...` through `const method = ...;`) with:

```ts
  const ref = readRef(body, 'paymentMethod');
  if (ref.error) return { value: null, error: ref.error };
  const method = ref.ref && 'id' in ref.ref ? ref.ref.id : null;
  const methodName = ref.ref && 'name' in ref.ref ? { paymentMethodName: ref.ref.name } : {};
```

and remove `paymentMethodId` from the destructuring line. Both `return { value: { transactionDate, paymentMethodId: method, amountCash, amountPoints } };` lines become:

```ts
    return { value: { transactionDate, paymentMethodId: method, ...methodName, amountCash, amountPoints } };
```

(`readRef` returns "Unknown payment method" for a non-string id, as before.)

- [ ] **Step 4: Update `server/utils/cancelInput.ts`**

```ts
import { readRef } from './refs';

export interface RefundInput {
  amountCash: number;
  amountPoints: number;
  transactionDate: string;
  paymentMethodId: string | null;
  paymentMethodName?: string;
  notes: string | null;
}
```

Replace the two `paymentMethodId` lines in `parseCancelInput` with:

```ts
  const ref = readRef(r, 'paymentMethod');
  if (ref.error) return fail(ref.error);
  const paymentMethodId = ref.ref && 'id' in ref.ref ? ref.ref.id : null;
  const methodName = ref.ref && 'name' in ref.ref ? { paymentMethodName: ref.ref.name } : {};
```

and the final return's refund becomes `{ amountCash, amountPoints, transactionDate, paymentMethodId, ...methodName, notes }`.

- [ ] **Step 5: Pass the name to the repository**

`server/services/bookingService.ts` and `markBooked` in `server/services/bookingLifecycleService.ts` — the `addTransaction` input gains the name:

```ts
        await this.transactions.addTransaction(booking.id, {
          amountCash: first.amountCash,
          amountPoints: first.amountPoints,
          transactionDate: first.transactionDate,
          paymentMethodId: first.paymentMethodId,
          ...(first.paymentMethodName ? { paymentMethodId: undefined, paymentMethodName: first.paymentMethodName } : {}),
        });
```

Because `readRef` treats an `undefined` id as absent, `{ paymentMethodId: undefined, paymentMethodName }` is a name-only reference. Use `id` instead of `booking.id` in `markBooked`. The refund path (`{ kind: 'refund', ...input.refund }`) needs one change in `cancelInTx`:

```ts
      const { paymentMethodName, ...refund } = input.refund;
      await this.transactions.addTransaction(booking.id, {
        kind: 'refund', ...refund, ...(paymentMethodName ? { paymentMethodId: undefined, paymentMethodName } : {}),
      });
```

- [ ] **Step 6: Remove the route pre-checks and map known errors**

In `server/routes/tripRoutes.ts`:

1. Delete every block of the form

```ts
      if (first.value) {
        const methodError = await paymentMethodError(req.trip!.family_id, first.value.paymentMethodId);
        if (methodError) return res.status(400).json({ error: methodError });
      }
```

(element create for single-booking types and for activities, `POST /bookings`), and in `lifecycleBookingError`:

```ts
  if (first.value) {
    const methodError = await paymentMethodError(familyId, first.value.paymentMethodId);
    if (methodError) return { error: methodError };
  }
```

2. Simplify `parseCancel` to:

```ts
// Parses a cancellation; its refund's payment method is checked when the refund is written.
function parseCancel(body: unknown): { value?: CancelInput; error?: string } {
  const parsed = parseCancelInput(body);
  if (parsed.error || !parsed.value) return { error: parsed.error };
  return { value: parsed.value };
}
```

and change both callers from `await parseCancel(req.trip!.family_id, X)` to `parseCancel(X)`.

3. Delete the `paymentMethodError` function. If `familyId` is now unused in `lifecycleBookingError`, leave the parameter (Task 15 uses it).

4. Make `sendBookingError` aware of the known errors:

```ts
function sendBookingError(res: Response, error: unknown, fallback: string) {
  if (error instanceof BookingConflictError) {
    return res.status(409).json({ error: error.message });
  }
  const status = knownErrorStatus(error);
  if (status !== null) return res.status(status).json({ error: (error as Error).message });
  return res.status(500).json({ error: fallback });
}
```

5. In `POST /:tripId/elements`, change the catch to `sendBookingError(res, error, 'Failed to create element');` and in `PATCH /:tripId/elements/:elementId` to `sendBookingError(res, error, 'Failed to update element');`, so a typed name that fails validation returns 400 instead of 500.

6. If `paymentMethodRepository` is now unused in `tripRoutes.ts`, delete its import and instance.

- [ ] **Step 7: Run the tests**

Run: `npx vitest --run server && npx tsc -p tsconfig.build.json --noEmit`
Expected: PASS. Existing tests that expected "Unknown payment method" / "Payment method is archived" from these routes still get 400 with the same message, now from `RefError`.

- [ ] **Step 8: Commit**

```bash
git add -A server
git commit -m "feat(expenses): type a new payment method on first payments and refunds" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 8: Trip transactions API and settings APIs

**Files:**
- Create: `server/routes/tripTransactionRoutes.ts`, `server/routes/expenseCategoryRoutes.ts`, `server/routes/loyaltyProgramRoutes.ts`
- Modify: `server/routes.ts` (imports at the top, mounts next to `router.use('/trips', tripRouter);`), `server/__tests__/helpers/tripApp.ts`
- Test: `server/__tests__/tripTransactions.routes.test.ts`, `server/__tests__/expenseSettings.routes.test.ts`

- [ ] **Step 1: Add root-path helpers to `server/__tests__/helpers/tripApp.ts`**

Inside the `t` object, after `paymentMethod(...)`, add:

```ts
    // Requests to `/api<path>` (not trip-relative). `as` overrides the Authorization header.
    api: {
      get: (path: string, as = auth) => request(app).get(`/api${path}`).set('Authorization', as),
      post: (path: string, body: unknown = {}, as = auth) => request(app).post(`/api${path}`).set('Authorization', as).send(body as object),
      patch: (path: string, body: unknown = {}, as = auth) => request(app).patch(`/api${path}`).set('Authorization', as).send(body as object),
      del: (path: string, as = auth) => request(app).delete(`/api${path}`).set('Authorization', as),
    },
    // An Authorization header for an admin of a different family.
    async otherFamilyAuth(): Promise<string> {
      const familyId = `other-family-${Math.random().toString(36).slice(2)}`;
      const userId = `other-user-${Math.random().toString(36).slice(2)}`;
      await seed.db.run(`INSERT INTO families (id, name) VALUES (?, 'Other')`, [familyId]);
      await seed.db.run(
        `INSERT INTO users (id, name, username, role, familyId) VALUES (?, 'Zed', ?, 'FamilyAdmin', ?)`,
        [userId, userId, familyId]
      );
      return `Bearer ${generateToken(await seed.db.get(`SELECT * FROM users WHERE id = ?`, [userId]))}`;
    },
```

- [ ] **Step 2: Write the failing trip transactions route tests**

```ts
// server/__tests__/tripTransactions.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('/api/trips/:tripId/transactions', () => {
  let t: TripApp;
  let food: string;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
    food = (await t.api.get('/expense-categories')).body.find((c: { name: string }) => c.name === 'Food').id;
  });

  afterEach(async () => { await t.closeDb(); });

  it('adds, lists, edits and deletes a manual expense', async () => {
    const created = await t.post('/transactions', {
      kind: 'expense', item: 'Tacos', categoryId: food, amountCash: 12.5, transactionDate: '2027-03-02', paymentMethodName: 'Visa',
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ label: 'Tacos', categoryName: 'Food', cost: 12.5, paymentMethodNickname: 'Visa' });

    const edited = await t.patch(`/transactions/${created.body.id}`, { amountCash: 13, notes: 'tip' });
    expect(edited.body).toMatchObject({ amountCash: 13, notes: 'tip', item: 'Tacos' });

    expect((await t.get('/transactions')).body.map((x: { id: string }) => x.id)).toEqual([created.body.id]);
    expect((await t.del(`/transactions/${created.body.id}`)).status).toBe(204);
    expect((await t.get('/transactions')).body).toEqual([]);
  });

  it('includes booking payments, labelled and categorised by the booking', async () => {
    const stay = await t.stay({ dueAtBookingCash: 300 }, { firstTransaction: { transactionDate: '2027-03-01' } });
    const rows = (await t.get('/transactions')).body;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'payment', label: 'Casa', categoryName: 'Lodging', categorySource: 'booking', elementId: stay.body.id, cost: 300 });

    const res = await t.patch(`/transactions/${rows[0].id}`, { item: 'Hotel' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Booking transactions take their name and category from the booking');
    expect((await t.patch(`/transactions/${rows[0].id}`, { notes: 'deposit' })).body.notes).toBe('deposit');
  });

  it('only creates expenses and withdrawals', async () => {
    const res = await t.post('/transactions', { kind: 'payment', item: 'X', categoryId: food, amountCash: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("kind must be 'expense' or 'withdrawal'");
  });

  it('rejects categories and payment methods from another family', async () => {
    const other = await t.otherFamilyAuth();
    const theirFood = (await t.api.get('/expense-categories', other)).body.find((c: { name: string }) => c.name === 'Food').id;
    const theirCard = (await t.api.post('/payment-methods', { nickname: 'Theirs' }, other)).body.id;
    const a = await t.post('/transactions', { kind: 'expense', item: 'X', categoryId: theirFood, amountCash: 1 });
    expect(a.body.error).toBe('Unknown category');
    const b = await t.post('/transactions', { kind: 'expense', item: 'X', categoryId: food, amountCash: 1, paymentMethodId: theirCard });
    expect(b.body.error).toBe('Unknown payment method');
    expect((await t.api.get(`/trips/${t.tripId}/transactions`, other)).status).toBe(403);
  });

  it('returns 404 for a transaction on another trip', async () => {
    const { TripRepository } = await import('../repositories/tripRepository');
    const { TransactionRepository } = await import('../repositories/transactionRepository');
    const otherTrip = await new TripRepository().createTrip(t.seed.familyId, { name: 'Other', startDate: '2027-05-01', endDate: '2027-05-02' });
    const theirs = await new TransactionRepository().addTripTransaction(otherTrip.id, { kind: 'expense', item: 'X', categoryId: food, amountCash: 1 });
    expect((await t.patch(`/transactions/${theirs.id}`, { amountCash: 2 })).status).toBe(404);
    expect((await t.del(`/transactions/${theirs.id}`)).status).toBe(404);
  });

  it('accepts the new fields on booking transaction routes', async () => {
    const stay = await t.stay({ dueAtBookingCash: 300 });
    const booking = await t.stayBooking(stay.body.id);
    const res = await t.post(`/bookings/${booking.id}/transactions`, {
      amountCash: 108.24, foreignCurrency: 'EUR', foreignAmount: 100, exchangeRate: 1.0824, fxFeeCash: 3.25,
      amountPoints: 5000, loyaltyProgramName: 'World of Hyatt',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ foreignCurrency: 'EUR', cost: 111.49, loyaltyProgramName: 'World of Hyatt' });
  });
});
```

(`TripRepository` lives at `server/repositories/tripRepository.ts`; `seedFamilyTrip` uses it the same way.)

- [ ] **Step 3: Write the failing settings route tests**

```ts
// server/__tests__/expenseSettings.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('settings APIs for expenses', () => {
  let t: TripApp;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });

  afterEach(async () => { await t.closeDb(); });

  describe('/api/expense-categories', () => {
    it('lists the seeded categories in order with built-in keys', async () => {
      const res = await t.api.get('/expense-categories');
      expect(res.status).toBe(200);
      expect(res.body.slice(0, 3).map((c: { name: string; systemKey: string }) => [c.name, c.systemKey]))
        .toEqual([['Flight', 'flight'], ['Lodging', 'lodging'], ['Transit', 'transit']]);
    });

    it('adds, renames, reorders, archives and deletes', async () => {
      const created = await t.api.post('/expense-categories', { name: 'Tips' });
      expect(created.status).toBe(201);
      const id = created.body.id;
      expect((await t.api.patch(`/expense-categories/${id}`, { name: 'Tipping', position: 0 })).body).toMatchObject({ name: 'Tipping', position: 0 });
      expect((await t.api.patch(`/expense-categories/${id}`, { archived: true })).body.archived).toBe(true);
      expect((await t.api.get('/expense-categories')).body.map((c: { id: string }) => c.id)).not.toContain(id);
      expect((await t.api.get('/expense-categories?includeArchived=1')).body.map((c: { id: string }) => c.id)).toContain(id);
      expect((await t.api.del(`/expense-categories/${id}`)).status).toBe(204);
    });

    it('protects built-ins and duplicate names', async () => {
      const flight = (await t.api.get('/expense-categories')).body[0];
      const res = await t.api.patch(`/expense-categories/${flight.id}`, { name: 'Air' });
      expect(res).toMatchObject({ status: 400, body: { error: "Built-in categories can't be changed" } });
      expect((await t.api.post('/expense-categories', { name: 'food' })).status).toBe(409);
    });

    it("hides another family's categories", async () => {
      const other = await t.otherFamilyAuth();
      const mine = (await t.api.get('/expense-categories')).body[3];
      expect((await t.api.patch(`/expense-categories/${mine.id}`, { name: 'Mine' }, other)).status).toBe(404);
    });
  });

  describe('/api/loyalty-programs', () => {
    it('adds, renames, archives and deletes', async () => {
      const created = await t.api.post('/loyalty-programs', { name: 'World of Hyatt' });
      expect(created.status).toBe(201);
      const id = created.body.id;
      expect((await t.api.get('/loyalty-programs')).body).toEqual([expect.objectContaining({ id, name: 'World of Hyatt', usageCount: 0 })]);
      expect((await t.api.patch(`/loyalty-programs/${id}`, { name: 'Hyatt' })).body.name).toBe('Hyatt');
      expect((await t.api.patch(`/loyalty-programs/${id}`, { archived: true })).body.archived).toBe(true);
      expect((await t.api.get('/loyalty-programs')).body).toEqual([]);
      expect((await t.api.del(`/loyalty-programs/${id}`)).status).toBe(204);
    });

    it('rejects duplicates and hides other families', async () => {
      await t.api.post('/loyalty-programs', { name: 'Amex MR' });
      expect((await t.api.post('/loyalty-programs', { name: 'amex mr' })).status).toBe(409);
      const other = await t.otherFamilyAuth();
      expect((await t.api.get('/loyalty-programs', other)).body).toEqual([]);
    });
  });
});
```

- [ ] **Step 4: Run them to see them fail**

Run: `npx vitest --run server/__tests__/tripTransactions.routes.test.ts server/__tests__/expenseSettings.routes.test.ts`
Expected: FAIL — 404s for the unmounted routes.

- [ ] **Step 5: Write `server/routes/tripTransactionRoutes.ts`**

```ts
// server/routes/tripTransactionRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { tripAccessMiddleware } from '../middleware/tripAccessMiddleware';
import { pickTransactionInput, TransactionRepository } from '../repositories/transactionRepository';
import { knownErrorStatus } from '../utils/httpErrors';

export const tripTransactionRouter = Router();
const repo = new TransactionRepository();

function sendError(res: Response, error: unknown, fallback: string) {
  const status = knownErrorStatus(error);
  if (status !== null) return res.status(status).json({ error: (error as Error).message });
  return res.status(500).json({ error: fallback });
}

async function findOnTrip(tripId: string, id: string) {
  const transaction = await repo.getTransactionById(id);
  return transaction && transaction.tripId === tripId ? transaction : null;
}

tripTransactionRouter.get('/:tripId/transactions', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.getTransactionsForTrip(req.trip!.id));
  } catch (error) {
    sendError(res, error, 'Failed to fetch transactions');
  }
});

tripTransactionRouter.post('/:tripId/transactions', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.status(201).json(await repo.addTripTransaction(req.trip!.id, pickTransactionInput(req.body)));
  } catch (error) {
    sendError(res, error, 'Failed to add transaction');
  }
});

tripTransactionRouter.patch('/:tripId/transactions/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    if (!(await findOnTrip(req.trip!.id, req.params.id))) return res.status(404).json({ error: 'Transaction not found' });
    res.json(await repo.updateTransaction(req.params.id, pickTransactionInput(req.body)));
  } catch (error) {
    sendError(res, error, 'Failed to update transaction');
  }
});

tripTransactionRouter.delete('/:tripId/transactions/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    if (!(await findOnTrip(req.trip!.id, req.params.id))) return res.status(404).json({ error: 'Transaction not found' });
    await repo.deleteTransaction(req.params.id);
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to delete transaction');
  }
});
```

- [ ] **Step 6: Write `server/routes/expenseCategoryRoutes.ts`**

```ts
// server/routes/expenseCategoryRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { ExpenseCategoryError, ExpenseCategoryRepository } from '../repositories/expenseCategoryRepository';

export const expenseCategoryRouter = Router();
const repo = new ExpenseCategoryRepository();

function familyOf(req: Request, res: Response): string | null {
  const familyId = req.user?.familyId;
  if (!familyId) {
    res.status(403).json({ error: 'Expense categories belong to a family' });
    return null;
  }
  return familyId;
}

function sendError(res: Response, error: unknown, fallback: string) {
  if (error instanceof ExpenseCategoryError) return res.status(error.status).json({ error: error.message });
  return res.status(500).json({ error: fallback });
}

expenseCategoryRouter.get('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    const includeArchived = req.query.includeArchived === '1' || req.query.includeArchived === 'true';
    res.json(await repo.list(familyId, includeArchived));
  } catch (error) {
    sendError(res, error, 'Failed to list expense categories');
  }
});

expenseCategoryRouter.post('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    res.status(201).json(await repo.create(familyId, req.body?.name));
  } catch (error) {
    sendError(res, error, 'Failed to create expense category');
  }
});

expenseCategoryRouter.patch('/:id', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    const { name, archived, position } = req.body ?? {};
    res.json(await repo.update(familyId, req.params.id, { name, archived, position }));
  } catch (error) {
    sendError(res, error, 'Failed to update expense category');
  }
});

expenseCategoryRouter.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    await repo.remove(familyId, req.params.id);
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to delete expense category');
  }
});
```

- [ ] **Step 7: Write `server/routes/loyaltyProgramRoutes.ts`**

```ts
// server/routes/loyaltyProgramRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { LoyaltyProgramError, LoyaltyProgramRepository } from '../repositories/loyaltyProgramRepository';

export const loyaltyProgramRouter = Router();
const repo = new LoyaltyProgramRepository();

function familyOf(req: Request, res: Response): string | null {
  const familyId = req.user?.familyId;
  if (!familyId) {
    res.status(403).json({ error: 'Loyalty programs belong to a family' });
    return null;
  }
  return familyId;
}

function sendError(res: Response, error: unknown, fallback: string) {
  if (error instanceof LoyaltyProgramError) return res.status(error.status).json({ error: error.message });
  return res.status(500).json({ error: fallback });
}

loyaltyProgramRouter.get('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    const includeArchived = req.query.includeArchived === '1' || req.query.includeArchived === 'true';
    res.json(await repo.list(familyId, includeArchived));
  } catch (error) {
    sendError(res, error, 'Failed to list loyalty programs');
  }
});

loyaltyProgramRouter.post('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    res.status(201).json(await repo.create(familyId, req.body?.name));
  } catch (error) {
    sendError(res, error, 'Failed to create loyalty program');
  }
});

loyaltyProgramRouter.patch('/:id', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    const { name, archived } = req.body ?? {};
    res.json(await repo.update(familyId, req.params.id, { name, archived }));
  } catch (error) {
    sendError(res, error, 'Failed to update loyalty program');
  }
});

loyaltyProgramRouter.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    await repo.remove(familyId, req.params.id);
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to delete loyalty program');
  }
});
```

- [ ] **Step 8: Mount the routers in `server/routes.ts`**

With the other route imports:

```ts
import { tripTransactionRouter } from './routes/tripTransactionRoutes';
import { expenseCategoryRouter } from './routes/expenseCategoryRoutes';
import { loyaltyProgramRouter } from './routes/loyaltyProgramRoutes';
```

Replace the line `router.use('/trips', tripRouter);` with:

```ts
router.use('/trips', tripTransactionRouter);
router.use('/trips', tripRouter);
```

and after `router.use('/payment-methods', paymentMethodRouter);` add:

```ts
router.use('/expense-categories', expenseCategoryRouter);
router.use('/loyalty-programs', loyaltyProgramRouter);
```

- [ ] **Step 9: Run the tests**

Run: `npx vitest --run server && npx tsc -p tsconfig.build.json --noEmit`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add -A server
git commit -m "feat(expenses): trip transactions, expense category and loyalty program APIs" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Phase 2 — Pickers and loyalty programs

### Task 9: `PickerValue` and `CreatableAutocomplete`

A picker value is `{ id }` (an existing entry), `{ name }` (a new entry the server creates on save) or `null`. Typed text is resolved on every keystroke: blank → `null`; an active option's name (any case) → its id; the shown text of the current archived option → its id; anything else → `{ name: trimmed }`, with a hint under the field.

**Files:**
- Create: `client/src/utils/pickerValue.ts`, `client/src/components/CreatableAutocomplete.tsx`
- Test: `client/src/__tests__/pickerValue.test.ts`, `client/src/__tests__/CreatableAutocomplete.test.tsx`
- Modify: `vitest.config.ts` (add both test files to `include`)

- [ ] **Step 1: Write the failing tests**

```ts
// client/src/__tests__/pickerValue.test.ts
import { describe, it, expect } from 'vitest';
import { loyaltyProgramPayload, paymentMethodPayload, pickerFromId, pickerId } from '../utils/pickerValue';
import { resolvePickerText } from '../components/CreatableAutocomplete';

const options = [{ id: 'pm1', name: 'Visa - 1234' }, { id: 'pm2', name: 'Old Amex', archived: true }];

describe('pickerValue', () => {
  it('converts ids', () => {
    expect(pickerFromId('pm1')).toEqual({ id: 'pm1' });
    expect(pickerFromId(null)).toBeNull();
    expect(pickerId({ id: 'pm1' })).toBe('pm1');
    expect(pickerId({ name: 'New' })).toBeNull();
    expect(pickerId(null)).toBeNull();
  });

  it('builds request fields', () => {
    expect(paymentMethodPayload({ id: 'pm1' })).toEqual({ paymentMethodId: 'pm1' });
    expect(paymentMethodPayload({ name: 'Chase' })).toEqual({ paymentMethodName: 'Chase' });
    expect(paymentMethodPayload(null)).toEqual({ paymentMethodId: null });
    expect(loyaltyProgramPayload({ name: 'Hyatt' })).toEqual({ loyaltyProgramName: 'Hyatt' });
    expect(loyaltyProgramPayload(null)).toEqual({ loyaltyProgramId: null });
  });

  it('resolves typed text', () => {
    expect(resolvePickerText('  ', options)).toBeNull();
    expect(resolvePickerText('visa - 1234', options)).toEqual({ id: 'pm1' });
    expect(resolvePickerText(' Chase ', options)).toEqual({ name: 'Chase' });
    expect(resolvePickerText('Old Amex (archived)', options)).toEqual({ id: 'pm2' });
    expect(resolvePickerText('Old Amex', options)).toEqual({ name: 'Old Amex' });
  });
});
```

(The last case: typing an archived entry's bare name creates a new active entry; the server's `findOrCreate` matches only active entries, so it creates one too.)

```tsx
// client/src/__tests__/CreatableAutocomplete.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { CreatableAutocomplete } from '../components/CreatableAutocomplete';
import { PickerValue } from '../utils/pickerValue';

const OPTIONS = [
  { id: 'pm1', name: 'Visa - 1234' },
  { id: 'pm2', name: 'Old Amex', archived: true },
  { id: 'pm3', name: 'Gone', archived: true },
];

function Harness({ initial = null, onChange }: { initial?: PickerValue; onChange: (v: PickerValue) => void }) {
  const [value, setValue] = useState<PickerValue>(initial);
  return (
    <CreatableAutocomplete
      label="Payment method" options={OPTIONS} value={value}
      onChange={v => { setValue(v); onChange(v); }}
      newLabel={n => `New payment method "${n}" will be created on save`}
    />
  );
}

const input = () => screen.getByLabelText('Payment method') as HTMLInputElement;

describe('CreatableAutocomplete', () => {
  afterEach(() => cleanup());

  it('selects an option as {id}', async () => {
    const onChange = vi.fn();
    renderWithMantine(<Harness onChange={onChange} />);
    await userEvent.click(input());
    expect(screen.queryByRole('option', { name: 'Gone' })).toBeNull();
    await userEvent.click(await screen.findByRole('option', { name: 'Visa - 1234' }));
    expect(onChange).toHaveBeenLastCalledWith({ id: 'pm1' });
    expect(screen.queryByText(/will be created on save/)).toBeNull();
  });

  it('turns unknown text into a new name with a hint', async () => {
    const onChange = vi.fn();
    renderWithMantine(<Harness onChange={onChange} />);
    await userEvent.type(input(), 'Chase ');
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Chase' });
    expect(screen.getByText('✚ New payment method "Chase" will be created on save')).toBeTruthy();
  });

  it('resolves text that matches an option, ignoring case', async () => {
    const onChange = vi.fn();
    renderWithMantine(<Harness onChange={onChange} />);
    await userEvent.type(input(), 'visa - 1234');
    expect(onChange).toHaveBeenLastCalledWith({ id: 'pm1' });
    expect(screen.queryByText(/will be created on save/)).toBeNull();
  });

  it('shows the current value and clears to null', async () => {
    const onChange = vi.fn();
    renderWithMantine(<Harness initial={{ id: 'pm1' }} onChange={onChange} />);
    expect(input().value).toBe('Visa - 1234');
    await userEvent.clear(input());
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('shows a current archived option as (archived)', () => {
    renderWithMantine(<Harness initial={{ id: 'pm2' }} onChange={() => {}} />);
    expect(input().value).toBe('Old Amex (archived)');
  });
});
```

Add to the `include` list in `vitest.config.ts`:

```ts
      'client/src/__tests__/pickerValue.test.ts', // Picker value helpers
      'client/src/__tests__/CreatableAutocomplete.test.tsx', // Type-to-create picker
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest --run client/src/__tests__/pickerValue.test.ts client/src/__tests__/CreatableAutocomplete.test.tsx`
Expected: FAIL — modules not found.

- [ ] **Step 3: Write `client/src/utils/pickerValue.ts`**

```ts
// client/src/utils/pickerValue.ts
// A picker's value: an existing entry, a new name the server creates on save, or nothing.
export type PickerValue = { id: string } | { name: string } | null;

export const pickerFromId = (id: string | null | undefined): PickerValue => (id ? { id } : null);

export const pickerId = (value: PickerValue): string | null => (value && 'id' in value ? value.id : null);

// `{id}` → `paymentMethodId`, `{name}` → `paymentMethodName`, null → `paymentMethodId: null`.
export function paymentMethodPayload(value: PickerValue): { paymentMethodId: string | null } | { paymentMethodName: string } {
  return value && 'name' in value ? { paymentMethodName: value.name } : { paymentMethodId: pickerId(value) };
}

export function loyaltyProgramPayload(value: PickerValue): { loyaltyProgramId: string | null } | { loyaltyProgramName: string } {
  return value && 'name' in value ? { loyaltyProgramName: value.name } : { loyaltyProgramId: pickerId(value) };
}
```

- [ ] **Step 4: Write `client/src/components/CreatableAutocomplete.tsx`**

```tsx
// client/src/components/CreatableAutocomplete.tsx
import { useEffect, useId, useMemo, useState } from 'react';
import { Autocomplete, Stack, Text } from '@mantine/core';
import { PickerValue } from '../utils/pickerValue';

export interface PickerOption {
  id: string;
  name: string;
  archived?: boolean;
}

interface CreatableAutocompleteProps {
  label: string;
  options: PickerOption[];
  value: PickerValue;
  onChange: (value: PickerValue) => void;
  /** Hint for a new name, e.g. `New payment method "X" will be created on save`. */
  newLabel: (name: string) => string;
  placeholder?: string;
  error?: string | null;
}

const display = (o: PickerOption) => (o.archived ? `${o.name} (archived)` : o.name);

function textFor(value: PickerValue, options: PickerOption[]): string {
  if (!value) return '';
  if ('name' in value) return value.name;
  const option = options.find(o => o.id === value.id);
  return option ? display(option) : '';
}

// Blank → null; an active option's name (any case) or an archived option's shown text → its id; else a new name.
export function resolvePickerText(text: string, options: PickerOption[]): PickerValue {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const match = options.find(o => !o.archived && o.name.toLowerCase() === lower)
    ?? options.find(o => o.archived && display(o).toLowerCase() === lower);
  return match ? { id: match.id } : { name: trimmed };
}

const same = (a: PickerValue, b: PickerValue) => JSON.stringify(a) === JSON.stringify(b);

// Type to filter; text that matches nothing becomes a new entry created when the form is saved.
export function CreatableAutocomplete({
  label, options, value, onChange, newLabel, placeholder = 'Optional', error,
}: CreatableAutocompleteProps) {
  const uid = useId();
  const [text, setText] = useState(() => textFor(value, options));

  // Follow outside changes (options loading, a form reset) without overwriting what the user is typing.
  useEffect(() => {
    if (!same(resolvePickerText(text, options), value)) setText(textFor(value, options));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, options]);

  const currentId = value && 'id' in value ? value.id : null;
  const data = useMemo(
    () => Array.from(new Set(options.filter(o => !o.archived || o.id === currentId).map(display))),
    [options, currentId],
  );

  const type = (next: string) => {
    setText(next);
    const resolved = resolvePickerText(next, options);
    if (!same(resolved, value)) onChange(resolved);
  };

  return (
    <Stack gap={2}>
      <Autocomplete id={`${uid}-input`} label={label} placeholder={placeholder} data={data} value={text} onChange={type} error={error ?? undefined} />
      {value && 'name' in value && <Text size="xs" c="blue">{`✚ ${newLabel(value.name)}`}</Text>}
    </Stack>
  );
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/pickerValue.test.ts client/src/__tests__/CreatableAutocomplete.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src/utils/pickerValue.ts client/src/components/CreatableAutocomplete.tsx \
  client/src/__tests__/pickerValue.test.ts client/src/__tests__/CreatableAutocomplete.test.tsx vitest.config.ts
git commit -m "feat(expenses): type-to-create picker" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 10: Loyalty program API, `LoyaltyProgramSelect`, client types

**Files:**
- Create: `client/src/api/loyaltyProgramApi.ts`, `client/src/components/LoyaltyProgramSelect.tsx`
- Modify: `client/src/types/trip.ts` (`PaymentMethod`, new `LoyaltyProgram`)
- Test: `client/src/__tests__/LoyaltyProgramSelect.test.tsx`; add it to `vitest.config.ts`

- [ ] **Step 1: Write the failing test**

```tsx
// client/src/__tests__/LoyaltyProgramSelect.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';

vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import { LoyaltyProgramSelect } from '../components/LoyaltyProgramSelect';

const program = (id: string, name: string, archived = false) => ({ id, name, archived, usageCount: 0, createdAt: '', updatedAt: '' });

describe('LoyaltyProgramSelect', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loyaltyProgramApi.list).mockResolvedValue([program('lp1', 'World of Hyatt'), program('lp2', 'SPG', true)]);
  });

  it('loads archived programs too and shows the current one', async () => {
    renderWithMantine(<LoyaltyProgramSelect value={{ id: 'lp2' }} onChange={() => {}} />);
    await waitFor(() => expect((screen.getByLabelText('Loyalty program') as HTMLInputElement).value).toBe('SPG (archived)'));
    expect(loyaltyProgramApi.list).toHaveBeenCalledWith(true);
  });

  it('offers to create a typed program on save', async () => {
    const onChange = vi.fn();
    renderWithMantine(<LoyaltyProgramSelect value={null} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText('Loyalty program'), 'Marriott');
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Marriott' });
  });
});
```

Add `'client/src/__tests__/LoyaltyProgramSelect.test.tsx', // Loyalty program picker` to `vitest.config.ts`.

Note: `onChange` here is a mock that does not feed the value back, so the hint is not asserted.

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/LoyaltyProgramSelect.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Add the types to `client/src/types/trip.ts`**

In `PaymentMethod` add after `archived: boolean;`:

```ts
  /** The family's built-in Cash method (cannot be renamed, archived or deleted). */
  isCash: boolean;
```

After the `PaymentMethod` interface add:

```ts
export interface LoyaltyProgram {
  id: string;
  name: string;
  archived: boolean;
  /** Bookings plus transactions that use the program. */
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}
```

Fix fixtures that build a `PaymentMethod` (search `transactionCount: 0` in `client/src/__tests__`, e.g. `PaymentMethodSelect.test.tsx`, `SettingsPaymentMethods.test.tsx`) by adding `isCash: false`.

- [ ] **Step 4: Write `client/src/api/loyaltyProgramApi.ts`**

```ts
// client/src/api/loyaltyProgramApi.ts
import { LoyaltyProgram } from '../types/trip';
import { getAuthToken } from '../api';

const API_BASE = '/api/loyalty-programs';

function headers(json = false): Record<string, string> {
  const token = getAuthToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function handle<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body?.error || `API Error: ${response.status}`);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const loyaltyProgramApi = {
  list: async (includeArchived = false): Promise<LoyaltyProgram[]> =>
    handle(await fetch(`${API_BASE}${includeArchived ? '?includeArchived=1' : ''}`, { headers: headers() })),

  create: async (name: string): Promise<LoyaltyProgram> =>
    handle(await fetch(API_BASE, { method: 'POST', headers: headers(true), body: JSON.stringify({ name }) })),

  update: async (id: string, updates: { name?: string; archived?: boolean }): Promise<LoyaltyProgram> =>
    handle(await fetch(`${API_BASE}/${id}`, { method: 'PATCH', headers: headers(true), body: JSON.stringify(updates) })),

  remove: async (id: string): Promise<void> =>
    handle(await fetch(`${API_BASE}/${id}`, { method: 'DELETE', headers: headers() })),
};
```

- [ ] **Step 5: Write `client/src/components/LoyaltyProgramSelect.tsx`**

```tsx
// client/src/components/LoyaltyProgramSelect.tsx
import { useEffect, useMemo, useState } from 'react';
import { LoyaltyProgram } from '../types/trip';
import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import { PickerValue } from '../utils/pickerValue';
import { CreatableAutocomplete } from './CreatableAutocomplete';

interface LoyaltyProgramSelectProps {
  value: PickerValue;
  onChange: (value: PickerValue) => void;
  label?: string;
  error?: string | null;
}

// Family loyalty programs; a typed name that matches none is created when the form is saved.
export function LoyaltyProgramSelect({ value, onChange, label = 'Loyalty program', error }: LoyaltyProgramSelectProps) {
  const [programs, setPrograms] = useState<LoyaltyProgram[]>([]);

  useEffect(() => {
    let alive = true;
    loyaltyProgramApi.list(true)
      .then(list => { if (alive) setPrograms(list); })
      .catch(() => { if (alive) setPrograms([]); });
    return () => { alive = false; };
  }, []);

  const options = useMemo(() => programs.map(p => ({ id: p.id, name: p.name, archived: p.archived })), [programs]);
  return (
    <CreatableAutocomplete
      label={label} options={options} value={value} onChange={onChange} error={error}
      newLabel={name => `New loyalty program "${name}" will be created on save`}
    />
  );
}
```

- [ ] **Step 6: Run the tests and type-check**

Run: `npx vitest --run client/src/__tests__/LoyaltyProgramSelect.test.tsx && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 7: Commit**

```bash
git add client/src vitest.config.ts
git commit -m "feat(expenses): loyalty program picker and API client" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 11: `PaymentMethodSelect` becomes type-to-create

The old "+ New payment method…" two-step flow goes away. Every form that holds a payment method now holds a `PickerValue` and sends it with `paymentMethodPayload`.

**Files:**
- Modify: `client/src/components/PaymentMethodSelect.tsx` (rewrite), `client/src/utils/priceEntry.ts` (`FirstPaymentDraft`, `emptyFirstPayment`, `firstTransactionFor`), `client/src/utils/cancelDraft.ts`, `client/src/components/FirstPaymentFields.tsx`, `client/src/components/CancelFields.tsx`, `client/src/components/TransactionFormModal.tsx`, `client/src/types/trip.ts` (`FirstTransactionPayload`, `RefundPayload`, `BookingTransactionPayload` if present)
- Test: `client/src/__tests__/PaymentMethodSelect.test.tsx` (rewrite), `client/src/__tests__/priceEntry.test.ts`, `client/src/__tests__/cancelDraft.test.ts`, `client/src/__tests__/FirstPaymentFields.test.tsx`

- [ ] **Step 1: Rewrite the `PaymentMethodSelect` test**

Replace the body of `client/src/__tests__/PaymentMethodSelect.test.tsx` from `const method = ...` to the end with:

```tsx
const method = (id: string, nickname: string, archived = false) =>
  ({ id, nickname, archived, isCash: false, transactionCount: 0, createdAt: '', updatedAt: '' });

describe('PaymentMethodSelect', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(paymentMethodApi.list).mockResolvedValue([method('pm1', 'Visa - 1234'), method('pm2', 'Old Amex', true)]);
  });

  it('lists active methods and picks one', async () => {
    const onChange = vi.fn();
    renderWithMantine(<PaymentMethodSelect value={null} onChange={onChange} />);
    await waitFor(() => expect(paymentMethodApi.list).toHaveBeenCalledWith(true));
    await userEvent.click(screen.getByLabelText('Payment method'));
    expect(await screen.findByRole('option', { name: 'Visa - 1234' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Old Amex/ })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Visa - 1234' }));
    expect(onChange).toHaveBeenCalledWith({ id: 'pm1' });
  });

  it('shows the current archived method as (archived)', async () => {
    renderWithMantine(<PaymentMethodSelect value={{ id: 'pm2' }} onChange={() => {}} />);
    await waitFor(() => expect((screen.getByLabelText('Payment method') as HTMLInputElement).value).toBe('Old Amex (archived)'));
  });

  it('turns a typed nickname into a new method without calling the API', async () => {
    const onChange = vi.fn();
    renderWithMantine(<PaymentMethodSelect value={null} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText('Payment method'), 'Southwest CC - 9876');
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Southwest CC - 9876' });
    expect(paymentMethodApi.create).not.toHaveBeenCalled();
  });

  it('reports the loaded list', async () => {
    const onLoaded = vi.fn();
    renderWithMantine(<PaymentMethodSelect value={null} onChange={() => {}} onLoaded={onLoaded} />);
    await waitFor(() => expect(onLoaded).toHaveBeenCalledWith([expect.objectContaining({ id: 'pm1' }), expect.objectContaining({ id: 'pm2' })]));
  });

  it('labels the field', () => {
    renderWithMantine(<PaymentMethodSelect value={null} onChange={() => {}} label="Refund to" />);
    expect(screen.getByLabelText('Refund to')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Update the draft tests**

`client/src/__tests__/priceEntry.test.ts`: replace `paymentMethodId: 'pm1'` **inside drafts** (`{ ...emptyFirstPayment(...), paymentMethodId: 'pm1' }` and the `emptyFirstPayment` expectation's `paymentMethodId: null`) with `paymentMethod: { id: 'pm1' }` / `paymentMethod: null`. Payload expectations (`firstTransactionFor(...)` results) keep `paymentMethodId: 'pm1'`. Add:

```ts
  it('sends a typed payment method by name', () => {
    const first = { ...emptyFirstPayment(new Date(2027, 0, 5)), paymentMethod: { name: 'Chase' } };
    expect(firstTransactionFor(first, { dueAtBookingCash: 100, dueAtBookingPoints: null }))
      .toEqual({ transactionDate: '2027-01-05', paymentMethodName: 'Chase' });
  });
```

`client/src/__tests__/cancelDraft.test.ts`: in the `cancelDraftFor` expectation change `paymentMethodId: null` to `paymentMethod: null`; in the payload test change the draft's `paymentMethodId: 'pm1'` to `paymentMethod: { id: 'pm1' }` (the expected payload keeps `paymentMethodId: 'pm1'`).

`client/src/__tests__/FirstPaymentFields.test.tsx`: change the draft fixture's `paymentMethodId: null` to `paymentMethod: null`.

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest --run client/src/__tests__/PaymentMethodSelect.test.tsx client/src/__tests__/priceEntry.test.ts client/src/__tests__/cancelDraft.test.ts`
Expected: FAIL.

- [ ] **Step 4: Rewrite `client/src/components/PaymentMethodSelect.tsx`**

```tsx
// client/src/components/PaymentMethodSelect.tsx
import { useEffect, useMemo, useState } from 'react';
import { PaymentMethod } from '../types/trip';
import { paymentMethodApi } from '../api/paymentMethodApi';
import { PickerValue } from '../utils/pickerValue';
import { CreatableAutocomplete } from './CreatableAutocomplete';

interface PaymentMethodSelectProps {
  value: PickerValue;
  onChange: (value: PickerValue) => void;
  label?: string;
  /** Called once with the family's methods (archived included). */
  onLoaded?: (methods: PaymentMethod[]) => void;
}

// Family payment methods by nickname; a typed nickname that matches none is created when the form is saved.
export function PaymentMethodSelect({ value, onChange, label = 'Payment method', onLoaded }: PaymentMethodSelectProps) {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);

  useEffect(() => {
    let alive = true;
    paymentMethodApi.list(true)
      .then(list => {
        if (!alive) return;
        setMethods(list);
        onLoaded?.(list);
      })
      .catch(() => { if (alive) setMethods([]); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const options = useMemo(() => methods.map(m => ({ id: m.id, name: m.nickname, archived: m.archived })), [methods]);
  return (
    <CreatableAutocomplete
      label={label} options={options} value={value} onChange={onChange}
      newLabel={name => `New payment method "${name}" will be created on save`}
    />
  );
}
```

- [ ] **Step 5: Payloads accept names — `client/src/types/trip.ts`**

In `FirstTransactionPayload` and `RefundPayload`, after `paymentMethodId?: string | null;` add:

```ts
  paymentMethodName?: string;
```

Do the same in the add/update booking-transaction payload types used by `tripApi.addBookingTransaction` / `updateBookingTransaction` (search `tripApi.ts` for their parameter types).

- [ ] **Step 6: `client/src/utils/priceEntry.ts`**

```ts
import { PickerValue, paymentMethodPayload } from './pickerValue';
```

In `FirstPaymentDraft` replace `paymentMethodId: string | null;` with `paymentMethod: PickerValue;`. In `emptyFirstPayment` replace `paymentMethodId: null` with `paymentMethod: null`. In `firstTransactionFor` replace the `base` line with:

```ts
  const base = { transactionDate: first.transactionDate || todayLocal(), ...paymentMethodPayload(first.paymentMethod) };
```

- [ ] **Step 7: `client/src/utils/cancelDraft.ts`**

```ts
import { PickerValue, paymentMethodPayload } from './pickerValue';
```

`CancelDraft.paymentMethodId: string | null` → `paymentMethod: PickerValue`; `cancelDraftFor` sets `paymentMethod: null`; in `cancelPayload` replace `paymentMethodId: draft.paymentMethodId,` with `...paymentMethodPayload(draft.paymentMethod),`.

- [ ] **Step 8: The three callers**

`FirstPaymentFields.tsx`:

```tsx
              <PaymentMethodSelect value={value.paymentMethod} onChange={paymentMethod => onChange({ ...value, paymentMethod })} />
```

`CancelFields.tsx`:

```tsx
          <PaymentMethodSelect value={value.paymentMethod} onChange={v => set('paymentMethod', v)} label="Refund to" />
```

`TransactionFormModal.tsx` (it is rewritten in Task 20; keep this change minimal):
- `import { PickerValue, paymentMethodPayload, pickerFromId } from '../utils/pickerValue';`
- `TransactionForm.paymentMethodId: string | null` → `paymentMethod: PickerValue`; `EMPTY_FORM` uses `paymentMethod: null`; `formFromTransaction` uses `paymentMethod: pickerFromId(t.paymentMethodId)`.
- In both API calls replace `paymentMethodId: form.paymentMethodId,` with `...paymentMethodPayload(form.paymentMethod),`.
- The select: `<PaymentMethodSelect value={form.paymentMethod} onChange={v => set('paymentMethod', v)} label={isRefund ? 'Refund to' : undefined} />`.

- [ ] **Step 9: Run the client tests and type-check**

Run: `npx vitest --run client && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS. Tests that open the old "+ New payment method…" option elsewhere (search `New payment method…` in `client/src/__tests__`) must be changed to type the nickname into the field instead and expect `paymentMethodName` in the payload.

- [ ] **Step 10: Commit**

```bash
git add client/src
git commit -m "feat(expenses): type a new payment method where you pay" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 12: Bookings reference a loyalty program (server)

`bookings.loyalty_program` (text) is replaced by `loyalty_program_id`. Booking writes accept `loyaltyProgramId` or `loyaltyProgramName` (create-on-save, same rules as payment methods); bookings return `loyaltyProgramId`, `loyaltyProgramName` and `categoryId`.

**Files:**
- Modify: `server/repositories/bookingRepository.ts`, `server/services/singleBookingElementService.ts` (`DUPLICATED_BOOKING_FIELDS`), `server/db.ts` (bookings table)
- Test: `server/__tests__/bookingLoyalty.routes.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/__tests__/bookingLoyalty.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('booking loyalty programs', () => {
  let t: TripApp;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });

  afterEach(async () => { await t.closeDb(); });

  const programs = async () => (await t.api.get('/loyalty-programs')).body.map((p: { name: string }) => p.name);

  it('creates a typed program and returns it on the booking', async () => {
    const res = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], loyaltyProgramName: 'Rapid Rewards',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ loyaltyProgramName: 'Rapid Rewards', categoryId: null });
    expect(res.body.loyaltyProgramId).toEqual(expect.any(String));
    expect(res.body).not.toHaveProperty('loyaltyProgram');
    expect(await programs()).toEqual(['Rapid Rewards']);
  });

  it('switches and clears the program on PATCH', async () => {
    const created = await t.post('/bookings', { elementIds: [await t.flight()], travelerIds: [await t.traveler()], loyaltyProgramName: 'A' });
    const b = (await t.api.post('/loyalty-programs', { name: 'B' })).body;
    expect((await t.patch(`/bookings/${created.body.id}`, { loyaltyProgramId: b.id })).body.loyaltyProgramName).toBe('B');
    expect((await t.patch(`/bookings/${created.body.id}`, { loyaltyProgramId: null })).body.loyaltyProgramId).toBeNull();
    expect((await t.patch(`/bookings/${created.body.id}`, { notes: 'x' })).body.loyaltyProgramId).toBeNull();
  });

  it('rejects unknown ids and both id and name', async () => {
    const base = { elementIds: [await t.flight()], travelerIds: [await t.traveler()] };
    const a = await t.post('/bookings', { ...base, loyaltyProgramId: 'nope' });
    expect(a).toMatchObject({ status: 400, body: { error: 'Unknown loyalty program' } });
    const b = await t.post('/bookings', { ...base, loyaltyProgramId: 'x', loyaltyProgramName: 'y' });
    expect(b).toMatchObject({ status: 400, body: { error: 'Send loyaltyProgramId or loyaltyProgramName, not both' } });
  });

  it('takes a program on a stay and gives its points payment that program', async () => {
    const stay = await t.stay(
      { loyaltyProgramName: 'World of Hyatt', dueAtBookingPoints: 20000 },
      { firstTransaction: { transactionDate: '2027-01-01' } },
    );
    expect(stay.status).toBe(201);
    const booking = await t.stayBooking(stay.body.id);
    expect(booking.loyaltyProgramName).toBe('World of Hyatt');
    const txns = (await t.get('/transactions')).body;
    expect(txns[0]).toMatchObject({ amountPoints: 20000, loyaltyProgramName: 'World of Hyatt' });
  });

  it('leaves no program behind when the booking fails', async () => {
    const res = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], loyaltyProgramName: 'Ghost', dueAtBookingCash: 10,
      firstTransaction: { transactionDate: '2027-01-01', paymentMethodId: 'nope' },
    });
    expect(res.status).toBe(400);
    expect(await programs()).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/__tests__/bookingLoyalty.routes.test.ts`
Expected: FAIL — `loyaltyProgramName` is ignored.

- [ ] **Step 3: Update `server/repositories/bookingRepository.ts`**

1. Imports:

```ts
import { readRef, RefError, resolveLoyaltyProgram } from '../utils/refs';
```

2. In `BOOKING_SELECT` replace `${p}loyalty_program as loyaltyProgram,` with:

```ts
  ${p}loyalty_program_id as loyaltyProgramId,
  (SELECT lp.name FROM loyalty_programs lp WHERE lp.id = ${p}loyalty_program_id) as loyaltyProgramName,
  ${p}category_id as categoryId,
```

3. Remove `['loyaltyProgram', 'loyalty_program'],` from `SCALAR_FIELDS` and `'loyaltyProgram'` from `TEXT_FIELDS`.

4. In `interface Booking` replace `loyaltyProgram: string | null;` with:

```ts
  loyaltyProgramId: string | null;
  loyaltyProgramName: string | null;
  /** Activity bookings only; other kinds are categorised by kind. */
  categoryId: string | null;
```

5. In `CreateBookingInput` and `UpdateBookingInput` replace `loyaltyProgram?: ...;` with:

```ts
  loyaltyProgramId?: string | null;
  loyaltyProgramName?: string;
```

6. Add a private helper to the class:

```ts
  // `loyaltyProgramId` / `loyaltyProgramName` → a program id (created from a name); undefined when neither was sent.
  private async resolveLoyalty(tripId: string, input: object, current: string | null): Promise<string | null | undefined> {
    const { ref, error } = readRef(input, 'loyaltyProgram');
    if (error) throw new RefError(error);
    if (ref === undefined) return undefined;
    const db = await this.db;
    const trip = await db.get(`SELECT family_id AS familyId FROM trips WHERE id = ?`, [tripId]);
    return resolveLoyaltyProgram(trip.familyId, ref, current);
  }
```

7. In `createBooking`, inside `withTransaction`, right after `await this.assertNoTravelerConflicts(...)`:

```ts
      const loyaltyProgramId = (await this.resolveLoyalty(tripId, input, null)) ?? null;
```

and add the column: `cols` gets `'loyalty_program_id'` appended after `'replaces_booking_id'`, and `vals` gets `loyaltyProgramId` after `input.replacesBookingId ?? null,`.

8. In `updateBooking`, at the top of the `withTransaction` callback (before `if (Object.keys(dbUpdates).length > 0)`):

```ts
      const loyaltyProgramId = await this.resolveLoyalty(current.tripId, updates, current.loyaltyProgramId);
      if (loyaltyProgramId !== undefined) dbUpdates.loyalty_program_id = loyaltyProgramId;
```

9. In `BOOKING_INPUT_KEYS` replace `'loyaltyProgram'` with `'loyaltyProgramId', 'loyaltyProgramName'`.

- [ ] **Step 4: `server/services/singleBookingElementService.ts`**

In `DUPLICATED_BOOKING_FIELDS` replace `'loyaltyProgram'` with `'loyaltyProgramId'` (a duplicated stay or car keeps the program id).

- [ ] **Step 5: `server/db.ts`**

In the `CREATE TABLE IF NOT EXISTS bookings` statement delete the line `loyalty_program TEXT,` (leave the `loyalty_program` columns of `trip_elements` and `flight_legs` alone — they are legacy element fields).

- [ ] **Step 6: Run the server tests and type-check**

Run: `npx vitest --run server && npx tsc -p tsconfig.build.json --noEmit`
Expected: PASS. Fix any server test that sent or read a booking's `loyaltyProgram` text by switching to `loyaltyProgramName` (send) / `loyaltyProgramName` (read). Element-level `loyaltyProgram` in `tripElementRepository.test.ts` is unrelated and stays.

- [ ] **Step 7: Commit**

```bash
git add -A server
git commit -m "feat(expenses): bookings reference family loyalty programs" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 13: Booking forms use `LoyaltyProgramSelect` (client)

**Files:**
- Modify: `client/src/types/trip.ts` (`Booking`, `CreateBookingPayload`), `client/src/utils/bookingDraft.ts`, `client/src/components/BookingFields.tsx` (`BookingSection`), `client/src/utils/newBookingDraft.ts`, `client/src/components/NewBookingFields.tsx`, `client/src/components/BookingForm.tsx`, `client/src/components/LodgingDetailsTab.tsx`, `client/src/components/CarDetailsTab.tsx`, `client/src/utils/activityDraft.ts`, `client/src/components/ActivityForm.tsx`
- Test: `client/src/__tests__/bookingDraft.test.ts`, `client/src/__tests__/activityDraft.test.ts`, plus fixture updates listed in Step 2

- [ ] **Step 1: Write the failing tests**

Append to `client/src/__tests__/bookingDraft.test.ts` (inside the `describe`):

```ts
  it('sends a typed loyalty program by name, and clears it when planned', () => {
    const draft = { ...emptyBookingDraft(), loyaltyProgram: { name: 'Hyatt' } };
    const payload = bookingPayload(draft);
    expect(payload).toMatchObject({ loyaltyProgramName: 'Hyatt' });
    expect(payload).not.toHaveProperty('loyaltyProgramId');
    const planned = bookingPayload(draft, 'planned');
    expect(planned.loyaltyProgramId).toBeNull();
    expect(planned).not.toHaveProperty('loyaltyProgramName');
  });
```

Append to `client/src/__tests__/activityDraft.test.ts` (inside its top-level `describe`; it already imports `emptyActivityDraft` and `activityPayload` — add them to the import if not):

```ts
  it('carries the loyalty program', () => {
    const draft = { ...emptyActivityDraft(), loyaltyProgram: { id: 'lp1' } };
    expect(activityPayload(draft, false).booking.loyaltyProgramId).toBe('lp1');
    expect(emptyActivityDraft().loyaltyProgram).toBeNull();
  });
```

- [ ] **Step 2: Update the types and fixtures**

`client/src/types/trip.ts`:
- In `Booking` replace `loyaltyProgram: string | null;` with

```ts
  loyaltyProgramId: string | null;
  /** Optional so fixtures may omit it; the server always sends it. */
  loyaltyProgramName?: string | null;
  /** Activity bookings only. */
  categoryId?: string | null;
```

- In `CreateBookingPayload` replace `loyaltyProgram?: string | null;` with

```ts
  loyaltyProgramId?: string | null;
  loyaltyProgramName?: string;
  categoryId?: string | null;
```

Fixtures:

```bash
grep -rl "loyaltyProgram: null" client/src | xargs sed -i "s/loyaltyProgram: null/loyaltyProgramId: null/g"
```

Then by hand (each is a Booking fixture or an expectation built from one):
- `client/src/__tests__/bookingDraft.test.ts`: in the round-trip test, the booking's `loyaltyProgram: 'Gold'` → `loyaltyProgramId: 'lp1', loyaltyProgramName: 'Gold'`; the payload's `loyaltyProgram: 'Gold'` → `loyaltyProgramId: 'lp1'`.
- `client/src/__tests__/lodgingDrafts.test.ts`: the booking's `loyaltyProgram: 'Hyatt'` → `loyaltyProgramId: 'lp1', loyaltyProgramName: 'Hyatt'`; the draft expectation's `loyaltyProgram: 'Hyatt'` → `loyaltyProgram: { id: 'lp1' }`; the payload's `loyaltyProgram: 'Hyatt'` → `loyaltyProgramId: 'lp1'`.
- `client/src/__tests__/RebookModal.test.tsx`: `loyaltyProgram: 'Rapid Rewards'` in `flightBooking` → `loyaltyProgramId: 'lp1', loyaltyProgramName: 'Rapid Rewards'`; in the expected `rebookBooking` payload → `loyaltyProgramId: 'lp1'`.
- `client/src/__tests__/LodgingDetailsTab.test.tsx`: `loyaltyProgram: 'World of Hyatt'` → `loyaltyProgramId: 'lp1', loyaltyProgramName: 'World of Hyatt'`.
- `client/src/__tests__/CarDetailsTab.test.tsx`: `loyaltyProgram: 'Gold Plus'` → `loyaltyProgramId: 'lp1', loyaltyProgramName: 'Gold Plus'`.

Run `grep -rn "loyaltyProgram:" client/src` afterwards: the only remaining hits should be draft fields (`loyaltyProgram: { id: ... }` / `PickerValue`) and element-level fields on `TripElement` / flight legs.

- [ ] **Step 3: Run the tests to see them fail**

Run: `npx vitest --run client/src/__tests__/bookingDraft.test.ts client/src/__tests__/activityDraft.test.ts`
Expected: FAIL.

- [ ] **Step 4: `client/src/utils/bookingDraft.ts`**

```ts
import { PickerValue, loyaltyProgramPayload, pickerFromId } from './pickerValue';
```

- `BookingDraft.loyaltyProgram: string` → `loyaltyProgram: PickerValue`.
- `emptyBookingDraft`: `loyaltyProgram: ''` → `loyaltyProgram: null`.
- `bookingDraftFrom`: `loyaltyProgram: b?.loyaltyProgram ?? ''` → `loyaltyProgram: pickerFromId(b?.loyaltyProgramId)`.
- `bookingPayload`: replace `loyaltyProgram: textOrNull(draft.loyaltyProgram),` with `...loyaltyProgramPayload(draft.loyaltyProgram),`. In the `status === 'planned'` branch remove `loyaltyProgram: null,` from the `Object.assign` and add after it:

```ts
    booking.loyaltyProgramId = null;
    delete booking.loyaltyProgramName;
```

- [ ] **Step 5: `client/src/components/BookingFields.tsx`**

Import `LoyaltyProgramSelect` and replace the loyalty `TextInput` in `BookingSection` with:

```tsx
      <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={v => set('loyaltyProgram', v)} />
```

- [ ] **Step 6: `client/src/utils/newBookingDraft.ts` and `client/src/components/NewBookingFields.tsx`**

`newBookingDraft.ts`:

```ts
import { PickerValue, loyaltyProgramPayload, pickerFromId } from './pickerValue';
```

- `FlightBookingDraft.loyaltyProgram: string` → `PickerValue`.
- In `newBookingDraft`: `loyaltyProgram: booking.loyaltyProgram ?? ''` → `loyaltyProgram: pickerFromId(booking.loyaltyProgramId)`.
- In `newBookingPayload`: `loyaltyProgram: d.loyaltyProgram.trim() || null,` → `...loyaltyProgramPayload(d.loyaltyProgram),`.

`NewBookingFields.tsx`: import `LoyaltyProgramSelect` and replace the flight branch's loyalty `TextInput` with:

```tsx
        <LoyaltyProgramSelect value={current.loyaltyProgram} onChange={v => onChange({ ...current, loyaltyProgram: v })} />
```

- [ ] **Step 7: `client/src/components/BookingForm.tsx` (flights)**

```tsx
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { PickerValue, loyaltyProgramPayload, pickerFromId } from '../utils/pickerValue';
```

- `const [loyaltyProgram, setLoyaltyProgram] = useState(booking?.loyaltyProgram ?? '');` → `const [loyaltyProgram, setLoyaltyProgram] = useState<PickerValue>(() => pickerFromId(booking?.loyaltyProgramId));`
- In `payload`: `loyaltyProgram: loyaltyProgram.trim() || null,` → `...loyaltyProgramPayload(loyaltyProgram),`
- Field: `<LoyaltyProgramSelect value={loyaltyProgram} onChange={setLoyaltyProgram} />`

- [ ] **Step 8: Details tabs show the name**

In `LodgingDetailsTab.tsx` and `CarDetailsTab.tsx` replace `booking?.loyaltyProgram` with `booking?.loyaltyProgramName` (three places each: the condition, the inner condition and the text).

- [ ] **Step 9: Activities**

`client/src/utils/activityDraft.ts`:

```ts
import { PickerValue, loyaltyProgramPayload, pickerFromId } from './pickerValue';
```

- `ActivityDraft` gains `loyaltyProgram: PickerValue;` (after `siteItineraryNumber`).
- `emptyActivityDraft` adds `loyaltyProgram: null`; `draftFromActivity` adds `loyaltyProgram: pickerFromId(b?.loyaltyProgramId)`.
- `activityPayload`'s `booking` adds `...loyaltyProgramPayload(draft.loyaltyProgram),` after `siteItineraryNumber`.

`client/src/components/ActivityForm.tsx`: import `LoyaltyProgramSelect` and add under the `Confirmation # / Itinerary #` grid:

```tsx
      <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={v => set({ loyaltyProgram: v })} />
```

If an activity draft test compares a whole draft with `toEqual`, add `loyaltyProgram: null` (or `{ id: ... }`) to its expectation.

- [ ] **Step 10: Run the client tests and type-check**

Run: `npx vitest --run client && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS. Component tests that rendered the old "Loyalty program" `TextInput` and typed into it with `fireEvent.change` keep working with `userEvent.type` / `fireEvent.change` on `getByLabelText('Loyalty program')`; their payload expectations change from `loyaltyProgram: 'X'` to `loyaltyProgramName: 'X'`.

- [ ] **Step 11: Commit**

```bash
git add client/src
git commit -m "feat(expenses): pick loyalty programs on every booking form" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 14: Settings — Loyalty programs page, locked Cash method

**Files:**
- Create: `client/src/components/SettingsLoyaltyPrograms.tsx`
- Modify: `client/src/components/SettingsPaymentMethods.tsx`, `client/src/components/SplitRailLayout.tsx`, `client/src/AppRoutes.tsx`
- Test: `client/src/__tests__/SettingsLoyaltyPrograms.test.tsx` (new; add to `vitest.config.ts`), `client/src/__tests__/SettingsPaymentMethods.test.tsx`, `client/src/__tests__/SplitRailLayout.settings.test.tsx`

- [ ] **Step 1: Write the failing tests**

```tsx
// client/src/__tests__/SettingsLoyaltyPrograms.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';

vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import SettingsLoyaltyPrograms from '../components/SettingsLoyaltyPrograms';

const api = vi.mocked(loyaltyProgramApi);
const program = (id: string, name: string, extra: Partial<{ archived: boolean; usageCount: number }> = {}) =>
  ({ id, name, archived: false, usageCount: 0, createdAt: '', updatedAt: '', ...extra });

describe('SettingsLoyaltyPrograms', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    api.list.mockResolvedValue([program('lp1', 'World of Hyatt', { usageCount: 3 }), program('lp2', 'Unused'), program('lp3', 'SPG', { archived: true, usageCount: 1 })]);
  });

  it('lists programs with usage and archived state', async () => {
    renderWithMantine(<SettingsLoyaltyPrograms />);
    expect(await screen.findByText('World of Hyatt')).toBeTruthy();
    expect(api.list).toHaveBeenCalledWith(true);
    expect(screen.getByText('Used 3 times')).toBeTruthy();
    expect(screen.getByText('Archived')).toBeTruthy();
  });

  it('adds, renames, archives and deletes', async () => {
    api.create.mockResolvedValue(program('lp4', 'Marriott'));
    api.update.mockResolvedValue(program('lp1', 'Hyatt'));
    api.remove.mockResolvedValue(undefined);
    renderWithMantine(<SettingsLoyaltyPrograms />);
    await screen.findByText('World of Hyatt');

    await userEvent.type(screen.getByLabelText('New loyalty program'), 'Marriott');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith('Marriott'));

    await userEvent.click(screen.getByRole('button', { name: 'Rename World of Hyatt' }));
    const field = screen.getByLabelText('Name for World of Hyatt');
    await userEvent.clear(field);
    await userEvent.type(field, 'Hyatt');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('lp1', { name: 'Hyatt' }));

    await userEvent.click(screen.getByRole('button', { name: 'Archive Unused' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('lp2', { archived: true }));

    expect(screen.queryByRole('button', { name: 'Delete World of Hyatt' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Delete Unused' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('lp2'));
  });

  it('shows server errors', async () => {
    api.create.mockRejectedValue(new Error('A loyalty program with that name already exists'));
    renderWithMantine(<SettingsLoyaltyPrograms />);
    await screen.findByText('World of Hyatt');
    await userEvent.type(screen.getByLabelText('New loyalty program'), 'world of hyatt');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('A loyalty program with that name already exists')).toBeTruthy();
  });
});
```

Append to `client/src/__tests__/SettingsPaymentMethods.test.tsx` (inside the `describe`; also add `isCash: false` to the `method` factory and allow it in `extra`'s type):

```tsx
  it('shows the Cash method locked', async () => {
    api.list.mockResolvedValue([method('cash', 'Cash', { isCash: true, transactionCount: 4 }), method('pm1', 'Visa - 1234')]);
    renderWithMantine(<SettingsPaymentMethods />);
    expect(await screen.findByText('Cash')).toBeTruthy();
    expect(screen.getByText('Built-in')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rename Cash' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archive Cash' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Rename Visa - 1234' })).toBeTruthy();
  });
```

In `client/src/__tests__/SplitRailLayout.settings.test.tsx`:
- In "gives family members…" add `expect(hrefs()).toContain('/settings/loyalty-programs');`.
- In "keeps every settings tab…" add `'/settings/loyalty-programs'` to the list.

Add `'client/src/__tests__/SettingsLoyaltyPrograms.test.tsx', // Loyalty programs settings page` to `vitest.config.ts`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest --run client/src/__tests__/SettingsLoyaltyPrograms.test.tsx client/src/__tests__/SettingsPaymentMethods.test.tsx client/src/__tests__/SplitRailLayout.settings.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Write `client/src/components/SettingsLoyaltyPrograms.tsx`**

```tsx
// client/src/components/SettingsLoyaltyPrograms.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Card, Group, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconArchive, IconArchiveOff, IconPencil, IconTrash } from '@tabler/icons-react';
import { LoyaltyProgram } from '../types/trip';
import { loyaltyProgramApi } from '../api/loyaltyProgramApi';

const usageLabel = (n: number) => (n === 0 ? 'Not used' : `Used ${n} time${n === 1 ? '' : 's'}`);

export default function SettingsLoyaltyPrograms(): React.ReactElement {
  const [programs, setPrograms] = useState<LoyaltyProgram[]>([]);
  const [name, setName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setPrograms(await loyaltyProgramApi.list(true));
  }, []);

  useEffect(() => {
    load().catch(err => setError(err instanceof Error ? err.message : 'Failed to load loyalty programs'));
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    try {
      setError(null);
      await action();
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      return false;
    }
  };

  const add = async () => {
    if (await run(() => loyaltyProgramApi.create(name))) setName('');
  };

  const saveRename = async (id: string) => {
    if (await run(() => loyaltyProgramApi.update(id, { name: renameValue }))) setRenamingId(null);
  };

  return (
    <Card>
      <Stack gap="sm">
        <div>
          <Text fw={600}>Loyalty programs</Text>
          <Text size="sm" c="dimmed">
            Programs your family earns or spends points with, e.g. "World of Hyatt". Points are totalled per program on each trip.
          </Text>
        </div>
        {error && <Alert color="red">{error}</Alert>}

        <Group gap="xs" align="flex-end">
          <TextInput style={{ flex: 1 }} label="New loyalty program" placeholder="e.g. World of Hyatt" value={name}
            onChange={e => setName(e.currentTarget.value)} />
          <Button onClick={add} disabled={!name.trim()}>Add</Button>
        </Group>

        {programs.length === 0 ? (
          <Text size="sm" c="dimmed">No loyalty programs yet</Text>
        ) : (
          <Table verticalSpacing="xs">
            <Table.Tbody>
              {programs.map(p => (
                <Table.Tr key={p.id} style={p.archived ? { opacity: 0.6 } : undefined}>
                  <Table.Td>
                    {renamingId === p.id ? (
                      <Group gap="xs" wrap="nowrap">
                        <TextInput size="xs" aria-label={`Name for ${p.name}`} value={renameValue} onChange={e => setRenameValue(e.currentTarget.value)} />
                        <Button size="compact-xs" onClick={() => saveRename(p.id)}>Save</Button>
                        <Button size="compact-xs" variant="default" onClick={() => setRenamingId(null)}>Cancel</Button>
                      </Group>
                    ) : (
                      <Group gap="xs">
                        <Text size="sm">{p.name}</Text>
                        {p.archived && <Badge size="xs" color="gray">Archived</Badge>}
                      </Group>
                    )}
                  </Table.Td>
                  <Table.Td><Text size="sm" c="dimmed">{usageLabel(p.usageCount)}</Text></Table.Td>
                  <Table.Td ta="right">
                    {confirmingId === p.id ? (
                      <Group gap={4} justify="flex-end" wrap="nowrap">
                        <Text size="xs">Delete?</Text>
                        <Button size="compact-xs" color="red" onClick={async () => { await run(() => loyaltyProgramApi.remove(p.id)); setConfirmingId(null); }}>Confirm</Button>
                        <Button size="compact-xs" variant="default" onClick={() => setConfirmingId(null)}>Cancel</Button>
                      </Group>
                    ) : (
                      <Group gap={4} justify="flex-end" wrap="nowrap">
                        <ActionIcon variant="subtle" size="sm" aria-label={`Rename ${p.name}`}
                          onClick={() => { setRenamingId(p.id); setRenameValue(p.name); }}>
                          <IconPencil size={14} />
                        </ActionIcon>
                        {p.archived ? (
                          <ActionIcon variant="subtle" size="sm" aria-label={`Unarchive ${p.name}`}
                            onClick={() => run(() => loyaltyProgramApi.update(p.id, { archived: false }))}>
                            <IconArchiveOff size={14} />
                          </ActionIcon>
                        ) : (
                          <ActionIcon variant="subtle" size="sm" aria-label={`Archive ${p.name}`}
                            onClick={() => run(() => loyaltyProgramApi.update(p.id, { archived: true }))}>
                            <IconArchive size={14} />
                          </ActionIcon>
                        )}
                        {p.usageCount === 0 && (
                          <ActionIcon variant="subtle" color="red" size="sm" aria-label={`Delete ${p.name}`} onClick={() => setConfirmingId(p.id)}>
                            <IconTrash size={14} />
                          </ActionIcon>
                        )}
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Stack>
    </Card>
  );
}
```

- [ ] **Step 4: Lock Cash in `client/src/components/SettingsPaymentMethods.tsx`**

Add `IconLock` to the `@tabler/icons-react` import. In the name cell's non-renaming branch, after the Archived badge:

```tsx
                        {m.isCash && <Badge size="xs" color="gray" leftSection={<IconLock size={10} />}>Built-in</Badge>}
```

In the actions cell, wrap the existing `confirmingId === m.id ? ... : ...` expression so Cash gets no actions:

```tsx
                  <Table.Td ta="right">
                    {m.isCash ? null : confirmingId === m.id ? (
```

(keep the rest of the expression unchanged).

- [ ] **Step 5: Navigation and route**

`client/src/components/SplitRailLayout.tsx`:
- Import `IconAward` from `@tabler/icons-react`.
- Add to `settingsTabs` after payment methods:

```ts
  { id: 'loyalty-programs', label: 'Loyalty programs', icon: IconAward, path: '/settings/loyalty-programs' },
```

- Replace the `visibleSettingsTabs` lines with:

```ts
  // Payment methods, loyalty programs and expense categories are shared by the whole family, so every member gets them.
  const FAMILY_SETTINGS = new Set(['payment-methods', 'loyalty-programs', 'expense-categories']);
  const visibleSettingsTabs = canAccessFamilyAdmin
    ? settingsTabs
    : settingsTabs.filter((tab) => FAMILY_SETTINGS.has(tab.id));
```

- In `getActiveSettingsTab` add before `return 'profile';`:

```ts
    if (path.startsWith('/settings/loyalty-programs')) return 'loyalty-programs';
```

`client/src/AppRoutes.tsx`: import `SettingsLoyaltyPrograms from './components/SettingsLoyaltyPrograms'` and add after the payment methods route:

```tsx
        <Route path="/settings/loyalty-programs" element={<SettingsLoyaltyPrograms />} />
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest --run client/src/__tests__/SettingsLoyaltyPrograms.test.tsx client/src/__tests__/SettingsPaymentMethods.test.tsx client/src/__tests__/SplitRailLayout.settings.test.tsx && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add client/src vitest.config.ts
git commit -m "feat(expenses): loyalty programs settings page; Cash method is locked" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Phase 3 — Expense categories

### Task 15: Activity bookings carry a category (server)

Rules (spec §2.1): flights, stays and car rentals are categorised by kind and reject `categoryId` (400 "Category is set automatically for this booking"). Activity bookings accept `categoryId` (an active family category other than Cash withdrawal, else 400 "Unknown category"; `null` = Uncategorized). On create with no `categoryId`, a rebook keeps the replaced booking's category and anything else gets the kind default (`ExpenseCategoryRepository.defaultForActivity`).

**Files:**
- Modify: `server/repositories/bookingRepository.ts`
- Test: `server/__tests__/bookingCategory.routes.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// server/__tests__/bookingCategory.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('booking categories', () => {
  let t: TripApp;
  let cat: (name: string) => string;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
    const list = (await t.api.get('/expense-categories?includeArchived=1')).body as Array<{ id: string; name: string }>;
    cat = (name: string) => list.find(c => c.name === name)!.id;
  });

  afterEach(async () => { await t.closeDb(); });

  const activityBooking = async (kind: string, booking: Record<string, unknown> = {}) => {
    const res = await t.activity({ kind }, booking);
    expect(res.status).toBe(201);
    return t.stayBooking(res.body.id);
  };

  it('defaults activity bookings by kind', async () => {
    expect((await activityBooking('ticket')).categoryId).toBe(cat('Tickets'));
    expect((await activityBooking('tour')).categoryId).toBe(cat('Activities / Entertainment'));
    expect((await activityBooking('reservation')).categoryId).toBe(cat('Food'));
  });

  it('leaves the category empty when the default was archived', async () => {
    await t.api.patch(`/expense-categories/${cat('Tickets')}`, { archived: true });
    expect((await activityBooking('ticket')).categoryId).toBeNull();
  });

  it('takes a chosen category and lets it change or clear', async () => {
    const booking = await activityBooking('ticket', { categoryId: cat('Gas') });
    expect(booking.categoryId).toBe(cat('Gas'));
    expect((await t.patch(`/bookings/${booking.id}`, { categoryId: cat('Food') })).body.categoryId).toBe(cat('Food'));
    expect((await t.patch(`/bookings/${booking.id}`, { notes: 'x' })).body.categoryId).toBe(cat('Food'));
    expect((await t.patch(`/bookings/${booking.id}`, { categoryId: null })).body.categoryId).toBeNull();
  });

  it('shows a cleared activity category as Uncategorized in the ledger', async () => {
    const res = await t.activity({}, { dueAtBookingCash: 40 }, { firstTransaction: { transactionDate: '2027-01-01' } });
    const booking = await t.stayBooking(res.body.id);
    await t.patch(`/bookings/${booking.id}`, { categoryId: null });
    expect((await t.get('/transactions')).body[0]).toMatchObject({ categoryId: null, categoryName: 'Uncategorized' });
  });

  it('rejects Cash withdrawal and unknown categories on activities', async () => {
    const a = await t.activity({}, { categoryId: cat('Cash withdrawal') });
    expect(a).toMatchObject({ status: 400, body: { error: 'Unknown category' } });
    const b = await t.activity({}, { categoryId: 'nope' });
    expect(b).toMatchObject({ status: 400, body: { error: 'Unknown category' } });
  });

  it('rejects a category on flights, stays and car rentals', async () => {
    const flight = await t.post('/bookings', { elementIds: [await t.flight()], travelerIds: [await t.traveler()], categoryId: cat('Food') });
    expect(flight).toMatchObject({ status: 400, body: { error: 'Category is set automatically for this booking' } });
    const stay = await t.stay({ categoryId: cat('Food') });
    expect(stay).toMatchObject({ status: 400, body: { error: 'Category is set automatically for this booking' } });
    const car = await t.car({ categoryId: cat('Food') });
    expect(car.status).toBe(400);
    const ok = await t.post('/bookings', { elementIds: [await t.flight('G')], travelerIds: [await t.traveler('Mom')] });
    expect(ok.body.categoryId).toBeNull();
  });

  it('keeps the category on a rebook', async () => {
    const booking = await activityBooking('ticket', { categoryId: cat('Gas') });
    const res = await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-06' }, booking: {} });
    expect(res.status).toBe(201);
    expect(res.body.categoryId).toBe(cat('Gas'));
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run server/__tests__/bookingCategory.routes.test.ts`
Expected: FAIL — `categoryId` is null for every activity.

- [ ] **Step 3: Implement in `server/repositories/bookingRepository.ts`**

1. Imports:

```ts
import { ExpenseCategoryError, ExpenseCategoryRepository } from './expenseCategoryRepository';
```

2. `CreateBookingInput` and `UpdateBookingInput` gain `categoryId?: string | null;`.

3. `BOOKING_INPUT_KEYS` gains `'categoryId'`.

4. Add to the class (next to `resolveLoyalty`):

```ts
  private categories = new ExpenseCategoryRepository();

  // Activity bookings carry a category (spec §2.1); other kinds are categorised by kind and reject `categoryId`.
  // On create (`create` set), an omitted category comes from the replaced booking, else the activity kind's default.
  private async resolveCategory(
    tripId: string, elementIds: string[], categoryId: unknown, current: string | null,
    create: { replaces: string | null } | null,
  ): Promise<string | null | undefined> {
    const db = await this.db;
    const rows = elementIds.length === 0 ? [] : await db.all(
      `SELECT e.element_type AS type, a.kind AS kind
       FROM trip_elements e LEFT JOIN activity_element_details a ON a.element_id = e.id
       WHERE e.id IN (${elementIds.map(() => '?').join(', ')})`,
      elementIds,
    );
    const isActivity = rows.length > 0 && rows.every((r: any) => r.type === 'activity');
    if (!isActivity) {
      if (categoryId !== undefined) throw new ExpenseCategoryError('Category is set automatically for this booking', 400);
      return undefined;
    }
    const { familyId } = await db.get(`SELECT family_id AS familyId FROM trips WHERE id = ?`, [tripId]);
    if (categoryId === undefined) {
      if (!create) return undefined;
      if (create.replaces) {
        return (await db.get(`SELECT category_id AS id FROM bookings WHERE id = ?`, [create.replaces]))?.id ?? null;
      }
      return this.categories.defaultForActivity(familyId, rows[0].kind ?? '');
    }
    if (categoryId === null) return null;
    if (typeof categoryId !== 'string') throw new ExpenseCategoryError('Unknown category', 400);
    return this.categories.usableId(familyId, categoryId, current);
  }
```

5. In `createBooking`, after the `loyaltyProgramId` line added in Task 12:

```ts
      const categoryId = (await this.resolveCategory(
        tripId, input.elementIds, input.categoryId, null, { replaces: input.replacesBookingId ?? null },
      )) ?? null;
```

Append `'category_id'` to `cols` (after `'loyalty_program_id'`) and `categoryId` to `vals` (after `loyaltyProgramId`).

6. In `updateBooking`, next to the loyalty lines added in Task 12:

```ts
      const categoryId = await this.resolveCategory(
        current.tripId, elementIds ?? current.elementIds, updates.categoryId, current.categoryId, null,
      );
      if (categoryId !== undefined) dbUpdates.category_id = categoryId;
```

`ExpenseCategoryError` already maps to its status through `knownErrorStatus` (Task 6) in `sendBookingError` (Task 7), and the activity element routes and rebook route use that mapping.

- [ ] **Step 4: Run the server tests and type-check**

Run: `npx vitest --run server && npx tsc -p tsconfig.build.json --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server
git commit -m "feat(expenses): activity bookings carry an expense category" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 16: Settings — Expense categories page

**Files:**
- Create: `client/src/api/expenseCategoryApi.ts`, `client/src/components/SettingsExpenseCategories.tsx`
- Modify: `client/src/types/trip.ts`, `client/src/components/SplitRailLayout.tsx`, `client/src/AppRoutes.tsx`, `vitest.config.ts`
- Test: `client/src/__tests__/SettingsExpenseCategories.test.tsx`, `client/src/__tests__/SplitRailLayout.settings.test.tsx`

- [ ] **Step 1: Add the client types**

Append to `client/src/types/trip.ts`:

```ts
export type SystemCategoryKey = 'flight' | 'lodging' | 'transit' | 'cash_withdrawal';

export interface ExpenseCategory {
  id: string;
  name: string;
  position: number;
  /** Built-in (locked) categories have a key. */
  systemKey: SystemCategoryKey | null;
  archived: boolean;
  /** Transactions plus bookings using the category. */
  transactionCount: number;
  createdAt: string;
  updatedAt: string;
}
```

- [ ] **Step 2: Write `client/src/api/expenseCategoryApi.ts`**

```ts
// client/src/api/expenseCategoryApi.ts
import { ExpenseCategory } from '../types/trip';
import { getAuthToken } from '../api';

const API_BASE = '/api/expense-categories';

function headers(json = false): Record<string, string> {
  const token = getAuthToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function handle<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body?.error || `API Error: ${response.status}`);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const expenseCategoryApi = {
  list: async (includeArchived = false): Promise<ExpenseCategory[]> =>
    handle(await fetch(`${API_BASE}${includeArchived ? '?includeArchived=1' : ''}`, { headers: headers() })),

  create: async (name: string): Promise<ExpenseCategory> =>
    handle(await fetch(API_BASE, { method: 'POST', headers: headers(true), body: JSON.stringify({ name }) })),

  update: async (id: string, updates: { name?: string; archived?: boolean; position?: number }): Promise<ExpenseCategory> =>
    handle(await fetch(`${API_BASE}/${id}`, { method: 'PATCH', headers: headers(true), body: JSON.stringify(updates) })),

  remove: async (id: string): Promise<void> =>
    handle(await fetch(`${API_BASE}/${id}`, { method: 'DELETE', headers: headers() })),
};
```

- [ ] **Step 3: Write the failing tests**

```tsx
// client/src/__tests__/SettingsExpenseCategories.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ExpenseCategory, SystemCategoryKey } from '../types/trip';

vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { expenseCategoryApi } from '../api/expenseCategoryApi';
import SettingsExpenseCategories from '../components/SettingsExpenseCategories';

const api = vi.mocked(expenseCategoryApi);
const category = (id: string, name: string, position: number, extra: Partial<ExpenseCategory> = {}): ExpenseCategory =>
  ({ id, name, position, systemKey: null as SystemCategoryKey | null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '', ...extra });

describe('SettingsExpenseCategories', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    api.list.mockResolvedValue([
      category('c-flight', 'Flight', 0, { systemKey: 'flight', transactionCount: 2 }),
      category('c-food', 'Food', 1, { transactionCount: 5 }),
      category('c-tips', 'Tips', 2),
      category('c-old', 'Souvenirs', 3, { archived: true, transactionCount: 1 }),
    ]);
    api.update.mockResolvedValue(category('x', 'x', 0));
  });

  it('lists categories in order with usage, built-ins locked', async () => {
    renderWithMantine(<SettingsExpenseCategories />);
    expect(await screen.findByText('Flight')).toBeTruthy();
    expect(api.list).toHaveBeenCalledWith(true);
    expect(screen.getByText('5 transactions')).toBeTruthy();
    expect(screen.getByText('Built-in')).toBeTruthy();
    expect(screen.getByText('Archived')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rename Flight' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archive Flight' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Move Flight down' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Move Flight up' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('reorders by position', async () => {
    renderWithMantine(<SettingsExpenseCategories />);
    await screen.findByText('Food');
    await userEvent.click(screen.getByRole('button', { name: 'Move Food up' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('c-food', { position: 0 }));
    await userEvent.click(screen.getByRole('button', { name: 'Move Tips down' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('c-tips', { position: 3 }));
  });

  it('adds, renames, archives and deletes custom categories', async () => {
    api.create.mockResolvedValue(category('c-new', 'Laundry', 4));
    api.remove.mockResolvedValue(undefined);
    renderWithMantine(<SettingsExpenseCategories />);
    await screen.findByText('Food');

    await userEvent.type(screen.getByLabelText('New category'), 'Laundry');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith('Laundry'));

    await userEvent.click(screen.getByRole('button', { name: 'Rename Food' }));
    const field = screen.getByLabelText('Name for Food');
    await userEvent.clear(field);
    await userEvent.type(field, 'Meals');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('c-food', { name: 'Meals' }));

    await userEvent.click(screen.getByRole('button', { name: 'Archive Tips' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('c-tips', { archived: true }));

    expect(screen.queryByRole('button', { name: 'Delete Food' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Delete Tips' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('c-tips'));
  });

  it('shows server errors', async () => {
    api.create.mockRejectedValue(new Error('A category with that name already exists'));
    renderWithMantine(<SettingsExpenseCategories />);
    await screen.findByText('Food');
    await userEvent.type(screen.getByLabelText('New category'), 'food');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('A category with that name already exists')).toBeTruthy();
  });
});
```

In `client/src/__tests__/SplitRailLayout.settings.test.tsx` add `expect(hrefs()).toContain('/settings/expense-categories');` to the family-member test and `'/settings/expense-categories'` to the admin list.

Add `'client/src/__tests__/SettingsExpenseCategories.test.tsx', // Expense categories settings page` to `vitest.config.ts`.

- [ ] **Step 4: Run them to see them fail**

Run: `npx vitest --run client/src/__tests__/SettingsExpenseCategories.test.tsx client/src/__tests__/SplitRailLayout.settings.test.tsx`
Expected: FAIL.

- [ ] **Step 5: Write `client/src/components/SettingsExpenseCategories.tsx`**

```tsx
// client/src/components/SettingsExpenseCategories.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Card, Group, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconArchive, IconArchiveOff, IconArrowDown, IconArrowUp, IconLock, IconPencil, IconTrash } from '@tabler/icons-react';
import { ExpenseCategory } from '../types/trip';
import { expenseCategoryApi } from '../api/expenseCategoryApi';

const countLabel = (n: number) => `${n} transaction${n === 1 ? '' : 's'}`;

export default function SettingsExpenseCategories(): React.ReactElement {
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [name, setName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setCategories(await expenseCategoryApi.list(true));
  }, []);

  useEffect(() => {
    load().catch(err => setError(err instanceof Error ? err.message : 'Failed to load categories'));
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    try {
      setError(null);
      await action();
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      return false;
    }
  };

  const add = async () => {
    if (await run(() => expenseCategoryApi.create(name))) setName('');
  };

  const saveRename = async (id: string) => {
    if (await run(() => expenseCategoryApi.update(id, { name: renameValue }))) setRenamingId(null);
  };

  // `position` is the index in the full list, archived included.
  const move = (c: ExpenseCategory, index: number, delta: -1 | 1) =>
    run(() => expenseCategoryApi.update(c.id, { position: index + delta }));

  return (
    <Card>
      <Stack gap="sm">
        <div>
          <Text fw={600}>Expense categories</Text>
          <Text size="sm" c="dimmed">
            Categories group a trip's expenses. Flight, Lodging, Transit and Cash withdrawal are built in and can only be reordered.
          </Text>
        </div>
        {error && <Alert color="red">{error}</Alert>}

        <Group gap="xs" align="flex-end">
          <TextInput style={{ flex: 1 }} label="New category" placeholder="e.g. Laundry" value={name}
            onChange={e => setName(e.currentTarget.value)} />
          <Button onClick={add} disabled={!name.trim()}>Add</Button>
        </Group>

        <Table verticalSpacing="xs">
          <Table.Tbody>
            {categories.map((c, i) => (
              <Table.Tr key={c.id} style={c.archived ? { opacity: 0.6 } : undefined}>
                <Table.Td w={64}>
                  <Group gap={2} wrap="nowrap">
                    <ActionIcon variant="subtle" size="sm" aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => move(c, i, -1)}>
                      <IconArrowUp size={14} />
                    </ActionIcon>
                    <ActionIcon variant="subtle" size="sm" aria-label={`Move ${c.name} down`} disabled={i === categories.length - 1}
                      onClick={() => move(c, i, 1)}>
                      <IconArrowDown size={14} />
                    </ActionIcon>
                  </Group>
                </Table.Td>
                <Table.Td>
                  {renamingId === c.id ? (
                    <Group gap="xs" wrap="nowrap">
                      <TextInput size="xs" aria-label={`Name for ${c.name}`} value={renameValue} onChange={e => setRenameValue(e.currentTarget.value)} />
                      <Button size="compact-xs" onClick={() => saveRename(c.id)}>Save</Button>
                      <Button size="compact-xs" variant="default" onClick={() => setRenamingId(null)}>Cancel</Button>
                    </Group>
                  ) : (
                    <Group gap="xs">
                      <Text size="sm">{c.name}</Text>
                      {c.systemKey && <Badge size="xs" color="gray" leftSection={<IconLock size={10} />}>Built-in</Badge>}
                      {c.archived && <Badge size="xs" color="gray">Archived</Badge>}
                    </Group>
                  )}
                </Table.Td>
                <Table.Td><Text size="sm" c="dimmed">{countLabel(c.transactionCount)}</Text></Table.Td>
                <Table.Td ta="right">
                  {c.systemKey ? null : confirmingId === c.id ? (
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Text size="xs">Delete?</Text>
                      <Button size="compact-xs" color="red" onClick={async () => { await run(() => expenseCategoryApi.remove(c.id)); setConfirmingId(null); }}>Confirm</Button>
                      <Button size="compact-xs" variant="default" onClick={() => setConfirmingId(null)}>Cancel</Button>
                    </Group>
                  ) : (
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <ActionIcon variant="subtle" size="sm" aria-label={`Rename ${c.name}`}
                        onClick={() => { setRenamingId(c.id); setRenameValue(c.name); }}>
                        <IconPencil size={14} />
                      </ActionIcon>
                      {c.archived ? (
                        <ActionIcon variant="subtle" size="sm" aria-label={`Unarchive ${c.name}`}
                          onClick={() => run(() => expenseCategoryApi.update(c.id, { archived: false }))}>
                          <IconArchiveOff size={14} />
                        </ActionIcon>
                      ) : (
                        <ActionIcon variant="subtle" size="sm" aria-label={`Archive ${c.name}`}
                          onClick={() => run(() => expenseCategoryApi.update(c.id, { archived: true }))}>
                          <IconArchive size={14} />
                        </ActionIcon>
                      )}
                      {c.transactionCount === 0 && (
                        <ActionIcon variant="subtle" color="red" size="sm" aria-label={`Delete ${c.name}`} onClick={() => setConfirmingId(c.id)}>
                          <IconTrash size={14} />
                        </ActionIcon>
                      )}
                    </Group>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Stack>
    </Card>
  );
}
```

- [ ] **Step 6: Navigation and route**

`client/src/components/SplitRailLayout.tsx`: import `IconTags`; add to `settingsTabs` after loyalty programs:

```ts
  { id: 'expense-categories', label: 'Expense categories', icon: IconTags, path: '/settings/expense-categories' },
```

and in `getActiveSettingsTab` before `return 'profile';`:

```ts
    if (path.startsWith('/settings/expense-categories')) return 'expense-categories';
```

(`FAMILY_SETTINGS` from Task 14 already includes `'expense-categories'`.)

`client/src/AppRoutes.tsx`: import `SettingsExpenseCategories from './components/SettingsExpenseCategories'` and add:

```tsx
        <Route path="/settings/expense-categories" element={<SettingsExpenseCategories />} />
```

- [ ] **Step 7: Run the tests**

Run: `npx vitest --run client/src/__tests__/SettingsExpenseCategories.test.tsx client/src/__tests__/SplitRailLayout.settings.test.tsx && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add client/src vitest.config.ts
git commit -m "feat(expenses): expense categories settings page" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 17: Activity form category picker

The activity form shows a **Category** select in the price section. Until the user picks one, it shows the kind's default (Tickets / Activities / Entertainment / Food) and the payload omits `categoryId`, so the server applies the same default. An existing activity shows and resends its stored category.

**Files:**
- Create: `client/src/components/ExpenseCategorySelect.tsx`
- Modify: `client/src/utils/activityDraft.ts`, `client/src/components/ActivityForm.tsx`
- Test: `client/src/__tests__/activityDraft.test.ts`, `client/src/__tests__/ActivityForm.test.tsx`, `client/src/__tests__/ExpenseCategorySelect.test.tsx` (new; add to `vitest.config.ts`)

- [ ] **Step 1: Write the failing tests**

Append to `client/src/__tests__/activityDraft.test.ts` (import `shownCategoryId` and `ExpenseCategory` as needed):

```ts
  describe('category', () => {
    const cats = [
      { id: 'tickets', name: 'Tickets', systemKey: null, archived: false },
      { id: 'fun', name: 'Activities / Entertainment', systemKey: null, archived: false },
      { id: 'food', name: 'Food', systemKey: null, archived: true },
      { id: 'gas', name: 'Gas', systemKey: null, archived: false },
    ] as ExpenseCategory[];

    it('shows the kind default until edited, and only sends an edited category', () => {
      const draft = emptyActivityDraft('ticket');
      expect(shownCategoryId(draft, cats)).toBe('tickets');
      expect(shownCategoryId({ ...draft, kind: 'tour' }, cats)).toBe('fun');
      expect(shownCategoryId({ ...draft, kind: 'reservation' }, cats)).toBeNull();
      expect(activityPayload(draft, false).booking).not.toHaveProperty('categoryId');

      const edited = { ...draft, categoryId: 'gas', categoryEdited: true };
      expect(shownCategoryId(edited, cats)).toBe('gas');
      expect(activityPayload(edited, false).booking.categoryId).toBe('gas');
      expect(activityPayload({ ...draft, categoryId: null, categoryEdited: true }, false).booking.categoryId).toBeNull();
    });

    it('keeps an existing booking category', () => {
      // `element` and `booking` are the file's existing round-trip fixtures.
      expect(draftFromActivity(element, { ...booking, categoryId: 'gas' })).toMatchObject({ categoryId: 'gas', categoryEdited: true });
      expect(draftFromActivity(element, null)).toMatchObject({ categoryId: null, categoryEdited: false });
    });
  });
```

```tsx
// client/src/__tests__/ExpenseCategorySelect.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';

vi.mock('../api/expenseCategoryApi', () => ({ expenseCategoryApi: { list: vi.fn() } }));

import { expenseCategoryApi } from '../api/expenseCategoryApi';
import { ExpenseCategorySelect } from '../components/ExpenseCategorySelect';

const c = (id: string, name: string, extra = {}) =>
  ({ id, name, position: 0, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '', ...extra });

describe('ExpenseCategorySelect', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.mocked(expenseCategoryApi.list).mockResolvedValue([
      c('food', 'Food'), c('cash', 'Cash withdrawal', { systemKey: 'cash_withdrawal' }), c('old', 'Old', { archived: true }),
    ] as any);
  });

  it('offers active categories except Cash withdrawal and reports the list', async () => {
    const onLoaded = vi.fn();
    const onChange = vi.fn();
    renderWithMantine(<ExpenseCategorySelect value={null} onChange={onChange} onLoaded={onLoaded} />);
    await waitFor(() => expect(onLoaded).toHaveBeenCalled());
    await userEvent.click(screen.getByLabelText('Category'));
    expect(await screen.findByRole('option', { name: 'Food' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Cash withdrawal' })).toBeNull();
    expect(screen.queryByRole('option', { name: /Old/ })).toBeNull();
    await userEvent.click(screen.getByRole('option', { name: 'Food' }));
    expect(onChange).toHaveBeenCalledWith('food');
  });

  it('still shows an archived current value', async () => {
    renderWithMantine(<ExpenseCategorySelect value="old" onChange={() => {}} />);
    await waitFor(() => expect((screen.getByLabelText('Category') as HTMLInputElement).value).toBe('Old (archived)'));
  });
});
```

In `client/src/__tests__/ActivityForm.test.tsx` add mocks at the top (after the imports of vitest; `vi` must be imported):

```tsx
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'tickets', name: 'Tickets', position: 0, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'fun', name: 'Activities / Entertainment', position: 1, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'gas', name: 'Gas', position: 2, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/loyaltyProgramApi', () => ({ loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]) } }));
```

and a test:

```tsx
  it('defaults the category by kind until one is picked', async () => {
    renderWithMantine(<Harness />);
    await waitFor(() => expect(input('Category').value).toBe('Tickets'));
    await userEvent.click(screen.getByRole('radio', { name: 'Tour' }));
    expect(input('Category').value).toBe('Activities / Entertainment');
    await userEvent.click(input('Category'));
    await userEvent.click(await screen.findByRole('option', { name: 'Gas' }));
    expect(latest).toMatchObject({ categoryId: 'gas', categoryEdited: true });
    await userEvent.click(screen.getByRole('radio', { name: 'Ticket' }));
    expect(input('Category').value).toBe('Gas');
  });
```

(add `waitFor` to the `@testing-library/react` import). Add the same two `vi.mock` lines to `AddActivityDialog.test.tsx` and `ActivityDetailsTab.test.tsx` if they render `ActivityForm` without them.

Add `'client/src/__tests__/ExpenseCategorySelect.test.tsx', // Category picker` to `vitest.config.ts`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest --run client/src/__tests__/activityDraft.test.ts client/src/__tests__/ExpenseCategorySelect.test.tsx client/src/__tests__/ActivityForm.test.tsx`
Expected: FAIL.

- [ ] **Step 3a: Extend `client/src/components/ResponsiveSelect.tsx`**

Add four optional props and pass them through (existing callers are unaffected):

```tsx
  required?: boolean;
  error?: string | null;
  /** Desktop only: clicking the selected option clears it (Mantine default true). */
  allowDeselect?: boolean;
  /** Desktop only, e.g. `{ zIndex: 400 }` inside a high modal. */
  comboboxProps?: ComboboxProps;
```

(`import { ComboboxProps, NativeSelect, Select } from '@mantine/core';`.) Mobile branch: `<NativeSelect … required={required} error={error ?? undefined} />`. Desktop branch: `<Select … required={required} error={error ?? undefined} allowDeselect={allowDeselect} comboboxProps={comboboxProps} />`. Append to `client/src/__tests__/ResponsiveSelect.test.tsx`:

```tsx
  it('shows an error on both pickers', () => {
    renderWithMantine(<ResponsiveSelect label="Category" data={data} value={null} onChange={vi.fn()} error="Choose a category" />);
    expect(screen.getByText('Choose a category')).toBeTruthy();
    cleanup();
    setMobileViewport(true);
    renderWithMantine(<ResponsiveSelect label="Category" data={data} value={null} onChange={vi.fn()} error="Choose a category" required />);
    expect(screen.getByText('Choose a category')).toBeTruthy();
    expect((screen.getByLabelText(/Category/) as HTMLSelectElement).required).toBe(true);
  });
```

- [ ] **Step 3: Write `client/src/components/ExpenseCategorySelect.tsx`**

```tsx
// client/src/components/ExpenseCategorySelect.tsx
import { useEffect, useState } from 'react';
import { ExpenseCategory } from '../types/trip';
import { expenseCategoryApi } from '../api/expenseCategoryApi';
import { ResponsiveSelect } from './ResponsiveSelect';

interface ExpenseCategorySelectProps {
  value: string | null;
  onChange: (id: string | null) => void;
  /** Called once with every family category (archived included). */
  onLoaded?: (categories: ExpenseCategory[]) => void;
  label?: string;
  /** Allows clearing to "Uncategorized" (activity bookings). */
  clearable?: boolean;
  required?: boolean;
  error?: string | null;
}

// Active family categories except Cash withdrawal; an archived current value stays visible.
export function ExpenseCategorySelect({
  value, onChange, onLoaded, label = 'Category', clearable = false, required = false, error,
}: ExpenseCategorySelectProps) {
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);

  useEffect(() => {
    let alive = true;
    expenseCategoryApi.list(true)
      .then(list => { if (alive) { setCategories(list); onLoaded?.(list); } })
      .catch(() => { if (alive) setCategories([]); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = categories
    .filter(c => c.systemKey !== 'cash_withdrawal' && (!c.archived || c.id === value))
    .map(c => ({ value: c.id, label: c.archived ? `${c.name} (archived)` : c.name }));

  return (
    <ResponsiveSelect
      label={label} data={data} value={value} onChange={onChange} error={error}
      clearable={clearable} required={required} allowDeselect={false}
      placeholder={clearable ? 'Uncategorized' : 'Choose a category'}
    />
  );
}
```

- [ ] **Step 4: `client/src/utils/activityDraft.ts`**

```ts
import { ExpenseCategory } from '../types/trip';
```

(merge into the existing `../types/trip` import.)

- `ActivityDraft` gains:

```ts
  categoryId: string | null;
  /** False while the category follows the kind's default (and isn't sent). */
  categoryEdited: boolean;
```

- `emptyActivityDraft` adds `categoryId: null, categoryEdited: false`.
- `draftFromActivity` adds `categoryId: b?.categoryId ?? null, categoryEdited: Boolean(b)`.
- `activityPayload`'s `booking` adds `...(draft.categoryEdited ? { categoryId: draft.categoryId } : {}),`.
- New export:

```ts
// Matches the server's defaults (ACTIVITY_DEFAULT_CATEGORY): by name among active custom categories.
const DEFAULT_CATEGORY_NAME: Record<ActivityKind, string> = {
  ticket: 'Tickets', tour: 'Activities / Entertainment', reservation: 'Food',
};

export function shownCategoryId(draft: ActivityDraft, categories: Pick<ExpenseCategory, 'id' | 'name' | 'systemKey' | 'archived'>[]): string | null {
  if (draft.categoryEdited) return draft.categoryId;
  const name = DEFAULT_CATEGORY_NAME[draft.kind].toLowerCase();
  return categories.find(c => !c.archived && !c.systemKey && c.name.toLowerCase() === name)?.id ?? null;
}
```

If a draft test compares a whole draft with `toEqual`, add `categoryId` / `categoryEdited` to the expectation.

- [ ] **Step 5: `client/src/components/ActivityForm.tsx`**

```tsx
import { ExpenseCategory } from '../types/trip';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { shownCategoryId } from '../utils/activityDraft';
```

(merge into the existing imports.) Inside the component:

```tsx
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
```

Directly under `<Heading>Price</Heading>`:

```tsx
      <ExpenseCategorySelect
        clearable value={shownCategoryId(draft, categories)} onLoaded={setCategories}
        onChange={id => set({ categoryId: id, categoryEdited: true })}
      />
```

- [ ] **Step 6: Run the tests and type-check**

Run: `npx vitest --run client && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add client/src vitest.config.ts
git commit -m "feat(expenses): category picker on the activity form" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Phase 4 — Expenses tab

### Task 18: Client transaction types, API, math and formatting

**Files:**
- Create: `client/src/test-utils/transactions.ts`, `client/src/utils/transactionMath.ts`, `client/src/utils/expenseFormat.ts`
- Modify: `client/src/types/trip.ts`, `client/src/api/tripApi.ts`, `vitest.config.ts`
- Test: `client/src/__tests__/transactionMath.test.ts`, `client/src/__tests__/expenseFormat.test.ts` (new), `client/src/__tests__/tripApi.test.ts`; fixture updates in `BookingCard.test.tsx`, `BookingTransactionList.test.tsx`, `TransactionFormModal.test.tsx`

- [ ] **Step 1: Types**

In `client/src/types/trip.ts` replace `TransactionKind`, `BookingTransaction` and `AddBookingTransactionPayload` with:

```ts
export type TransactionKind = 'payment' | 'refund' | 'expense' | 'withdrawal';
export type WithdrawalMode = 'track' | 'spend';

// One row of the trip ledger (server `TripTransaction`). Refund amounts are positive; `cost` has the sign applied.
export interface TripTransaction {
  id: string;
  tripId: string;
  bookingId: string | null;
  /** First element of the booking, for "Open booking". */
  elementId: string | null;
  kind: TransactionKind;
  item: string | null;
  /** Item, or the booking's label. */
  label: string;
  categoryId: string | null;
  /** Category name, or 'Uncategorized'. */
  categoryName: string;
  categorySource: 'booking' | 'custom';
  amountCash: number;
  amountPoints: number;
  loyaltyProgramId: string | null;
  loyaltyProgramName: string | null;
  transactionDate: string;
  notes: string | null;
  paymentMethodId: string | null;
  paymentMethodNickname: string | null;
  paymentMethodIsCash: boolean;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
  withdrawalMode: WithdrawalMode | null;
  /** USD cost: amount + fees (fees only for a tracked withdrawal). */
  cost: number;
  createdAt: string;
  updatedAt: string;
}

export type BookingTransaction = TripTransaction;

export interface TransactionPayload {
  /** Create only. */
  kind?: TransactionKind;
  item?: string;
  categoryId?: string | null;
  amountCash?: number;
  amountPoints?: number;
  transactionDate?: string;
  notes?: string | null;
  paymentMethodId?: string | null;
  paymentMethodName?: string;
  loyaltyProgramId?: string | null;
  loyaltyProgramName?: string;
  foreignCurrency?: string | null;
  foreignAmount?: number | null;
  exchangeRate?: number | null;
  fxFeeCash?: number;
  otherFeesCash?: number;
  otherFeesLabel?: string | null;
  withdrawalMode?: WithdrawalMode | null;
}

export type AddBookingTransactionPayload = TransactionPayload;
```

- [ ] **Step 2: Fixture factory**

```ts
// client/src/test-utils/transactions.ts
import { TripTransaction } from '../types/trip';

// A USD $10 "Lunch" expense; override what a test cares about.
export function makeTransaction(overrides: Partial<TripTransaction> = {}): TripTransaction {
  return {
    id: 't1', tripId: 'trip-1', bookingId: null, elementId: null, kind: 'expense', item: 'Lunch', label: 'Lunch',
    categoryId: 'food', categoryName: 'Food', categorySource: 'custom',
    amountCash: 10, amountPoints: 0, loyaltyProgramId: null, loyaltyProgramName: null,
    transactionDate: '2026-09-29', notes: null,
    paymentMethodId: null, paymentMethodNickname: null, paymentMethodIsCash: false,
    foreignCurrency: null, foreignAmount: null, exchangeRate: null,
    fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null, withdrawalMode: null,
    cost: 10, createdAt: '', updatedAt: '',
    ...overrides,
  };
}

// A booking payment row ("Coast Hotel", Lodging).
export function makeBookingTransaction(overrides: Partial<TripTransaction> = {}): TripTransaction {
  return makeTransaction({
    bookingId: 'b1', elementId: 'el-1', kind: 'payment', item: null, label: 'Coast Hotel',
    categoryId: 'lodging', categoryName: 'Lodging', categorySource: 'booking', ...overrides,
  });
}
```

Update the fixtures that now fail to type-check:
- `BookingCard.test.tsx` (the two `listBookingTransactions` rows): `makeBookingTransaction({ id: 't1', amountCash: 400, cost: 400, transactionDate: '2026-01-01' })` and `makeBookingTransaction({ id: 't2', amountCash: 12, cost: 12, transactionDate: '2026-01-02' })`.
- `BookingTransactionList.test.tsx`: each literal row → `makeBookingTransaction({ ...same fields })` (drop `createdAt: ''`; keep `id`, `kind`, amounts, date, notes, payment method fields).
- `TransactionFormModal.test.tsx`: `const txn = makeBookingTransaction({ id: 't1', amountCash: 5, amountPoints: 2000, transactionDate: '2026-11-27', notes: 'Fee breakdown', paymentMethodId: 'pm1', paymentMethodNickname: 'Southwest CC 1234' });`

- [ ] **Step 3: Write the failing tests**

```ts
// client/src/__tests__/transactionMath.test.ts
import { describe, it, expect } from 'vitest';
import { computedField, editTriad, startTriad, transactionCost } from '../utils/transactionMath';

describe('editTriad', () => {
  it('computes USD from foreign amount and rate', () => {
    let t = startTriad('');
    t = editTriad(t, 'foreign', '12.50');
    expect(t.usd).toBe('');
    t = editTriad(t, 'rate', '1.0824');
    expect(t).toMatchObject({ usd: '13.53', sources: ['foreign', 'rate'] });
    expect(computedField(t)).toBe('usd');
  });

  it('computes the rate from foreign and USD', () => {
    let t = editTriad(startTriad(''), 'foreign', '100');
    t = editTriad(t, 'usd', '108.24');
    expect(t.rate).toBe('1.0824');
    expect(computedField(t)).toBe('rate');
  });

  it('starts from a typed USD amount: foreign gives the rate, rate gives foreign', () => {
    const start = startTriad('13.53');
    expect(start.sources).toEqual(['usd']);
    expect(editTriad(start, 'foreign', '12.50').rate).toBe('1.0824');
    expect(editTriad(start, 'rate', '1.0824').foreign).toBe('12.50');
  });

  it('treats a saved triple as foreign + rate, so a new USD recomputes the rate', () => {
    const saved = startTriad('13.53', '12.5', '1.0824');
    expect(saved.sources).toEqual(['rate', 'foreign']);
    expect(editTriad(saved, 'usd', '13.75').rate).toBe('1.1');
    expect(editTriad(saved, 'rate', '1.1').usd).toBe('13.75');
  });

  it('makes an edited computed field a source', () => {
    let t = editTriad(editTriad(startTriad(''), 'foreign', '12.50'), 'rate', '1.0824');
    t = editTriad(t, 'usd', '14.00');
    expect(t.sources).toEqual(['rate', 'usd']);
    expect(t.foreign).toBe('12.93');
  });

  it('leaves the third field alone while a source is blank or invalid', () => {
    const t = editTriad(editTriad(startTriad('5.00'), 'foreign', 'abc'), 'rate', '');
    expect(t).toMatchObject({ usd: '5.00', foreign: 'abc', rate: '' });
  });

  it('rounds USD and foreign to cents and the rate to 6 places', () => {
    expect(editTriad(editTriad(startTriad(''), 'foreign', '33.333'), 'rate', '1.5').usd).toBe('50.00');
    expect(editTriad(editTriad(startTriad(''), 'foreign', '3'), 'usd', '10').rate).toBe('3.333333');
  });
});

describe('transactionCost', () => {
  const base = { kind: 'expense' as const, amountCash: 13.53, fxFeeCash: 0.41, otherFeesCash: 0, withdrawalMode: null };
  it('adds fees', () => expect(transactionCost(base)).toBe(13.94));
  it('counts only fees for a tracked withdrawal', () => {
    expect(transactionCost({ ...base, kind: 'withdrawal', amountCash: 216.2, fxFeeCash: 0, otherFeesCash: 5, withdrawalMode: 'track' })).toBe(5);
    expect(transactionCost({ ...base, kind: 'withdrawal', amountCash: 216.2, fxFeeCash: 0, otherFeesCash: 5, withdrawalMode: 'spend' })).toBe(221.2);
  });
  it('subtracts a refund but still adds its fees', () => {
    expect(transactionCost({ ...base, kind: 'refund', amountCash: 50, fxFeeCash: 1, otherFeesCash: 0 })).toBe(-49);
  });
});
```

```ts
// client/src/__tests__/expenseFormat.test.ts
import { describe, it, expect } from 'vitest';
import { dayHeading, foreignLine, formatCurrency, pointsLabel, shortDate } from '../utils/expenseFormat';
import { makeTransaction } from '../test-utils/transactions';

describe('expenseFormat', () => {
  it('formats currencies, points and dates', () => {
    expect(formatCurrency(12.5, 'EUR')).toBe('€12.50');
    expect(formatCurrency(3, 'X1')).toBe('X1 3.00');
    expect(pointsLabel(25000, 'World of Hyatt')).toBe('25,000 World of Hyatt');
    expect(pointsLabel(500, null)).toBe('500 pts');
    expect(shortDate('2026-09-29')).toBe('9/29');
    expect(dayHeading('2026-09-29')).toBe('Tue, Sep 29');
  });

  it('describes foreign amounts and fees', () => {
    const lunch = makeTransaction({ amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41 });
    expect(foreignLine(lunch)).toBe('€12.50 @ 1.0824 = $13.53 + $0.41 FX fee');
    const atm = makeTransaction({ amountCash: 216.2, foreignCurrency: 'EUR', foreignAmount: 200, exchangeRate: 1.081, otherFeesCash: 5, otherFeesLabel: 'ATM fee' });
    expect(foreignLine(atm)).toBe('€200.00 @ 1.081 = $216.20 + $5.00 ATM fee');
    expect(foreignLine(makeTransaction({ amountCash: 20, otherFeesCash: 2 }))).toBe('$20.00 + $2.00 other fees');
    expect(foreignLine(makeTransaction())).toBeNull();
  });
});
```

Append to `client/src/__tests__/tripApi.test.ts`:

```ts
describe('tripApi trip transactions', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists, creates and updates trip transactions', async () => {
    stubFetch(200, [{ id: 't1' }]);
    expect(await tripApi.listTripTransactions('trip-1')).toEqual([{ id: 't1' }]);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/trips/trip-1/transactions');

    stubFetch(201, { id: 't2' });
    await tripApi.createTripTransaction('trip-1', { kind: 'expense', item: 'Lunch', categoryId: 'food', amountCash: 10 });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('/api/trips/trip-1/transactions');
    expect(init).toMatchObject({ method: 'POST' });
    expect(JSON.parse((init as RequestInit).body as string)).toMatchObject({ item: 'Lunch' });

    stubFetch(200, { id: 't2' });
    await tripApi.updateTripTransaction('trip-1', 't2', { notes: 'x' });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/trips/trip-1/transactions/t2');
  });

  it('surfaces the server message when a delete fails', async () => {
    stubFetch(404, { error: 'Transaction not found' });
    await expect(tripApi.deleteTripTransaction('trip-1', 't9')).rejects.toThrow('Transaction not found');
    stubFetch(204, undefined);
    await expect(tripApi.deleteTripTransaction('trip-1', 't1')).resolves.toBeUndefined();
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/transactionMath.test.ts', // Foreign amount / rate / USD calculation
      'client/src/__tests__/expenseFormat.test.ts', // Ledger formatting
```

- [ ] **Step 4: Run them to see them fail**

Run: `npx vitest --run client/src/__tests__/transactionMath.test.ts client/src/__tests__/expenseFormat.test.ts client/src/__tests__/tripApi.test.ts`
Expected: FAIL — modules and API functions missing.

- [ ] **Step 5: Write `client/src/utils/transactionMath.ts`**

```ts
// client/src/utils/transactionMath.ts
import { TransactionKind, WithdrawalMode } from '../types/trip';

export type TriadField = 'foreign' | 'rate' | 'usd';

/** Foreign amount, rate (USD per unit) and USD amount as typed. `sources` = the two most recently edited, oldest first. */
export interface Triad {
  foreign: string;
  rate: string;
  usd: string;
  sources: TriadField[];
}

const FIELDS: TriadField[] = ['foreign', 'rate', 'usd'];

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

const positive = (s: string): number | null => {
  const n = Number(s);
  return s.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

// A saved foreign triple counts as foreign + rate (so a new USD amount recomputes the rate);
// otherwise a typed USD amount is the only source.
export function startTriad(usd: string, foreign = '', rate = ''): Triad {
  if (foreign.trim() && rate.trim()) return { foreign, rate, usd, sources: ['rate', 'foreign'] };
  return { foreign, rate, usd, sources: usd.trim() ? ['usd'] : [] };
}

/** The field derived from the two sources, once there are two. */
export function computedField(t: Triad): TriadField | null {
  if (t.sources.length < 2) return null;
  return FIELDS.find(f => !t.sources.includes(f)) ?? null;
}

export function editTriad(t: Triad, field: TriadField, value: string): Triad {
  const sources = [...t.sources.filter(f => f !== field), field].slice(-2);
  const next: Triad = { ...t, [field]: value, sources };
  const target = computedField(next);
  if (!target || sources.some(f => positive(next[f]) === null)) return next;
  const foreign = positive(next.foreign);
  const rate = positive(next.rate);
  const usd = positive(next.usd);
  if (target === 'usd') next.usd = round2(foreign! * rate!).toFixed(2);
  if (target === 'rate') next.rate = String(round6(usd! / foreign!));
  if (target === 'foreign') next.foreign = round2(usd! / rate!).toFixed(2);
  return next;
}

interface CostInput {
  kind: TransactionKind;
  /** As shown: refunds positive. */
  amountCash: number;
  fxFeeCash: number;
  otherFeesCash: number;
  withdrawalMode: WithdrawalMode | null;
}

// Spec §1.5: amount + fees; a tracked withdrawal costs only its fees; a refund subtracts.
export function transactionCost(t: CostInput): number {
  const base = t.kind === 'withdrawal' && t.withdrawalMode === 'track' ? 0 : t.amountCash;
  const sign = t.kind === 'refund' ? -1 : 1;
  return round2(sign * base + t.fxFeeCash + t.otherFeesCash);
}
```

- [ ] **Step 6: Write `client/src/utils/expenseFormat.ts`**

```ts
// client/src/utils/expenseFormat.ts
import { TripTransaction } from '../types/trip';
import { formatMoney } from './money';

export function formatCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function pointsLabel(points: number, programName: string | null): string {
  return `${points.toLocaleString('en-US')} ${programName ?? 'pts'}`;
}

const parts = (ymd: string) => ymd.split('-').map(Number);

/** "9/29" */
export function shortDate(ymd: string): string {
  const [, m, d] = parts(ymd);
  return m && d ? `${m}/${d}` : ymd;
}

/** "Tue, Sep 29" */
export function dayHeading(ymd: string): string {
  const [y, m, d] = parts(ymd);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

type ForeignParts = Pick<TripTransaction,
  'foreignCurrency' | 'foreignAmount' | 'exchangeRate' | 'amountCash' | 'fxFeeCash' | 'otherFeesCash' | 'otherFeesLabel'>;

// "€12.50 @ 1.0824 = $13.53 + $0.41 FX fee + $5.00 ATM fee"; parts that are zero are left out; null when nothing to add.
export function foreignLine(t: ForeignParts): string | null {
  const out: string[] = [];
  if (t.foreignCurrency && t.foreignAmount != null && t.exchangeRate != null) {
    out.push(`${formatCurrency(t.foreignAmount, t.foreignCurrency)} @ ${t.exchangeRate} = ${formatMoney(Math.abs(t.amountCash))}`);
  }
  const fees: string[] = [];
  if (t.fxFeeCash) fees.push(`${formatMoney(t.fxFeeCash)} FX fee`);
  if (t.otherFeesCash) fees.push(`${formatMoney(t.otherFeesCash)} ${t.otherFeesLabel || 'other fees'}`);
  if (fees.length === 0) return out[0] ?? null;
  if (out.length === 0) out.push(formatMoney(Math.abs(t.amountCash)));
  return [...out, ...fees].join(' + ');
}
```

- [ ] **Step 7: Add the API functions to `client/src/api/tripApi.ts`**

Import `TripTransaction` and `TransactionPayload` from `../types/trip`, then add after `deleteBookingTransaction`:

```ts
  // Trip ledger: booking payments/refunds plus manual expenses and withdrawals
  listTripTransactions: async (tripId: string): Promise<TripTransaction[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/transactions`, { headers: authHeaders() });
    return handleResponse(response);
  },

  createTripTransaction: async (tripId: string, payload: TransactionPayload): Promise<TripTransaction> => {
    const response = await fetch(`${API_BASE}/${tripId}/transactions`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  updateTripTransaction: async (tripId: string, id: string, payload: TransactionPayload): Promise<TripTransaction> => {
    const response = await fetch(`${API_BASE}/${tripId}/transactions/${id}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  deleteTripTransaction: async (tripId: string, id: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/transactions/${id}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.error || `Failed to delete transaction: ${response.status}`);
    }
  },
```

- [ ] **Step 8: Run the tests and type-check**

Run: `npx vitest --run client && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS (the existing modal and list keep working: `BookingTransaction` is now `TripTransaction`).

- [ ] **Step 9: Commit**

```bash
git add client/src vitest.config.ts
git commit -m "feat(expenses): client transaction types, trip transactions API, triad math" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 19: Transaction form drafts

`moneyDraft.ts` holds the USD amount, the foreign triple and fees (the part the foreign panel edits); `transactionDraft.ts` holds the whole form, its validation and its payload.

**Files:**
- Create: `client/src/utils/moneyDraft.ts`, `client/src/utils/transactionDraft.ts`
- Test: `client/src/__tests__/transactionDraft.test.ts` (new; add to `vitest.config.ts`)

- [ ] **Step 1: Write the failing test**

```ts
// client/src/__tests__/transactionDraft.test.ts
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_WITHDRAWAL_ITEM, draftFromTransaction, newTransactionDraft, setDraftKind, transactionDraftError, transactionPayload,
} from '../utils/transactionDraft';
import { clearForeign, hasForeignData, moneyError, moneyPayload } from '../utils/moneyDraft';
import { editTriad } from '../utils/transactionMath';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';

const withUsd = (d: ReturnType<typeof newTransactionDraft>, usd: string) => ({ ...d, money: { ...d.money, triad: editTriad(d.money.triad, 'usd', usd) } });

describe('transactionDraft', () => {
  it('starts an expense dated today and a withdrawal with its default item', () => {
    expect(newTransactionDraft('expense', '2026-09-29')).toMatchObject({ kind: 'expense', transactionDate: '2026-09-29', item: '' });
    expect(newTransactionDraft('withdrawal', '2026-09-29')).toMatchObject({ item: DEFAULT_WITHDRAWAL_ITEM, withdrawalMode: 'track' });
  });

  it('switches between expense and withdrawal, keeping a typed item', () => {
    const d = { ...newTransactionDraft('expense'), points: '500', loyaltyProgram: { id: 'lp1' } };
    const w = setDraftKind(d, 'withdrawal');
    expect(w).toMatchObject({ kind: 'withdrawal', item: DEFAULT_WITHDRAWAL_ITEM, points: '', loyaltyProgram: null });
    expect(setDraftKind(w, 'expense').item).toBe('');
    expect(setDraftKind({ ...d, item: 'Bank of Rome' }, 'withdrawal').item).toBe('Bank of Rome');
  });

  it('validates expenses', () => {
    const d = newTransactionDraft('expense');
    expect(transactionDraftError(d)).toBe('Enter an item or merchant');
    expect(transactionDraftError({ ...d, item: 'Lunch' })).toBe('Choose a category');
    const ok = { ...d, item: 'Lunch', categoryId: 'food' };
    expect(transactionDraftError(ok)).toBe('Please enter a cash or points amount');
    expect(transactionDraftError(withUsd(ok, '-1'))).toBe('Amounts must be 0 or more');
    expect(transactionDraftError({ ...ok, points: '1.5' })).toBe('Points must be a whole number');
    expect(transactionDraftError({ ...ok, points: '500' })).toBe('Choose the loyalty program for these points');
    expect(transactionDraftError({ ...ok, points: '500', loyaltyProgram: { name: 'Amex MR' } })).toBeNull();
    expect(transactionDraftError(withUsd(ok, '10'))).toBeNull();
  });

  it('validates withdrawals, refunds and the foreign triple', () => {
    const w = newTransactionDraft('withdrawal');
    expect(transactionDraftError(w)).toBe('Enter the amount withdrawn');
    expect(transactionDraftError(withUsd(w, '200'))).toBeNull();
    expect(transactionDraftError(withUsd(newTransactionDraft('refund'), '-5'))).toBe('Refund amounts must be 0 or more');
    expect(transactionDraftError(withUsd(newTransactionDraft('payment'), '-5'))).toBeNull();

    const e = withUsd({ ...newTransactionDraft('expense'), item: 'Lunch', categoryId: 'food' }, '13.53');
    expect(transactionDraftError({ ...e, money: { ...e.money, currency: 'EUR' } }))
      .toBe('Enter the currency, foreign amount and rate, or clear them');
    expect(transactionDraftError({ ...e, money: { ...e.money, fxFee: '-1' } })).toBe('Fees must be 0 or more');
  });

  it('builds an expense payload with picker values and foreign fields', () => {
    let d = { ...newTransactionDraft('expense', '2026-09-30'), item: ' Café ', categoryId: 'food', paymentMethod: { name: 'Visa 2002' }, notes: ' Lunch ' };
    d = { ...d, money: { ...d.money, currency: 'EUR', fxFee: '0.41', triad: editTriad(editTriad(d.money.triad, 'foreign', '12.50'), 'rate', '1.0824') } };
    expect(transactionPayload(d, false)).toEqual({
      kind: 'expense', item: 'Café', categoryId: 'food', transactionDate: '2026-09-30',
      amountCash: 13.53, amountPoints: 0, loyaltyProgramId: null, paymentMethodName: 'Visa 2002', notes: 'Lunch',
      foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41, otherFeesCash: 0, otherFeesLabel: null,
    });
  });

  it('builds withdrawal and booking payloads', () => {
    const w = withUsd({ ...newTransactionDraft('withdrawal', '2026-10-01'), withdrawalMode: 'spend' as const }, '200');
    expect(transactionPayload(w, false)).toMatchObject({ kind: 'withdrawal', item: DEFAULT_WITHDRAWAL_ITEM, withdrawalMode: 'spend', amountPoints: 0 });
    expect(transactionPayload(w, false)).not.toHaveProperty('categoryId');

    const p = { ...withUsd(newTransactionDraft('payment', '2026-10-01'), '50'), points: '1000' };
    const payload = transactionPayload(p, true);
    expect(payload).not.toHaveProperty('kind');
    expect(payload).not.toHaveProperty('item');
    expect(payload).not.toHaveProperty('loyaltyProgramId'); // the server uses the booking's program
    expect(payload).toMatchObject({ amountCash: 50, amountPoints: 1000, paymentMethodId: null });
  });

  it('round-trips a saved transaction and opens the foreign panel when it has foreign data or fees', () => {
    const saved = makeTransaction({
      amountCash: 13.53, amountPoints: 500, loyaltyProgramId: 'lp1', paymentMethodId: 'pm1', notes: 'n',
      foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41,
    });
    const d = draftFromTransaction(saved);
    expect(d).toMatchObject({ item: 'Lunch', categoryId: 'food', points: '500', loyaltyProgram: { id: 'lp1' }, paymentMethod: { id: 'pm1' } });
    expect(d.money).toMatchObject({ currency: 'EUR', fxFee: '0.41', open: true, triad: { usd: '13.53', foreign: '12.5', rate: '1.0824' } });
    expect(draftFromTransaction(makeTransaction()).money.open).toBe(false);
    expect(draftFromTransaction(makeBookingTransaction({ kind: 'refund', amountCash: 20 })).money.triad.usd).toBe('20');
  });

  it('clears foreign details but keeps the USD amount', () => {
    const d = draftFromTransaction(makeTransaction({ amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, otherFeesCash: 1 }));
    const cleared = clearForeign(d.money);
    expect(hasForeignData(cleared)).toBe(false);
    expect(cleared.triad.usd).toBe('13.53');
    expect(moneyError(cleared)).toBeNull();
    expect(moneyPayload(cleared)).toMatchObject({ amountCash: 13.53, foreignCurrency: null, fxFeeCash: 0, otherFeesCash: 0 });
  });
});
```

Add `'client/src/__tests__/transactionDraft.test.ts', // Transaction form draft, validation and payload` to `vitest.config.ts`.

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest --run client/src/__tests__/transactionDraft.test.ts`
Expected: FAIL — modules missing.

- [ ] **Step 3: Write `client/src/utils/moneyDraft.ts`**

```ts
// client/src/utils/moneyDraft.ts
import { TripTransaction } from '../types/trip';
import { Triad, round2, startTriad } from './transactionMath';

export interface MoneyDraft {
  /** `triad.usd` is the USD amount; foreign amount and rate complete it. */
  triad: Triad;
  /** ISO code, '' when none. */
  currency: string;
  fxFee: string;
  otherFees: string;
  otherFeesLabel: string;
  /** The "Foreign currency & fees" panel is expanded. */
  open: boolean;
}

export interface MoneyPayload {
  amountCash: number;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
}

const text = (n: number | null | undefined) => (n == null || n === 0 ? '' : String(n));
const num = (s: string) => (s.trim() === '' ? 0 : Number(s));

export function emptyMoney(): MoneyDraft {
  return { triad: startTriad(''), currency: '', fxFee: '', otherFees: '', otherFeesLabel: '', open: false };
}

export function hasForeignData(m: MoneyDraft): boolean {
  return Boolean(
    m.currency || m.triad.foreign.trim() || m.triad.rate.trim() || num(m.fxFee) || num(m.otherFees) || m.otherFeesLabel.trim(),
  );
}

// Amounts as the API returns them (refunds positive). The panel opens when there is anything in it.
export function moneyFromTransaction(t: TripTransaction): MoneyDraft {
  const m: MoneyDraft = {
    triad: startTriad(text(t.amountCash), text(t.foreignAmount), text(t.exchangeRate)),
    currency: t.foreignCurrency ?? '',
    fxFee: text(t.fxFeeCash),
    otherFees: text(t.otherFeesCash),
    otherFeesLabel: t.otherFeesLabel ?? '',
    open: false,
  };
  return { ...m, open: hasForeignData(m) };
}

export function clearForeign(m: MoneyDraft): MoneyDraft {
  return { ...emptyMoney(), triad: startTriad(m.triad.usd), open: m.open };
}

export function moneyError(m: MoneyDraft): string | null {
  const { foreign, rate } = m.triad;
  if ((m.currency || foreign.trim() || rate.trim()) && !(m.currency && Number(foreign) > 0 && Number(rate) > 0)) {
    return 'Enter the currency, foreign amount and rate, or clear them';
  }
  if ([m.fxFee, m.otherFees].some(fee => fee.trim() !== '' && !(Number(fee) >= 0))) return 'Fees must be 0 or more';
  return null;
}

export function moneyPayload(m: MoneyDraft): MoneyPayload {
  const foreign = Boolean(m.currency && m.triad.foreign.trim() && m.triad.rate.trim());
  return {
    amountCash: round2(num(m.triad.usd)),
    foreignCurrency: foreign ? m.currency : null,
    foreignAmount: foreign ? Number(m.triad.foreign) : null,
    exchangeRate: foreign ? Number(m.triad.rate) : null,
    fxFeeCash: round2(num(m.fxFee)),
    otherFeesCash: round2(num(m.otherFees)),
    otherFeesLabel: m.otherFeesLabel.trim() || null,
  };
}
```

- [ ] **Step 4: Write `client/src/utils/transactionDraft.ts`**

```ts
// client/src/utils/transactionDraft.ts
import { TransactionKind, TransactionPayload, TripTransaction, WithdrawalMode } from '../types/trip';
import { PickerValue, loyaltyProgramPayload, paymentMethodPayload, pickerFromId } from './pickerValue';
import { MoneyDraft, emptyMoney, moneyError, moneyFromTransaction, moneyPayload } from './moneyDraft';
import { todayLocal } from './priceEntry';

export const DEFAULT_WITHDRAWAL_ITEM = 'ATM withdrawal';

export interface TransactionDraft {
  kind: TransactionKind;
  transactionDate: string;
  /** Manual rows only. */
  item: string;
  /** Expenses only. */
  categoryId: string | null;
  points: string;
  loyaltyProgram: PickerValue;
  paymentMethod: PickerValue;
  notes: string;
  /** Withdrawals only. */
  withdrawalMode: WithdrawalMode;
  money: MoneyDraft;
}

export const isBookingKind = (kind: TransactionKind) => kind === 'payment' || kind === 'refund';

export function newTransactionDraft(kind: TransactionKind, today = todayLocal()): TransactionDraft {
  return {
    kind, transactionDate: today, item: kind === 'withdrawal' ? DEFAULT_WITHDRAWAL_ITEM : '', categoryId: null,
    points: '', loyaltyProgram: null, paymentMethod: null, notes: '', withdrawalMode: 'track', money: emptyMoney(),
  };
}

export function draftFromTransaction(t: TripTransaction): TransactionDraft {
  return {
    kind: t.kind,
    transactionDate: t.transactionDate,
    item: t.item ?? '',
    categoryId: t.categoryId,
    points: t.amountPoints ? String(t.amountPoints) : '',
    loyaltyProgram: pickerFromId(t.loyaltyProgramId),
    paymentMethod: pickerFromId(t.paymentMethodId),
    notes: t.notes ?? '',
    withdrawalMode: t.withdrawalMode ?? 'track',
    money: moneyFromTransaction(t),
  };
}

// Expense ⇄ cash withdrawal while adding: a withdrawal has no points and defaults its item.
export function setDraftKind(d: TransactionDraft, kind: 'expense' | 'withdrawal'): TransactionDraft {
  const itemIsDefault = !d.item.trim() || d.item === DEFAULT_WITHDRAWAL_ITEM;
  return {
    ...d,
    kind,
    item: itemIsDefault ? (kind === 'withdrawal' ? DEFAULT_WITHDRAWAL_ITEM : '') : d.item,
    points: kind === 'withdrawal' ? '' : d.points,
    loyaltyProgram: kind === 'withdrawal' ? null : d.loyaltyProgram,
  };
}

const isNumber = (s: string) => s.trim() !== '' && Number.isFinite(Number(s));

export function transactionDraftError(d: TransactionDraft): string | null {
  const usd = d.money.triad.usd;
  if (usd.trim() && !isNumber(usd)) return 'Amount must be a number';
  if (d.points.trim() && !(isNumber(d.points) && Number.isInteger(Number(d.points)))) return 'Points must be a whole number';
  const cash = Number(usd || 0);
  const points = Number(d.points || 0);
  if (d.kind === 'expense' || d.kind === 'withdrawal') {
    if (!d.item.trim()) return 'Enter an item or merchant';
  }
  if (d.kind === 'withdrawal') {
    if (!(cash > 0)) return 'Enter the amount withdrawn';
    return moneyError(d.money);
  }
  if (d.kind === 'expense' && !d.categoryId) return 'Choose a category';
  if (cash === 0 && points === 0) return 'Please enter a cash or points amount';
  if (d.kind === 'refund' && (cash < 0 || points < 0)) return 'Refund amounts must be 0 or more';
  if (d.kind === 'expense' && (cash < 0 || points < 0)) return 'Amounts must be 0 or more';
  // Booking rows fall back to the booking's program on the server.
  if (d.kind === 'expense' && points !== 0 && !d.loyaltyProgram) return 'Choose the loyalty program for these points';
  return moneyError(d.money);
}

// `kind` is sent on create only. Booking rows never send item/category; withdrawals get their category on the server.
export function transactionPayload(d: TransactionDraft, isEdit: boolean): TransactionPayload {
  const points = d.kind === 'withdrawal' ? 0 : Math.trunc(Number(d.points || 0));
  const loyalty = points === 0 ? { loyaltyProgramId: null } : d.loyaltyProgram ? loyaltyProgramPayload(d.loyaltyProgram) : {};
  const payload: TransactionPayload = {
    ...(isEdit ? {} : { kind: d.kind }),
    transactionDate: d.transactionDate || todayLocal(),
    ...moneyPayload(d.money),
    amountPoints: points,
    ...loyalty,
    ...paymentMethodPayload(d.paymentMethod),
    notes: d.notes.trim() || null,
  };
  if (d.kind === 'expense') Object.assign(payload, { item: d.item.trim(), categoryId: d.categoryId });
  if (d.kind === 'withdrawal') Object.assign(payload, { item: d.item.trim(), withdrawalMode: d.withdrawalMode });
  return payload;
}
```

- [ ] **Step 5: Run it to see it pass**

Run: `npx vitest --run client/src/__tests__/transactionDraft.test.ts && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add client/src vitest.config.ts
git commit -m "feat(expenses): transaction form draft, validation and payload" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 20: One transaction modal for expenses, withdrawals and booking rows

`TransactionFormModal` gains a `mode`: `'booking'` keeps today's payment/refund form (now with a loyalty program picker and foreign details carried through), `'trip'` adds and edits manual expenses and cash withdrawals and can delete them. The form state is the `TransactionDraft` from Task 19. The foreign-currency panel comes in Task 26; until then the modal edits only the USD field of the triad and sends the draft's foreign fields unchanged.

**Files:**
- Modify: `client/src/components/TransactionFormModal.tsx` (rewrite), `client/src/components/BookingTransactionList.tsx`
- Test: `client/src/__tests__/TransactionFormModal.test.tsx` (rewrite), `client/src/__tests__/BookingTransactionList.test.tsx` (rewrite)

- [ ] **Step 1: Write the failing modal tests**

Replace the whole file:

```tsx
// client/src/__tests__/TransactionFormModal.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    addBookingTransaction: vi.fn(), updateBookingTransaction: vi.fn(),
    createTripTransaction: vi.fn(), updateTripTransaction: vi.fn(), deleteTripTransaction: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'pm1', nickname: 'Southwest CC 1234', archived: false, isCash: false, transactionCount: 1, createdAt: '', updatedAt: '' },
      { id: 'cash', nickname: 'Cash', archived: false, isCash: true, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'lp1', name: 'Rapid Rewards', archived: false, usageCount: 1, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'lodging', name: 'Lodging', position: 1, systemKey: 'lodging', archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'food', name: 'Food', position: 2, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'cw', name: 'Cash withdrawal', position: 9, systemKey: 'cash_withdrawal', archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));

import { tripApi } from '../api/tripApi';
import { TransactionFormModal, transactionSummary } from '../components/TransactionFormModal';
import { ElementDialog } from '../components/ElementDialog';
import { todayLocal } from '../utils/priceEntry';

const txn = makeBookingTransaction({
  amountCash: 5, amountPoints: 2000, transactionDate: '2026-11-27', notes: 'Fee breakdown',
  paymentMethodId: 'pm1', paymentMethodNickname: 'Southwest CC 1234', cost: 5,
});

const EMPTY_FOREIGN = {
  foreignCurrency: null, foreignAmount: null, exchangeRate: null, fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null,
};

function renderModal(props: Partial<React.ComponentProps<typeof TransactionFormModal>> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  renderWithMantine(
    <TransactionFormModal opened tripId="trip-1" mode="booking" bookingId="b1" transaction={null} onClose={onClose} onSaved={onSaved} {...props} />,
  );
  return { onClose, onSaved };
}

async function pickOption(label: string, option: string) {
  fireEvent.click(await screen.findByRole('textbox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

describe('transactionSummary', () => {
  it('formats date, amounts and payment method', () => {
    expect(transactionSummary(txn)).toBe('Nov 27, 2026 · $5.00 + 2,000 pts · Southwest CC 1234');
  });

  it('shows refunds as negative', () => {
    expect(transactionSummary({ ...txn, kind: 'refund', amountPoints: 0 })).toBe('Refund · Nov 27, 2026 · -$5.00 · Southwest CC 1234');
  });
});

describe('TransactionFormModal — booking mode', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it('adds a payment (negative cash allowed)', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    const { onSaved } = renderModal();
    expect(await screen.findByText('Add transaction', { selector: 'h2' })).toBeTruthy();
    expect(screen.queryByRole('radiogroup', { name: 'Type' })).toBeNull();
    expect(screen.queryByLabelText('Item / merchant')).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', {
      kind: 'payment', transactionDate: todayLocal(), amountCash: -10, amountPoints: 0, loyaltyProgramId: null,
      paymentMethodId: null, notes: null, ...EMPTY_FOREIGN,
    }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('adds a refund with positive amounts', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    renderModal({ kind: 'refund' });
    expect(await screen.findByText('Add refund', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Refund to' })).toBeTruthy();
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

  it("edits a payment prefilled, shows the booking and keeps the booking's points program", async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    const { onSaved } = renderModal({ transaction: txn });
    expect(await screen.findByText('Edit transaction', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Coast Hotel · Lodging')).toBeTruthy();
    expect(screen.getByText('Nov 27, 2026 · $5.00 + 2,000 pts · Southwest CC 1234')).toBeTruthy();
    expect(screen.getByText("Leave empty to use the booking's program.")).toBeTruthy();
    const cash = screen.getByLabelText('Amount (cash)') as HTMLInputElement;
    expect(cash.value).toBe('5');
    expect((screen.getByLabelText('Amount (points)') as HTMLInputElement).value).toBe('2000');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-11-27');
    fireEvent.change(cash, { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', 't1', {
      transactionDate: '2026-11-27', amountCash: 8, amountPoints: 2000, paymentMethodId: 'pm1', notes: null, ...EMPTY_FOREIGN,
    }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('uses the transaction booking when no bookingId is passed (opened from the ledger)', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    renderModal({ bookingId: undefined, transaction: makeBookingTransaction({ bookingId: 'b9' }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith('trip-1', 'b9', 't1', expect.any(Object)));
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('requires an amount', async () => {
    const { onSaved } = renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Add transaction' }));
    expect(await screen.findByText(/enter a cash or points amount/i)).toBeTruthy();
    expect(tripApi.addBookingTransaction).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows API errors and stays open', async () => {
    (tripApi.addBookingTransaction as any).mockRejectedValue(new Error('Payment method is archived'));
    const { onSaved, onClose } = renderModal();
    fireEvent.change(await screen.findByLabelText('Amount (cash)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    expect(await screen.findByText('Payment method is archived')).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('cancel closes', async () => {
    const { onClose } = renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('Escape closes only this modal, not the dialog underneath', async () => {
    const parentClose = vi.fn();
    const onClose = vi.fn();
    renderWithMantine(
      <ElementDialog opened onClose={parentClose} title="Stay" tabs={[{
        value: 'payments', label: 'Payments',
        content: <TransactionFormModal opened tripId="trip-1" mode="booking" bookingId="b1" transaction={null} onClose={onClose} onSaved={() => {}} />,
      }]} />,
    );
    const cash = await screen.findByLabelText('Amount (cash)');
    fireEvent.keyDown(cash, { key: 'Escape' });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(parentClose).not.toHaveBeenCalled();
  });
});

describe('TransactionFormModal — trip mode', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  const renderTrip = (props: Partial<React.ComponentProps<typeof TransactionFormModal>> = {}) =>
    renderModal({ mode: 'trip', bookingId: undefined, ...props });

  it('adds an expense with a category and a new payment method', async () => {
    (tripApi.createTripTransaction as any).mockResolvedValue({});
    const { onSaved } = renderTrip();
    expect(await screen.findByText('Add expense', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Expense' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Item \/ merchant/), { target: { value: 'Café de Flore' } });
    await pickOption('Category', 'Food');
    fireEvent.change(screen.getByLabelText('Amount (USD)'), { target: { value: '12.5' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Payment method' }), { target: { value: 'Visa 2002' } });
    expect(await screen.findByText(/New payment method "Visa 2002" will be created on save/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(tripApi.createTripTransaction).toHaveBeenCalledWith('trip-1', {
      kind: 'expense', transactionDate: todayLocal(), amountCash: 12.5, amountPoints: 0, loyaltyProgramId: null,
      paymentMethodName: 'Visa 2002', notes: null, item: 'Café de Flore', categoryId: 'food', ...EMPTY_FOREIGN,
    }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('never offers the Cash withdrawal category', async () => {
    renderTrip();
    fireEvent.click(await screen.findByRole('textbox', { name: 'Category' }));
    expect(await screen.findByRole('option', { name: 'Food' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Cash withdrawal' })).toBeNull();
  });

  it('validates item, category and points program', async () => {
    renderTrip();
    fireEvent.click(await screen.findByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Enter an item or merchant')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Item \/ merchant/), { target: { value: 'Museum' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Choose a category')).toBeTruthy();
    await pickOption('Category', 'Food');
    fireEvent.change(screen.getByLabelText('Points'), { target: { value: '500' } });
    expect(await screen.findByRole('textbox', { name: 'Loyalty program' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Choose the loyalty program for these points')).toBeTruthy();
    expect(tripApi.createTripTransaction).not.toHaveBeenCalled();
  });

  it('adds a cash withdrawal', async () => {
    (tripApi.createTripTransaction as any).mockResolvedValue({});
    renderTrip();
    fireEvent.click(await screen.findByRole('radio', { name: 'Cash withdrawal' }));
    expect(await screen.findByText('Add cash withdrawal', { selector: 'h2' })).toBeTruthy();
    expect((screen.getByLabelText(/Item \/ merchant/) as HTMLInputElement).value).toBe('ATM withdrawal');
    expect(screen.queryByLabelText('Points')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Withdrawn from' })).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'Track cash purchases' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Count as spending' }));
    expect(await screen.findByText("Don't also record purchases made with this cash.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount (USD)'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add cash withdrawal' }));
    await waitFor(() => expect(tripApi.createTripTransaction).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      kind: 'withdrawal', item: 'ATM withdrawal', amountCash: 200, amountPoints: 0, withdrawalMode: 'spend',
    })));
  });

  it('edits an expense without changing its kind', async () => {
    (tripApi.updateTripTransaction as any).mockResolvedValue({});
    renderTrip({ transaction: makeTransaction() });
    expect(await screen.findByText('Edit expense', { selector: 'h2' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Cash withdrawal' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (USD)'), { target: { value: '11' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateTripTransaction).toHaveBeenCalledWith('trip-1', 't1', expect.objectContaining({
      item: 'Lunch', categoryId: 'food', amountCash: 11,
    })));
    expect((tripApi.updateTripTransaction as any).mock.calls[0][2]).not.toHaveProperty('kind');
  });

  it('deletes after confirming', async () => {
    (tripApi.deleteTripTransaction as any).mockResolvedValue(undefined);
    const { onSaved } = renderTrip({ transaction: makeTransaction() });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Delete this expense?')).toBeTruthy();
    expect(tripApi.deleteTripTransaction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(tripApi.deleteTripTransaction).toHaveBeenCalledWith('trip-1', 't1'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
});
```

- [ ] **Step 2: Write the failing list tests**

The list now shows the loyalty program name (`12,000 Marriott Bonvoy`, plain `pts` when none), thousands separators, and the foreign/fees line under the date. Replace the whole file:

```tsx
// client/src/__tests__/BookingTransactionList.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { makeBookingTransaction } from '../test-utils/transactions';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    listBookingTransactions: vi.fn(),
    addBookingTransaction: vi.fn(),
    deleteBookingTransaction: vi.fn(),
    updateBookingTransaction: vi.fn(),
  },
}));

vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: {
    list: vi.fn().mockResolvedValue([{ id: 'pm1', nickname: 'Visa - 1234', archived: false, isCash: false, transactionCount: 1, createdAt: '', updatedAt: '' }]),
  },
}));
vi.mock('../api/loyaltyProgramApi', () => ({ loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]) } }));

import { tripApi } from '../api/tripApi';
import { BookingTransactionList } from '../components/BookingTransactionList';

function renderList(props: Partial<React.ComponentProps<typeof BookingTransactionList>> = {}) {
  return renderWithMantine(<BookingTransactionList tripId="trip-1" bookingId="b1" onChanged={() => {}} {...props} />);
}

describe('BookingTransactionList', () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.clearAllMocks();
    (tripApi.listBookingTransactions as any).mockResolvedValue([
      makeBookingTransaction({ id: 't1', amountCash: 78.98, cost: 78.98, transactionDate: '2026-01-15', notes: 'Fee breakdown', paymentMethodId: 'pm1', paymentMethodNickname: 'Visa - 1234' }),
    ]);
  });

  it('lists transactions in a table with the note on a second line', async () => {
    renderList();
    expect(await screen.findByText('$78.98')).toBeTruthy();
    expect(screen.getByText('2026-01-15')).toBeTruthy();
    expect(screen.getByText(/Fee breakdown/)).toBeTruthy();
    expect(screen.queryByText(/total paid/i)).toBeNull();
  });

  it('shows points, negative amounts and refunds with a badge', async () => {
    (tripApi.listBookingTransactions as any).mockResolvedValue([
      makeBookingTransaction({ id: 't1', amountCash: -20, amountPoints: 5000, transactionDate: '2026-10-24' }),
      makeBookingTransaction({ id: 't2', kind: 'refund', amountCash: 460, amountPoints: 1000, transactionDate: '2026-10-26' }),
    ]);
    renderList();
    expect(await screen.findByText('-$20.00')).toBeTruthy();
    expect(screen.getByText('5,000 pts')).toBeTruthy();
    expect(screen.getByText('-$460.00')).toBeTruthy();
    expect(screen.getByText('-1,000 pts')).toBeTruthy();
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

  it('names the loyalty program and shows foreign details and fees', async () => {
    (tripApi.listBookingTransactions as any).mockResolvedValue([
      makeBookingTransaction({ id: 't1', amountCash: 0, amountPoints: 12000, loyaltyProgramId: 'lp1', loyaltyProgramName: 'Marriott Bonvoy' }),
      makeBookingTransaction({
        id: 't2', amountCash: 108.24, foreignCurrency: 'EUR', foreignAmount: 100, exchangeRate: 1.0824, fxFeeCash: 3.25, cost: 111.49,
      }),
    ]);
    renderList();
    expect(await screen.findByText('12,000 Marriott Bonvoy')).toBeTruthy();
    expect(screen.getByText('€100.00 @ 1.0824 = $108.24 + $3.25 FX fee')).toBeTruthy();
  });

  it('shows an empty message when there are no transactions', async () => {
    (tripApi.listBookingTransactions as any).mockResolvedValue([]);
    renderList();
    expect(await screen.findByText(/no transactions yet/i)).toBeTruthy();
  });

  it('opens an "Add transaction" dialog from "+ Transaction"', async () => {
    renderList();
    await screen.findByText('$78.98');
    expect(screen.queryByLabelText(/amount \(cash\)/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    expect(await screen.findByRole('dialog', { name: 'Add transaction' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    await waitFor(() => expect(screen.queryByLabelText(/amount \(cash\)/i)).toBeNull());
  });

  it('uses a multi-line textarea for notes', async () => {
    renderList();
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    const notes = screen.getByLabelText(/^notes$/i) as HTMLTextAreaElement;
    expect(notes.tagName).toBe('TEXTAREA');
  });

  it('adds a transaction through the dialog, then closes it and reloads', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue(makeBookingTransaction({ id: 't2', amountCash: -10, cost: -10 }));
    const onChanged = vi.fn();
    renderList({ onChanged });
    await screen.findByText('$78.98');

    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    fireEvent.change(screen.getByLabelText(/amount \(cash\)/i), { target: { value: '-10' } });
    fireEvent.click(screen.getByRole('button', { name: /add transaction/i }));

    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      amountCash: -10,
    })));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    await waitFor(() => expect(tripApi.listBookingTransactions).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByLabelText(/amount \(cash\)/i)).toBeNull());
  });

  it('shows a validation error when both amounts are left blank', async () => {
    renderList();
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    fireEvent.click(screen.getByRole('button', { name: /add transaction/i }));
    expect(await screen.findByText(/enter a cash or points amount/i)).toBeTruthy();
    expect(tripApi.addBookingTransaction).not.toHaveBeenCalled();
  });

  it('asks for confirmation before removing, and cancel keeps the transaction', async () => {
    (tripApi.deleteBookingTransaction as any).mockResolvedValue(undefined);
    const onChanged = vi.fn();
    renderList({ onChanged });
    await screen.findByText('$78.98');

    fireEvent.click(screen.getByRole('button', { name: /remove transaction/i }));
    expect(screen.getByText(/remove\?/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(tripApi.deleteBookingTransaction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /remove transaction/i }));
    fireEvent.click(screen.getByRole('button', { name: /^confirm$/i }));
    await waitFor(() => expect(tripApi.deleteBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', 't1'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('reports the number of transactions after loading', async () => {
    const onCountChange = vi.fn();
    renderList({ onCountChange });
    await screen.findByText('$78.98');
    expect(onCountChange).toHaveBeenLastCalledWith(1);
  });

  it('reports editing state while the add-transaction form is open', async () => {
    const onEditingChange = vi.fn();
    renderList({ onEditingChange });
    await screen.findByText('$78.98');
    expect(onEditingChange).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    expect(onEditingChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(onEditingChange).toHaveBeenLastCalledWith(false);
  });

  it('shows the payment method on each row', async () => {
    renderList();
    expect(await screen.findByText('Visa - 1234')).toBeTruthy();
  });

  it('edits a transaction in an "Edit transaction" dialog', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    const onChanged = vi.fn();
    renderList({ onChanged });
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: 'Edit transaction' }));
    expect(await screen.findByRole('dialog', { name: 'Edit transaction' })).toBeTruthy();
    expect(screen.getByText('Jan 15, 2026 · $78.98 · Visa - 1234')).toBeTruthy();
    const cash = screen.getByLabelText('Amount (cash)') as HTMLInputElement;
    expect(cash.value).toBe('78.98');
    fireEvent.change(cash, { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', 't1', {
      transactionDate: '2026-01-15', amountCash: 80, amountPoints: 0, loyaltyProgramId: null, paymentMethodId: 'pm1', notes: null,
      foreignCurrency: null, foreignAmount: null, exchangeRate: null, fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null,
    }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByLabelText('Amount (cash)')).toBeNull());
  });

  it('reports editing while the edit dialog is open', async () => {
    const onEditingChange = vi.fn();
    renderList({ onEditingChange });
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: 'Edit transaction' }));
    expect(onEditingChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(await screen.findByRole('button', { name: /^cancel$/i }));
    expect(onEditingChange).toHaveBeenLastCalledWith(false);
  });

  it('sends the chosen payment method when adding', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    renderList();
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '25' } });
    const select = screen.getByRole('textbox', { name: 'Payment method' });
    fireEvent.click(select);
    fireEvent.click(await screen.findByRole('option', { name: 'Visa - 1234' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      amountCash: 25, paymentMethodId: 'pm1',
    })));
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest --run client/src/__tests__/TransactionFormModal.test.tsx client/src/__tests__/BookingTransactionList.test.tsx`
Expected: FAIL — trip mode is missing (`Add expense` not found, `createTripTransaction` never called) and the list still prints `5000 pts`.

- [ ] **Step 4: Rewrite the modal**

```tsx
// client/src/components/TransactionFormModal.tsx
import { useEffect, useId, useState } from 'react';
import {
  Alert, Button, Group, Modal, Radio, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { TransactionKind, TripTransaction, WithdrawalMode } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { formatMoney } from '../utils/money';
import { editTriad } from '../utils/transactionMath';
import {
  TransactionDraft, draftFromTransaction, isBookingKind, newTransactionDraft, setDraftKind, transactionDraftError, transactionPayload,
} from '../utils/transactionDraft';
import { PaymentMethodSelect } from './PaymentMethodSelect';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface TransactionFormModalProps {
  opened: boolean;
  tripId: string;
  /** 'booking': payments/refunds of one booking. 'trip': manual expenses and cash withdrawals. */
  mode: 'booking' | 'trip';
  /** Booking mode; defaults to the edited transaction's booking. */
  bookingId?: string;
  /** null = add a new transaction */
  transaction: TripTransaction | null;
  /** Kind for a new transaction; an edited one keeps its own. Defaults: payment (booking), expense (trip). */
  kind?: TransactionKind;
  onClose: () => void;
  onSaved: () => void;
}

function formatTransactionDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Refund amounts come back positive; they are shown negative.
export function transactionSummary(t: TripTransaction): string {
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

const TITLES: Record<TransactionKind, string> = {
  payment: 'transaction', refund: 'refund', expense: 'expense', withdrawal: 'cash withdrawal',
};

const KIND_OPTIONS = [
  { label: 'Expense', value: 'expense' },
  { label: 'Cash withdrawal', value: 'withdrawal' },
];

export function TransactionFormModal({ opened, tripId, mode, bookingId, transaction, kind, onClose, onSaved }: TransactionFormModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const newKind = kind ?? (mode === 'trip' ? 'expense' : 'payment');
  const [draft, setDraft] = useState<TransactionDraft>(() => (transaction ? draftFromTransaction(transaction) : newTransactionDraft(newKind)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const uid = useId();
  useReportNestedModal(opened);

  useEffect(() => {
    if (opened) {
      setDraft(transaction ? draftFromTransaction(transaction) : newTransactionDraft(newKind));
      setError(null);
      setConfirmingDelete(false);
    }
  }, [opened, transaction, newKind]);

  const set = (patch: Partial<TransactionDraft>) => setDraft(prev => ({ ...prev, ...patch }));
  const setUsd = (value: string) => setDraft(prev => ({ ...prev, money: { ...prev.money, triad: editTriad(prev.money.triad, 'usd', value) } }));

  const booking = isBookingKind(draft.kind);
  const isRefund = draft.kind === 'refund';
  const noun = TITLES[draft.kind];
  const title = `${transaction ? 'Edit' : 'Add'} ${noun}`;
  const showLoyalty = draft.kind !== 'withdrawal' && Number(draft.points || 0) !== 0;
  const targetBookingId = bookingId ?? transaction?.bookingId ?? undefined;

  const submit = async () => {
    const invalid = transactionDraftError(draft);
    if (invalid) {
      setError(invalid);
      return;
    }
    const payload = transactionPayload(draft, Boolean(transaction));
    try {
      setSaving(true);
      setError(null);
      if (mode === 'booking') {
        if (!targetBookingId) throw new Error('Missing booking');
        if (transaction) await tripApi.updateBookingTransaction(tripId, targetBookingId, transaction.id, payload);
        else await tripApi.addBookingTransaction(tripId, targetBookingId, payload);
      } else if (transaction) {
        await tripApi.updateTripTransaction(tripId, transaction.id, payload);
      } else {
        await tripApi.createTripTransaction(tripId, payload);
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${noun}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!transaction) return;
    try {
      setSaving(true);
      setError(null);
      await tripApi.deleteTripTransaction(tripId, transaction.id);
      onSaved();
    } catch (err) {
      setConfirmingDelete(false);
      setError(err instanceof Error ? err.message : `Failed to delete ${noun}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title={title} size="md" zIndex={300} fullScreen={isMobile} centered={!isMobile}>
      {transaction?.bookingId && <Text size="sm" fw={500}>{`${transaction.label} · ${transaction.categoryName}`}</Text>}
      {transaction && booking && <Text size="sm" c="dimmed" mb="sm">{transactionSummary(transaction)}</Text>}
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <Stack gap="xs">
        {mode === 'trip' && !transaction && (
          <SegmentedControl
            aria-label="Type" fullWidth data={KIND_OPTIONS} value={draft.kind}
            onChange={v => setDraft(prev => setDraftKind(prev, v as 'expense' | 'withdrawal'))}
          />
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-date`} label="Date" type="date" value={draft.transactionDate}
            onChange={e => set({ transactionDate: e.currentTarget.value })} />
          {draft.kind === 'expense' && (
            <ExpenseCategorySelect required value={draft.categoryId} onChange={categoryId => set({ categoryId })} />
          )}
        </SimpleGrid>
        {!booking && (
          <TextInput id={`${uid}-item`} label="Item / merchant" required value={draft.item}
            placeholder={draft.kind === 'withdrawal' ? undefined : 'e.g. Café de Flore'}
            onChange={e => set({ item: e.currentTarget.value })} />
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-cash`} label={booking ? `${isRefund ? 'Refund' : 'Amount'} (cash)` : 'Amount (USD)'}
            type="number" step="0.01" value={draft.money.triad.usd} onChange={e => setUsd(e.currentTarget.value)} />
          {draft.kind !== 'withdrawal' && (
            <TextInput id={`${uid}-points`} label={booking ? `${isRefund ? 'Refund' : 'Amount'} (points)` : 'Points'}
              type="number" step="1" value={draft.points} onChange={e => set({ points: e.currentTarget.value })} />
          )}
        </SimpleGrid>
        {showLoyalty && (
          <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={loyaltyProgram => set({ loyaltyProgram })} />
        )}
        {showLoyalty && booking && !draft.loyaltyProgram && (
          <Text size="xs" c="dimmed">Leave empty to use the booking's program.</Text>
        )}
        <PaymentMethodSelect
          value={draft.paymentMethod} onChange={paymentMethod => set({ paymentMethod })}
          label={isRefund ? 'Refund to' : draft.kind === 'withdrawal' ? 'Withdrawn from' : undefined}
        />
        {draft.kind === 'withdrawal' && (
          <Radio.Group label="This cash" value={draft.withdrawalMode} onChange={v => set({ withdrawalMode: v as WithdrawalMode })}>
            <Stack gap={4} mt={4}>
              <Radio value="track" label="Track cash purchases" />
              <Radio value="spend" label="Count as spending" />
            </Stack>
            <Text size="xs" c="dimmed" mt={4}>
              {draft.withdrawalMode === 'track'
                ? 'Only the fees count now. Record what you buy with payment method Cash.'
                : "Don't also record purchases made with this cash."}
            </Text>
          </Radio.Group>
        )}
        <Textarea id={`${uid}-notes`} label="Notes" rows={3} placeholder="Optional, e.g. paste the fee/tax breakdown"
          value={draft.notes} onChange={e => set({ notes: e.currentTarget.value })} />
      </Stack>
      <Group mt="md" justify="space-between" gap="xs">
        <div>
          {transaction && mode === 'trip' && (confirmingDelete ? (
            <Group gap={4}>
              <Text size="sm">{`Delete this ${noun}?`}</Text>
              <Button size="compact-sm" color="red" onClick={remove} loading={saving}>Confirm</Button>
              <Button size="compact-sm" variant="default" onClick={() => setConfirmingDelete(false)}>Keep</Button>
            </Group>
          ) : (
            <Button variant="subtle" color="red" onClick={() => setConfirmingDelete(true)}>Delete</Button>
          ))}
        </div>
        <Group gap="xs">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>{transaction ? 'Save' : title}</Button>
        </Group>
      </Group>
    </Modal>
  );
}
```

Notes for the implementer:
- The Type control is shown only when adding in trip mode; an edited row keeps its kind (the server rejects kind changes).
- Booking rows never show Item or Category: their label and category come from the booking (the subtitle `Coast Hotel · Lodging`).
- Points on a booking row may be left without a program — the server falls back to the booking's program — so only expenses require one (`transactionDraftError`).
- Delete is offered only in trip mode; booking rows are removed from the booking's own list.

- [ ] **Step 5: Update `BookingTransactionList.tsx`**

Add the import:

```tsx
import { foreignLine, pointsLabel } from '../utils/expenseFormat';
```

Replace the notes line and the amount cell of each row:

```tsx
                  {foreignLine(t) && <Text size="xs" c="dimmed">{foreignLine(t)}</Text>}
                  {t.notes && <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-wrap' }}>{t.notes}</Text>}
                </Table.Td>
                <Table.Td>
                  {t.amountCash !== 0 && <span>{formatMoney(t.kind === 'refund' ? -t.amountCash : t.amountCash)}</span>}{' '}
                  {t.amountPoints !== 0 && (
                    <span>{pointsLabel(t.kind === 'refund' ? -t.amountPoints : t.amountPoints, t.loyaltyProgramName)}</span>
                  )}
                </Table.Td>
```

and pass the mode to the modal:

```tsx
      <TransactionFormModal
        opened={modalOpen}
        tripId={tripId}
        mode="booking"
        bookingId={bookingId}
        transaction={editingTransaction}
        kind={addKind}
        onClose={() => setModalOpen(false)}
        onSaved={handleSaved}
      />
```

- [ ] **Step 6: Run the tests and type-check**

Run: `npx vitest --run client/src/__tests__/TransactionFormModal.test.tsx client/src/__tests__/BookingTransactionList.test.tsx client/src/__tests__/BookingCard.test.tsx && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS (33 tests in the first two files).

- [ ] **Step 7: Commit**

```bash
git add client/src/components/TransactionFormModal.tsx client/src/components/BookingTransactionList.tsx client/src/__tests__/TransactionFormModal.test.tsx client/src/__tests__/BookingTransactionList.test.tsx
git commit -m "feat(expenses): add and edit expenses and cash withdrawals in the transaction modal" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 21: Summary math, filters and sorting

Pure functions behind the Expenses tab: category totals, points per program, cash on hand, and the toolbar's filter and sort.

**Files:**
- Create: `client/src/utils/expenseSummary.ts`
- Test: `client/src/__tests__/expenseSummary.test.ts`
- Modify: `vitest.config.ts` (add the test to `include`)

- [ ] **Step 1: Write the failing tests**

```ts
// client/src/__tests__/expenseSummary.test.ts
import { describe, it, expect } from 'vitest';
import { byCategory, cashOnHand, filterRows, NO_PAYMENT_METHOD, pointsByProgram, sortRows, UNCATEGORIZED } from '../utils/expenseSummary';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';
import type { ExpenseCategory } from '../types/trip';

const cat = (id: string, name: string, position: number): ExpenseCategory => ({
  id, name, position, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '',
});
const categories = [cat('flight', 'Flight', 0), cat('lodging', 'Lodging', 1), cat('food', 'Food', 3), cat('gifts', 'Gifts', 4)];

describe('byCategory', () => {
  it('sums cost in position order with Uncategorized last and $0 lines left out', () => {
    const rows = [
      makeTransaction({ id: 'a', categoryId: 'food', categoryName: 'Food', cost: 12.5 }),
      makeTransaction({ id: 'b', categoryId: null, categoryName: 'Uncategorized', cost: 40 }),
      makeBookingTransaction({ id: 'c', cost: 300 }),
      makeTransaction({ id: 'd', categoryId: 'food', categoryName: 'Food', cost: 7.25 }),
      makeBookingTransaction({ id: 'e', kind: 'refund', categoryId: 'flight', categoryName: 'Flight', amountCash: 50, cost: -50 }),
      makeBookingTransaction({ id: 'f', categoryId: 'flight', categoryName: 'Flight', amountCash: 50, cost: 50 }),
      makeTransaction({ id: 'g', categoryId: 'gifts', categoryName: 'Gifts', amountCash: 0, amountPoints: 100, cost: 0 }),
    ];
    expect(byCategory(rows, categories)).toEqual({
      lines: [
        { id: 'lodging', name: 'Lodging', total: 300 },
        { id: 'food', name: 'Food', total: 19.75 },
        { id: UNCATEGORIZED, name: 'Uncategorized', total: 40 },
      ],
      total: 359.75,
    });
  });

  it('keeps a category missing from the list, named from the row, before Uncategorized', () => {
    const rows = [
      makeTransaction({ id: 'a', categoryId: null, categoryName: 'Uncategorized', cost: 1 }),
      makeTransaction({ id: 'b', categoryId: 'old', categoryName: 'Souvenirs', cost: 2 }),
      makeTransaction({ id: 'c', categoryId: 'food', categoryName: 'Food', cost: 3 }),
    ];
    expect(byCategory(rows, categories).lines.map(l => l.name)).toEqual(['Food', 'Souvenirs', 'Uncategorized']);
  });

  it('is empty for no rows', () => {
    expect(byCategory([], categories)).toEqual({ lines: [], total: 0 });
  });
});

describe('pointsByProgram', () => {
  it('totals per program, never across programs; refunds subtract; unknown last', () => {
    const rows = [
      makeBookingTransaction({ id: 'a', amountPoints: 25000, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt' }),
      makeTransaction({ id: 'b', amountPoints: 4000, loyaltyProgramId: 'aa', loyaltyProgramName: 'AAdvantage' }),
      makeBookingTransaction({ id: 'c', kind: 'refund', amountPoints: 5000, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt' }),
      makeBookingTransaction({ id: 'd', amountPoints: 700, loyaltyProgramId: null, loyaltyProgramName: null }),
      makeTransaction({ id: 'e', amountPoints: 0 }),
    ];
    expect(pointsByProgram(rows)).toEqual([
      { programId: 'aa', name: 'AAdvantage', points: 4000 },
      { programId: 'hy', name: 'World of Hyatt', points: 20000 },
      { programId: null, name: 'Unknown program', points: 700 },
    ]);
  });

  it('leaves out programs that net to zero', () => {
    const rows = [
      makeBookingTransaction({ id: 'a', amountPoints: 100, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt' }),
      makeBookingTransaction({ id: 'b', kind: 'refund', amountPoints: 100, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt' }),
    ];
    expect(pointsByProgram(rows)).toEqual([]);
  });
});

describe('cashOnHand', () => {
  const cash = { paymentMethodId: 'cash', paymentMethodNickname: 'Cash', paymentMethodIsCash: true };
  const eur = (amount: number, usd: number) => ({ foreignCurrency: 'EUR', foreignAmount: amount, exchangeRate: round(usd / amount), amountCash: usd });
  const round = (n: number) => Math.round(n * 1e6) / 1e6;

  it('compares tracked withdrawals with cash purchases per currency', () => {
    const rows = [
      makeTransaction({ id: 'w1', kind: 'withdrawal', withdrawalMode: 'track', categoryId: 'cw', ...eur(200, 216.48), otherFeesCash: 5, cost: 5 }),
      makeTransaction({ id: 'w2', kind: 'withdrawal', withdrawalMode: 'spend', ...eur(100, 108.24), cost: 108.24 }),
      makeTransaction({ id: 'x1', ...cash, ...eur(12.5, 13.53), cost: 13.53 }),
      makeTransaction({ id: 'x2', ...cash, ...eur(30, 32.47), cost: 32.47 }),
      makeTransaction({ id: 'x3', ...eur(50, 54.12), cost: 54.12 }),
      makeTransaction({ id: 'w3', kind: 'withdrawal', withdrawalMode: 'track', amountCash: 100, cost: 0 }),
      makeTransaction({ id: 'x4', ...cash, amountCash: 20, cost: 20 }),
      makeBookingTransaction({ id: 'r1', kind: 'refund', ...cash, amountCash: 5, cost: -5 }),
    ];
    expect(cashOnHand(rows)).toEqual([
      { currency: 'USD', withdrawn: 100, spent: 15, unaccounted: 85 },
      { currency: 'EUR', withdrawn: 200, spent: 42.5, unaccounted: 157.5 },
    ]);
  });

  it('is empty without a tracked withdrawal', () => {
    const rows = [
      makeTransaction({ id: 'w', kind: 'withdrawal', withdrawalMode: 'spend', amountCash: 100, cost: 100 }),
      makeTransaction({ id: 'x', ...cash, amountCash: 20, cost: 20 }),
    ];
    expect(cashOnHand(rows)).toEqual([]);
  });
});

describe('filterRows', () => {
  const rows = [
    makeTransaction({ id: 'a', categoryId: 'food', paymentMethodId: 'pm1' }),
    makeTransaction({ id: 'b', categoryId: null, paymentMethodId: null }),
    makeTransaction({ id: 'c', categoryId: 'gifts', paymentMethodId: 'pm2' }),
  ];
  const ids = (list: { id: string }[]) => list.map(r => r.id);

  it('passes everything with no filters', () => {
    expect(ids(filterRows(rows, { categoryIds: [], paymentMethodId: null }))).toEqual(['a', 'b', 'c']);
  });

  it('filters by categories, including Uncategorized', () => {
    expect(ids(filterRows(rows, { categoryIds: ['food', UNCATEGORIZED], paymentMethodId: null }))).toEqual(['a', 'b']);
  });

  it('filters by payment method, including none', () => {
    expect(ids(filterRows(rows, { categoryIds: [], paymentMethodId: 'pm2' }))).toEqual(['c']);
    expect(ids(filterRows(rows, { categoryIds: [], paymentMethodId: NO_PAYMENT_METHOD }))).toEqual(['b']);
  });
});

describe('sortRows', () => {
  const rows = [
    makeTransaction({ id: 'a', transactionDate: '2026-09-29', cost: 10 }),
    makeTransaction({ id: 'b', transactionDate: '2026-09-28', cost: 30 }),
    makeTransaction({ id: 'c', transactionDate: '2026-09-29', cost: 20 }),
  ];
  const ids = (list: { id: string }[]) => list.map(r => r.id);

  it('sorts by date both ways, keeping server order on ties', () => {
    expect(ids(sortRows(rows, 'date-asc'))).toEqual(['b', 'a', 'c']);
    expect(ids(sortRows(rows, 'date-desc'))).toEqual(['a', 'c', 'b']);
  });

  it('sorts by amount, largest first', () => {
    expect(ids(sortRows(rows, 'amount-desc'))).toEqual(['b', 'c', 'a']);
  });

  it('does not mutate the input', () => {
    sortRows(rows, 'amount-desc');
    expect(ids(rows)).toEqual(['a', 'b', 'c']);
  });
});
```

Add to the `include` list in `vitest.config.ts`:

```ts
      'client/src/__tests__/expenseSummary.test.ts', // Expenses tab totals, points, cash on hand, filters
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest --run client/src/__tests__/expenseSummary.test.ts`
Expected: FAIL — `Failed to resolve import "../utils/expenseSummary"`.

- [ ] **Step 3: Implement**

```ts
// client/src/utils/expenseSummary.ts
import { ExpenseCategory, TripTransaction } from '../types/trip';
import { round2 } from './transactionMath';

export const UNCATEGORIZED = '__none__';
export const NO_PAYMENT_METHOD = '__none__';
export const UNKNOWN_PROGRAM = 'Unknown program';

export interface CategoryTotal {
  /** Category id, or UNCATEGORIZED. */
  id: string;
  name: string;
  total: number;
}

export interface CategorySummary {
  lines: CategoryTotal[];
  total: number;
}

// Family categories in position order, unknown ids by name, Uncategorized last; $0 lines left out.
export function byCategory(rows: TripTransaction[], categories: ExpenseCategory[]): CategorySummary {
  const sums = new Map<string, { name: string; total: number }>();
  for (const r of rows) {
    const id = r.categoryId ?? UNCATEGORIZED;
    const entry = sums.get(id) ?? { name: r.categoryId ? r.categoryName : 'Uncategorized', total: 0 };
    entry.total += r.cost;
    sums.set(id, entry);
  }
  const position = new Map(categories.map(c => [c.id, c.position]));
  const names = new Map(categories.map(c => [c.id, c.name]));
  const rank = (id: string) => (id === UNCATEGORIZED ? Infinity : position.get(id) ?? Number.MAX_SAFE_INTEGER);
  const lines = [...sums.entries()]
    .map(([id, e]) => ({ id, name: names.get(id) ?? e.name, total: round2(e.total) }))
    .filter(l => l.total !== 0)
    .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name));
  return { lines, total: round2(rows.reduce((sum, r) => sum + r.cost, 0)) };
}

export interface ProgramPoints {
  programId: string | null;
  name: string;
  points: number;
}

// Points per loyalty program — never added across programs. Refunds subtract.
export function pointsByProgram(rows: TripTransaction[]): ProgramPoints[] {
  const sums = new Map<string | null, ProgramPoints>();
  for (const r of rows) {
    if (!r.amountPoints) continue;
    const id = r.loyaltyProgramId;
    const entry = sums.get(id) ?? { programId: id, name: id ? r.loyaltyProgramName ?? UNKNOWN_PROGRAM : UNKNOWN_PROGRAM, points: 0 };
    entry.points += r.kind === 'refund' ? -r.amountPoints : r.amountPoints;
    sums.set(id, entry);
  }
  return [...sums.values()]
    .filter(p => p.points !== 0)
    .sort((a, b) => Number(a.programId === null) - Number(b.programId === null) || a.name.localeCompare(b.name));
}

export interface CashOnHand {
  currency: string;
  withdrawn: number;
  spent: number;
  /** withdrawn − spent */
  unaccounted: number;
}

const amountIn = (r: TripTransaction) => r.foreignAmount ?? r.amountCash;
const currencyOf = (r: TripTransaction) => r.foreignCurrency ?? 'USD';

// Per currency with a tracked withdrawal: cash taken out vs. purchases paid with Cash.
export function cashOnHand(rows: TripTransaction[]): CashOnHand[] {
  const withdrawn = new Map<string, number>();
  for (const r of rows) {
    if (r.kind === 'withdrawal' && r.withdrawalMode === 'track') {
      withdrawn.set(currencyOf(r), (withdrawn.get(currencyOf(r)) ?? 0) + amountIn(r));
    }
  }
  const spent = new Map<string, number>();
  for (const r of rows) {
    if (!r.paymentMethodIsCash || r.kind === 'withdrawal') continue;
    const sign = r.kind === 'refund' ? -1 : 1;
    spent.set(currencyOf(r), (spent.get(currencyOf(r)) ?? 0) + sign * amountIn(r));
  }
  return [...withdrawn.entries()]
    .sort(([a], [b]) => Number(b === 'USD') - Number(a === 'USD') || a.localeCompare(b))
    .map(([currency, w]) => {
      const s = round2(spent.get(currency) ?? 0);
      return { currency, withdrawn: round2(w), spent: s, unaccounted: round2(w - s) };
    });
}

export interface ExpenseFilters {
  /** Empty = all. May include UNCATEGORIZED. */
  categoryIds: string[];
  /** null = all; may be NO_PAYMENT_METHOD. */
  paymentMethodId: string | null;
}

export const NO_FILTERS: ExpenseFilters = { categoryIds: [], paymentMethodId: null };

export function filterRows(rows: TripTransaction[], f: ExpenseFilters): TripTransaction[] {
  return rows.filter(r => {
    if (f.categoryIds.length && !f.categoryIds.includes(r.categoryId ?? UNCATEGORIZED)) return false;
    if (f.paymentMethodId !== null && (r.paymentMethodId ?? NO_PAYMENT_METHOD) !== f.paymentMethodId) return false;
    return true;
  });
}

export type ExpenseSort = 'date-asc' | 'date-desc' | 'amount-desc';

// The server returns rows by date then creation; ties keep that order.
export function sortRows(rows: TripTransaction[], sort: ExpenseSort): TripTransaction[] {
  const indexed = rows.map((r, i) => ({ r, i }));
  indexed.sort((a, b) => {
    if (sort === 'amount-desc') return b.r.cost - a.r.cost || a.i - b.i;
    const byDate = a.r.transactionDate.localeCompare(b.r.transactionDate);
    return (sort === 'date-asc' ? byDate : -byDate) || a.i - b.i;
  });
  return indexed.map(x => x.r);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest --run client/src/__tests__/expenseSummary.test.ts`
Expected: PASS (13 tests).

- [ ] **Step 5: Commit**

```bash
git add client/src/utils/expenseSummary.ts client/src/__tests__/expenseSummary.test.ts vitest.config.ts
git commit -m "feat(expenses): category totals, points per program and cash on hand" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 22: Ledger and summary components

`ExpenseLedger` renders already-filtered, already-sorted rows (table on desktop, cards grouped by day below the `md` breakpoint). `ExpenseSummary` renders the three summary blocks for the same rows (collapsed on mobile). Both switch layout with `useMediaQuery('(max-width: 61.99em)')`; in tests, `setMobileViewport(true)` from `renderWithMantine` makes that query match.

**Files:**
- Create: `client/src/components/ExpenseLedger.tsx`, `client/src/components/ExpenseSummary.tsx`
- Test: `client/src/__tests__/ExpenseLedger.test.tsx`, `client/src/__tests__/ExpenseSummary.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing ledger tests**

```tsx
// client/src/__tests__/ExpenseLedger.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, screen, fireEvent, within } from '@testing-library/react';
import { renderWithMantine, setMobileViewport } from '../test-utils/renderWithMantine';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';
import { ExpenseLedger } from '../components/ExpenseLedger';

const rows = [
  makeBookingTransaction({ id: 'b1', transactionDate: '2026-09-28', amountCash: 149.66, cost: 149.66, paymentMethodNickname: 'Amex 1001' }),
  makeBookingTransaction({
    id: 'b2', bookingId: 'b2', elementId: 'el-2', label: 'Hyatt House', transactionDate: '2026-09-28',
    amountCash: 0, amountPoints: 25000, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt', cost: 0,
  }),
  makeTransaction({
    id: 'e1', label: 'Café de Flore', item: 'Café de Flore', transactionDate: '2026-09-30', amountCash: 13.53,
    foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41, cost: 13.94,
    paymentMethodNickname: 'Visa 2002', notes: 'Lunch',
  }),
  makeTransaction({
    id: 'w1', kind: 'withdrawal', label: 'ATM withdrawal', item: 'ATM withdrawal', categoryId: 'cw', categoryName: 'Cash withdrawal',
    transactionDate: '2026-10-01', amountCash: 216.2, withdrawalMode: 'track', otherFeesCash: 5, otherFeesLabel: 'ATM fee', cost: 5,
  }),
  makeBookingTransaction({
    id: 'r1', kind: 'refund', bookingId: 'b3', elementId: null, label: 'Southwest', categoryId: 'flight', categoryName: 'Flight',
    transactionDate: '2026-10-02', amountCash: 50, cost: -50,
  }),
];

function renderLedger(mobile = false) {
  setMobileViewport(mobile);
  const onOpen = vi.fn();
  const onOpenBooking = vi.fn();
  renderWithMantine(<ExpenseLedger rows={rows} onOpen={onOpen} onOpenBooking={onOpenBooking} />);
  return { onOpen, onOpenBooking };
}

describe('ExpenseLedger — desktop', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  it('shows one row per transaction with the ledger columns', () => {
    renderLedger();
    const table = screen.getByRole('table', { name: 'Expenses' });
    for (const h of ['Date', 'Item', 'Category', 'Amount', 'Payment method', 'Notes']) {
      expect(within(table).getByRole('columnheader', { name: h })).toBeTruthy();
    }
    const cafe = screen.getByText('Café de Flore').closest('tr')!;
    expect(within(cafe).getByText('9/30')).toBeTruthy();
    expect(within(cafe).getByText('Food')).toBeTruthy();
    expect(within(cafe).getByText('$13.94')).toBeTruthy();
    expect(within(cafe).getByText('€12.50 @ 1.0824 = $13.53 + $0.41 FX fee')).toBeTruthy();
    expect(within(cafe).getByText('Visa 2002')).toBeTruthy();
    expect(within(cafe).getByText('Lunch')).toBeTruthy();
  });

  it('shows points as a chip without $0 and refunds as negative', () => {
    renderLedger();
    const hyatt = screen.getByText('Hyatt House').closest('tr')!;
    expect(within(hyatt).getByText('25,000 World of Hyatt')).toBeTruthy();
    expect(within(hyatt).queryByText('$0.00')).toBeNull();
    const refund = screen.getByText('Southwest').closest('tr')!;
    expect(within(refund).getByText('-$50.00')).toBeTruthy();
    expect(within(refund).getByText('Refund')).toBeTruthy();
  });

  it('shows a tracked withdrawal as its fees with the cash struck through', () => {
    renderLedger();
    const atm = screen.getByText('ATM withdrawal').closest('tr')!;
    expect(within(atm).getByText('$5.00')).toBeTruthy();
    expect(within(atm).getByText('$216.20').style.textDecoration).toBe('line-through');
    expect(within(atm).getByText(/tracking cash/)).toBeTruthy();
    expect(within(atm).getByText('$216.20 + $5.00 ATM fee')).toBeTruthy();
  });

  it('marks booking rows and opens the booking without editing the row', () => {
    const { onOpen, onOpenBooking } = renderLedger();
    const hotel = screen.getByText('Coast Hotel').closest('tr')!;
    expect(within(hotel).getByRole('img', { name: 'Booking' })).toBeTruthy();
    fireEvent.click(within(hotel).getByRole('button', { name: 'Open booking' }));
    expect(onOpenBooking).toHaveBeenCalledWith('el-1');
    expect(onOpen).not.toHaveBeenCalled();
    const refund = screen.getByText('Southwest').closest('tr')!;
    expect(within(refund).queryByRole('button', { name: 'Open booking' })).toBeNull();
  });

  it('opens a row for editing when clicked', () => {
    const { onOpen } = renderLedger();
    fireEvent.click(screen.getByRole('button', { name: 'Café de Flore' }));
    expect(onOpen).toHaveBeenCalledWith(rows[2]);
  });

  it('totals the rows with points per program in the footer', () => {
    renderLedger();
    const footer = screen.getByText('Total (5)').closest('tfoot')!;
    expect(within(footer).getByText('$118.60')).toBeTruthy();
    expect(within(footer).getByText('25,000 World of Hyatt')).toBeTruthy();
  });
});

describe('ExpenseLedger — mobile', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  it('groups cards by day', () => {
    const { onOpen } = renderLedger(true);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('Mon, Sep 28')).toBeTruthy();
    expect(screen.getByText('Wed, Sep 30')).toBeTruthy();
    expect(screen.getAllByTestId('expense-card')).toHaveLength(5);
    expect(screen.getByText('Food · Visa 2002 · Lunch')).toBeTruthy();
    fireEvent.click(screen.getByText('Food · Visa 2002 · Lunch'));
    expect(onOpen).toHaveBeenCalledWith(rows[2]);
    expect(screen.getByText('Total (5)')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Write the failing summary tests**

```tsx
// client/src/__tests__/ExpenseSummary.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, fireEvent, within } from '@testing-library/react';
import { renderWithMantine, setMobileViewport } from '../test-utils/renderWithMantine';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';
import { ExpenseSummary } from '../components/ExpenseSummary';
import type { ExpenseCategory } from '../types/trip';

const cat = (id: string, name: string, position: number): ExpenseCategory => ({
  id, name, position, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '',
});
const categories = [cat('lodging', 'Lodging', 1), cat('food', 'Food', 3), cat('cw', 'Cash withdrawal', 9)];

const rows = [
  makeBookingTransaction({ id: 'b1', amountCash: 149.66, cost: 149.66 }),
  makeBookingTransaction({ id: 'b2', amountCash: 0, amountPoints: 25000, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt', cost: 0 }),
  makeTransaction({ id: 'e1', amountCash: 41.71, cost: 41.71 }),
];
const withdrawal = makeTransaction({
  id: 'w1', kind: 'withdrawal', categoryId: 'cw', categoryName: 'Cash withdrawal', amountCash: 216.2,
  foreignCurrency: 'EUR', foreignAmount: 200, exchangeRate: 1.081, withdrawalMode: 'track', otherFeesCash: 5, cost: 5,
});
const cashLunch = makeTransaction({
  id: 'e2', amountCash: 32.43, foreignCurrency: 'EUR', foreignAmount: 30, exchangeRate: 1.081, cost: 32.43,
  paymentMethodId: 'cash', paymentMethodNickname: 'Cash', paymentMethodIsCash: true,
});

describe('ExpenseSummary', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  it('lists category totals and the grand total', () => {
    renderWithMantine(<ExpenseSummary rows={rows} categories={categories} />);
    const table = screen.getByRole('table', { name: 'Totals by category' });
    const lines = within(table).getAllByRole('row').map(r => r.textContent);
    expect(lines).toEqual(['CategoryAmount', 'Lodging$149.66', 'Food$41.71', 'Total$191.37']);
    expect(screen.getByText('Categories with $0 are hidden.')).toBeTruthy();
  });

  it('shows points per program', () => {
    renderWithMantine(<ExpenseSummary rows={rows} categories={categories} />);
    expect(screen.getByText('Points')).toBeTruthy();
    expect(screen.getByText('World of Hyatt')).toBeTruthy();
    expect(screen.getByText('25,000')).toBeTruthy();
  });

  it('shows cash on hand only with a tracked withdrawal', () => {
    renderWithMantine(<ExpenseSummary rows={rows} categories={categories} />);
    expect(screen.queryByText('Cash on hand')).toBeNull();
    cleanup();
    renderWithMantine(<ExpenseSummary rows={[...rows, withdrawal, cashLunch]} categories={categories} />);
    const eur = screen.getByLabelText('Cash on hand EUR');
    expect(within(eur).getByText('€200.00')).toBeTruthy();
    expect(within(eur).getByText('€30.00')).toBeTruthy();
    expect(within(eur).getByText('€170.00')).toBeTruthy();
    expect(within(eur).getByText('Unaccounted')).toBeTruthy();
  });

  it('is collapsed on mobile, showing the total and points chips', () => {
    setMobileViewport(true);
    renderWithMantine(<ExpenseSummary rows={rows} categories={categories} />);
    expect(screen.getByText('Total $191.37')).toBeTruthy();
    expect(screen.getByText('25,000 World of Hyatt')).toBeTruthy();
    const toggle = screen.getByRole('button', { name: 'Summary' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('table', { name: 'Totals by category' })).toBeTruthy();
  });
});
```

Add both to `vitest.config.ts`:

```ts
      'client/src/__tests__/ExpenseLedger.test.tsx', // Expenses ledger table and mobile cards
      'client/src/__tests__/ExpenseSummary.test.tsx', // Expenses summary blocks
```

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest --run client/src/__tests__/ExpenseLedger.test.tsx client/src/__tests__/ExpenseSummary.test.tsx`
Expected: FAIL — the component modules do not exist.

- [ ] **Step 4: Implement `ExpenseLedger`**

```tsx
// client/src/components/ExpenseLedger.tsx
import { Fragment, MouseEvent, ReactNode } from 'react';
import { Anchor, Badge, Button, Card, Group, Stack, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { TripTransaction } from '../types/trip';
import { formatMoney } from '../utils/money';
import { dayHeading, foreignLine, pointsLabel, shortDate } from '../utils/expenseFormat';
import { pointsByProgram } from '../utils/expenseSummary';

interface ExpenseLedgerProps {
  /** Already filtered and sorted. */
  rows: TripTransaction[];
  onOpen: (row: TripTransaction) => void;
  onOpenBooking: (elementId: string) => void;
}

const signedPoints = (r: TripTransaction) => (r.kind === 'refund' ? -r.amountPoints : r.amountPoints);
const isTracked = (r: TripTransaction) => r.kind === 'withdrawal' && r.withdrawalMode === 'track';

function Amount({ row }: { row: TripTransaction }) {
  const points = signedPoints(row);
  return (
    <Stack gap={0} align="flex-end">
      <Group gap={4} justify="flex-end" wrap="nowrap">
        {(row.cost !== 0 || points === 0 || isTracked(row)) && <Text size="sm" fw={500}>{formatMoney(row.cost)}</Text>}
        {points !== 0 && <Badge variant="light" size="sm" tt="none">{pointsLabel(points, row.loyaltyProgramName)}</Badge>}
      </Group>
      {isTracked(row) && (
        <Text size="xs" c="dimmed">
          <Text span td="line-through" inherit>{formatMoney(row.amountCash)}</Text>{' tracking cash'}
        </Text>
      )}
    </Stack>
  );
}

function ItemCell({ row, onOpenBooking }: { row: TripTransaction; onOpenBooking: (elementId: string) => void }) {
  const line = foreignLine(row);
  const openBooking = (e: MouseEvent) => {
    e.stopPropagation();
    if (row.elementId) onOpenBooking(row.elementId);
  };
  return (
    <Stack gap={0}>
      <Group gap={6} wrap="nowrap">
        {/* The row handles the click; the button makes it reachable by keyboard. */}
        <Anchor component="button" type="button" size="sm" c="inherit" fw={500} ta="left">{row.label}</Anchor>
        {row.bookingId && <span role="img" aria-label="Booking">🔗</span>}
        {row.kind === 'refund' && <Badge size="xs" color="teal" variant="light">Refund</Badge>}
        {row.bookingId && row.elementId && (
          <Button size="compact-xs" variant="subtle" onClick={openBooking}>Open booking</Button>
        )}
      </Group>
      {line && <Text size="xs" c="dimmed">{line}</Text>}
    </Stack>
  );
}

function Footer({ rows }: { rows: TripTransaction[] }) {
  const total = rows.reduce((sum, r) => sum + r.cost, 0);
  return (
    <Group gap={6} justify="flex-end">
      <Text size="sm" fw={700}>{`Total (${rows.length})`}</Text>
      <Text size="sm" fw={700}>{formatMoney(total)}</Text>
      {pointsByProgram(rows).map(p => (
        <Badge key={p.programId ?? 'unknown'} variant="light" size="sm" tt="none">{pointsLabel(p.points, p.name)}</Badge>
      ))}
    </Group>
  );
}

// All trip spending: desktop table, or cards grouped by day on small screens. Clicking a row edits it.
export function ExpenseLedger({ rows, onOpen, onOpenBooking }: ExpenseLedgerProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 61.99em)'));

  if (isMobile) {
    const groups: { date: string; rows: TripTransaction[] }[] = [];
    for (const r of rows) {
      const last = groups[groups.length - 1];
      if (last && last.date === r.transactionDate) last.rows.push(r);
      else groups.push({ date: r.transactionDate, rows: [r] });
    }
    return (
      <Stack gap="sm">
        {groups.map(g => (
          <Fragment key={`${g.date}-${g.rows[0].id}`}>
            <Text size="sm" fw={700} c="dimmed">{dayHeading(g.date)}</Text>
            {g.rows.map(r => {
              const meta: ReactNode[] = [r.categoryName, r.paymentMethodNickname, r.notes].filter(Boolean);
              return (
                <Card key={r.id} withBorder padding="xs" onClick={() => onOpen(r)} style={{ cursor: 'pointer' }} data-testid="expense-card">
                  <Group justify="space-between" wrap="nowrap" align="flex-start">
                    <ItemCell row={r} onOpenBooking={onOpenBooking} />
                    <Amount row={r} />
                  </Group>
                  <Text size="xs" c="dimmed" lineClamp={2}>{meta.join(' · ')}</Text>
                </Card>
              );
            })}
          </Fragment>
        ))}
        <Footer rows={rows} />
      </Stack>
    );
  }

  return (
    <Table fz="sm" verticalSpacing={6} highlightOnHover aria-label="Expenses">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Date</Table.Th>
          <Table.Th>Item</Table.Th>
          <Table.Th>Category</Table.Th>
          <Table.Th ta="right">Amount</Table.Th>
          <Table.Th>Payment method</Table.Th>
          <Table.Th>Notes</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map(r => (
          <Table.Tr key={r.id} onClick={() => onOpen(r)} style={{ cursor: 'pointer', verticalAlign: 'top' }}>
            <Table.Td>{shortDate(r.transactionDate)}</Table.Td>
            <Table.Td><ItemCell row={r} onOpenBooking={onOpenBooking} /></Table.Td>
            <Table.Td>{r.categoryName}</Table.Td>
            <Table.Td ta="right"><Amount row={r} /></Table.Td>
            <Table.Td c="dimmed">{r.paymentMethodNickname ?? ''}</Table.Td>
            <Table.Td c="dimmed"><Text size="sm" lineClamp={2} style={{ whiteSpace: 'pre-wrap' }}>{r.notes ?? ''}</Text></Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
      <Table.Tfoot>
        <Table.Tr>
          <Table.Td colSpan={6}><Footer rows={rows} /></Table.Td>
        </Table.Tr>
      </Table.Tfoot>
    </Table>
  );
}
```

- [ ] **Step 5: Implement `ExpenseSummary`**

```tsx
// client/src/components/ExpenseSummary.tsx
import { useMemo, useState } from 'react';
import { Badge, Button, Card, Group, Stack, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import { ExpenseCategory, TripTransaction } from '../types/trip';
import { formatMoney } from '../utils/money';
import { formatCurrency, pointsLabel } from '../utils/expenseFormat';
import { byCategory, cashOnHand, pointsByProgram } from '../utils/expenseSummary';

interface ExpenseSummaryProps {
  /** Already filtered. */
  rows: TripTransaction[];
  categories: ExpenseCategory[];
}

// Category totals (USD), points per program, and cash on hand per currency for tracked withdrawals.
export function ExpenseSummary({ rows, categories }: ExpenseSummaryProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 61.99em)'));
  const [expanded, setExpanded] = useState(false);
  const summary = useMemo(() => byCategory(rows, categories), [rows, categories]);
  const points = useMemo(() => pointsByProgram(rows), [rows]);
  const cash = useMemo(() => cashOnHand(rows), [rows]);

  const details = (
    <Stack gap="md">
      <Table fz="sm" verticalSpacing={4} withRowBorders={false} aria-label="Totals by category">
        <Table.Thead>
          <Table.Tr><Table.Th>Category</Table.Th><Table.Th ta="right">Amount</Table.Th></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {summary.lines.map(l => (
            <Table.Tr key={l.id}><Table.Td>{l.name}</Table.Td><Table.Td ta="right">{formatMoney(l.total)}</Table.Td></Table.Tr>
          ))}
        </Table.Tbody>
        <Table.Tfoot>
          <Table.Tr fw={700}><Table.Td>Total</Table.Td><Table.Td ta="right">{formatMoney(summary.total)}</Table.Td></Table.Tr>
        </Table.Tfoot>
      </Table>
      {points.length > 0 && (
        <div>
          <Text fw={600} size="sm" mb={4}>Points</Text>
          {points.map(p => (
            <Group key={p.programId ?? 'unknown'} justify="space-between" fz="sm">
              <span>{p.name}</span><span>{p.points.toLocaleString('en-US')}</span>
            </Group>
          ))}
        </div>
      )}
      {cash.length > 0 && (
        <div>
          <Text fw={600} size="sm" mb={4}>Cash on hand</Text>
          {cash.map(c => (
            <Stack key={c.currency} gap={0} fz="sm" mb={4} aria-label={`Cash on hand ${c.currency}`}>
              <Group justify="space-between"><span>Withdrawn</span><span>{formatCurrency(c.withdrawn, c.currency)}</span></Group>
              <Group justify="space-between"><span>Spent (Cash)</span><span>{formatCurrency(c.spent, c.currency)}</span></Group>
              <Group justify="space-between" fw={600}><span>Unaccounted</span><span>{formatCurrency(c.unaccounted, c.currency)}</span></Group>
            </Stack>
          ))}
        </div>
      )}
      <Text size="xs" c="dimmed">Categories with $0 are hidden.</Text>
    </Stack>
  );

  if (!isMobile) {
    return <Card withBorder padding="sm">{details}</Card>;
  }
  return (
    <Card withBorder padding="sm">
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Group gap={6}>
          <Text fw={700} size="sm">{`Total ${formatMoney(summary.total)}`}</Text>
          {points.map(p => (
            <Badge key={p.programId ?? 'unknown'} variant="light" size="sm">{pointsLabel(p.points, p.name)}</Badge>
          ))}
        </Group>
        <Button
          size="compact-sm" variant="subtle" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}
          rightSection={expanded ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
        >
          Summary
        </Button>
      </Group>
      {expanded && <div style={{ paddingTop: 8 }}>{details}</div>}
    </Card>
  );
}
```

- [ ] **Step 6: Run the tests and type-check**

Run: `npx vitest --run client/src/__tests__/ExpenseLedger.test.tsx client/src/__tests__/ExpenseSummary.test.tsx && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS (11 tests).

- [ ] **Step 7: Commit**

```bash
git add client/src/components/ExpenseLedger.tsx client/src/components/ExpenseSummary.tsx client/src/__tests__/ExpenseLedger.test.tsx client/src/__tests__/ExpenseSummary.test.tsx vitest.config.ts
git commit -m "feat(expenses): ledger and summary components" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 23: Expenses tab

`ExpensesTab` loads the trip ledger plus the family's categories and payment methods, applies the toolbar's filters and sort, and feeds the same filtered rows to the ledger and the summary. Clicking a row opens `TransactionFormModal` — booking rows in booking mode (no delete; changes are reported with `onBookingsChanged` so the itinerary reloads), manual rows in trip mode.

**Files:**
- Create: `client/src/components/ExpensesTab.tsx`
- Test: `client/src/__tests__/ExpensesTab.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

```tsx
// client/src/__tests__/ExpensesTab.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    listTripTransactions: vi.fn(), createTripTransaction: vi.fn(), updateTripTransaction: vi.fn(), deleteTripTransaction: vi.fn(),
    addBookingTransaction: vi.fn(), updateBookingTransaction: vi.fn(),
  },
}));
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'lodging', name: 'Lodging', position: 1, systemKey: 'lodging', archived: false, transactionCount: 1, createdAt: '', updatedAt: '' },
      { id: 'food', name: 'Food', position: 3, systemKey: null, archived: false, transactionCount: 2, createdAt: '', updatedAt: '' },
      { id: 'gifts', name: 'Gifts', position: 4, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'amex', nickname: 'Amex 1001', archived: false, isCash: false, transactionCount: 1, createdAt: '', updatedAt: '' },
      { id: 'visa', nickname: 'Visa 2002', archived: false, isCash: false, transactionCount: 2, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/loyaltyProgramApi', () => ({ loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]) } }));

import { tripApi } from '../api/tripApi';
import { ExpensesTab } from '../components/ExpensesTab';

const hotel = makeBookingTransaction({
  id: 'b1', transactionDate: '2026-09-28', amountCash: 149.66, cost: 149.66, paymentMethodId: 'amex', paymentMethodNickname: 'Amex 1001',
});
const pizza = makeTransaction({
  id: 'e1', item: 'Zeeks Pizza', label: 'Zeeks Pizza', transactionDate: '2026-09-29', amountCash: 41.71, cost: 41.71,
  paymentMethodId: 'visa', paymentMethodNickname: 'Visa 2002',
});
const cafe = makeTransaction({
  id: 'e2', item: 'Compass Cafe', label: 'Compass Cafe', transactionDate: '2026-09-30', amountCash: 6.28, cost: 6.28,
  paymentMethodId: 'visa', paymentMethodNickname: 'Visa 2002',
});

function renderTab(props: Partial<React.ComponentProps<typeof ExpensesTab>> = {}) {
  const handlers = { onOpenBooking: vi.fn(), onBookingsChanged: vi.fn(), onTotalChange: vi.fn() };
  const view = renderWithMantine(<ExpensesTab tripId="trip-1" refreshKey={0} {...handlers} {...props} />);
  return { ...handlers, ...view };
}

const ledgerItems = () => within(screen.getByRole('table', { name: 'Expenses' }))
  .getAllByRole('row').slice(1, -1).map(r => within(r).getAllByRole('cell')[1].querySelector('button')!.textContent);

const summaryTotal = () => {
  const summaryRows = within(screen.getByRole('table', { name: 'Totals by category' })).getAllByRole('row');
  return summaryRows[summaryRows.length - 1].textContent;
};

async function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole('textbox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

describe('ExpensesTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, pizza, cafe]);
  });
  afterEach(() => cleanup());

  it('shows the ledger and summary and reports the total', async () => {
    const { onTotalChange } = renderTab();
    expect(await screen.findByRole('table', { name: 'Expenses' })).toBeTruthy();
    expect(ledgerItems()).toEqual(['Coast Hotel', 'Zeeks Pizza', 'Compass Cafe']);
    expect(summaryTotal()).toBe('Total$197.65');
    expect(onTotalChange).toHaveBeenCalledWith(197.65);
    expect(tripApi.listTripTransactions).toHaveBeenCalledWith('trip-1');
  });

  it('shows an empty state that adds an expense', async () => {
    (tripApi.listTripTransactions as any).mockResolvedValue([]);
    renderTab();
    expect(await screen.findByText('No expenses yet')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByRole('dialog', { name: 'Add expense' })).toBeTruthy();
  });

  it('filters ledger and summary by category', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Category', 'Lodging');
    await waitFor(() => expect(ledgerItems()).toEqual(['Coast Hotel']));
    expect(summaryTotal()).toBe('Total$149.66');
  });

  it('filters by payment method', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Payment method', 'Visa 2002');
    await waitFor(() => expect(ledgerItems()).toEqual(['Zeeks Pizza', 'Compass Cafe']));
    expect(summaryTotal()).toBe('Total$47.99');
    await choose('Payment method', 'None');
    expect(await screen.findByText('No expenses match these filters')).toBeTruthy();
  });

  it('sorts by date or amount', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Sort', 'Date ↓');
    await waitFor(() => expect(ledgerItems()).toEqual(['Compass Cafe', 'Zeeks Pizza', 'Coast Hotel']));
    await choose('Sort', 'Amount ↓');
    await waitFor(() => expect(ledgerItems()).toEqual(['Coast Hotel', 'Zeeks Pizza', 'Compass Cafe']));
  });

  it('edits a manual expense and reloads', async () => {
    (tripApi.updateTripTransaction as any).mockResolvedValue({});
    const { onBookingsChanged } = renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: 'Zeeks Pizza' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit expense' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateTripTransaction).toHaveBeenCalledWith('trip-1', 'e1', expect.any(Object)));
    await waitFor(() => expect(tripApi.listTripTransactions).toHaveBeenCalledTimes(2));
    expect(onBookingsChanged).not.toHaveBeenCalled();
  });

  it('edits a booking payment in booking mode and tells the page', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    const { onBookingsChanged } = renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: 'Coast Hotel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit transaction' });
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', 'b1', expect.any(Object)));
    await waitFor(() => expect(onBookingsChanged).toHaveBeenCalled());
  });

  it('opens the booking from a booking row', async () => {
    const { onOpenBooking } = renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: 'Open booking' }));
    expect(onOpenBooking).toHaveBeenCalledWith('el-1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reloads when refreshKey changes', async () => {
    const { rerender, onOpenBooking, onBookingsChanged } = renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    (tripApi.listTripTransactions as any).mockResolvedValue([pizza]);
    rerender(
      <MantineProvider env="test">
        <ExpensesTab tripId="trip-1" refreshKey={1} onOpenBooking={onOpenBooking} onBookingsChanged={onBookingsChanged} />
      </MantineProvider>,
    );
    await waitFor(() => expect(ledgerItems()).toEqual(['Zeeks Pizza']));
  });

  it('shows a load error', async () => {
    (tripApi.listTripTransactions as any).mockRejectedValue(new Error('Trip not found'));
    renderTab();
    expect(await screen.findByText('Trip not found')).toBeTruthy();
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/ExpensesTab.test.tsx', // Expenses tab filters, sort and editing
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest --run client/src/__tests__/ExpensesTab.test.tsx`
Expected: FAIL — `Failed to resolve import "../components/ExpensesTab"`.

- [ ] **Step 3: Implement**

```tsx
// client/src/components/ExpensesTab.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Grid, Group, Loader, MultiSelect, Select, Stack, Text } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { ExpenseCategory, PaymentMethod, TripTransaction } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { expenseCategoryApi } from '../api/expenseCategoryApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import {
  ExpenseFilters, ExpenseSort, NO_FILTERS, NO_PAYMENT_METHOD, UNCATEGORIZED, filterRows, sortRows,
} from '../utils/expenseSummary';
import { round2 } from '../utils/transactionMath';
import { ExpenseLedger } from './ExpenseLedger';
import { ExpenseSummary } from './ExpenseSummary';
import { TransactionFormModal } from './TransactionFormModal';

interface ExpensesTabProps {
  tripId: string;
  /** Bump to reload (bookings changed elsewhere on the page). */
  refreshKey: number;
  onOpenBooking: (elementId: string) => void;
  /** A booking payment/refund was edited here. */
  onBookingsChanged: () => void;
  /** Unfiltered USD total, after every load. */
  onTotalChange?: (total: number) => void;
}

const ALL = '__all__';

const SORT_OPTIONS: { value: ExpenseSort; label: string }[] = [
  { value: 'date-asc', label: 'Date ↑' },
  { value: 'date-desc', label: 'Date ↓' },
  { value: 'amount-desc', label: 'Amount ↓' },
];

interface ModalState {
  open: boolean;
  transaction: TripTransaction | null;
}

export function ExpensesTab({ tripId, refreshKey, onOpenBooking, onBookingsChanged, onTotalChange }: ExpensesTabProps) {
  const [rows, setRows] = useState<TripTransaction[] | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<ExpenseFilters>(NO_FILTERS);
  const [sort, setSort] = useState<ExpenseSort>('date-asc');
  // The transaction stays set after closing so the modal doesn't change title while it fades out.
  const [modal, setModal] = useState<ModalState>({ open: false, transaction: null });

  const onTotalChangeRef = useRef(onTotalChange);
  onTotalChangeRef.current = onTotalChange;

  const loadRows = useCallback(async () => {
    try {
      const list = await tripApi.listTripTransactions(tripId);
      setRows(list);
      setError(null);
      onTotalChangeRef.current?.(round2(list.reduce((sum, r) => sum + r.cost, 0)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses');
    }
  }, [tripId]);

  useEffect(() => {
    loadRows();
  }, [loadRows, refreshKey]);

  useEffect(() => {
    let alive = true;
    expenseCategoryApi.list(true).then(list => { if (alive) setCategories(list); }).catch(() => {});
    paymentMethodApi.list(true).then(list => { if (alive) setMethods(list); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const shown = useMemo(() => sortRows(filterRows(rows ?? [], filters), sort), [rows, filters, sort]);

  // Active entries plus any archived one still used on this trip.
  const categoryOptions = useMemo(() => {
    const used = new Set((rows ?? []).map(r => r.categoryId));
    const options = categories
      .filter(c => !c.archived || used.has(c.id))
      .map(c => ({ value: c.id, label: c.name }));
    return [...options, { value: UNCATEGORIZED, label: 'Uncategorized' }];
  }, [categories, rows]);

  const methodOptions = useMemo(() => {
    const used = new Set((rows ?? []).map(r => r.paymentMethodId));
    const options = methods
      .filter(m => !m.archived || used.has(m.id))
      .map(m => ({ value: m.id, label: m.nickname }));
    return [{ value: ALL, label: 'All' }, ...options, { value: NO_PAYMENT_METHOD, label: 'None' }];
  }, [methods, rows]);

  const openAdd = () => setModal({ open: true, transaction: null });
  const openRow = (row: TripTransaction) => setModal({ open: true, transaction: row });
  const close = () => setModal(m => ({ ...m, open: false }));
  const saved = async () => {
    const wasBooking = Boolean(modal.transaction?.bookingId);
    close();
    await loadRows();
    if (wasBooking) onBookingsChanged();
  };

  const addButton = (
    <Button leftSection={<IconPlus size={16} />} onClick={openAdd}>Add expense</Button>
  );

  let body;
  if (rows === null) {
    body = error ? null : <Group justify="center" p="xl"><Loader size="sm" /></Group>;
  } else if (rows.length === 0) {
    body = (
      <Stack align="center" p="xl" gap="sm">
        <Text c="dimmed">No expenses yet</Text>
        {addButton}
      </Stack>
    );
  } else {
    body = (
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, md: 8 }} order={{ base: 2, md: 1 }}>
          {shown.length === 0
            ? <Text c="dimmed" p="md">No expenses match these filters</Text>
            : <ExpenseLedger rows={shown} onOpen={openRow} onOpenBooking={onOpenBooking} />}
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }} order={{ base: 1, md: 2 }}>
          <ExpenseSummary rows={shown} categories={categories} />
        </Grid.Col>
      </Grid>
    );
  }

  return (
    <Stack gap="md">
      {error && <Alert color="red">{error}</Alert>}
      {rows && rows.length > 0 && (
        <Group align="flex-end" gap="sm" wrap="wrap">
          <MultiSelect
            label="Category" placeholder={filters.categoryIds.length ? undefined : 'All'} data={categoryOptions}
            value={filters.categoryIds} onChange={categoryIds => setFilters(f => ({ ...f, categoryIds }))}
            clearable searchable w={{ base: '100%', sm: 260 }} comboboxProps={{ withinPortal: true }}
          />
          <Select
            label="Payment method" data={methodOptions} allowDeselect={false} w={{ base: '100%', sm: 200 }}
            value={filters.paymentMethodId ?? ALL}
            onChange={v => setFilters(f => ({ ...f, paymentMethodId: !v || v === ALL ? null : v }))}
          />
          <Select
            label="Sort" data={SORT_OPTIONS} allowDeselect={false} w={{ base: '100%', sm: 140 }}
            value={sort} onChange={v => setSort((v as ExpenseSort) ?? 'date-asc')}
          />
          <div style={{ marginLeft: 'auto' }}>{addButton}</div>
        </Group>
      )}
      {body}
      <TransactionFormModal
        opened={modal.open}
        tripId={tripId}
        mode={modal.transaction?.bookingId ? 'booking' : 'trip'}
        transaction={modal.transaction}
        onClose={close}
        onSaved={saved}
      />
    </Stack>
  );
}
```

The Grid puts the summary first on small screens (`order`) and beside the ledger from `md` up.

- [ ] **Step 4: Run the tests and type-check**

Run: `npx vitest --run client/src/__tests__/ExpensesTab.test.tsx && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS (10 tests).

- [ ] **Step 5: Commit**

```bash
git add client/src/components/ExpensesTab.tsx client/src/__tests__/ExpensesTab.test.tsx vitest.config.ts
git commit -m "feat(expenses): Expenses tab with filters, sort and editing" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 24: Itinerary · Expenses · Packing tabs on the trip page

The header and travelers strip stay on top; below them Mantine `Tabs` synced to `?tab=` (`itinerary` is the default and is not written to the URL). Panels unmount when hidden (`keepMounted={false}`), so the page fetches the ledger itself for the tab label total; the Expenses tab reports totals after its own edits through `onTotalChange`.

**Files:**
- Modify: `client/src/pages/TripDetailPage.tsx`
- Test: `client/src/__tests__/TripDetailPage.test.tsx`

- [ ] **Step 1: Update the page test harness**

In `client/src/__tests__/TripDetailPage.test.tsx`:

1. Change the router import to `import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';`
2. Add `listTripTransactions: vi.fn(),` to the `tripApi` mock (after `listBookingTransactions`).
3. Add a stub for the Expenses tab next to the other component mocks (before the `BookingCard` mock):

```tsx
vi.mock('../components/ExpensesTab', () => ({
  ExpensesTab: ({ refreshKey, onOpenBooking, onTotalChange }: {
    refreshKey: number; onOpenBooking: (id: string) => void; onTotalChange?: (total: number) => void;
  }) => (
    <div>
      {`expenses tab ${refreshKey}`}
      <button type="button" onClick={() => onOpenBooking('el-1')}>mock open booking</button>
      <button type="button" onClick={() => onTotalChange?.(12)}>mock total changed</button>
    </div>
  ),
}));
```

4. Replace `renderPage` with a version that takes a path and exposes the query string:

```tsx
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.search}</div>;
}

function renderPage(path = '/trips/trip-1') {
  return renderWithMantine(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/trips/:tripId" element={<><TripDetailPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>
  );
}
```

5. In `beforeEach`, after `api.listDestinations.mockResolvedValue([]);` add `api.listTripTransactions.mockResolvedValue([]);`.
6. In `'refetches participants when the packing section reports a change'`, the packing section now lives on its tab: change `renderPage();` to `renderPage('/trips/trip-1?tab=packing');`.

- [ ] **Step 2: Write the failing tab tests**

Add right after `beforeEach`:

```tsx
  it('shows Itinerary, Expenses and Packing tabs and starts on Itinerary', async () => {
    api.listElements.mockResolvedValue([flightEl()]);
    renderPage();
    expect(await screen.findByRole('region', { name: 'Flights' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Itinerary' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: /^Expenses/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Packing' })).toBeTruthy();
    expect(screen.queryByText('packing section')).toBeNull();
    expect(screen.queryByText(/expenses tab/)).toBeNull();
  });

  it('opens the tab named in ?tab= and keeps the URL in sync', async () => {
    api.listElements.mockResolvedValue([flightEl()]);
    renderPage('/trips/trip-1?tab=packing');
    expect(await screen.findByText('packing section')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Flights' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Expenses/ }));
    expect(await screen.findByText('expenses tab 0')).toBeTruthy();
    expect(screen.getByTestId('location').textContent).toBe('?tab=expenses');
    fireEvent.click(screen.getByRole('tab', { name: 'Itinerary' }));
    expect(await screen.findByRole('region', { name: 'Flights' })).toBeTruthy();
    expect(screen.getByTestId('location').textContent).toBe('');
  });

  it('falls back to Itinerary for an unknown ?tab=', async () => {
    renderPage('/trips/trip-1?tab=nope');
    expect(await screen.findByRole('button', { name: 'Add a flight' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Itinerary' }).getAttribute('aria-selected')).toBe('true');
  });

  it('shows the trip expense total on the Expenses tab', async () => {
    api.listTripTransactions.mockResolvedValue([{ id: 't1', cost: 900.5 }, { id: 't2', cost: 4.89 }]);
    renderPage('/trips/trip-1?tab=expenses');
    expect(await screen.findByRole('tab', { name: 'Expenses $905.39' })).toBeTruthy();
    expect(api.listTripTransactions).toHaveBeenCalledWith('trip-1');
    fireEvent.click(screen.getByRole('button', { name: 'mock total changed' }));
    expect(await screen.findByRole('tab', { name: 'Expenses $12.00' })).toBeTruthy();
  });

  it('opens a booking from the Expenses tab on the Itinerary tab', async () => {
    api.listElements.mockResolvedValue([flightEl()]);
    renderPage('/trips/trip-1?tab=expenses');
    fireEvent.click(await screen.findByRole('button', { name: 'mock open booking' }));
    expect(await screen.findByRole('dialog', { name: 'Delta 45' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Itinerary' }).getAttribute('aria-selected')).toBe('true');
  });
```

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest --run client/src/__tests__/TripDetailPage.test.tsx`
Expected: FAIL — the five new tests (no `tab` roles yet). The existing tests still pass.

- [ ] **Step 4: Add the tabs to `TripDetailPage.tsx`**

Imports — change the router and Mantine imports and add three more:

```tsx
import { useParams, useSearchParams } from 'react-router-dom';
import { Alert, Button, Container, Group, Loader, Tabs, Text } from '@mantine/core';
// ...existing imports...
import { ExpensesTab } from '../components/ExpensesTab';
import { formatMoney } from '../utils/money';
import { round2 } from '../utils/transactionMath';

type TripTab = 'itinerary' | 'expenses' | 'packing';
const TRIP_TABS: TripTab[] = ['itinerary', 'expenses', 'packing'];
```

State — after `const [participantsVersion, setParticipantsVersion] = useState(0);`:

```tsx
  const [expenseTotal, setExpenseTotal] = useState<number | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as TripTab | null;
  const tab: TripTab = tabParam && TRIP_TABS.includes(tabParam) ? tabParam : 'itinerary';
  const setTab = (next: TripTab) => {
    setSearchParams(prev => {
      const params = new URLSearchParams(prev);
      if (next === 'itinerary') params.delete('tab');
      else params.set('tab', next);
      return params;
    }, { replace: true });
  };
```

Total for the tab label — right before `const rows = useMemo(() => buildFlightRows(...))` (it must stay above the early `return`s for loading and errors):

```tsx
  // The Expenses tab label shows the trip's USD total; the tab itself reports changes made inside it.
  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    (async () => {
      try {
        const list = await tripApi.listTripTransactions(tripId);
        if (alive) setExpenseTotal(round2(list.reduce((sum, t) => sum + t.cost, 0)));
      } catch {
        // The label just stays "Expenses".
      }
    })();
    return () => { alive = false; };
  }, [tripId, elements, bookingsVersion]);
```

Render — replace everything from `return (` down to (not including) `<AddLodgingDialog` with the following. `TripPackingSection` moves from above the sections into the Packing panel; the empty-state buttons, the four sections and the hidden-elements notice move into the Itinerary panel unchanged. The dialogs below stay outside the tabs so an element opened from any tab shows over it.

```tsx
  return (
    <Container size="lg" py="md">
      <TripHeader
        trip={trip}
        onAddFlight={() => setAdding(true)}
        onAddLodging={() => setAddingLodging(true)}
        onAddCarRental={() => setAddingCar(true)}
        onAddActivity={() => setAddingActivity(true)}
      />
      <TripTravelersStrip
        tripId={tripId}
        participants={participants}
        refreshKey={participantsVersion}
        onParticipantsChanged={setParticipants}
      />
      {reloadError && (
        <Alert color="red" mt="sm" withCloseButton onClose={() => setReloadError(null)}>{reloadError}</Alert>
      )}

      <Tabs value={tab} onChange={v => setTab((v as TripTab) ?? 'itinerary')} keepMounted={false} mt="md">
        <Tabs.List>
          <Tabs.Tab value="itinerary">Itinerary</Tabs.Tab>
          <Tabs.Tab value="expenses">{expenseTotal === null ? 'Expenses' : `Expenses ${formatMoney(expenseTotal)}`}</Tabs.Tab>
          <Tabs.Tab value="packing">Packing</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="itinerary">
          {rows.length === 0 && lodgingRows.length === 0 && carRows.length === 0 && activityRows.length === 0 ? (
            <Group mt="md" gap="xs">
              <Button variant="light" onClick={() => setAdding(true)}>Add a flight</Button>
              <Button variant="light" onClick={() => setAddingLodging(true)}>Add lodging</Button>
              <Button variant="light" onClick={() => setAddingCar(true)}>Add car rental</Button>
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
              {carRows.length > 0 && (
                <CarRentalSection rows={carRows} totalLabel={carTotal.label} paidLabel={carTotal.paidLabel} onOpen={id => openElement(id)} />
              )}
              {activityRows.length > 0 && (
                <ActivitiesSection rows={activityRows} totalLabel={activityTotal.label} paidLabel={activityTotal.paidLabel} onOpen={id => openElement(id)} />
              )}
            </>
          )}

          {hiddenCount > 0 && (
            <Text size="sm" c="dimmed" mt="sm">
              {hiddenCount === 1
                ? '1 other element hidden until its section is built'
                : `${hiddenCount} other elements hidden until their sections are built`}
            </Text>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="expenses" pt="md">
          <ExpensesTab
            tripId={tripId}
            refreshKey={bookingsVersion}
            onOpenBooking={id => { setTab('itinerary'); openElement(id); }}
            onBookingsChanged={reloadBookings}
            onTotalChange={setExpenseTotal}
          />
        </Tabs.Panel>

        <Tabs.Panel value="packing" pt="md">
          <TripPackingSection trip={trip} onChanged={reload} />
        </Tabs.Panel>
      </Tabs>
```

- [ ] **Step 5: Run the page tests and type-check**

Run: `npx vitest --run client/src/__tests__/TripDetailPage.test.tsx && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS (all existing page tests plus the five new ones).

- [ ] **Step 6: Run the whole client suite**

Run: `npx vitest --run client`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add client/src/pages/TripDetailPage.tsx client/src/__tests__/TripDetailPage.test.tsx
git commit -m "feat(expenses): Itinerary, Expenses and Packing tabs on the trip page" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Phase 5 — Foreign currency, fees and docs

### Task 25: Currency list and the foreign-currency panel

A collapsible **Foreign currency & fees** panel that edits a `MoneyDraft` (Task 19). It owns the foreign amount and rate inputs; the USD amount stays in the modal (Task 26) and shares the same `Triad`, so typing any two of foreign amount, rate and USD computes the third (`editTriad`, Task 18). The computed field is shaded, tagged `data-computed="true"`, and labelled "Calculated".

**Files:**
- Create: `client/src/utils/currencies.ts`, `client/src/components/ForeignCurrencyFields.tsx`
- Test: `client/src/__tests__/currencies.test.ts`, `client/src/__tests__/ForeignCurrencyFields.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// client/src/__tests__/currencies.test.ts
import { describe, it, expect } from 'vitest';
import { COMMON_CURRENCIES, currencyOptions } from '../utils/currencies';

describe('currencyOptions', () => {
  it('lists the common currencies as "CODE — Name" with unique 3-letter codes', () => {
    const options = currencyOptions();
    expect(options[0]).toEqual({ value: 'EUR', label: 'EUR — Euro' });
    expect(new Set(options.map(o => o.value)).size).toBe(COMMON_CURRENCIES.length);
    expect(options.every(o => /^[A-Z]{3}$/.test(o.value))).toBe(true);
  });

  it('keeps a saved code that is not in the list', () => {
    expect(currencyOptions('XOF')[0]).toEqual({ value: 'XOF', label: 'XOF' });
    expect(currencyOptions('EUR')).toHaveLength(COMMON_CURRENCIES.length);
  });
});
```

```tsx
// client/src/__tests__/ForeignCurrencyFields.test.tsx
/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, fireEvent } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ForeignCurrencyFields } from '../components/ForeignCurrencyFields';
import { MoneyDraft, emptyMoney } from '../utils/moneyDraft';
import { startTriad } from '../utils/transactionMath';

let latest: MoneyDraft;

function Harness({ initial, defaultCurrency }: { initial: MoneyDraft; defaultCurrency?: string }) {
  const [value, setValue] = useState(initial);
  latest = value;
  return <ForeignCurrencyFields value={value} onChange={setValue} defaultCurrency={defaultCurrency} />;
}

const renderFields = (initial: MoneyDraft = emptyMoney(), defaultCurrency?: string) =>
  renderWithMantine(<Harness initial={initial} defaultCurrency={defaultCurrency} />);

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('ForeignCurrencyFields', () => {
  afterEach(() => cleanup());

  it('starts collapsed and opens with the default currency', () => {
    renderFields(emptyMoney(), 'EUR');
    const toggle = screen.getByRole('button', { name: /Foreign currency & fees/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByLabelText('Foreign amount')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(latest.currency).toBe('EUR');
    expect(screen.getByLabelText('Rate (USD per EUR)')).toBeTruthy();
  });

  it('computes USD from the foreign amount and rate', () => {
    renderFields({ ...emptyMoney(), open: true, currency: 'EUR' });
    type('Foreign amount', '12.50');
    type('Rate (USD per EUR)', '1.0824');
    expect(latest.triad.usd).toBe('13.53');
    expect(screen.getByText('1 USD = 0.9239 EUR')).toBeTruthy();
  });

  it('computes the rate when USD was typed first, and marks it calculated', () => {
    renderFields({ ...emptyMoney(), open: true, currency: 'EUR', triad: startTriad('13.53') });
    type('Foreign amount', '12.50');
    const rate = screen.getByLabelText(/Rate \(USD per EUR\)/) as HTMLInputElement;
    expect(rate.value).toBe('1.0824');
    expect(rate.getAttribute('data-computed')).toBe('true');
    expect(screen.getByText('Calculated')).toBeTruthy();
    // Editing the calculated rate makes it a source; the oldest source (USD) is recomputed.
    type(/Rate \(USD per EUR\)/, '1.1');
    expect(latest.triad.usd).toBe('13.75');
  });

  it('picks a currency from the searchable list', async () => {
    renderFields({ ...emptyMoney(), open: true });
    fireEvent.click(screen.getByRole('textbox', { name: 'Currency' }));
    fireEvent.click(await screen.findByRole('option', { name: 'JPY — Japanese yen' }));
    expect(latest.currency).toBe('JPY');
  });

  it('keeps the data when collapsed and clears it on request', () => {
    const initial: MoneyDraft = {
      triad: startTriad('216.20', '200', '1.081'), currency: 'EUR', fxFee: '', otherFees: '5', otherFeesLabel: 'ATM fee', open: true,
    };
    renderFields(initial);
    expect((screen.getByLabelText('Other fees (USD)') as HTMLInputElement).value).toBe('5');
    fireEvent.click(screen.getByRole('button', { name: /Foreign currency & fees/ }));
    expect(screen.queryByLabelText('Other fees (USD)')).toBeNull();
    expect(screen.getByText('EUR')).toBeTruthy();
    expect(latest.otherFees).toBe('5');
    fireEvent.click(screen.getByRole('button', { name: /Foreign currency & fees/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear foreign details' }));
    expect(latest).toMatchObject({ currency: '', fxFee: '', otherFees: '', otherFeesLabel: '', open: true });
    expect(latest.triad).toMatchObject({ usd: '216.20', foreign: '', rate: '' });
    expect(screen.queryByRole('button', { name: 'Clear foreign details' })).toBeNull();
  });
});
```

Add to `vitest.config.ts`:

```ts
      'client/src/__tests__/currencies.test.ts', // Currency picker options
      'client/src/__tests__/ForeignCurrencyFields.test.tsx', // Foreign currency & fees panel
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest --run client/src/__tests__/currencies.test.ts client/src/__tests__/ForeignCurrencyFields.test.tsx`
Expected: FAIL — the modules do not exist.

- [ ] **Step 3: Implement the currency list**

```ts
// client/src/utils/currencies.ts
// Common travel currencies for the picker; any other valid ISO code still displays and saves.
export const COMMON_CURRENCIES: { code: string; name: string }[] = [
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'British pound' },
  { code: 'CAD', name: 'Canadian dollar' },
  { code: 'MXN', name: 'Mexican peso' },
  { code: 'JPY', name: 'Japanese yen' },
  { code: 'AUD', name: 'Australian dollar' },
  { code: 'NZD', name: 'New Zealand dollar' },
  { code: 'CHF', name: 'Swiss franc' },
  { code: 'CNY', name: 'Chinese yuan' },
  { code: 'HKD', name: 'Hong Kong dollar' },
  { code: 'SGD', name: 'Singapore dollar' },
  { code: 'KRW', name: 'South Korean won' },
  { code: 'TWD', name: 'New Taiwan dollar' },
  { code: 'THB', name: 'Thai baht' },
  { code: 'VND', name: 'Vietnamese dong' },
  { code: 'PHP', name: 'Philippine peso' },
  { code: 'IDR', name: 'Indonesian rupiah' },
  { code: 'MYR', name: 'Malaysian ringgit' },
  { code: 'INR', name: 'Indian rupee' },
  { code: 'AED', name: 'UAE dirham' },
  { code: 'ILS', name: 'Israeli new shekel' },
  { code: 'TRY', name: 'Turkish lira' },
  { code: 'EGP', name: 'Egyptian pound' },
  { code: 'MAD', name: 'Moroccan dirham' },
  { code: 'ZAR', name: 'South African rand' },
  { code: 'SEK', name: 'Swedish krona' },
  { code: 'NOK', name: 'Norwegian krone' },
  { code: 'DKK', name: 'Danish krone' },
  { code: 'ISK', name: 'Icelandic króna' },
  { code: 'CZK', name: 'Czech koruna' },
  { code: 'PLN', name: 'Polish złoty' },
  { code: 'HUF', name: 'Hungarian forint' },
  { code: 'BRL', name: 'Brazilian real' },
  { code: 'ARS', name: 'Argentine peso' },
  { code: 'CLP', name: 'Chilean peso' },
  { code: 'COP', name: 'Colombian peso' },
  { code: 'PEN', name: 'Peruvian sol' },
  { code: 'CRC', name: 'Costa Rican colón' },
  { code: 'DOP', name: 'Dominican peso' },
];

// Select options; a saved code outside the list is kept so it still shows.
export function currencyOptions(current?: string | null): { value: string; label: string }[] {
  const options = COMMON_CURRENCIES.map(c => ({ value: c.code, label: `${c.code} — ${c.name}` }));
  if (current && !COMMON_CURRENCIES.some(c => c.code === current)) options.unshift({ value: current, label: current });
  return options;
}
```

- [ ] **Step 4: Implement the panel**

```tsx
// client/src/components/ForeignCurrencyFields.tsx
import { useId } from 'react';
import { Anchor, Group, SimpleGrid, Stack, TextInput, UnstyledButton, Text } from '@mantine/core';
import { ResponsiveSelect } from './ResponsiveSelect';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { MoneyDraft, clearForeign, hasForeignData } from '../utils/moneyDraft';
import { TriadField, computedField, editTriad } from '../utils/transactionMath';
import { currencyOptions } from '../utils/currencies';

interface ForeignCurrencyFieldsProps {
  value: MoneyDraft;
  onChange: (next: MoneyDraft) => void;
  /** Currency picked when the panel opens empty (most recent foreign currency on the trip). */
  defaultCurrency?: string | null;
}

const COMPUTED_STYLE = { input: { backgroundColor: 'var(--mantine-color-gray-1)' } };

function inverseRateHint(rate: string, currency: string): string | null {
  const n = Number(rate);
  if (!currency || !rate.trim() || !(n > 0)) return null;
  return `1 USD = ${Number((1 / n).toFixed(4))} ${currency}`;
}

// Collapsible "Foreign currency & fees" panel under Notes. Collapsing keeps what was entered.
export function ForeignCurrencyFields({ value, onChange, defaultCurrency }: ForeignCurrencyFieldsProps) {
  const uid = useId();
  const computed = computedField(value.triad);
  const set = (patch: Partial<MoneyDraft>) => onChange({ ...value, ...patch });
  const setTriad = (field: TriadField, text: string) => set({ triad: editTriad(value.triad, field, text) });

  const toggle = () => {
    const open = !value.open;
    set(open && !value.currency && defaultCurrency ? { open, currency: defaultCurrency } : { open });
  };

  const computedProps = (field: TriadField) => (computed === field
    ? { styles: COMPUTED_STYLE, 'data-computed': 'true', description: 'Calculated' }
    : {});

  return (
    <Stack gap="xs">
      <UnstyledButton onClick={toggle} aria-expanded={value.open} aria-controls={`${uid}-panel`}>
        <Group gap={4}>
          {value.open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
          <Text size="sm" c="blue">Foreign currency &amp; fees</Text>
          {!value.open && hasForeignData(value) && <Text size="xs" c="dimmed">{value.currency || 'fees'}</Text>}
        </Group>
      </UnstyledButton>
      {value.open && (
        <Stack gap="xs" id={`${uid}-panel`}>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
            <ResponsiveSelect
              label="Currency" searchable clearable data={currencyOptions(value.currency)} value={value.currency || null}
              onChange={v => set({ currency: v ?? '' })} comboboxProps={{ zIndex: 400 }}
            />
            <TextInput
              id={`${uid}-foreign`} label="Foreign amount" type="number" step="0.01" value={value.triad.foreign}
              onChange={e => setTriad('foreign', e.currentTarget.value)} {...computedProps('foreign')}
            />
            <TextInput
              id={`${uid}-rate`} label={`Rate (USD per ${value.currency || 'unit'})`} type="number" step="0.000001"
              value={value.triad.rate} onChange={e => setTriad('rate', e.currentTarget.value)}
              {...computedProps('rate')}
              {...(computed !== 'rate' && inverseRateHint(value.triad.rate, value.currency)
                ? { description: inverseRateHint(value.triad.rate, value.currency) } : {})}
            />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
            <TextInput
              id={`${uid}-fx`} label="FX fee (USD)" type="number" step="0.01" value={value.fxFee}
              onChange={e => set({ fxFee: e.currentTarget.value })}
            />
            <TextInput
              id={`${uid}-other`} label="Other fees (USD)" type="number" step="0.01" value={value.otherFees}
              onChange={e => set({ otherFees: e.currentTarget.value })}
            />
            <TextInput
              id={`${uid}-label`} label="Other fee label" placeholder="e.g. ATM fee" maxLength={60} value={value.otherFeesLabel}
              onChange={e => set({ otherFeesLabel: e.currentTarget.value })}
            />
          </SimpleGrid>
          {hasForeignData(value) && (
            <Anchor component="button" type="button" size="xs" c="red" onClick={() => onChange(clearForeign(value))} style={{ alignSelf: 'flex-start' }}>
              Clear foreign details
            </Anchor>
          )}
        </Stack>
      )}
    </Stack>
  );
}
```

`comboboxProps={{ zIndex: 400 }}` keeps the currency dropdown above the modal (`zIndex={300}`). On phones `ResponsiveSelect` renders a native picker (no search), matching the other form selects.

- [ ] **Step 5: Run the tests and type-check**

Run: `npx vitest --run client/src/__tests__/currencies.test.ts client/src/__tests__/ForeignCurrencyFields.test.tsx && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS (7 tests).

- [ ] **Step 6: Commit**

```bash
git add client/src/utils/currencies.ts client/src/components/ForeignCurrencyFields.tsx client/src/__tests__/currencies.test.ts client/src/__tests__/ForeignCurrencyFields.test.tsx vitest.config.ts
git commit -m "feat(expenses): foreign currency and fees panel" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 26: Foreign currency, fees and the cash rate in the transaction modal

The panel from Task 25 goes under Notes in both modes. The modal adds: a `= €12.50 × 1.0824` hint (and shading) on the USD field when USD is the computed field; a `Total cost …` line when there are fees; the default currency (most recent foreign currency on the trip); and, when paying with the built-in Cash method in a currency withdrawn on this trip (tracked), the rate of the most recent such withdrawal. Editing a row with foreign data or fees opens the panel automatically (`moneyFromTransaction`, Task 19).

The trip's ledger reaches the modal through a new `tripTransactions` prop. `ExpensesTab` passes its rows; `BookingTransactionList` does not have them, so booking-dialog edits get no currency/rate defaults (they can still enter everything).

**Files:**
- Create: `client/src/utils/foreignDefaults.ts`
- Modify: `client/src/components/TransactionFormModal.tsx`, `client/src/components/ExpensesTab.tsx`
- Test: `client/src/__tests__/foreignDefaults.test.ts` (new), `client/src/__tests__/TransactionFormModal.test.tsx`
- Modify: `vitest.config.ts`

- [ ] **Step 1: Write the failing default tests**

```ts
// client/src/__tests__/foreignDefaults.test.ts
import { describe, it, expect } from 'vitest';
import { cashWithdrawalRate, defaultForeignCurrency } from '../utils/foreignDefaults';
import { makeTransaction } from '../test-utils/transactions';

const eur = { foreignCurrency: 'EUR', foreignAmount: 10, exchangeRate: 1.08 };

describe('defaultForeignCurrency', () => {
  it('is the most recent foreign currency on the trip', () => {
    expect(defaultForeignCurrency([
      makeTransaction({ id: 'a', transactionDate: '2026-09-29', ...eur }),
      makeTransaction({ id: 'b', transactionDate: '2026-10-02', foreignCurrency: 'CHF', foreignAmount: 5, exchangeRate: 1.1 }),
      makeTransaction({ id: 'c', transactionDate: '2026-10-03' }),
    ])).toBe('CHF');
  });

  it('breaks same-day ties by creation time', () => {
    expect(defaultForeignCurrency([
      makeTransaction({ id: 'a', createdAt: '2026-09-29T10:00:00Z', foreignCurrency: 'GBP', foreignAmount: 5, exchangeRate: 1.3 }),
      makeTransaction({ id: 'b', createdAt: '2026-09-29T09:00:00Z', ...eur }),
    ])).toBe('GBP');
  });

  it('is null when nothing was foreign', () => {
    expect(defaultForeignCurrency([makeTransaction()])).toBeNull();
  });
});

describe('cashWithdrawalRate', () => {
  const withdrawal = (id: string, date: string, rate: number, mode: 'track' | 'spend' = 'track') => makeTransaction({
    id, kind: 'withdrawal', withdrawalMode: mode, transactionDate: date, foreignCurrency: 'EUR', foreignAmount: 200, exchangeRate: rate,
  });

  it('uses the most recent tracked withdrawal in that currency', () => {
    const rows = [withdrawal('w1', '2026-09-29', 1.08), withdrawal('w2', '2026-10-01', 1.081), withdrawal('w3', '2026-10-02', 1.09, 'spend')];
    expect(cashWithdrawalRate(rows, 'EUR')).toBe(1.081);
    expect(cashWithdrawalRate(rows, 'GBP')).toBeNull();
    expect(cashWithdrawalRate(rows, '')).toBeNull();
  });
});
```

Add `'client/src/__tests__/foreignDefaults.test.ts', // Default currency and cash rate` to `vitest.config.ts`.

- [ ] **Step 2: Write the failing modal tests**

Append to `client/src/__tests__/TransactionFormModal.test.tsx` (it already mocks `paymentMethodApi.list` with a `Cash` method whose `isCash` is true):

```tsx
describe('TransactionFormModal — foreign currency & fees', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  const eurLunch = makeTransaction({
    id: 'old', transactionDate: '2026-09-28', foreignCurrency: 'EUR', foreignAmount: 10, exchangeRate: 1.08, amountCash: 10.8, cost: 10.8,
  });
  const eurWithdrawal = makeTransaction({
    id: 'w1', kind: 'withdrawal', item: 'ATM withdrawal', label: 'ATM withdrawal', transactionDate: '2026-09-29', withdrawalMode: 'track',
    foreignCurrency: 'EUR', foreignAmount: 200, exchangeRate: 1.081, amountCash: 216.2, otherFeesCash: 5, cost: 5,
  });
  const openPanel = () => fireEvent.click(screen.getByRole('button', { name: /Foreign currency & fees/ }));

  it('adds a foreign expense: USD from amount × rate, fees in the total', async () => {
    (tripApi.createTripTransaction as any).mockResolvedValue({});
    renderModal({ mode: 'trip', bookingId: undefined, tripTransactions: [eurLunch] });
    fireEvent.change(await screen.findByLabelText(/Item \/ merchant/), { target: { value: 'Café de Flore' } });
    await pickOption('Category', 'Food');
    openPanel();
    expect(screen.getByLabelText('Rate (USD per EUR)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByLabelText('Rate (USD per EUR)'), { target: { value: '1.0824' } });
    const usd = screen.getByLabelText('Amount (USD)') as HTMLInputElement;
    expect(usd.value).toBe('13.53');
    expect(usd.getAttribute('data-computed')).toBe('true');
    expect(screen.getByText('= €12.50 × 1.0824')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('FX fee (USD)'), { target: { value: '0.41' } });
    expect(screen.getByText('Total cost $13.94 = $13.53 + $0.41 FX fee')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(tripApi.createTripTransaction).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41, otherFeesCash: 0,
    })));
  });

  it('opens the panel when editing a foreign row; a new USD amount recomputes the rate', async () => {
    (tripApi.updateTripTransaction as any).mockResolvedValue({});
    renderModal({
      mode: 'trip', bookingId: undefined,
      transaction: makeTransaction({ amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, cost: 13.53 }),
    });
    expect(((await screen.findByLabelText('Foreign amount')) as HTMLInputElement).value).toBe('12.5');
    fireEvent.change(screen.getByLabelText('Amount (USD)'), { target: { value: '14' } });
    expect((screen.getByLabelText(/Rate \(USD per EUR\)/) as HTMLInputElement).value).toBe('1.12');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateTripTransaction).toHaveBeenCalledWith('trip-1', 't1', expect.objectContaining({
      amountCash: 14, foreignAmount: 12.5, exchangeRate: 1.12,
    })));
  });

  it('uses the tracked withdrawal rate for cash spent in that currency', async () => {
    renderModal({ mode: 'trip', bookingId: undefined, tripTransactions: [eurLunch, eurWithdrawal] });
    await pickOption('Payment method', 'Cash');
    openPanel();
    expect((screen.getByLabelText('Rate (USD per EUR)') as HTMLInputElement).value).toBe('1.081');
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '30' } });
    expect((screen.getByLabelText('Amount (USD)') as HTMLInputElement).value).toBe('32.43');
  });

  it('shows the withdrawal fee as the total cost of tracked cash', async () => {
    renderModal({ mode: 'trip', bookingId: undefined, kind: 'withdrawal' });
    fireEvent.change(await screen.findByLabelText('Amount (USD)'), { target: { value: '216.20' } });
    openPanel();
    fireEvent.change(screen.getByLabelText('Other fees (USD)'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Other fee label'), { target: { value: 'ATM fee' } });
    expect(screen.getByText('Total cost $5.00 = $5.00 ATM fee')).toBeTruthy();
  });

  it('rejects foreign details without a currency (booking mode)', async () => {
    renderModal();
    fireEvent.change(await screen.findByLabelText('Amount (cash)'), { target: { value: '10' } });
    openPanel();
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    expect(await screen.findByText('Enter the currency, foreign amount and rate, or clear them')).toBeTruthy();
    expect(tripApi.addBookingTransaction).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest --run client/src/__tests__/foreignDefaults.test.ts client/src/__tests__/TransactionFormModal.test.tsx`
Expected: FAIL — `foreignDefaults` is missing and the modal has no "Foreign currency & fees" button.

- [ ] **Step 4: Implement the defaults**

```ts
// client/src/utils/foreignDefaults.ts
import { TripTransaction } from '../types/trip';

const newestFirst = (rows: TripTransaction[]) =>
  [...rows].sort((a, b) => b.transactionDate.localeCompare(a.transactionDate) || b.createdAt.localeCompare(a.createdAt));

/** Most recent foreign currency used on the trip, to preselect in the panel. */
export function defaultForeignCurrency(rows: TripTransaction[]): string | null {
  return newestFirst(rows).find(r => r.foreignCurrency)?.foreignCurrency ?? null;
}

/** Rate of the most recent tracked withdrawal in `currency`: cash bought then is spent at that rate. */
export function cashWithdrawalRate(rows: TripTransaction[], currency: string): number | null {
  if (!currency) return null;
  const match = newestFirst(rows).find(r =>
    r.kind === 'withdrawal' && r.withdrawalMode === 'track' && r.foreignCurrency === currency && r.exchangeRate != null);
  return match?.exchangeRate ?? null;
}
```

- [ ] **Step 5: Wire the panel into the modal**

Replace `client/src/components/TransactionFormModal.tsx` with:

```tsx
// client/src/components/TransactionFormModal.tsx
import { useEffect, useId, useState } from 'react';
import {
  Alert, Button, Group, Modal, Radio, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { PaymentMethod, TransactionKind, TripTransaction, WithdrawalMode } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { formatMoney } from '../utils/money';
import { computedField, editTriad, round2 } from '../utils/transactionMath';
import { formatCurrency } from '../utils/expenseFormat';
import { cashWithdrawalRate, defaultForeignCurrency } from '../utils/foreignDefaults';
import {
  TransactionDraft, draftFromTransaction, isBookingKind, newTransactionDraft, setDraftKind, transactionDraftError, transactionPayload,
} from '../utils/transactionDraft';
import { PaymentMethodSelect } from './PaymentMethodSelect';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { ForeignCurrencyFields } from './ForeignCurrencyFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface TransactionFormModalProps {
  opened: boolean;
  tripId: string;
  /** 'booking': payments/refunds of one booking. 'trip': manual expenses and cash withdrawals. */
  mode: 'booking' | 'trip';
  /** Booking mode; defaults to the edited transaction's booking. */
  bookingId?: string;
  /** null = add a new transaction */
  transaction: TripTransaction | null;
  /** Kind for a new transaction; an edited one keeps its own. Defaults: payment (booking), expense (trip). */
  kind?: TransactionKind;
  /** The trip's ledger, for the default currency and the cash rate. */
  tripTransactions?: TripTransaction[];
  onClose: () => void;
  onSaved: () => void;
}

function formatTransactionDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Refund amounts come back positive; they are shown negative.
export function transactionSummary(t: TripTransaction): string {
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

const TITLES: Record<TransactionKind, string> = {
  payment: 'transaction', refund: 'refund', expense: 'expense', withdrawal: 'cash withdrawal',
};

const KIND_OPTIONS = [
  { label: 'Expense', value: 'expense' },
  { label: 'Cash withdrawal', value: 'withdrawal' },
];

const NO_ROWS: TripTransaction[] = [];

// "Total cost $13.94 = $13.53 + $0.41 FX fee"; null when there are no fees.
function totalCostLine(d: TransactionDraft): string | null {
  const fx = Number(d.money.fxFee) || 0;
  const other = Number(d.money.otherFees) || 0;
  if (fx <= 0 && other <= 0) return null;
  const tracked = d.kind === 'withdrawal' && d.withdrawalMode === 'track';
  const base = tracked ? 0 : Number(d.money.triad.usd) || 0;
  const parts: string[] = [];
  if (!tracked) parts.push(formatMoney(base));
  if (fx > 0) parts.push(`${formatMoney(fx)} FX fee`);
  if (other > 0) parts.push(`${formatMoney(other)} ${d.money.otherFeesLabel.trim() || 'other fees'}`);
  return `Total cost ${formatMoney(round2(base + fx + other))} = ${parts.join(' + ')}`;
}

export function TransactionFormModal({
  opened, tripId, mode, bookingId, transaction, kind, tripTransactions = NO_ROWS, onClose, onSaved,
}: TransactionFormModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const newKind = kind ?? (mode === 'trip' ? 'expense' : 'payment');
  const [draft, setDraft] = useState<TransactionDraft>(() => (transaction ? draftFromTransaction(transaction) : newTransactionDraft(newKind)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [cashMethodId, setCashMethodId] = useState<string | null>(null);
  const uid = useId();
  useReportNestedModal(opened);

  useEffect(() => {
    if (opened) {
      setDraft(transaction ? draftFromTransaction(transaction) : newTransactionDraft(newKind));
      setError(null);
      setConfirmingDelete(false);
    }
  }, [opened, transaction, newKind]);

  // Cash spent in a currency withdrawn on this trip defaults to that withdrawal's rate.
  const payingCash = Boolean(cashMethodId && draft.paymentMethod && 'id' in draft.paymentMethod && draft.paymentMethod.id === cashMethodId);
  useEffect(() => {
    if (!payingCash || draft.kind === 'withdrawal' || draft.money.triad.rate.trim()) return;
    const rate = cashWithdrawalRate(tripTransactions, draft.money.currency);
    if (rate === null) return;
    setDraft(prev => ({ ...prev, money: { ...prev.money, triad: editTriad(prev.money.triad, 'rate', String(rate)) } }));
  }, [payingCash, draft.kind, draft.money.currency, draft.money.triad.rate, tripTransactions]);

  const set = (patch: Partial<TransactionDraft>) => setDraft(prev => ({ ...prev, ...patch }));
  const setUsd = (value: string) => setDraft(prev => ({ ...prev, money: { ...prev.money, triad: editTriad(prev.money.triad, 'usd', value) } }));

  const booking = isBookingKind(draft.kind);
  const isRefund = draft.kind === 'refund';
  const noun = TITLES[draft.kind];
  const title = `${transaction ? 'Edit' : 'Add'} ${noun}`;
  const showLoyalty = draft.kind !== 'withdrawal' && Number(draft.points || 0) !== 0;
  const targetBookingId = bookingId ?? transaction?.bookingId ?? undefined;
  const usdComputed = computedField(draft.money.triad) === 'usd' && draft.money.currency !== '';
  const usdHint = usdComputed
    ? `= ${formatCurrency(Number(draft.money.triad.foreign), draft.money.currency)} × ${draft.money.triad.rate}`
    : undefined;
  const costLine = totalCostLine(draft);
  const onMethodsLoaded = (methods: PaymentMethod[]) => setCashMethodId(methods.find(m => m.isCash)?.id ?? null);

  const submit = async () => {
    const invalid = transactionDraftError(draft);
    if (invalid) {
      setError(invalid);
      return;
    }
    const payload = transactionPayload(draft, Boolean(transaction));
    try {
      setSaving(true);
      setError(null);
      if (mode === 'booking') {
        if (!targetBookingId) throw new Error('Missing booking');
        if (transaction) await tripApi.updateBookingTransaction(tripId, targetBookingId, transaction.id, payload);
        else await tripApi.addBookingTransaction(tripId, targetBookingId, payload);
      } else if (transaction) {
        await tripApi.updateTripTransaction(tripId, transaction.id, payload);
      } else {
        await tripApi.createTripTransaction(tripId, payload);
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${noun}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!transaction) return;
    try {
      setSaving(true);
      setError(null);
      await tripApi.deleteTripTransaction(tripId, transaction.id);
      onSaved();
    } catch (err) {
      setConfirmingDelete(false);
      setError(err instanceof Error ? err.message : `Failed to delete ${noun}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title={title} size="md" zIndex={300} fullScreen={isMobile} centered={!isMobile}>
      {transaction?.bookingId && <Text size="sm" fw={500}>{`${transaction.label} · ${transaction.categoryName}`}</Text>}
      {transaction && booking && <Text size="sm" c="dimmed" mb="sm">{transactionSummary(transaction)}</Text>}
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <Stack gap="xs">
        {mode === 'trip' && !transaction && (
          <SegmentedControl
            aria-label="Type" fullWidth data={KIND_OPTIONS} value={draft.kind}
            onChange={v => setDraft(prev => setDraftKind(prev, v as 'expense' | 'withdrawal'))}
          />
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-date`} label="Date" type="date" value={draft.transactionDate}
            onChange={e => set({ transactionDate: e.currentTarget.value })} />
          {draft.kind === 'expense' && (
            <ExpenseCategorySelect required value={draft.categoryId} onChange={categoryId => set({ categoryId })} />
          )}
        </SimpleGrid>
        {!booking && (
          <TextInput id={`${uid}-item`} label="Item / merchant" required value={draft.item}
            placeholder={draft.kind === 'withdrawal' ? undefined : 'e.g. Café de Flore'}
            onChange={e => set({ item: e.currentTarget.value })} />
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-cash`} label={booking ? `${isRefund ? 'Refund' : 'Amount'} (cash)` : 'Amount (USD)'}
            type="number" step="0.01" value={draft.money.triad.usd} onChange={e => setUsd(e.currentTarget.value)}
            description={usdHint}
            {...(usdComputed ? { 'data-computed': 'true', styles: { input: { backgroundColor: 'var(--mantine-color-gray-1)' } } } : {})} />
          {draft.kind !== 'withdrawal' && (
            <TextInput id={`${uid}-points`} label={booking ? `${isRefund ? 'Refund' : 'Amount'} (points)` : 'Points'}
              type="number" step="1" value={draft.points} onChange={e => set({ points: e.currentTarget.value })} />
          )}
        </SimpleGrid>
        {showLoyalty && (
          <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={loyaltyProgram => set({ loyaltyProgram })} />
        )}
        {showLoyalty && booking && !draft.loyaltyProgram && (
          <Text size="xs" c="dimmed">Leave empty to use the booking's program.</Text>
        )}
        <PaymentMethodSelect
          value={draft.paymentMethod} onChange={paymentMethod => set({ paymentMethod })} onLoaded={onMethodsLoaded}
          label={isRefund ? 'Refund to' : draft.kind === 'withdrawal' ? 'Withdrawn from' : undefined}
        />
        {draft.kind === 'withdrawal' && (
          <Radio.Group label="This cash" value={draft.withdrawalMode} onChange={v => set({ withdrawalMode: v as WithdrawalMode })}>
            <Stack gap={4} mt={4}>
              <Radio value="track" label="Track cash purchases" />
              <Radio value="spend" label="Count as spending" />
            </Stack>
            <Text size="xs" c="dimmed" mt={4}>
              {draft.withdrawalMode === 'track'
                ? 'Only the fees count now. Record what you buy with payment method Cash.'
                : "Don't also record purchases made with this cash."}
            </Text>
          </Radio.Group>
        )}
        <Textarea id={`${uid}-notes`} label="Notes" rows={3} placeholder="Optional, e.g. paste the fee/tax breakdown"
          value={draft.notes} onChange={e => set({ notes: e.currentTarget.value })} />
        <ForeignCurrencyFields
          value={draft.money} onChange={money => set({ money })} defaultCurrency={defaultForeignCurrency(tripTransactions)}
        />
        {costLine && <Text size="sm" fw={500}>{costLine}</Text>}
      </Stack>
      <Group mt="md" justify="space-between" gap="xs">
        <div>
          {transaction && mode === 'trip' && (confirmingDelete ? (
            <Group gap={4}>
              <Text size="sm">{`Delete this ${noun}?`}</Text>
              <Button size="compact-sm" color="red" onClick={remove} loading={saving}>Confirm</Button>
              <Button size="compact-sm" variant="default" onClick={() => setConfirmingDelete(false)}>Keep</Button>
            </Group>
          ) : (
            <Button variant="subtle" color="red" onClick={() => setConfirmingDelete(true)}>Delete</Button>
          ))}
        </div>
        <Group gap="xs">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>{transaction ? 'Save' : title}</Button>
        </Group>
      </Group>
    </Modal>
  );
}
```

Compared with Task 20: the `tripTransactions` prop, `totalCostLine`, the cash-rate effect (it only fills an empty rate, so it never overwrites what the user typed or a saved rate), the USD hint and shading, `onLoaded` on `PaymentMethodSelect` to find the Cash method, and `ForeignCurrencyFields` + the total line under Notes.

- [ ] **Step 6: Pass the ledger from the Expenses tab**

In `client/src/components/ExpensesTab.tsx`, add the prop to the modal:

```tsx
      <TransactionFormModal
        opened={modal.open}
        tripId={tripId}
        mode={modal.transaction?.bookingId ? 'booking' : 'trip'}
        transaction={modal.transaction}
        onClose={close}
        tripTransactions={rows ?? undefined}
        onSaved={saved}
      />
```

- [ ] **Step 7: Run the tests and type-check**

Run: `npx vitest --run client/src/__tests__/foreignDefaults.test.ts client/src/__tests__/TransactionFormModal.test.tsx client/src/__tests__/BookingTransactionList.test.tsx client/src/__tests__/ExpensesTab.test.tsx && npx tsc -p client/tsconfig.json --noEmit`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add client/src/utils/foreignDefaults.ts client/src/components/TransactionFormModal.tsx client/src/components/ExpensesTab.tsx client/src/__tests__/foreignDefaults.test.ts client/src/__tests__/TransactionFormModal.test.tsx vitest.config.ts
git commit -m "feat(expenses): foreign currency, fees and cash rate in the transaction modal" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---
### Task 27: Docs, spec reconciliation and full verification

**Files:**
- Modify: `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md`, `docs/ServerAPIUsage.md`, `docs/superpowers/specs/2026-12-01-trip-expenses-design.md`

- [ ] **Step 1: `docs/ServerAPIUsage.md`**

In **## Trips**, replace the `GET /trips/:tripId/bookings/:bookingId/transactions, …` entry with:

```markdown
- GET /trips/:tripId/transactions, POST …/transactions, PATCH …/transactions/:id, DELETE …/transactions/:id
  - Purpose: The trip ledger. GET returns every transaction on the trip (booking payments/refunds and manual rows) sorted by date, then creation, as `TripTransaction`: `{ id, tripId, bookingId, elementId, kind, item, label, categoryId, categoryName, categorySource, amountCash, amountPoints, loyaltyProgramId, loyaltyProgramName, transactionDate, notes, paymentMethodId, paymentMethodNickname, paymentMethodIsCash, foreignCurrency, foreignAmount, exchangeRate, fxFeeCash, otherFeesCash, otherFeesLabel, withdrawalMode, cost, createdAt, updatedAt }`. `label` is the item, or the booking's element names joined with " + " (else `Booking <confirmation>` / `Booking`); `categoryName` is 'Uncategorized' for an activity booking without a category; `cost` is amount + fees with the sign applied (a tracked withdrawal costs only its fees; refunds are negative).
  - POST creates a manual row: `kind` `'expense' | 'withdrawal'` (else 400 "kind must be 'expense' or 'withdrawal'"), `item` (1–120 chars), `categoryId` for expenses (an active family category other than Cash withdrawal, else 400 "Unknown category"; withdrawals always get Cash withdrawal), `withdrawalMode` `'track' | 'spend'` for withdrawals, plus the money fields below. Points on a manual row need a loyalty program (400 "Choose a loyalty program for the points").
  - PATCH updates any row on the trip; `kind` cannot change. Booking rows reject `item` and `categoryId` (400 "Booking transactions take their name and category from the booking"). DELETE returns 204. 404 "Transaction not found" when the row is not on the trip.
  - Money fields (both route families): `amountCash`, `amountPoints`, `transactionDate`, `notes`, `paymentMethodId` **or** `paymentMethodName`, `loyaltyProgramId` **or** `loyaltyProgramName` (a name matching no active entry case-insensitively creates one in the same DB transaction; both id and name → 400), `foreignCurrency` (3-letter ISO), `foreignAmount` (> 0) and `exchangeRate` (USD per 1 unit, > 0) — all three or none, and `|amountCash| ≈ foreignAmount × exchangeRate` within 0.01 + 0.005 × rate (400 otherwise) — `fxFeeCash`, `otherFeesCash` (≥ 0) and `otherFeesLabel` (≤ 60 chars).
  - Client helper: `tripApi.listTripTransactions`, `tripApi.createTripTransaction`, `tripApi.updateTripTransaction`, `tripApi.deleteTripTransaction`

- GET /trips/:tripId/bookings/:bookingId/transactions, POST …/transactions, PATCH …/transactions/:id, DELETE …/transactions/:id
  - Purpose: A booking's payments and refunds, in the `TripTransaction` shape above. POST/PATCH accept the money fields above. POST also accepts `kind` (`'payment' | 'refund'`, default payment); `kind` cannot change on PATCH; refund amounts are sent and returned positive (stored negative). Points without a loyalty program use the booking's program (null when the booking has none — shown as "Unknown program").
  - Client helper: `tripApi.listBookingTransactions`, `tripApi.addBookingTransaction`, `tripApi.updateBookingTransaction`, `tripApi.deleteBookingTransaction`
```

In the elements and bookings entries, replace every `loyaltyProgram` in the booking field lists with `loyaltyProgramId`/`loyaltyProgramName`, and add after the bookings `Purpose:` paragraph:

```markdown
  - Loyalty: bookings take `loyaltyProgramId` **or** `loyaltyProgramName` (create-on-save, as for transactions) and return `loyaltyProgramId` and `loyaltyProgramName`. The old `loyaltyProgram` text field is gone.
  - Category: flight, stay and car-rental bookings are categorised Flight, Lodging and Transit automatically and reject `categoryId` (400 "Category is set automatically for this booking"). Activity bookings (here and in the activity element's `booking` body) accept `categoryId` (an active family category other than Cash withdrawal, else 400 "Unknown category"; `null` = Uncategorized); without one, a new activity booking gets its kind's default (ticket → Tickets, tour → Activities / Entertainment, reservation → Food) and a rebook keeps the replaced booking's category. Bookings return `categoryId`.
```

In **## Payment Methods**, change the GET entry's shape to `{ id, nickname, archived, isCash, transactionCount, createdAt, updatedAt }` and add: `Each family has one built-in Cash method (isCash), created on first use; it cannot be renamed, archived or deleted (400 "The Cash payment method can't be changed").` Then add two sections after it:

```markdown
## Loyalty Programs

Family-scoped programs (e.g. "World of Hyatt"); any signed-in family member may manage them.

- GET /loyalty-programs?includeArchived=1
  - Purpose: Sorted by name as `{ id, name, archived, usageCount, createdAt, updatedAt }` (`usageCount` = bookings + transactions using it).
  - Client helper: `loyaltyProgramApi.list`
- POST /loyalty-programs — body `{ name }` (1–60 chars); 409 "A loyalty program with that name already exists". Client helper: `loyaltyProgramApi.create`
- PATCH /loyalty-programs/:id — body `{ name?, archived? }`; same 409. Client helper: `loyaltyProgramApi.update`
- DELETE /loyalty-programs/:id — 204 when unused; 409 "Loyalty program is used N times. Archive it instead." Client helper: `loyaltyProgramApi.remove`

---

## Expense Categories

Family-scoped, ordered categories. Seeded per family: Flight, Lodging, Transit, Food, Parking, Gas, Activities / Entertainment, Tickets, Gifts / Shopping, Fees, Cash withdrawal, Other. Flight, Lodging, Transit and Cash withdrawal are built-in (`systemKey`): they can be reordered but not renamed, archived or deleted (400 "Built-in categories can't be changed").

- GET /expense-categories?includeArchived=1
  - Purpose: Sorted by position as `{ id, name, position, systemKey, archived, transactionCount, createdAt, updatedAt }`.
  - Client helper: `expenseCategoryApi.list`
- POST /expense-categories — body `{ name }`, appended at the end; 409 "A category with that name already exists". Client helper: `expenseCategoryApi.create`
- PATCH /expense-categories/:id — body `{ name?, archived?, position? }` (`position` moves it, shifting the others). Client helper: `expenseCategoryApi.update`
- DELETE /expense-categories/:id — 204 when unused; 409 "Category is used by N transactions. Archive it instead." Client helper: `expenseCategoryApi.remove`

---
```

- [ ] **Step 2: `client/src/APIUsage.md`**

In **### Trip tracking**, replace the `listBookingTransactions, …` bullet with:

```markdown
- `listTripTransactions`:
  - client/src/components/ExpensesTab.tsx (ledger, summary, and the rows passed to `TransactionFormModal` for the default currency and cash rate)
  - client/src/pages/TripDetailPage.tsx (USD total on the Expenses tab label)
- `createTripTransaction`, `updateTripTransaction`, `deleteTripTransaction`:
  - client/src/components/TransactionFormModal.tsx (trip mode: expenses and cash withdrawals; payload from `transactionPayload` in `utils/transactionDraft.ts`)
- `listBookingTransactions`, `deleteBookingTransaction`:
  - client/src/components/BookingTransactionList.tsx (rendered inside `BookingBlock.tsx`, `BookingHistory.tsx` and `BookingPaymentsTab.tsx`)
- `addBookingTransaction`, `updateBookingTransaction`:
  - client/src/components/TransactionFormModal.tsx (booking mode, opened from `BookingTransactionList.tsx` and from booking rows in `ExpensesTab.tsx`; `kind` `payment` or `refund` on add only)
```

Change every `paymentMethodId` mention in the `firstTransaction` and cancel/rebook bullets to "`paymentMethodId` or `paymentMethodName`", and in the stay/car/activity payload bullets mention `loyaltyProgramId` / `loyaltyProgramName` (from `loyaltyProgramPayload` in `utils/pickerValue.ts`) and, for activities, `categoryId` (sent only when the user changed it).

Replace the **### Payment methods** section with:

```markdown
### Payment methods (`client/src/api/paymentMethodApi.ts`)
- `paymentMethodApi.list`:
  - client/src/components/PaymentMethodSelect.tsx
  - client/src/components/SettingsPaymentMethods.tsx
  - client/src/components/ExpensesTab.tsx (Payment method filter)
- `paymentMethodApi.create`, `paymentMethodApi.update`, `paymentMethodApi.remove`:
  - client/src/components/SettingsPaymentMethods.tsx (forms create new methods by sending `paymentMethodName`; see `CreatableAutocomplete`)

### Loyalty programs (`client/src/api/loyaltyProgramApi.ts`)
- `loyaltyProgramApi.list`:
  - client/src/components/LoyaltyProgramSelect.tsx
  - client/src/components/SettingsLoyaltyPrograms.tsx
- `loyaltyProgramApi.create`, `loyaltyProgramApi.update`, `loyaltyProgramApi.remove`:
  - client/src/components/SettingsLoyaltyPrograms.tsx

### Expense categories (`client/src/api/expenseCategoryApi.ts`)
- `expenseCategoryApi.list`:
  - client/src/components/ExpenseCategorySelect.tsx
  - client/src/components/SettingsExpenseCategories.tsx
  - client/src/components/ExpensesTab.tsx (Category filter and summary order)
- `expenseCategoryApi.create`, `expenseCategoryApi.update`, `expenseCategoryApi.remove`:
  - client/src/components/SettingsExpenseCategories.tsx
```

- [ ] **Step 3: `client/src/components/ComponentUsage.md`**

Replace the `BookingTransactionList` and `TransactionFormModal` entries, and add the new components after them:

```markdown
### BookingTransactionList
**Used in:**
  - `BookingBlock`
  - `BookingHistory` (previous bookings)
  - `BookingPaymentsTab`

Lists/removes a booking's transactions (date, foreign/fees line, amount, points with their program, payment method; refunds get a Refund badge and show negative); "+ Transaction" or "+ Refund" (`addKind`) and edit open `TransactionFormModal` in booking mode. Reports its transaction count via `onCountChange` and whether the modal is open via `onEditingChange`.

### TransactionFormModal
**Used in:**
  - `BookingTransactionList` (`mode="booking"`)
  - `ExpensesTab` (`mode="trip"` for expenses and withdrawals; booking rows open in booking mode)

Add/edit modal (full screen on mobile). Trip mode: Expense | Cash withdrawal switch (add only), Date, Category, Item / merchant, Amount (USD), Points + Loyalty program, Payment method (or "Withdrawn from"), Track cash purchases / Count as spending, Notes, and Delete with inline confirm. Booking mode: payment/refund amounts, loyalty program (empty = the booking's), payment method ("Refund to"), notes; the edit subtitle shows the booking label and category. Both modes end with `ForeignCurrencyFields` and a "Total cost" line when there are fees. Reports itself open through `NestedModalContext`.

### ForeignCurrencyFields
**Used in:**
  - `TransactionFormModal`

Collapsible "Foreign currency & fees" panel: Currency, Foreign amount, Rate (USD per unit), FX fee, Other fees and label, "Clear foreign details". Any two of foreign amount, rate and USD compute the third (`editTriad`); the computed one is shaded.

### CreatableAutocomplete
**Used in:**
  - `PaymentMethodSelect`
  - `LoyaltyProgramSelect`

Type to pick an entry; text matching none shows "✚ New … will be created on save" and is sent as a name.

### LoyaltyProgramSelect
**Used in:**
  - `TransactionFormModal`, `BookingFields`, `NewBookingFields`, `LodgingDetailsTab`, `CarDetailsTab`, `ActivityForm`

### ExpenseCategorySelect
**Used in:**
  - `TransactionFormModal` (expenses)
  - `ActivityForm` (activity booking category)

### ExpensesTab
**Used in:**
  - `src/pages/TripDetailPage` (Expenses tab)

Loads the trip ledger, categories and payment methods; Category / Payment method / Sort toolbar and "Add expense"; feeds the filtered rows to `ExpenseLedger` and `ExpenseSummary`; opens `TransactionFormModal`.

### ExpenseLedger
**Used in:**
  - `ExpensesTab`

Table (Date, Item, Category, Amount, Payment method, Notes, total footer) or, on small screens, cards grouped by day. Booking rows show 🔗 and "Open booking".

### ExpenseSummary
**Used in:**
  - `ExpensesTab`

Totals by category, points per program, and cash on hand per currency for tracked withdrawals; collapsed to the total and points chips on small screens.

### SettingsLoyaltyPrograms, SettingsExpenseCategories
**Used in:**
  - `AppRoutes` at `/settings/loyalty-programs` and `/settings/expense-categories` (nav in `SplitRailLayout`)
```

- [ ] **Step 4: Reconcile the spec with what was built**

In `docs/superpowers/specs/2026-12-01-trip-expenses-design.md`:

1. §1.1 rules — replace "`amount_points ≠ 0` requires `loyalty_program_id` on create/update." with: "`amount_points ≠ 0` on a manual row requires `loyalty_program_id`. A booking row without one uses the booking's program, and stays null when the booking has none (shown as "Unknown program")."
2. §1.1 migration step 4 — append: "SQLite cannot drop a referenced column without rebuilding `bookings`, so down clears `bookings.loyalty_program_id` and `bookings.category_id` and keeps the `loyalty_programs` and `expense_categories` tables."
3. §2.1 activity bullet — after "Activity create/update accept `categoryId`" add "(so does `POST /bookings` for an activity booking; a rebook keeps the replaced booking's category)".
4. §6 Phases — move "withdrawals" from phase 5 to phase 4 ("…manual expense and cash withdrawal add/edit in USD") and make phase 5 "Foreign currency and fees (form panel, ledger line, cash rate default)". Cash on hand ships with the summary in phase 4.

- [ ] **Step 5: Full verification**

Run each and confirm the expected result before moving on:

```bash
npx tsc -p tsconfig.build.json --noEmit     # no errors
npx tsc -p client/tsconfig.json --noEmit     # no errors
npm test                                     # all suites pass
node server/migrations/run-migrations.cjs status   # 20261201_02_trip_transactions applied
```

If a suite fails, fix the cause (do not skip tests) and re-run.

- [ ] **Step 6: Browser smoke test (1440×900 and 390×844)**

Start the dev servers (`npm run dev`; client on port 5173) and, signed in as a family member, on a trip that has a stay paid partly with points:

1. Expenses tab label shows the total; the stay's payment shows 🔗, and "Open booking" switches to Itinerary with the stay open.
2. Add expense "Compass Cafe", Food, $6.28, typing a new payment method "Visa 2002" — the "will be created on save" hint shows; after saving, the method appears in Settings → Payment methods.
3. Add expense "Café de Flore": open Foreign currency & fees, EUR, 12.50 × 1.0824 → USD 13.53 (shaded, `= €12.50 × 1.0824`); FX fee 0.41 → "Total cost $13.94 = $13.53 + $0.41 FX fee". The ledger row shows `$13.94` and `€12.50 @ 1.0824 = $13.53 + $0.41 FX fee`.
4. Edit it, change Amount (USD) to 14 → Rate becomes 1.12; save.
5. Add a cash withdrawal (Track cash purchases) €200 @ 1.081 with Other fees 5 "ATM fee"; add expense "Market" paid with Cash in EUR — the rate defaults to 1.081. Summary → Cash on hand shows Withdrawn €200.00, Spent (Cash) €30.00 (for a €30 purchase), Unaccounted €170.00.
6. Points: the stay's points appear under its loyalty program in Points; points on another program are listed separately.
7. Filters: Category = Food narrows ledger and summary; Sort Amount ↓ reorders.
8. At 390×844: summary collapsed (total + points chips, "Summary" expands); ledger cards grouped by day; the modal is full screen; nothing overflows horizontally.
9. `?tab=packing` opens Packing directly; switching tabs updates the URL.

- [ ] **Step 7: Commit**

```bash
git add client/src/APIUsage.md client/src/components/ComponentUsage.md docs/ServerAPIUsage.md docs/superpowers/specs/2026-12-01-trip-expenses-design.md
git commit -m "docs: trip expenses API, components and spec reconciliation" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```
