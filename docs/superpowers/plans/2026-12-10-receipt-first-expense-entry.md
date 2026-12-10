# Receipt-First Expense Entry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a manual trip expense or cash withdrawal be saved on a phone with only receipt data (foreign amount, no USD). Such rows are flagged "Needs attention" until reconciled. The plan also adds tips (included, separate charge, cash), fee refund tracking, a trip default currency and per-currency cash on hand.

**Architecture:**
- **Server:** the SQLite `transactions` table gains columns. `TransactionRepository` learns these rules:
  - USD pending: a foreign amount with no rate.
  - The read-time cash rate.
  - Tips: linked child rows.
  - Fee refund statuses.

  A pure `cashOnHand` util plus a small repository and router serve per-currency cash balances. A vendor list endpoint feeds the type-ahead.
- **Client:**
  - `TransactionFormModal` becomes a dispatcher. Booking rows go to `BookingTransactionModal` (today's form, moved). Manual rows go to a new receipt-first `ManualTransactionModal`, built from small field components and a pure `entryDraft` model.
  - The Expenses tab gains a trip currency select, a needs-attention filter chip, a cash chip with a drawer, tip nesting and footer lines.

**Tech Stack:** Node + Express + SQLite (`sqlite`/`sqlite3`), TypeScript, React 18 + Mantine 8, Vitest + Testing Library + supertest.

**Spec:** `docs/superpowers/specs/2026-12-10-receipt-first-expense-entry-design.md`

---

## Conventions used by every task

- Work in the repo root: `/config/.paseo/worktrees/0zd8zt0o/icky-liger` (branch `mobile-expense-entry`).
- Run one test file: `npx vitest --run <path>`. Server tests (`server/**/*.test.ts`) are picked up automatically. **Client test files must be listed in the `include` array of `vitest.config.ts`.** Every task that adds a client test file adds it there in the same step.
- Type-check:
  - server: `npx tsc -p tsconfig.build.json --noEmit`
  - client: `npx tsc -p client/tsconfig.json --noEmit`

  The client check has pre-existing errors. Compare the error **count** to the Task 0 baseline. It must not grow.
- The repo is ESM (`"type": "module"`), so migrations are `.cjs` files in `server/migrations/migrations/`.
- `server/index.ts` runs `getDb()`, which execs every `SCHEMAS` string in `server/db.ts`, **before** migrations. Never add an index on a column that a migration adds to an existing table. New tables use `CREATE TABLE IF NOT EXISTS` in `db.ts`.
- Fresh databases mark every migration as executed, so `server/db.ts` must contain every new column too.
- Commit after every task with the message shown, ending with the trailer:
  `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`
- Money: USD rounded with `round2`, rates with `round6`. Refund amounts are positive in the API and stored negative.

## Deviations from the spec (decided while planning)

1. `parent_transaction_id` has **no foreign key**. `TransactionRepository.deleteTransaction` deletes the tip together with its parent. Reason: SQLite can't `DROP COLUMN` a column that is used in a foreign key, so the down migration could not remove it. The behaviour is the same as `ON DELETE CASCADE`.
2. Cash on hand also subtracts Cash-method **booking payments** (spec §1.9 listed expenses and refunds only). Paying a booking in cash spends cash just the same.
3. Vendors come from manual **expenses** only. Withdrawals are excluded because their category is the system "Cash withdrawal", which must never be pre-filled into an expense.
4. Spec §3.1 keeps one `TransactionFormModal` shell. The plan instead makes it a thin **dispatcher**: manual rows go to a new `ManualTransactionModal`, built on a new pure `entryDraft.ts` model; booking rows go to `BookingTransactionModal` (today's form, moved unchanged). `transactionDraft.ts` and `moneyDraft.ts` stay for booking rows. The callers' props don't change.
5. Changing the **Trip currency** select also sets the currency of the next new entry (`currencyOverride` in `ExpensesTab`). Otherwise the last-created-row rule would ignore the change. The override is cleared after a manual save, so the rule applies again from then on.
6. `cashWithdrawalRate` (client) stays for the booking form's Cash auto-fill. Manual rows use the server's cash rate and only show it as a hint (`cashRateHint` in `entryCurrency.ts`).
7. The "not yet in USD" footer line (`pendingLine`) counts pending **expenses** only. Pending withdrawals don't count as spending, so they are left out.
8. "USD not entered" appears under the item name in both the table and the cards, not only in the mobile meta line.
9. The "Needs attention" chip stays visible while its filter is on, even when the count drops to 0, so the filter can be turned off.

## File map

**Server**

| File | Change |
|---|---|
| `server/utils/transactionRules.ts` (+ `.test.ts`) | `RefundStatus`. `moneyError` handles USD pending, bank and ATM fees and the included tip. `costOf` takes an object and skips refunded or expected fees. |
| `server/utils/cashRate.ts` (+ `.test.ts`) | New. Pure lookup of the cash rate for a Cash-paid foreign row (spec §1.3). |
| `server/migrations/migrations/20261210_01_receipt_first_entry.cjs` | New. Adds columns to transactions, payment_methods and trips, and creates trip_cash_entries. |
| `server/__tests__/receipt-first-migration.test.ts` | New. Migration up, idempotent and down. |
| `server/db.ts` | Fresh schema: the same columns plus `trip_cash_entries`. |
| `server/__tests__/trip-transactions-schema.test.ts` | Column list for the new columns. |
| `server/repositories/transactionRepository.ts` | Rewritten: new fields, pending, cash rate, tips, refunds, needs attention. |
| `server/repositories/transactionRepository.receipt.test.ts` | New. Repository behaviour. |
| `server/repositories/transactionRepository.test.ts` | Two withdrawal expectations change. |
| `server/repositories/paymentMethodRepository.ts`, `server/routes/paymentMethodRoutes.ts` | Refund flags and `cashId()`. |
| `server/repositories/tripRepository.ts`, `server/routes/tripRoutes.ts` | `defaultCurrency`. |
| `server/utils/cashOnHand.ts` (+ `.test.ts`) | New. Pure balance per currency. |
| `server/repositories/cashOnHandRepository.ts` | New. Start entries, counting cash, removing entries. |
| `server/routes/tripCashRoutes.ts` | New. `/api/trips/:tripId/cash…` |
| `server/repositories/expenseVendorRepository.ts`, `server/routes/expenseVendorRoutes.ts` | New. `GET /api/expense-vendors`. |
| `server/routes.ts`, `server/utils/httpErrors.ts` | Mount the new routers and map the new error class. |
| `server/__tests__/receiptEntry.routes.test.ts` | New. HTTP coverage. |

**Client**

| File | Change |
|---|---|
| `client/src/types/trip.ts` | New fields and types. |
| `client/src/test-utils/transactions.ts` | Fixture defaults for the new fields. |
| `client/src/api/expenseVendorApi.ts` | New. |
| `client/src/api/tripApi.ts` | Cash endpoints. |
| `client/src/api/paymentMethodApi.ts` | Refund flags on `update`. |
| `client/src/utils/currencies.ts` | `currencyOptionsWithUsd`. |
| `client/src/utils/entryCurrency.ts` (+ test) | New. Default entry currency and the cash-rate hint. |
| `client/src/utils/entryDraft.ts` (+ test) | New. Draft model, validation and payload for manual rows. |
| `client/src/utils/expenseFormat.ts` (+ test) | Fee refund suffixes, `withdrawalLine`, `tipLine`, `monthDay`. |
| `client/src/utils/expenseSummary.ts` (+ test) | Remove `cashOnHand`. Add the needs-attention filter, `ledgerRows`, `pendingLine` and `awaitingRefundLine`. |
| `client/src/components/BookingTransactionModal.tsx` | New. Today's booking-mode form, moved out of `TransactionFormModal`. |
| `client/src/components/TransactionFormModal.tsx` | Dispatcher. |
| `client/src/components/RefundStatusSelect.tsx`, `VendorAutocomplete.tsx`, `EntryAmountFields.tsx`, `TipFields.tsx`, `StatementDetails.tsx`, `WithdrawalFields.tsx` | New field components. |
| `client/src/components/ManualTransactionModal.tsx`, `client/src/__tests__/ManualTransactionModal.test.tsx` | New. Receipt-first form. |
| `client/src/components/ExpenseLedger.tsx`, `ExpenseSummary.tsx` (+ tests) | Attention icon, pending amounts, tips and footer lines. |
| `client/src/components/CashOnHandDrawer.tsx`, `client/src/__tests__/CashOnHandDrawer.test.tsx` | New. |
| `client/src/components/ExpensesTab.tsx` (+ test) | Trip currency, chips, drawer and tips. |
| `client/src/components/SettingsPaymentMethods.tsx` (+ test) | Refund checkboxes. |
| `client/src/__tests__/TransactionFormModal.test.tsx` | Trip-mode tests move out. Foreign-currency tests switch to booking mode. |
| `vitest.config.ts` | New client test files. |
| `docs/ServerAPIUsage.md`, `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md` | Docs. |

---

## Task 0: Install and record baselines

**Files:** none changed.

- [ ] **Step 1: Install dependencies**

Run: `npm ci && npm --prefix client ci`
Expected: both finish without errors.

- [ ] **Step 2: Record baselines**

Run:
```bash
npx vitest --run 2>&1 | tail -5
npx tsc -p tsconfig.build.json --noEmit 2>&1 | grep -c "error TS"
npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"
```
Write down:
- the passing and failing test counts;
- the server tsc error count (expected 0);
- the client tsc error count (around 93).

Later tasks compare against these numbers. Any test that already fails here is pre-existing and not yours to fix.

---

## Task 1: Money rules and cash-rate lookup

**Files:**
- Modify: `server/utils/transactionRules.ts`
- Modify: `server/utils/transactionRules.test.ts`
- Create: `server/utils/cashRate.ts`
- Create: `server/utils/cashRate.test.ts`

- [ ] **Step 1: Update the rules tests**

Replace the whole of `server/utils/transactionRules.test.ts` with:

```ts
import { describe, it, expect } from 'vitest';
import { CostFields, MoneyFields, costOf, moneyError, round2, round6 } from './transactionRules';

const base: MoneyFields = {
  kind: 'expense', amountCash: 10, amountPoints: 0,
  foreignCurrency: null, foreignAmount: null, exchangeRate: null,
  fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null, withdrawalMode: null,
  bankFeeCash: 0, atmFeeForeign: null, includedTip: null,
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
    expect(moneyError({ ...base, bankFeeCash: -1 })).toBe('Fees must be 0 or more');
    expect(moneyError({ ...base, otherFeesLabel: 'x'.repeat(61) })).toBe('Fee label must be 60 characters or fewer');
  });

  it('allows an ATM fee on withdrawals only and an included tip on expenses only', () => {
    const w: MoneyFields = { ...base, kind: 'withdrawal', withdrawalMode: 'track' };
    expect(moneyError({ ...w, atmFeeForeign: 5 })).toBeNull();
    expect(moneyError({ ...w, atmFeeForeign: -1 })).toBe('Fees must be 0 or more');
    expect(moneyError({ ...base, atmFeeForeign: 5 })).toBe('Only a cash withdrawal has an ATM fee');
    expect(moneyError({ ...base, includedTip: 2 })).toBeNull();
    expect(moneyError({ ...base, includedTip: -2 })).toBe('Tip must be 0 or more');
    expect(moneyError({ ...w, includedTip: 2 })).toBe('Only an expense has a tip');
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

  it('allows a manual row to be USD pending: foreign amount, no rate, no USD', () => {
    const pending = { ...base, amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null };
    expect(moneyError(pending)).toBeNull();
    expect(moneyError({ ...pending, kind: 'withdrawal', withdrawalMode: 'track' })).toBeNull();
    expect(moneyError({ ...pending, amountCash: 5 })).toBe('Enter the foreign currency, amount and exchange rate together');
    expect(moneyError({ ...base, foreignCurrency: 'SGD' })).toBe('Enter the foreign currency, amount and exchange rate together');
    expect(moneyError({ ...base, foreignAmount: 5 })).toBe('Enter the foreign currency, amount and exchange rate together');
    expect(moneyError({ ...base, exchangeRate: 1.2 })).toBe('Enter the foreign currency, amount and exchange rate together');
  });

  it('keeps booking rows all-or-nothing', () => {
    const pending = { ...base, kind: 'payment' as const, amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null };
    expect(moneyError(pending)).toBe('Transaction must have a non-zero amountCash or amountPoints');
    expect(moneyError({ ...pending, amountCash: 13 })).toBe('Enter the foreign currency, amount and exchange rate together');
  });

  it('allows for the foreign amount being recorded to cents', () => {
    const kwd = { ...base, amountCash: 1.02, foreignCurrency: 'KWD', foreignAmount: 0.31, exchangeRate: 3.25 };
    expect(moneyError(kwd)).toBeNull();
    expect(moneyError({ ...kwd, amountCash: 1.2 })).toBe('The USD amount does not match the foreign amount × exchange rate');
  });

  it('compares refunds by absolute amount', () => {
    expect(moneyError({ ...base, kind: 'refund', amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824 })).toBeNull();
  });
});

describe('costOf', () => {
  const c: CostFields = {
    kind: 'expense', usd: 13.53, fxFeeCash: 0.41, fxFeeRefund: 'none', bankFeeCash: 0, bankFeeRefund: 'none',
    atmFeeCash: null, atmFeeRefund: 'none', otherFeesCash: 5, withdrawalMode: null,
  };

  it('adds fees to the USD amount', () => {
    expect(costOf(c)).toBe(18.94);
    expect(costOf({ ...c, kind: 'refund', usd: -20, fxFeeCash: 0, otherFeesCash: 0 })).toBe(-20);
  });

  it('counts only fees for a tracked withdrawal', () => {
    const w: CostFields = { ...c, kind: 'withdrawal', usd: 200, fxFeeCash: 1.5, withdrawalMode: 'track' };
    expect(costOf(w)).toBe(6.5);
    expect(costOf({ ...w, withdrawalMode: 'spend' })).toBe(206.5);
    expect(costOf({ ...w, atmFeeCash: 3.72, bankFeeCash: 5 })).toBe(15.22);
  });

  it('leaves out fees whose refund is expected or done', () => {
    const w: CostFields = { ...c, kind: 'withdrawal', usd: 200, fxFeeCash: 1, otherFeesCash: 0, withdrawalMode: 'track', atmFeeCash: 3.72, bankFeeCash: 5 };
    expect(costOf({ ...w, atmFeeRefund: 'expected' })).toBe(6);
    expect(costOf({ ...w, bankFeeRefund: 'refunded', fxFeeRefund: 'expected' })).toBe(3.72);
  });
});
```

- [ ] **Step 2: Write the cash-rate tests**

Create `server/utils/cashRate.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { cashRateFor, WithdrawalRate } from './cashRate';

const w = (date: string, rate: number, createdAt = `${date} 10:00:00`, currency = 'SGD'): WithdrawalRate => ({ currency, rate, date, createdAt });

describe('cashRateFor', () => {
  const withdrawals = [w('2026-12-12', 0.74), w('2026-12-14', 0.745), w('2026-12-14', 0.746, '2026-12-14 12:00:00'), w('2026-12-14', 0.5, '2026-12-14 13:00:00', 'THB')];

  it('uses the latest withdrawal on or before the date, latest created on a tie', () => {
    expect(cashRateFor('SGD', '2026-12-14', withdrawals, new Map())).toEqual({ rate: 0.746, date: '2026-12-14' });
    expect(cashRateFor('SGD', '2026-12-13', withdrawals, new Map())).toEqual({ rate: 0.74, date: '2026-12-12' });
  });

  it('falls back to the earliest withdrawal after the date', () => {
    expect(cashRateFor('SGD', '2026-12-10', withdrawals, new Map())).toEqual({ rate: 0.74, date: '2026-12-12' });
  });

  it('then to the starting cash rate, else null', () => {
    expect(cashRateFor('EUR', '2026-12-10', withdrawals, new Map([['EUR', 1.08]]))).toEqual({ rate: 1.08, date: null });
    expect(cashRateFor('EUR', '2026-12-10', withdrawals, new Map())).toBeNull();
  });
});
```

- [ ] **Step 3: Run the tests and check they fail**

Run: `npx vitest --run server/utils/transactionRules.test.ts server/utils/cashRate.test.ts`
Expected: FAIL. The cash-rate file can't resolve `./cashRate`. The rules tests fail on the new expectations.

- [ ] **Step 4: Rewrite `server/utils/transactionRules.ts`**

Replace the whole file with:

```ts
export type TransactionKind = 'payment' | 'refund' | 'expense' | 'withdrawal';
export type WithdrawalMode = 'track' | 'spend';
export type RefundStatus = 'none' | 'expected' | 'refunded';
export const REFUND_STATUSES: readonly RefundStatus[] = ['none', 'expected', 'refunded'];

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
  /** USD. */
  bankFeeCash: number;
  /** Withdrawals only, in the row's currency. */
  atmFeeForeign: number | null;
  /** Expenses only, informational, in the row's currency. */
  includedTip: number | null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isManual = (kind: TransactionKind) => kind === 'expense' || kind === 'withdrawal';
const TRIPLE = 'Enter the foreign currency, amount and exchange rate together';

// Returns an error message, or null when the fields are consistent (trip-expenses spec §1.1, receipt-first spec §1.2).
export function moneyError(m: MoneyFields): string | null {
  if (!isNum(m.amountCash)) return 'Amount must be a number';
  if (!Number.isInteger(m.amountPoints)) return 'Points must be a whole number';
  if (m.kind === 'refund' && (m.amountCash < 0 || m.amountPoints < 0)) return 'Refund amounts must be 0 or more';
  if (isManual(m.kind) && (m.amountCash < 0 || m.amountPoints < 0)) return 'Amounts must be 0 or more';
  // USD pending: a manual row with a foreign amount whose rate is not known yet.
  const pending = isManual(m.kind) && m.foreignCurrency !== null && isNum(m.foreignAmount) && m.foreignAmount > 0 && m.exchangeRate === null;
  if (m.kind === 'withdrawal') {
    if (m.amountPoints !== 0) return 'A cash withdrawal has no points';
    if (!(m.amountCash > 0) && !pending) return 'Enter the amount withdrawn';
    if (m.withdrawalMode !== 'track' && m.withdrawalMode !== 'spend') return "withdrawalMode must be 'track' or 'spend'";
  } else {
    if (m.withdrawalMode !== null) return 'Only a cash withdrawal has a withdrawal mode';
    if (m.amountCash === 0 && m.amountPoints === 0 && !pending) return 'Transaction must have a non-zero amountCash or amountPoints';
  }
  if (![m.fxFeeCash, m.otherFeesCash, m.bankFeeCash].every(f => isNum(f) && f >= 0)) return 'Fees must be 0 or more';
  if (m.atmFeeForeign !== null) {
    if (m.kind !== 'withdrawal') return 'Only a cash withdrawal has an ATM fee';
    if (!isNum(m.atmFeeForeign) || m.atmFeeForeign < 0) return 'Fees must be 0 or more';
  }
  if (m.includedTip !== null) {
    if (m.kind !== 'expense') return 'Only an expense has a tip';
    if (!isNum(m.includedTip) || m.includedTip < 0) return 'Tip must be 0 or more';
  }
  if (m.otherFeesLabel !== null && m.otherFeesLabel.length > 60) return 'Fee label must be 60 characters or fewer';

  if (isManual(m.kind)) {
    if ((m.foreignCurrency === null) !== (m.foreignAmount === null)) return TRIPLE;
    if (m.foreignCurrency === null) return m.exchangeRate === null ? null : TRIPLE;
    if (!/^[A-Z]{3}$/.test(m.foreignCurrency)) return 'Currency must be a 3-letter code';
    if (!isNum(m.foreignAmount) || m.foreignAmount <= 0) return 'Foreign amount must be more than 0';
    if (m.exchangeRate === null) return m.amountCash === 0 ? null : TRIPLE;
  } else {
    const setCount = [m.foreignCurrency, m.foreignAmount, m.exchangeRate].filter(v => v !== null).length;
    if (setCount === 0) return null;
    if (setCount !== 3) return TRIPLE;
    if (!/^[A-Z]{3}$/.test(m.foreignCurrency!)) return 'Currency must be a 3-letter code';
    if (!isNum(m.foreignAmount) || m.foreignAmount <= 0) return 'Foreign amount must be more than 0';
  }
  if (!isNum(m.exchangeRate) || m.exchangeRate <= 0) return 'Exchange rate must be more than 0';
  // Foreign amounts are recorded to cents, so the product can drift by up to half a cent of foreign currency.
  const tolerance = 0.01 + m.foreignAmount! * 0.000001 + 0.005 * m.exchangeRate;
  if (Math.abs(Math.abs(m.amountCash) - m.foreignAmount! * m.exchangeRate) > tolerance) {
    return 'The USD amount does not match the foreign amount × exchange rate';
  }
  return null;
}

export interface CostFields {
  kind: TransactionKind;
  /** Signed USD amount (refunds negative); 0 while USD pending. */
  usd: number;
  fxFeeCash: number;
  fxFeeRefund: RefundStatus;
  bankFeeCash: number;
  bankFeeRefund: RefundStatus;
  /** null while the ATM fee's USD value is unknown. */
  atmFeeCash: number | null;
  atmFeeRefund: RefundStatus;
  otherFeesCash: number;
  withdrawalMode: WithdrawalMode | null;
}

const counted = (fee: number | null, status: RefundStatus) => (status === 'none' ? fee ?? 0 : 0);

// Signed USD cost (receipt-first spec §1.6): a fee counts only while no refund is expected or received.
export function costOf(c: CostFields): number {
  const fees = counted(c.fxFeeCash, c.fxFeeRefund) + counted(c.bankFeeCash, c.bankFeeRefund)
    + counted(c.atmFeeCash, c.atmFeeRefund) + c.otherFeesCash;
  const base = c.kind === 'withdrawal' && c.withdrawalMode === 'track' ? 0 : c.usd;
  return round2(base + fees);
}
```

- [ ] **Step 5: Create `server/utils/cashRate.ts`**

```ts
// A tracked withdrawal's rate: cash bought then is spent at that rate.
export interface WithdrawalRate {
  currency: string;
  rate: number;
  /** YYYY-MM-DD */
  date: string;
  createdAt: string;
}

export interface CashRate {
  rate: number;
  /** Date of the withdrawal it came from; null for a starting-cash rate. */
  date: string | null;
}

// Spec §1.3: latest withdrawal on or before `date`, else the earliest after it, else the starting cash rate.
export function cashRateFor(
  currency: string, date: string, withdrawals: WithdrawalRate[], startRates: Map<string, number>,
): CashRate | null {
  let before: WithdrawalRate | null = null;
  let after: WithdrawalRate | null = null;
  for (const w of withdrawals) {
    if (w.currency !== currency) continue;
    if (w.date <= date) {
      if (!before || w.date > before.date || (w.date === before.date && w.createdAt >= before.createdAt)) before = w;
    } else if (!after || w.date < after.date || (w.date === after.date && w.createdAt < after.createdAt)) {
      after = w;
    }
  }
  const pick = before ?? after;
  if (pick) return { rate: pick.rate, date: pick.date };
  const start = startRates.get(currency);
  return start !== undefined ? { rate: start, date: null } : null;
}
```

- [ ] **Step 6: Run the tests and check they pass**

Run: `npx vitest --run server/utils/transactionRules.test.ts server/utils/cashRate.test.ts`
Expected: PASS.

`transactionRepository.ts` still calls the old `costOf` and `moneyError`, so the server tsc fails until Task 3. That is expected.

- [ ] **Step 7: Commit**

```bash
git add server/utils/transactionRules.ts server/utils/transactionRules.test.ts server/utils/cashRate.ts server/utils/cashRate.test.ts
git commit -m "feat(server): USD-pending money rules, fee refunds in cost, cash-rate lookup" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 2: Schema — migration, fresh schema, schema test

**Files:**
- Create: `server/migrations/migrations/20261210_01_receipt_first_entry.cjs`
- Create: `server/__tests__/receipt-first-migration.test.ts`
- Modify: `server/db.ts` (`trips` CREATE TABLE ~231, `payment_methods` ~429, `transactions` ~465-492, index list ~640-651)
- Modify: `server/__tests__/trip-transactions-schema.test.ts`

- [ ] **Step 1: Write the migration test**

Create `server/__tests__/receipt-first-migration.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261210_01_receipt_first_entry.cjs';

async function baseDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE trips (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE payment_methods (id TEXT PRIMARY KEY, nickname TEXT);
    CREATE TABLE transactions (id TEXT PRIMARY KEY, trip_id TEXT, kind TEXT, amount_cash DECIMAL);
    INSERT INTO trips VALUES ('t1', 'Trip');
    INSERT INTO payment_methods VALUES ('pm1', 'Visa');
    INSERT INTO transactions VALUES ('x1', 't1', 'expense', 10);
  `);
  return db;
}

const cols = async (db: Database, table: string) => (await db.all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);
const NEW_TX = ['needs_attention', 'parent_transaction_id', 'included_tip', 'atm_fee_foreign', 'bank_fee_cash', 'fx_fee_refund', 'atm_fee_refund', 'bank_fee_refund'];
const NEW_PM = ['refunds_fx_fees', 'refunds_atm_fees', 'refunds_bank_fees'];

describe('20261210_01_receipt_first_entry migration', () => {
  let db: Database;
  beforeEach(async () => { db = await baseDb(); });

  it('adds the columns with defaults on existing rows, and the cash entries table', async () => {
    await migration.up({ db });
    expect(await cols(db, 'transactions')).toEqual(expect.arrayContaining(NEW_TX));
    expect(await cols(db, 'payment_methods')).toEqual(expect.arrayContaining(NEW_PM));
    expect(await cols(db, 'trips')).toContain('default_currency');
    expect(await cols(db, 'trip_cash_entries')).toEqual(['id', 'trip_id', 'currency', 'kind', 'amount', 'exchange_rate', 'entry_date', 'created_at']);
    expect(await db.get(`SELECT needs_attention, bank_fee_cash, fx_fee_refund, atm_fee_refund, bank_fee_refund, parent_transaction_id FROM transactions`))
      .toEqual({ needs_attention: 0, bank_fee_cash: 0, fx_fee_refund: 'none', atm_fee_refund: 'none', bank_fee_refund: 'none', parent_transaction_id: null });
    expect(await db.get(`SELECT refunds_fx_fees, refunds_atm_fees, refunds_bank_fees FROM payment_methods`))
      .toEqual({ refunds_fx_fees: 0, refunds_atm_fees: 0, refunds_bank_fees: 0 });
    await expect(db.run(`UPDATE transactions SET fx_fee_refund = 'maybe'`)).rejects.toThrow();
  });

  it('is idempotent', async () => {
    await migration.up({ db });
    await migration.up({ db });
    expect((await cols(db, 'transactions')).filter(c => c === 'needs_attention')).toHaveLength(1);
  });

  it('down deletes tip rows and drops everything it added', async () => {
    await migration.up({ db });
    await db.run(`INSERT INTO transactions (id, trip_id, kind, amount_cash, parent_transaction_id) VALUES ('tip', 't1', 'expense', 2, 'x1')`);
    await migration.down({ db });
    expect((await db.all(`SELECT id FROM transactions`)).map((r: { id: string }) => r.id)).toEqual(['x1']);
    expect(await cols(db, 'transactions')).toEqual(['id', 'trip_id', 'kind', 'amount_cash']);
    expect(await cols(db, 'payment_methods')).toEqual(['id', 'nickname']);
    expect(await cols(db, 'trips')).toEqual(['id', 'name']);
    expect(await cols(db, 'trip_cash_entries')).toEqual([]);
    await migration.down({ db });
  });
});
```

- [ ] **Step 2: Run it and check it fails**

Run: `npx vitest --run server/__tests__/receipt-first-migration.test.ts`
Expected: FAIL. The migration module can't be resolved.

- [ ] **Step 3: Write the migration**

Create `server/migrations/migrations/20261210_01_receipt_first_entry.cjs`:

```js
/*
  Migration: receipt-first expense entry.
  - transactions: needs_attention, parent_transaction_id (tips), included_tip, atm_fee_foreign, bank_fee_cash and refund statuses
  - payment_methods: default refund flags
  - trips: default_currency
  - trip_cash_entries: starting cash and count corrections
  Idempotent: fresh databases already get all of this from server/db.ts.
*/
'use strict';

const columns = async (db, table) => (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);

const REFUND = (name) => `${name} TEXT NOT NULL DEFAULT 'none' CHECK (${name} IN ('none','expected','refunded'))`;

const TRANSACTION_COLUMNS = [
  ['needs_attention', 'needs_attention INTEGER NOT NULL DEFAULT 0'],
  ['parent_transaction_id', 'parent_transaction_id TEXT'],
  ['included_tip', 'included_tip DECIMAL'],
  ['atm_fee_foreign', 'atm_fee_foreign DECIMAL'],
  ['bank_fee_cash', 'bank_fee_cash DECIMAL NOT NULL DEFAULT 0'],
  ['fx_fee_refund', REFUND('fx_fee_refund')],
  ['atm_fee_refund', REFUND('atm_fee_refund')],
  ['bank_fee_refund', REFUND('bank_fee_refund')],
];

const PAYMENT_METHOD_COLUMNS = [
  ['refunds_fx_fees', 'refunds_fx_fees INTEGER NOT NULL DEFAULT 0'],
  ['refunds_atm_fees', 'refunds_atm_fees INTEGER NOT NULL DEFAULT 0'],
  ['refunds_bank_fees', 'refunds_bank_fees INTEGER NOT NULL DEFAULT 0'],
];

async function addColumns(db, table, list) {
  const existing = await columns(db, table);
  for (const [name, definition] of list) {
    if (!existing.includes(name)) await db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  }
}

async function dropColumns(db, table, list) {
  const existing = await columns(db, table);
  for (const [name] of [...list].reverse()) {
    if (existing.includes(name)) await db.exec(`ALTER TABLE ${table} DROP COLUMN ${name}`);
  }
}

async function up({ db }) {
  await addColumns(db, 'transactions', TRANSACTION_COLUMNS);
  await addColumns(db, 'payment_methods', PAYMENT_METHOD_COLUMNS);
  await addColumns(db, 'trips', [['default_currency', 'default_currency TEXT']]);
  await db.exec(`
    CREATE TABLE IF NOT EXISTS trip_cash_entries (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      currency TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('start','correction')),
      amount DECIMAL NOT NULL,
      exchange_rate DECIMAL,
      entry_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_trip_cash_entries_trip ON trip_cash_entries(trip_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_cash_entries_start ON trip_cash_entries(trip_id, currency) WHERE kind = 'start';
  `);
}

async function down({ db }) {
  await db.exec(`DROP TABLE IF EXISTS trip_cash_entries`);
  if ((await columns(db, 'transactions')).includes('parent_transaction_id')) {
    // Tips would otherwise remain as unlinked expenses and double-count.
    await db.exec(`DELETE FROM transactions WHERE parent_transaction_id IS NOT NULL`);
  }
  await dropColumns(db, 'transactions', TRANSACTION_COLUMNS);
  await dropColumns(db, 'payment_methods', PAYMENT_METHOD_COLUMNS);
  await dropColumns(db, 'trips', [['default_currency']]);
}

module.exports = { up, down };
```

- [ ] **Step 4: Run the migration test and check it passes**

Run: `npx vitest --run server/__tests__/receipt-first-migration.test.ts`
Expected: PASS.

- [ ] **Step 5: Update the schema test**

In `server/__tests__/trip-transactions-schema.test.ts`, replace the `transactions` expectation and the second test with:

```ts
    expect(await cols('transactions')).toEqual([
      'id', 'trip_id', 'booking_id', 'kind', 'item', 'category_id', 'amount_cash', 'amount_points', 'loyalty_program_id',
      'transaction_date', 'notes', 'payment_method_id', 'foreign_currency', 'foreign_amount', 'exchange_rate',
      'fx_fee_cash', 'other_fees_cash', 'other_fees_label', 'withdrawal_mode', 'created_at', 'updated_at',
      'needs_attention', 'parent_transaction_id', 'included_tip', 'atm_fee_foreign', 'bank_fee_cash',
      'fx_fee_refund', 'atm_fee_refund', 'bank_fee_refund',
    ]);
    expect(await cols('trip_cash_entries')).toEqual(['id', 'trip_id', 'currency', 'kind', 'amount', 'exchange_rate', 'entry_date', 'created_at']);
  });

  it('has the new columns on bookings, payment_methods and trips', async () => {
    expect(await cols('bookings')).toEqual(expect.arrayContaining(['loyalty_program_id', 'category_id']));
    expect(await cols('payment_methods')).toEqual(expect.arrayContaining(['is_cash', 'refunds_fx_fees', 'refunds_atm_fees', 'refunds_bank_fees']));
    expect(await cols('trips')).toContain('default_currency');
  });
```

Run: `npx vitest --run server/__tests__/trip-transactions-schema.test.ts`
Expected: FAIL (columns missing).

- [ ] **Step 6: Update the fresh schema in `server/db.ts`**

1. In `CREATE TABLE IF NOT EXISTS trips`, add this line after `notes TEXT,`:
   ```sql
         default_currency TEXT,
   ```
   Put it before `created_at` so the trip's own columns stay together. No test asserts the trips column order.

2. In `CREATE TABLE IF NOT EXISTS payment_methods`, add these lines after `is_cash INTEGER NOT NULL DEFAULT 0,`:
   ```sql
         refunds_fx_fees INTEGER NOT NULL DEFAULT 0,
         refunds_atm_fees INTEGER NOT NULL DEFAULT 0,
         refunds_bank_fees INTEGER NOT NULL DEFAULT 0,
   ```

3. In `CREATE TABLE IF NOT EXISTS transactions`, put these lines between `updated_at TEXT NOT NULL DEFAULT (datetime('now')),` and the first `FOREIGN KEY`:
   ```sql
         needs_attention INTEGER NOT NULL DEFAULT 0,
         parent_transaction_id TEXT,
         included_tip DECIMAL,
         atm_fee_foreign DECIMAL,
         bank_fee_cash DECIMAL NOT NULL DEFAULT 0,
         fx_fee_refund TEXT NOT NULL DEFAULT 'none' CHECK (fx_fee_refund IN ('none','expected','refunded')),
         atm_fee_refund TEXT NOT NULL DEFAULT 'none' CHECK (atm_fee_refund IN ('none','expected','refunded')),
         bank_fee_refund TEXT NOT NULL DEFAULT 'none' CHECK (bank_fee_refund IN ('none','expected','refunded')),
   ```

4. Right after the closing `);` of the `transactions` table, add:
   ```sql

       CREATE TABLE IF NOT EXISTS trip_cash_entries (
         id TEXT PRIMARY KEY,
         trip_id TEXT NOT NULL,
         currency TEXT NOT NULL,
         kind TEXT NOT NULL CHECK (kind IN ('start','correction')),
         amount DECIMAL NOT NULL,
         exchange_rate DECIMAL,
         entry_date TEXT NOT NULL,
         created_at TEXT NOT NULL DEFAULT (datetime('now')),
         FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
       );
   ```

5. In the same `trips` SCHEMAS string's index list, add these lines after `CREATE INDEX IF NOT EXISTS idx_transactions_booking ON transactions(booking_id);`:
   ```sql
       CREATE INDEX IF NOT EXISTS idx_trip_cash_entries_trip ON trip_cash_entries(trip_id);
       CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_cash_entries_start ON trip_cash_entries(trip_id, currency) WHERE kind = 'start';
   ```
   These index a brand-new table, so they are safe on old databases. No index on `parent_transaction_id` (see Conventions).

- [ ] **Step 7: Run the schema and migration tests**

Run: `npx vitest --run server/__tests__/trip-transactions-schema.test.ts server/__tests__/receipt-first-migration.test.ts server/__tests__/trip-transactions-migration.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add server/migrations/migrations/20261210_01_receipt_first_entry.cjs server/__tests__/receipt-first-migration.test.ts server/db.ts server/__tests__/trip-transactions-schema.test.ts
git commit -m "feat(db): receipt-first entry columns, refund flags, trip default currency, cash entries" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 3: Transaction repository — pending, cash rate, fees, refunds, tips, needs attention

**Files:**
- Create: `server/repositories/transactionRepository.receipt.test.ts`
- Modify: `server/repositories/transactionRepository.ts` (whole file)
- Modify: `server/repositories/paymentMethodRepository.ts` (add `cashId`)
- Modify: `server/repositories/transactionRepository.test.ts:200-207,254`

- [ ] **Step 1: Write the repository tests**

Create `server/repositories/transactionRepository.receipt.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { TransactionRepository, TransactionInput } from './transactionRepository';
import { ExpenseCategoryRepository } from './expenseCategoryRepository';
import { PaymentMethodRepository } from './paymentMethodRepository';
import { BookingRepository } from './bookingRepository';

describe('TransactionRepository — receipt-first entry', () => {
  let repo: TransactionRepository;
  let familyId: string;
  let tripId: string;
  let food: string;
  let other: string;
  let visa: string;
  let cash: string;

  const expense = (extra: TransactionInput = {}) =>
    repo.addTripTransaction(tripId, { kind: 'expense', item: 'Hawker', categoryId: food, amountCash: 10, ...extra });
  const sgd = (amount: number, extra: TransactionInput = {}) =>
    expense({ amountCash: 0, foreignCurrency: 'SGD', foreignAmount: amount, ...extra });
  const withdrawal = (extra: TransactionInput = {}) =>
    repo.addTripTransaction(tripId, { kind: 'withdrawal', item: 'ATM withdrawal', paymentMethodId: visa, ...extra });
  const flag = async (sql: string) => (await getDb()).run(`UPDATE payment_methods SET ${sql} WHERE id = ?`, [visa]);

  beforeEach(async () => {
    const db = await getDb();
    repo = new TransactionRepository();
    familyId = uuidv4();
    tripId = uuidv4();
    await db.run(`INSERT INTO families (id, name, created_at, updated_at) VALUES (?, 'F', datetime('now'), datetime('now'))`, [familyId]);
    await db.run(
      `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
       VALUES (?, ?, 'T', '2026-12-10', '2026-12-20', datetime('now'), datetime('now'))`,
      [tripId, familyId]
    );
    const categories = await new ExpenseCategoryRepository().list(familyId);
    food = categories.find(c => c.name === 'Food')!.id;
    other = categories.find(c => c.name === 'Other')!.id;
    const methods = new PaymentMethodRepository();
    visa = (await methods.create(familyId, 'Visa')).id;
    cash = (await methods.list(familyId)).find(m => m.isCash)!.id;
  });

  afterEach(async () => { await closeDb(); });

  describe('USD pending', () => {
    it('saves a foreign receipt without USD and flags it', async () => {
      expect(await sgd(18.4)).toMatchObject({
        amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null, usdPending: true,
        pendingForeign: { currency: 'SGD', amount: 18.4 }, rateSource: null, needsAttention: true, needsAttentionManual: false, cost: 0,
      });
    });

    it('clears itself once the USD amount is entered', async () => {
      const t = await sgd(18.4);
      expect(await repo.updateTransaction(t.id, { amountCash: 13.72, exchangeRate: 0.745652 })).toMatchObject({
        usdPending: false, pendingForeign: null, rateSource: 'entered', needsAttention: false, cost: 13.72,
      });
    });

    it('keeps a manual flag until it is cleared', async () => {
      const t = await expense({ needsAttention: true });
      expect(t).toMatchObject({ needsAttention: true, needsAttentionManual: true });
      expect((await repo.updateTransaction(t.id, { notes: 'x' })).needsAttention).toBe(true);
      expect((await repo.updateTransaction(t.id, { needsAttention: false })).needsAttention).toBe(false);
      await expect(expense({ needsAttention: 'yes' })).rejects.toThrow('needsAttention must be true or false');
    });

    it('still requires USD on booking rows, which take no tips or ATM fees', async () => {
      const booking = (await new BookingRepository().createBooking(tripId, { elementIds: [], travelerIds: [] })).id;
      await expect(repo.addTransaction(booking, { amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4 }))
        .rejects.toThrow('Transaction must have a non-zero amountCash or amountPoints');
      await expect(repo.addTransaction(booking, { amountCash: 5, includedTip: 1 })).rejects.toThrow('Booking transactions have no tips or ATM fees');
    });
  });

  describe('withdrawals', () => {
    it('are created tracking cash and keep their mode', async () => {
      const w = await withdrawal({ amountCash: 100 });
      expect(w.withdrawalMode).toBe('track');
      await expect(withdrawal({ amountCash: 100, withdrawalMode: 'spend' })).rejects.toThrow('New withdrawals always track cash');
      await expect(repo.updateTransaction(w.id, { withdrawalMode: 'spend' })).rejects.toThrow("Withdrawal mode can't change");
      expect((await repo.updateTransaction(w.id, { withdrawalMode: 'track', notes: 'ok' })).notes).toBe('ok');
    });

    it('price the ATM fee at the withdrawal rate and count it in the cost', async () => {
      // $152.71 charged for SGD 200 withdrawn + SGD 5 ATM fee → rate 0.744927.
      const w = await withdrawal({
        foreignCurrency: 'SGD', foreignAmount: 200, atmFeeForeign: 5, exchangeRate: 0.744927, amountCash: 148.99, bankFeeCash: 5,
      });
      expect(w).toMatchObject({ atmFeeForeign: 5, atmFeeCash: 3.72, bankFeeCash: 5, cost: 8.72, usdPending: false });
    });

    it('can be pending; the pending amount includes the ATM fee', async () => {
      const w = await withdrawal({ amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 200, atmFeeForeign: 5 });
      expect(w).toMatchObject({ usdPending: true, pendingForeign: { currency: 'SGD', amount: 205 }, atmFeeCash: null, cost: 0, needsAttention: true });
    });

    it('treat the ATM fee as USD on a USD withdrawal; expenses have none', async () => {
      expect(await withdrawal({ amountCash: 100, atmFeeForeign: 3 })).toMatchObject({ atmFeeCash: 3, cost: 3 });
      await expect(expense({ atmFeeForeign: 3 })).rejects.toThrow('Only a cash withdrawal has an ATM fee');
    });
  });

  describe('cash rate', () => {
    it('prices a Cash-paid foreign expense at the withdrawal rate', async () => {
      await withdrawal({ foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.745, amountCash: 149, transactionDate: '2026-12-14' });
      expect(await sgd(30, { paymentMethodId: cash, transactionDate: '2026-12-15' })).toMatchObject({
        amountCash: 22.35, exchangeRate: 0.745, rateSource: 'cash', usdPending: false, needsAttention: false, cost: 22.35,
      });
    });

    it('falls back to the starting cash rate, prefers any withdrawal, else stays pending', async () => {
      const early = await sgd(10, { paymentMethodId: cash, transactionDate: '2026-12-10' });
      expect(early.usdPending).toBe(true);
      await (await getDb()).run(
        `INSERT INTO trip_cash_entries (id, trip_id, currency, kind, amount, exchange_rate, entry_date) VALUES ('s1', ?, 'SGD', 'start', 50, 0.74, '2026-12-09')`,
        [tripId]
      );
      expect(await repo.getTransactionById(early.id)).toMatchObject({ exchangeRate: 0.74, amountCash: 7.4, rateSource: 'cash' });
      await withdrawal({ foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.75, amountCash: 150, transactionDate: '2026-12-12' });
      expect(await repo.getTransactionById(early.id)).toMatchObject({ exchangeRate: 0.75, amountCash: 7.5 });
    });

    it('lets a typed rate win and ignores other payment methods', async () => {
      await withdrawal({ foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.745, amountCash: 149, transactionDate: '2026-12-14' });
      expect(await sgd(30, { paymentMethodId: cash, exchangeRate: 0.8, amountCash: 24 })).toMatchObject({ exchangeRate: 0.8, rateSource: 'entered' });
      expect((await sgd(30, { paymentMethodId: visa })).usdPending).toBe(true);
    });
  });

  describe('fee refunds', () => {
    it('defaults statuses from the payment method and leaves expected or refunded fees out of the cost', async () => {
      await flag('refunds_fx_fees = 1, refunds_atm_fees = 1');
      const t = await expense({ paymentMethodId: visa, fxFeeCash: 0.5, bankFeeCash: 2 });
      expect(t).toMatchObject({ fxFeeRefund: 'expected', bankFeeRefund: 'none', cost: 12, feesAwaitingRefund: { usd: 0.5, foreign: null } });
      expect(await repo.updateTransaction(t.id, { fxFeeRefund: 'refunded' }))
        .toMatchObject({ fxFeeRefund: 'refunded', cost: 12, feesAwaitingRefund: { usd: 0, foreign: null } });
      await expect(repo.updateTransaction(t.id, { bankFeeRefund: 'maybe' })).rejects.toThrow("Refund status must be 'none', 'expected' or 'refunded'");
    });

    it('defaults a fee added later and keeps a status the user set', async () => {
      await flag('refunds_bank_fees = 1');
      const t = await expense({ paymentMethodId: visa, bankFeeRefund: 'none' });
      expect(t.bankFeeRefund).toBe('none');
      expect((await repo.updateTransaction(t.id, { bankFeeCash: 5 })).bankFeeRefund).toBe('expected');
      expect((await repo.updateTransaction(t.id, { bankFeeRefund: 'none' })).bankFeeRefund).toBe('none');
      expect((await repo.updateTransaction(t.id, { bankFeeCash: 6 })).bankFeeRefund).toBe('none');
    });

    it('shows a pending ATM fee awaiting refund in its own currency', async () => {
      await flag('refunds_atm_fees = 1');
      const w = await withdrawal({ amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 200, atmFeeForeign: 5 });
      expect(w.feesAwaitingRefund).toEqual({ usd: 0, foreign: { currency: 'SGD', amount: 5 } });
    });
  });

  describe('tips', () => {
    it('creates a separate-charge tip with its expense, linked both ways', async () => {
      const ride = await expense({ item: 'Grab', paymentMethodId: visa, transactionDate: '2026-12-14', tip: { amount: 2, paidWith: 'separate' } });
      const tip = (await repo.getTransactionsForTrip(tripId)).find(r => r.parentTransactionId === ride.id)!;
      expect(ride.tipTransactionId).toBe(tip.id);
      expect(tip).toMatchObject({
        kind: 'expense', item: 'Grab', label: 'Tip · Grab', categoryId: food, amountCash: 2, paymentMethodId: visa, transactionDate: '2026-12-14',
      });
    });

    it('pays a cash tip from Cash in the receipt currency', async () => {
      const meal = await sgd(40, { paymentMethodId: visa, tip: { amount: 4, paidWith: 'cash' } });
      expect(await repo.getTransactionById(meal.tipTransactionId!))
        .toMatchObject({ paymentMethodId: cash, foreignCurrency: 'SGD', foreignAmount: 4, usdPending: true });
    });

    it('adds a tip later, at most one, never on a tip', async () => {
      const ride = await expense({ item: 'Grab' });
      const tip = await repo.addTripTransaction(tripId, { kind: 'expense', parentTransactionId: ride.id, amountCash: 1.5 });
      expect(tip).toMatchObject({ label: 'Tip · Grab', categoryId: food });
      const addTip = (extra: TransactionInput) => repo.addTripTransaction(tripId, { kind: 'expense', amountCash: 1, ...extra });
      await expect(addTip({ parentTransactionId: ride.id })).rejects.toThrow('This expense already has a tip');
      await expect(addTip({ parentTransactionId: tip.id })).rejects.toThrow("A tip can't have its own tip");
      await expect(addTip({ parentTransactionId: ride.id, item: 'x' })).rejects.toThrow('A tip takes its name and category from its expense');
      await expect(repo.updateTransaction(tip.id, { categoryId: food })).rejects.toThrow('A tip takes its name and category from its expense');
      await expect(addTip({ parentTransactionId: 'nope' })).rejects.toThrow('Unknown expense for the tip');
    });

    it('follows its expense on rename and recategorise, and is deleted with it', async () => {
      const ride = await expense({ item: 'Grab', tip: { amount: 2, paidWith: 'separate' } });
      await repo.updateTransaction(ride.id, { item: 'Grab Car', categoryId: other });
      const tip = (await repo.getTransactionById(ride.tipTransactionId!))!;
      expect(tip).toMatchObject({ item: 'Grab Car', label: 'Tip · Grab Car', categoryId: other });
      await repo.deleteTransaction(tip.id);
      expect((await repo.getTransactionById(ride.id))!.tipTransactionId).toBeNull();
      const again = await repo.addTripTransaction(tripId, { kind: 'expense', parentTransactionId: ride.id, amountCash: 1 });
      await repo.deleteTransaction(ride.id);
      expect(await repo.getTransactionById(again.id)).toBeNull();
    });

    it('validates the nested tip and stores an included tip', async () => {
      await expect(expense({ tip: { amount: 0, paidWith: 'cash' } })).rejects.toThrow('Tip must be more than 0');
      await expect(expense({ tip: { amount: 1, paidWith: 'card' } })).rejects.toThrow("paidWith must be 'separate' or 'cash'");
      const t = await expense();
      await expect(repo.updateTransaction(t.id, { tip: { amount: 1, paidWith: 'cash' } })).rejects.toThrow('A tip can only be added with a new expense');
      expect((await expense({ includedTip: 2.5 })).includedTip).toBe(2.5);
    });
  });
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx vitest --run server/repositories/transactionRepository.receipt.test.ts`
Expected: FAIL. TypeScript errors on the unknown input keys, or assertions fail on missing fields.

- [ ] **Step 3: Add `cashId` to `PaymentMethodRepository`**

In `server/repositories/paymentMethodRepository.ts`, add this method after `ensureCash`:

```ts
  // The family's Cash method id (created on first use).
  async cashId(familyId: string): Promise<string> {
    await this.ensureCash(familyId);
    const db = await this.db;
    return (await db.get(`SELECT id FROM payment_methods WHERE family_id = ? AND is_cash = 1`, [familyId])).id;
  }
```

- [ ] **Step 4: Rewrite `server/repositories/transactionRepository.ts`**

Replace the whole file with:

```ts
// server/repositories/transactionRepository.ts
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { readRef, resolveLoyaltyProgram, resolvePaymentMethod } from '../utils/refs';
import {
  costOf, moneyError, REFUND_STATUSES, RefundStatus, round2, round6, TransactionKind, WithdrawalMode,
} from '../utils/transactionRules';
import { cashRateFor, WithdrawalRate } from '../utils/cashRate';
import { ExpenseCategory, ExpenseCategoryRepository } from './expenseCategoryRepository';
import { PaymentMethodRepository } from './paymentMethodRepository';

export type { RefundStatus, TransactionKind, WithdrawalMode } from '../utils/transactionRules';

export interface ForeignAmount {
  currency: string;
  amount: number;
}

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
  /** Manual expenses and activity bookings; flight, stay, car and withdrawal rows are categorised automatically. */
  categoryEditable: boolean;
  /** USD; 0 while USD pending; for a cash-rate row, the foreign amount × that rate. */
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
  /** Stored, or derived from cash withdrawals (`rateSource: 'cash'`). */
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
  withdrawalMode: WithdrawalMode | null;
  cost: number;
  createdAt: string;
  updatedAt: string;
  /** Manual row with a foreign amount and no rate (and no cash rate) yet. */
  usdPending: boolean;
  /** While USD pending: the foreign amount (a withdrawal's includes its ATM fee). */
  pendingForeign: ForeignAmount | null;
  rateSource: 'entered' | 'cash' | null;
  /** needsAttentionManual || usdPending */
  needsAttention: boolean;
  needsAttentionManual: boolean;
  parentTransactionId: string | null;
  tipTransactionId: string | null;
  includedTip: number | null;
  atmFeeForeign: number | null;
  atmFeeCash: number | null;
  bankFeeCash: number;
  fxFeeRefund: RefundStatus;
  atmFeeRefund: RefundStatus;
  bankFeeRefund: RefundStatus;
  feesAwaitingRefund: { usd: number; foreign: ForeignAmount | null };
}

export const TRANSACTION_INPUT_KEYS = [
  'kind', 'item', 'categoryId', 'amountCash', 'amountPoints', 'transactionDate', 'notes',
  'paymentMethodId', 'paymentMethodName', 'loyaltyProgramId', 'loyaltyProgramName',
  'foreignCurrency', 'foreignAmount', 'exchangeRate', 'fxFeeCash', 'otherFeesCash', 'otherFeesLabel', 'withdrawalMode',
  'needsAttention', 'includedTip', 'atmFeeForeign', 'bankFeeCash', 'fxFeeRefund', 'atmFeeRefund', 'bankFeeRefund',
  'parentTransactionId', 'tip',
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
type FeeKey = 'fx' | 'atm' | 'bank';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const todayIsoDate = () => new Date().toISOString().slice(0, 10);
const sign = (kind: TransactionKind) => (kind === 'refund' ? -1 : 1);
const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const given = (v: unknown) => v !== undefined && v !== null;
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

interface TipInput { amount: number; paidWith: 'separate' | 'cash' }

function readTip(raw: unknown): TipInput | null {
  if (!given(raw)) return null;
  if (typeof raw !== 'object') throw new TransactionError('tip must be an object');
  const { amount, paidWith } = raw as Record<string, unknown>;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) throw new TransactionError('Tip must be more than 0');
  if (paidWith !== 'separate' && paidWith !== 'cash') throw new TransactionError("paidWith must be 'separate' or 'cash'");
  return { amount, paidWith };
}

// New withdrawals always track cash; an existing row keeps its mode (spec §1.5).
function withdrawalModeFor(current: Row | null, kind: TransactionKind, input: TransactionInput): WithdrawalMode | null {
  const raw = input.withdrawalMode;
  if (kind !== 'withdrawal') return (has(input, 'withdrawalMode') ? raw ?? null : current?.withdrawal_mode ?? null) as WithdrawalMode | null;
  if (current) {
    if (has(input, 'withdrawalMode') && raw !== current.withdrawal_mode) throw new TransactionError("Withdrawal mode can't change");
    return current.withdrawal_mode;
  }
  if (!given(raw) || raw === 'track') return 'track';
  if (raw === 'spend') throw new TransactionError('New withdrawals always track cash');
  throw new TransactionError("withdrawalMode must be 'track' or 'spend'");
}

interface BookingContext { label: string; categoryId: string | null; elementId: string | null; categoryEditable: boolean }

// Label, category and first element of every booking on the trip (trip-expenses spec §2.1). Soft-deleted elements still
// supply the category and (when no live element remains) the label; only `elementId` ignores them.
async function bookingContexts(db: any, tripId: string, categories: ExpenseCategory[]): Promise<Map<string, BookingContext>> {
  const bookings = await db.all(
    `SELECT id, confirmation_number AS conf, category_id AS categoryId FROM bookings WHERE trip_id = ?`, [tripId]);
  const links = await db.all(
    `SELECT bl.booking_id AS bookingId, e.id, e.name, e.element_type AS type, e.deleted_at IS NOT NULL AS deleted
     FROM booking_links bl JOIN trip_elements e ON e.id = bl.element_id
     WHERE e.trip_id = ?
     ORDER BY e.sort_position IS NULL, e.sort_position, e.created_at, e.rowid`,
    [tripId]
  );
  const system = (key: string) => categories.find(c => c.systemKey === key)?.id ?? null;
  const out = new Map<string, BookingContext>();
  for (const b of bookings) {
    const elements = links.filter((l: Row) => l.bookingId === b.id);
    const live = elements.filter((e: Row) => !e.deleted);
    const named = live.length > 0 ? live : elements;
    const types = new Set(elements.map((e: Row) => e.type));
    // Same rule as BookingRepository.resolveCategory: only all-activity bookings carry their own category.
    const categoryEditable = elements.length > 0 && elements.every((e: Row) => e.type === 'activity');
    const categoryId = types.has('flight') ? system('flight')
      : types.has('hotel') ? system('lodging')
        : types.has('car_rental') ? system('transit')
          : b.categoryId ?? null;
    const names = named.map((e: Row) => (e.name ?? '').trim() || ELEMENT_NOUN[e.type] || 'Booking');
    const label = names.length > 0 ? names.join(' + ') : b.conf ? `Booking ${b.conf}` : 'Booking';
    out.set(b.id, { label, categoryId, elementId: live[0]?.id ?? null, categoryEditable });
  }
  return out;
}

// Trip-wide data a row needs to be read: cash rates (spec §1.3) and which expense has which tip.
interface ReadContext {
  withdrawals: WithdrawalRate[];
  startRates: Map<string, number>;
  tipOf: Map<string, string>;
}

async function readContext(db: any, tripId: string): Promise<ReadContext> {
  const withdrawals: WithdrawalRate[] = await db.all(
    `SELECT foreign_currency AS currency, exchange_rate AS rate, transaction_date AS date, created_at AS createdAt
     FROM transactions
     WHERE trip_id = ? AND kind = 'withdrawal' AND withdrawal_mode = 'track'
       AND foreign_currency IS NOT NULL AND exchange_rate IS NOT NULL`,
    [tripId]
  );
  const starts = await db.all(
    `SELECT currency, exchange_rate AS rate FROM trip_cash_entries WHERE trip_id = ? AND kind = 'start' AND exchange_rate IS NOT NULL`,
    [tripId]
  );
  const tips = await db.all(
    `SELECT id, parent_transaction_id AS parentId FROM transactions WHERE trip_id = ? AND parent_transaction_id IS NOT NULL`, [tripId]);
  return {
    withdrawals,
    startRates: new Map(starts.map((s: Row) => [s.currency as string, Number(s.rate)])),
    tipOf: new Map(tips.map((t: Row) => [t.parentId as string, t.id as string])),
  };
}

// `|| 0` turns -0 into 0.
function fromRow(r: Row, booking: BookingContext | undefined, categories: Map<string, ExpenseCategory>, ctx: ReadContext): TripTransaction {
  const kind = r.kind as TransactionKind;
  const s = sign(kind);
  const manual = !r.booking_id;
  const categoryId = r.booking_id ? booking?.categoryId ?? null : r.category_id ?? null;
  const foreignCurrency: string | null = r.foreign_currency ?? null;
  const foreignAmount: number | null = r.foreign_amount ?? null;
  let exchangeRate: number | null = r.exchange_rate ?? null;
  let rateSource: TripTransaction['rateSource'] = exchangeRate === null ? null : 'entered';
  let amountCash = s * (r.amount_cash ?? 0) || 0;
  if (manual && kind === 'expense' && exchangeRate === null && foreignCurrency && foreignAmount !== null && r.pm_is_cash) {
    const cash = cashRateFor(foreignCurrency, r.transaction_date, ctx.withdrawals, ctx.startRates);
    if (cash) {
      exchangeRate = cash.rate;
      rateSource = 'cash';
      amountCash = round2(foreignAmount * cash.rate);
    }
  }
  const usdPending = manual && foreignCurrency !== null && foreignAmount !== null && exchangeRate === null;
  const atmFeeForeign: number | null = r.atm_fee_foreign ?? null;
  const atmFeeCash = atmFeeForeign === null ? null
    : foreignCurrency === null ? atmFeeForeign
      : exchangeRate === null ? null : round2(atmFeeForeign * exchangeRate);
  const fxFeeCash: number = r.fx_fee_cash ?? 0;
  const bankFeeCash: number = r.bank_fee_cash ?? 0;
  const otherFeesCash: number = r.other_fees_cash ?? 0;
  const fxFeeRefund = (r.fx_fee_refund ?? 'none') as RefundStatus;
  const atmFeeRefund = (r.atm_fee_refund ?? 'none') as RefundStatus;
  const bankFeeRefund = (r.bank_fee_refund ?? 'none') as RefundStatus;
  const awaitingUsd = round2((fxFeeRefund === 'expected' ? fxFeeCash : 0) + (bankFeeRefund === 'expected' ? bankFeeCash : 0)
    + (atmFeeRefund === 'expected' && atmFeeCash !== null ? atmFeeCash : 0));
  const awaitingForeign = atmFeeRefund === 'expected' && atmFeeCash === null && atmFeeForeign && foreignCurrency
    ? { currency: foreignCurrency, amount: atmFeeForeign } : null;
  const parentTransactionId: string | null = r.parent_transaction_id ?? null;
  const needsAttentionManual = Boolean(r.needs_attention);
  const withdrawalMode: WithdrawalMode | null = r.withdrawal_mode ?? null;
  return {
    id: r.id,
    tripId: r.trip_id,
    bookingId: r.booking_id ?? null,
    elementId: booking?.elementId ?? null,
    kind,
    item: r.item ?? null,
    label: r.booking_id ? booking?.label ?? 'Booking' : parentTransactionId ? `Tip · ${r.item}` : r.item,
    categoryId,
    categoryName: (categoryId && categories.get(categoryId)?.name) || 'Uncategorized',
    categorySource: r.booking_id ? 'booking' : 'custom',
    categoryEditable: r.booking_id ? booking?.categoryEditable ?? false : kind === 'expense' && !parentTransactionId,
    amountCash,
    amountPoints: s * (r.amount_points ?? 0) || 0,
    loyaltyProgramId: r.loyalty_program_id ?? null,
    loyaltyProgramName: r.lp_name ?? null,
    transactionDate: r.transaction_date,
    notes: r.notes ?? null,
    paymentMethodId: r.payment_method_id ?? null,
    paymentMethodNickname: r.pm_nickname ?? null,
    paymentMethodIsCash: Boolean(r.pm_is_cash),
    foreignCurrency,
    foreignAmount,
    exchangeRate,
    fxFeeCash,
    otherFeesCash,
    otherFeesLabel: r.other_fees_label ?? null,
    withdrawalMode,
    cost: costOf({
      kind, usd: s * amountCash, fxFeeCash, fxFeeRefund, bankFeeCash, bankFeeRefund, atmFeeCash, atmFeeRefund, otherFeesCash, withdrawalMode,
    }),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    usdPending,
    pendingForeign: usdPending
      ? { currency: foreignCurrency!, amount: round2(foreignAmount! + (kind === 'withdrawal' ? atmFeeForeign ?? 0 : 0)) }
      : null,
    rateSource,
    needsAttention: needsAttentionManual || usdPending,
    needsAttentionManual,
    parentTransactionId,
    tipTransactionId: ctx.tipOf.get(r.id) ?? null,
    includedTip: r.included_tip ?? null,
    atmFeeForeign,
    atmFeeCash,
    bankFeeCash,
    fxFeeRefund,
    atmFeeRefund,
    bankFeeRefund,
    feesAwaitingRefund: { usd: awaitingUsd, foreign: awaitingForeign },
  };
}

interface Target { tripId: string; bookingId: string | null; kind: TransactionKind }

export class TransactionRepository {
  private db = getDb();
  private categories = new ExpenseCategoryRepository();
  private paymentMethods = new PaymentMethodRepository();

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

  // A manual expense (optionally with a nested tip), a tip (`parentTransactionId`) or a cash withdrawal on a trip.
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

  // Deleting an expense deletes its tip too.
  async deleteTransaction(id: string): Promise<void> {
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(`DELETE FROM transactions WHERE parent_transaction_id = ?`, [id]);
      await db.run(`DELETE FROM transactions WHERE id = ?`, [id]);
    });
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
    const ctx = await readContext(db, tripId);
    return rows.map(r => fromRow(r, r.booking_id ? contexts.get(r.booking_id) : undefined, byId, ctx));
  }

  // An activity booking's category, changed from one of its transactions; other bookings are categorised by kind.
  private async setBookingCategory(familyId: string, tripId: string, bookingId: string, raw: unknown): Promise<void> {
    const db = await this.db;
    const categories = await this.categories.list(familyId, true);
    const context = (await bookingContexts(db, tripId, categories)).get(bookingId);
    if (!context?.categoryEditable) throw new TransactionError('Category is set automatically for this booking');
    let categoryId: string | null = null;
    if (raw !== null) {
      if (typeof raw !== 'string' || !raw) throw new TransactionError('Unknown category');
      categoryId = await this.categories.usableId(familyId, raw, context.categoryId);
    }
    await db.run(`UPDATE bookings SET category_id = ?, updated_at = datetime('now') WHERE id = ?`, [categoryId, bookingId]);
  }

  // The expense a tip belongs to (spec §1.4), or null for a row that is not a tip.
  private async tipParent(tripId: string, kind: TransactionKind, rawId: unknown): Promise<Row | null> {
    if (!given(rawId)) return null;
    const db = await this.db;
    const parent = typeof rawId === 'string' ? await db.get(`SELECT * FROM transactions WHERE id = ?`, [rawId]) : null;
    if (!parent || parent.trip_id !== tripId) throw new TransactionError('Unknown expense for the tip');
    if (kind !== 'expense' || parent.kind !== 'expense' || parent.booking_id) throw new TransactionError('Only an expense can have a tip');
    if (parent.parent_transaction_id) throw new TransactionError("A tip can't have its own tip");
    return parent;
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

      if (bookingId && (['parentTransactionId', 'tip', 'includedTip', 'atmFeeForeign'] as const).some(k => given(input[k]))) {
        throw new TransactionError('Booking transactions have no tips or ATM fees');
      }
      if (current && has(input, 'parentTransactionId')) throw new TransactionError("A tip can't move to another expense");
      const parent = await this.tipParent(tripId, kind, current ? current.parent_transaction_id : input.parentTransactionId);
      if (parent && (has(input, 'item') || has(input, 'categoryId'))) {
        throw new TransactionError('A tip takes its name and category from its expense');
      }
      if (parent && (given(input.tip) || given(input.includedTip))) throw new TransactionError("A tip can't have its own tip");
      if (parent && !current && await db.get(`SELECT id FROM transactions WHERE parent_transaction_id = ?`, [parent.id])) {
        throw new TransactionError('This expense already has a tip');
      }
      const tip = readTip(input.tip);
      if (tip && (current || kind !== 'expense')) throw new TransactionError('A tip can only be added with a new expense');

      let item: string | null = null;
      let categoryId: string | null = null;
      if (bookingId) {
        if (has(input, 'item')) throw new TransactionError('Booking transactions take their name and category from the booking');
        if (has(input, 'categoryId')) await this.setBookingCategory(familyId, tripId, bookingId, input.categoryId);
      } else if (parent) {
        item = parent.item;
        categoryId = parent.category_id;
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
      const bankFeeCash = number(pick('bankFeeCash', current?.bank_fee_cash), 'Fees must be 0 or more');
      const atmFeeForeign = numberOrNull(pick('atmFeeForeign', current?.atm_fee_foreign), 'Fees must be 0 or more');
      const includedTip = numberOrNull(pick('includedTip', current?.included_tip), 'Tip must be 0 or more');
      const withdrawalMode = withdrawalModeFor(current, kind, input);
      const problem = moneyError({
        kind, amountCash, amountPoints, foreignCurrency, foreignAmount, exchangeRate, fxFeeCash, otherFeesCash, otherFeesLabel, withdrawalMode,
        bankFeeCash, atmFeeForeign, includedTip,
      });
      if (problem) throw new TransactionError(problem);

      const needsAttention = pick('needsAttention', current ? Boolean(current.needs_attention) : false);
      if (typeof needsAttention !== 'boolean') throw new TransactionError('needsAttention must be true or false');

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

      // Spec §1.7: an omitted status defaults from the payment method (for a fee > 0) on create, or when its fee goes from 0 to > 0.
      const flags = paymentMethodId
        ? await db.get(
          `SELECT refunds_fx_fees AS fx, refunds_atm_fees AS atm, refunds_bank_fees AS bank FROM payment_methods WHERE id = ?`,
          [paymentMethodId])
        : null;
      const refundStatus = (key: keyof TransactionInput, column: string, flag: FeeKey, fee: number, storedFee: unknown): RefundStatus => {
        if (has(input, key)) {
          const v = input[key];
          if (!REFUND_STATUSES.includes(v as RefundStatus)) throw new TransactionError("Refund status must be 'none', 'expected' or 'refunded'");
          return v as RefundStatus;
        }
        const feeAdded = !(Number(storedFee ?? 0) > 0) && fee > 0;
        if (current && !feeAdded) return (current[column] ?? 'none') as RefundStatus;
        return fee > 0 && flags?.[flag] ? 'expected' : 'none';
      };
      const fxFeeRefund = refundStatus('fxFeeRefund', 'fx_fee_refund', 'fx', fxFeeCash, current?.fx_fee_cash);
      const atmFeeRefund = refundStatus('atmFeeRefund', 'atm_fee_refund', 'atm', atmFeeForeign ?? 0, current?.atm_fee_foreign);
      const bankFeeRefund = refundStatus('bankFeeRefund', 'bank_fee_refund', 'bank', bankFeeCash, current?.bank_fee_cash);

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
        needs_attention: needsAttention ? 1 : 0,
        included_tip: includedTip,
        atm_fee_foreign: atmFeeForeign,
        bank_fee_cash: bankFeeCash,
        fx_fee_refund: fxFeeRefund,
        atm_fee_refund: atmFeeRefund,
        bank_fee_refund: bankFeeRefund,
      };
      if (current) {
        const sets = Object.keys(values).map(k => `${k} = ?`).join(', ');
        await db.run(`UPDATE transactions SET ${sets}, updated_at = datetime('now') WHERE id = ?`, [...Object.values(values), current.id]);
        if (kind === 'expense' && !bookingId && !parent) {
          // A tip takes its expense's name and category.
          await db.run(
            `UPDATE transactions SET item = ?, category_id = ?, updated_at = datetime('now') WHERE parent_transaction_id = ?`,
            [item, categoryId, current.id]
          );
        }
        return current.id as string;
      }
      const id = uuidv4();
      const cols = ['id', 'trip_id', 'booking_id', 'kind', 'parent_transaction_id', ...Object.keys(values)];
      await db.run(
        `INSERT INTO transactions (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        [id, tripId, bookingId, kind, parent?.id ?? null, ...Object.values(values)]
      );
      if (tip) {
        // Same date and currency as the expense; a foreign tip waits for its USD amount (or the cash rate).
        await this.save(null, { tripId, bookingId: null, kind: 'expense' }, {
          kind: 'expense',
          parentTransactionId: id,
          transactionDate,
          ...(foreignCurrency ? { foreignCurrency, foreignAmount: tip.amount, amountCash: 0 } : { amountCash: tip.amount }),
          paymentMethodId: tip.paidWith === 'cash' ? await this.paymentMethods.cashId(familyId) : paymentMethodId,
        });
      }
      return id;
    });
  }
}
```

- [ ] **Step 5: Adjust the two existing withdrawal tests**

In `server/repositories/transactionRepository.test.ts`, replace lines 205-206:

```ts
    await expect(repo.addTripTransaction(tripId, { kind: 'withdrawal', item: 'ATM', amountCash: 100 }))
      .rejects.toThrow("withdrawalMode must be 'track' or 'spend'");
```

with:

```ts
    expect((await repo.addTripTransaction(tripId, { kind: 'withdrawal', item: 'ATM', amountCash: 100 })).withdrawalMode).toBe('track');
```

At line 254, remove `, withdrawalMode: 'spend'` from the `atm` withdrawal (new withdrawals can't be `spend`).

- [ ] **Step 6: Run the repository tests**

Run: `npx vitest --run server/repositories/transactionRepository.receipt.test.ts server/repositories/transactionRepository.test.ts`
Expected: PASS.

- [ ] **Step 7: Run every server test and the server type-check**

Run: `npx vitest --run server && npx tsc -p tsconfig.build.json --noEmit`
Expected: the same failures as the Task 0 baseline (ideally none), and 0 tsc errors.

If a booking or route test asserts a whole `TripTransaction` with `toEqual`, change it to `toMatchObject`, or add the new fields to it. The new fields are additive.

- [ ] **Step 8: Commit**

```bash
git add server/repositories/transactionRepository.ts server/repositories/transactionRepository.receipt.test.ts server/repositories/transactionRepository.test.ts server/repositories/paymentMethodRepository.ts
git commit -m "feat(server): USD-pending rows, cash rate, ATM/bank fees with refund status, linked tips" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 4: Transactions over HTTP

The routes already pass the request body through `pickTransactionInput`, so the new keys reach the repository without route changes. This task adds HTTP coverage and creates the route test file that Tasks 5–8 extend.

**Files:**
- Create: `server/__tests__/receiptEntry.routes.test.ts`

- [ ] **Step 1: Write the HTTP tests**

Create `server/__tests__/receiptEntry.routes.test.ts`:

```ts
// server/__tests__/receiptEntry.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

type Row = Record<string, any>;

let t: TripApp;
let food: string;

beforeEach(async () => {
  vi.resetModules();
  t = await makeTripApp();
  food = (await t.api.get('/expense-categories')).body.find((c: Row) => c.name === 'Food').id;
});

afterEach(async () => { await t.closeDb(); });

describe('receipt-first transactions', () => {
  it('saves a receipt without USD and reconciles it later', async () => {
    const created = await t.post('/transactions', {
      kind: 'expense', item: 'Hawker', categoryId: food, foreignCurrency: 'sgd', foreignAmount: 18.4, amountCash: 0, transactionDate: '2027-03-02',
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      foreignCurrency: 'SGD', usdPending: true, needsAttention: true, pendingForeign: { currency: 'SGD', amount: 18.4 },
    });
    const fixed = await t.patch(`/transactions/${created.body.id}`, { amountCash: 13.72, exchangeRate: 0.745652, fxFeeCash: 0.41 });
    expect(fixed.status).toBe(200);
    expect(fixed.body).toMatchObject({ usdPending: false, needsAttention: false, cost: 14.13 });
  });

  it('creates an expense with its tip and deletes them together', async () => {
    const visa = await t.paymentMethod('Visa');
    const ride = await t.post('/transactions', {
      kind: 'expense', item: 'Grab', categoryId: food, amountCash: 12, paymentMethodId: visa, tip: { amount: 2, paidWith: 'separate' },
    });
    expect(ride.status).toBe(201);
    const rows = (await t.get('/transactions')).body;
    expect(rows.map((r: Row) => r.label)).toEqual(['Grab', 'Tip · Grab']);
    expect(rows[1]).toMatchObject({ parentTransactionId: ride.body.id, amountCash: 2, paymentMethodId: visa });
    expect((await t.del(`/transactions/${ride.body.id}`)).status).toBe(204);
    expect((await t.get('/transactions')).body).toEqual([]);
  });

  it('rejects tips and ATM fees on booking rows', async () => {
    await t.stay({ dueAtBookingCash: 300 }, { firstTransaction: { transactionDate: '2027-03-01' } });
    const pay = (await t.get('/transactions')).body[0];
    const res = await t.patch(`/transactions/${pay.id}`, { includedTip: 5 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Booking transactions have no tips or ATM fees');
  });
});
```

- [ ] **Step 2: Run the tests**

Run: `npx vitest --run server/__tests__/receiptEntry.routes.test.ts`
Expected: PASS (3 tests). If one fails, the bug is in Task 3. Fix the repository, not the test.

- [ ] **Step 3: Commit**

```bash
git add server/__tests__/receiptEntry.routes.test.ts
git commit -m "test(server): receipt-first transactions over HTTP" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 5: Payment method refund settings

**Files:**
- Modify: `server/repositories/paymentMethodRepository.ts`
- Modify: `server/routes/paymentMethodRoutes.ts`
- Test: `server/__tests__/receiptEntry.routes.test.ts` (append)

- [ ] **Step 1: Write the failing tests**

Append to the end of `server/__tests__/receiptEntry.routes.test.ts`:

```ts
describe('payment method refund settings', () => {
  it('creates, lists and updates the refund flags', async () => {
    const created = await t.api.post('/payment-methods', { nickname: 'Schwab', refundsAtmFees: true });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ refundsFxFees: false, refundsAtmFees: true, refundsBankFees: false });
    const patched = await t.api.patch(`/payment-methods/${created.body.id}`, { refundsFxFees: true });
    expect(patched.body).toMatchObject({ nickname: 'Schwab', refundsFxFees: true, refundsAtmFees: true, refundsBankFees: false });
    const listed = (await t.api.get('/payment-methods')).body.find((m: Row) => m.id === created.body.id);
    expect(listed).toMatchObject({ refundsFxFees: true, refundsAtmFees: true });
    const bad = await t.api.patch(`/payment-methods/${created.body.id}`, { refundsBankFees: 'yes' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Refund settings must be true or false');
  });

  it('keeps the Cash method without refunds', async () => {
    const cash = (await t.api.get('/payment-methods')).body.find((m: Row) => m.isCash);
    expect(cash).toMatchObject({ refundsFxFees: false, refundsAtmFees: false, refundsBankFees: false });
    const res = await t.api.patch(`/payment-methods/${cash.id}`, { refundsAtmFees: true });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("The Cash payment method can't be changed");
  });
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx vitest --run server/__tests__/receiptEntry.routes.test.ts -t "refund settings"`
Expected: FAIL. `refundsAtmFees` is undefined.

- [ ] **Step 3: Update `server/repositories/paymentMethodRepository.ts`**

Replace the `PaymentMethod` interface, `SELECT` and `hydrate` (lines 5-33) with:

```ts
export interface PaymentMethod {
  id: string;
  nickname: string;
  archived: boolean;
  /** The family's built-in "Cash" method. */
  isCash: boolean;
  /** Defaults for new fees paid with this method: the bank refunds them (receipt-first spec §1.7). */
  refundsFxFees: boolean;
  refundsAtmFees: boolean;
  refundsBankFees: boolean;
  transactionCount: number;
  createdAt: string;
  updatedAt: string;
}

export class PaymentMethodError extends Error {
  constructor(message: string, public status: 400 | 404 | 409) {
    super(message);
    this.name = 'PaymentMethodError';
  }
}

const SELECT = `
  SELECT pm.id, pm.nickname, pm.archived_at as archivedAt, pm.is_cash as isCash, pm.created_at as createdAt, pm.updated_at as updatedAt,
         pm.refunds_fx_fees as refundsFxFees, pm.refunds_atm_fees as refundsAtmFees, pm.refunds_bank_fees as refundsBankFees,
         (SELECT COUNT(*) FROM transactions t WHERE t.payment_method_id = pm.id) as transactionCount
  FROM payment_methods pm`;

function hydrate(row: any): PaymentMethod {
  return {
    id: row.id, nickname: row.nickname, archived: row.archivedAt != null, isCash: Boolean(row.isCash),
    refundsFxFees: Boolean(row.refundsFxFees), refundsAtmFees: Boolean(row.refundsAtmFees), refundsBankFees: Boolean(row.refundsBankFees),
    transactionCount: Number(row.transactionCount ?? 0), createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export interface RefundFlags {
  refundsFxFees?: unknown;
  refundsAtmFees?: unknown;
  refundsBankFees?: unknown;
}

const FLAG_COLUMNS = { refundsFxFees: 'refunds_fx_fees', refundsAtmFees: 'refunds_atm_fees', refundsBankFees: 'refunds_bank_fees' } as const;
type FlagKey = keyof typeof FLAG_COLUMNS;

// The flags present in `input`, validated.
function readFlags(input: RefundFlags): Partial<Record<FlagKey, boolean>> {
  const out: Partial<Record<FlagKey, boolean>> = {};
  for (const key of Object.keys(FLAG_COLUMNS) as FlagKey[]) {
    const value = input[key];
    if (value === undefined) continue;
    if (typeof value !== 'boolean') throw new PaymentMethodError('Refund settings must be true or false', 400);
    out[key] = value;
  }
  return out;
}
```

Replace `create` with:

```ts
  async create(familyId: string, rawNickname: unknown, rawFlags: RefundFlags = {}): Promise<PaymentMethod> {
    const nickname = normalizeNickname(rawNickname);
    const flags = readFlags(rawFlags);
    await this.assertUnique(familyId, nickname, null);
    const id = uuidv4();
    const db = await this.db;
    await db.run(
      `INSERT INTO payment_methods (id, family_id, nickname, refunds_fx_fees, refunds_atm_fees, refunds_bank_fees) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, familyId, nickname, flags.refundsFxFees ? 1 : 0, flags.refundsAtmFees ? 1 : 0, flags.refundsBankFees ? 1 : 0]
    );
    return (await this.getById(familyId, id))!;
  }
```

Replace `update` with:

```ts
  async update(
    familyId: string, id: string, updates: { nickname?: unknown; archived?: unknown } & RefundFlags,
  ): Promise<PaymentMethod> {
    const existing = await this.getById(familyId, id);
    if (!existing) throw new PaymentMethodError('Payment method not found', 404);
    const flags = readFlags(updates);
    if (existing.isCash && (updates.nickname !== undefined || updates.archived !== undefined || Object.keys(flags).length > 0)) {
      throw new PaymentMethodError(CASH_LOCKED, 400);
    }
    const nickname = updates.nickname !== undefined ? normalizeNickname(updates.nickname) : existing.nickname;
    const archived = updates.archived !== undefined ? Boolean(updates.archived) : existing.archived;
    if (!archived) await this.assertUnique(familyId, nickname, id);
    const flag = (key: FlagKey) => ((flags[key] ?? existing[key]) ? 1 : 0);
    const db = await this.db;
    await db.run(
      `UPDATE payment_methods
       SET nickname = ?, archived_at = CASE WHEN ? THEN COALESCE(archived_at, datetime('now')) ELSE NULL END,
           refunds_fx_fees = ?, refunds_atm_fees = ?, refunds_bank_fees = ?,
           updated_at = datetime('now')
       WHERE id = ? AND family_id = ?`,
      [nickname, archived ? 1 : 0, flag('refundsFxFees'), flag('refundsAtmFees'), flag('refundsBankFees'), id, familyId]
    );
    return (await this.getById(familyId, id))!;
  }
```

`findOrCreate` still calls `this.create(familyId, nickname)`. The flags default to off, so it needs no change.

- [ ] **Step 4: Pass the flags through `server/routes/paymentMethodRoutes.ts`**

In the POST handler, replace `repo.create(familyId, req.body?.nickname)` with:

```ts
    res.status(201).json(await repo.create(familyId, req.body?.nickname, req.body ?? {}));
```

In the PATCH handler, replace the two lines in `try` with:

```ts
    const { nickname, archived, refundsFxFees, refundsAtmFees, refundsBankFees } = req.body ?? {};
    res.json(await repo.update(familyId, req.params.id, { nickname, archived, refundsFxFees, refundsAtmFees, refundsBankFees }));
```

- [ ] **Step 5: Run the payment method tests**

Run: `npx vitest --run server/__tests__/receiptEntry.routes.test.ts server/__tests__/paymentMethods.routes.test.ts server/__tests__/paymentMethodNames.routes.test.ts server/__tests__/payment-methods-migration.test.ts`
Expected: PASS.

If an existing test compares a whole payment method with `toEqual`, add the three flags (all `false`) to its expected object.

- [ ] **Step 6: Commit**

```bash
git add server/repositories/paymentMethodRepository.ts server/routes/paymentMethodRoutes.ts server/__tests__/
git commit -m "feat(server): per-payment-method fee refund defaults" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 6: Trip default currency

**Files:**
- Modify: `server/repositories/tripRepository.ts:5-18,42,52,62-70`
- Modify: `server/routes/tripRoutes.ts:130-150`
- Test: `server/__tests__/receiptEntry.routes.test.ts` (append)

- [ ] **Step 1: Write the failing test**

Append to `server/__tests__/receiptEntry.routes.test.ts`:

```ts
describe('trip default currency', () => {
  it('saves, uppercases and clears it', async () => {
    expect((await t.get('')).body.defaultCurrency).toBeNull();
    const saved = await t.put('', { defaultCurrency: 'sgd' });
    expect(saved.status).toBe(200);
    expect(saved.body.defaultCurrency).toBe('SGD');
    expect((await t.get('')).body.defaultCurrency).toBe('SGD');
    expect((await t.put('', { defaultCurrency: null })).body.defaultCurrency).toBeNull();
    const bad = await t.put('', { defaultCurrency: 'dollars' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('defaultCurrency must be a 3-letter currency code');
  });
});
```

- [ ] **Step 2: Run it and check it fails**

Run: `npx vitest --run server/__tests__/receiptEntry.routes.test.ts -t "default currency"`
Expected: FAIL. `defaultCurrency` is undefined.

- [ ] **Step 3: Update `server/repositories/tripRepository.ts`**

Add to the `Trip` interface after `notes?: string | null;`:

```ts
  /** 3-letter code the expense form opens in; null means USD. */
  defaultCurrency?: string | null;
```

In both SELECTs (`getTripById` line 42 and `getTripsByFamily` line 52), replace `notes, created_at as createdAt` with:

```sql
notes, default_currency as defaultCurrency, created_at as createdAt
```

In `updateTrip`'s `fieldMap`, add after `notes: 'notes',`:

```ts
      defaultCurrency: 'default_currency',
```

- [ ] **Step 4: Validate it in `server/routes/tripRoutes.ts`**

Replace the start of the PUT handler (lines 130-138, up to and including the `const updates = …` line) with:

```ts
tripRouter.put('/:tripId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  const body = req.body || {};
  if ('name' in body && (typeof body.name !== 'string' || !body.name.trim())) {
    return res.status(400).json({ error: 'name must be a non-empty string' });
  }
  let defaultCurrency: string | null | undefined;
  if ('defaultCurrency' in body) {
    const raw = body.defaultCurrency;
    if (raw === null || raw === '') defaultCurrency = null;
    else if (typeof raw === 'string' && /^[A-Za-z]{3}$/.test(raw.trim())) defaultCurrency = raw.trim().toUpperCase();
    else return res.status(400).json({ error: 'defaultCurrency must be a 3-letter currency code' });
  }
  try {
    const db = await getDb();
    const oldName = req.trip!.name;
    const named = 'name' in body ? { ...body, name: body.name.trim() } : body;
    const updates = defaultCurrency === undefined ? named : { ...named, defaultCurrency };
```

The rest of the handler (`const changed = …` onwards) is unchanged.

- [ ] **Step 5: Run the trip tests**

Run: `npx vitest --run server/__tests__/receiptEntry.routes.test.ts server/__tests__/trips.routes.test.ts`
Expected: PASS. If a trips test compares a whole trip with `toEqual`, add `defaultCurrency: null` to it.

- [ ] **Step 6: Commit**

```bash
git add server/repositories/tripRepository.ts server/routes/tripRoutes.ts server/__tests__/
git commit -m "feat(server): trip default currency" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 7: Cash on hand

**Files:**
- Create: `server/utils/cashOnHand.ts`, `server/utils/cashOnHand.test.ts`
- Create: `server/repositories/cashOnHandRepository.ts`
- Create: `server/routes/tripCashRoutes.ts`
- Modify: `server/routes.ts:18-27,2140`
- Modify: `server/utils/httpErrors.ts`
- Test: `server/__tests__/receiptEntry.routes.test.ts` (append)

- [ ] **Step 1: Write the balance tests**

Create `server/utils/cashOnHand.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { cashBalances, cashEffect, CashEntry, CashRow } from './cashOnHand';

const row = (over: Partial<CashRow>): CashRow => ({
  id: 'r', kind: 'expense', label: 'Hawker', transactionDate: '2026-12-14', createdAt: '2026-12-14 10:00:00',
  paymentMethodIsCash: true, withdrawalMode: null, foreignCurrency: 'SGD', foreignAmount: 10, amountCash: 0, ...over,
});
const entry = (over: Partial<CashEntry>): CashEntry => ({
  id: 'e', currency: 'SGD', kind: 'start', amount: 50, exchangeRate: 0.74, entryDate: '2026-12-10', createdAt: '2026-12-10 09:00:00', ...over,
});

describe('cashEffect', () => {
  it('adds tracked withdrawals and cash refunds, subtracts cash spending', () => {
    expect(cashEffect(row({ kind: 'withdrawal', withdrawalMode: 'track', paymentMethodIsCash: false, foreignAmount: 200 })))
      .toEqual({ currency: 'SGD', amount: 200 });
    expect(cashEffect(row({ kind: 'withdrawal', withdrawalMode: 'spend', foreignAmount: 200 }))).toBeNull();
    expect(cashEffect(row({}))).toEqual({ currency: 'SGD', amount: -10 });
    expect(cashEffect(row({ paymentMethodIsCash: false }))).toBeNull();
    expect(cashEffect(row({ kind: 'payment', foreignCurrency: null, foreignAmount: null, amountCash: 40 }))).toEqual({ currency: 'USD', amount: -40 });
    expect(cashEffect(row({ kind: 'refund', foreignCurrency: null, foreignAmount: null, amountCash: 5 }))).toEqual({ currency: 'USD', amount: 5 });
  });
});

describe('cashBalances', () => {
  it('always lists USD', () => {
    expect(cashBalances([], [])).toEqual([{ currency: 'USD', balance: 0, start: null, history: [] }]);
  });

  it('sums each currency and orders its history by date, entries first', () => {
    const rows = [
      row({ id: 'w', kind: 'withdrawal', withdrawalMode: 'track', paymentMethodIsCash: false, label: 'ATM withdrawal', foreignAmount: 200, transactionDate: '2026-12-12' }),
      row({ id: 'x', foreignAmount: 30 }),
      row({ id: 'card', paymentMethodIsCash: false, foreignAmount: 5 }),
      row({ id: 'taxi', label: 'Taxi', foreignCurrency: null, foreignAmount: null, amountCash: 12 }),
      row({ id: 'thb', foreignCurrency: 'THB', foreignAmount: 100 }),
    ];
    const entries = [entry({}), entry({ id: 'c', kind: 'correction', amount: 3, exchangeRate: null, entryDate: '2026-12-14' })];
    const balances = cashBalances(rows, entries);
    expect(balances.map(b => [b.currency, b.balance])).toEqual([['SGD', 223], ['THB', -100], ['USD', -12]]);
    const sgd = balances[0];
    expect(sgd.start).toEqual({ entryId: 'e', amount: 50, exchangeRate: 0.74, date: '2026-12-10' });
    expect(sgd.history).toEqual([
      { date: '2026-12-10', label: 'Starting cash', amount: 50, transactionId: null, entryId: 'e' },
      { date: '2026-12-12', label: 'ATM withdrawal', amount: 200, transactionId: 'w', entryId: null },
      { date: '2026-12-14', label: 'Count correction', amount: 3, transactionId: null, entryId: 'c' },
      { date: '2026-12-14', label: 'Hawker', amount: -30, transactionId: 'x', entryId: null },
    ]);
  });
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx vitest --run server/utils/cashOnHand.test.ts`
Expected: FAIL. `./cashOnHand` can't be resolved.

- [ ] **Step 3: Create `server/utils/cashOnHand.ts`**

```ts
// server/utils/cashOnHand.ts — cash in the wallet per currency (receipt-first spec §1.9).
import { round2, TransactionKind, WithdrawalMode } from './transactionRules';

// The TripTransaction fields that matter for cash.
export interface CashRow {
  id: string;
  kind: TransactionKind;
  label: string;
  transactionDate: string;
  createdAt: string;
  paymentMethodIsCash: boolean;
  withdrawalMode: WithdrawalMode | null;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  amountCash: number;
}

export interface CashEntry {
  id: string;
  currency: string;
  kind: 'start' | 'correction';
  amount: number;
  exchangeRate: number | null;
  entryDate: string;
  createdAt: string;
}

export interface CashHistoryLine {
  date: string;
  label: string;
  /** Signed: + into the wallet, − out of it. */
  amount: number;
  transactionId: string | null;
  entryId: string | null;
}

export interface CashBalance {
  currency: string;
  balance: number;
  start: { entryId: string; amount: number; exchangeRate: number | null; date: string } | null;
  history: CashHistoryLine[];
}

// What a row puts into (+) or takes out of (−) the wallet, in its currency; null if it doesn't touch cash.
// Withdrawals add the amount withdrawn (the ATM fee is charged to the card, not taken from the wallet).
export function cashEffect(t: CashRow): { currency: string; amount: number } | null {
  const currency = t.foreignCurrency ?? 'USD';
  const amount = t.foreignCurrency ? t.foreignAmount ?? 0 : t.amountCash;
  if (t.kind === 'withdrawal') return t.withdrawalMode === 'track' ? { currency, amount } : null;
  if (!t.paymentMethodIsCash) return null;
  return { currency, amount: t.kind === 'refund' ? amount : -amount };
}

interface Item { line: CashHistoryLine; rank: number; createdAt: string }

// USD is always listed; other currencies appear once anything touches them. Foreign currencies come first, A–Z.
export function cashBalances(rows: CashRow[], entries: CashEntry[]): CashBalance[] {
  const items = new Map<string, Item[]>([['USD', []]]);
  const starts = new Map<string, NonNullable<CashBalance['start']>>();
  const add = (currency: string, item: Item) => {
    if (!items.has(currency)) items.set(currency, []);
    items.get(currency)!.push(item);
  };
  for (const e of entries) {
    if (e.kind === 'start') starts.set(e.currency, { entryId: e.id, amount: e.amount, exchangeRate: e.exchangeRate, date: e.entryDate });
    add(e.currency, {
      rank: e.kind === 'start' ? 0 : 1,
      createdAt: e.createdAt,
      line: { date: e.entryDate, label: e.kind === 'start' ? 'Starting cash' : 'Count correction', amount: e.amount, transactionId: null, entryId: e.id },
    });
  }
  for (const t of rows) {
    const effect = cashEffect(t);
    if (!effect || effect.amount === 0) continue;
    add(effect.currency, {
      rank: 2,
      createdAt: t.createdAt,
      line: { date: t.transactionDate, label: t.label, amount: round2(effect.amount), transactionId: t.id, entryId: null },
    });
  }
  const currencies = [...items.keys()].filter(c => c !== 'USD').sort().concat('USD');
  return currencies.map(currency => {
    const history = items.get(currency)!
      .sort((a, b) => a.line.date.localeCompare(b.line.date) || a.rank - b.rank || a.createdAt.localeCompare(b.createdAt))
      .map(i => i.line);
    return {
      currency,
      balance: round2(history.reduce((sum, l) => sum + l.amount, 0)),
      start: starts.get(currency) ?? null,
      history,
    };
  });
}
```

- [ ] **Step 4: Run the balance tests**

Run: `npx vitest --run server/utils/cashOnHand.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing HTTP tests**

Append to `server/__tests__/receiptEntry.routes.test.ts`:

```ts
describe('cash on hand', () => {
  const cashId = async () => (await t.api.get('/payment-methods')).body.find((m: Row) => m.isCash).id;

  it('tracks withdrawals and cash spending per currency', async () => {
    const visa = await t.paymentMethod('Visa');
    const cash = await cashId();
    await t.post('/transactions', {
      kind: 'withdrawal', item: 'ATM withdrawal', paymentMethodId: visa, foreignCurrency: 'SGD', foreignAmount: 200, amountCash: 149,
      exchangeRate: 0.745, transactionDate: '2027-03-01',
    });
    await t.post('/transactions', {
      kind: 'expense', item: 'Hawker', categoryId: food, paymentMethodId: cash, foreignCurrency: 'SGD', foreignAmount: 12.5, amountCash: 0,
      transactionDate: '2027-03-02',
    });
    await t.post('/transactions', { kind: 'expense', item: 'Taxi', categoryId: food, paymentMethodId: cash, amountCash: 20, transactionDate: '2027-03-02' });
    const res = await t.get('/cash');
    expect(res.status).toBe(200);
    expect(res.body.map((b: Row) => [b.currency, b.balance])).toEqual([['SGD', 187.5], ['USD', -20]]);
    expect(res.body[0].history.map((l: Row) => l.label)).toEqual(['ATM withdrawal', 'Hawker']);
  });

  it('sets and replaces the starting amount, and removes it', async () => {
    const first = await t.put('/cash/sgd/start', { amount: 50, exchangeRate: 0.74, date: '2027-03-01' });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ currency: 'SGD', balance: 50, start: { amount: 50, exchangeRate: 0.74, date: '2027-03-01' } });
    const second = await t.put('/cash/SGD/start', { amount: 80, date: '2027-03-01' });
    expect(second.body).toMatchObject({ balance: 80, start: { amount: 80, exchangeRate: null } });
    expect((await t.del(`/cash/entries/${second.body.start.entryId}`)).status).toBe(204);
    expect((await t.get('/cash')).body.map((b: Row) => b.currency)).toEqual(['USD']);
    expect((await t.del('/cash/entries/nope')).status).toBe(404);
    const bad = await t.put('/cash/dollars/start', { amount: 1, date: '2027-03-01' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Currency must be a 3-letter code');
  });

  it('records a shortfall as unrecorded spending and a surplus as a correction', async () => {
    await t.put('/cash/SGD/start', { amount: 100, exchangeRate: 0.74, date: '2027-03-01' });
    const short = await t.post('/cash/SGD/count', { counted: 90, date: '2027-03-03' });
    expect(short.status).toBe(200);
    expect(short.body).toMatchObject({ balance: { currency: 'SGD', balance: 90 }, createdEntryId: null });
    const spent = (await t.get('/transactions')).body.find((x: Row) => x.id === short.body.createdTransactionId);
    expect(spent).toMatchObject({
      item: 'Unrecorded cash spending', categoryName: 'Other', foreignAmount: 10, paymentMethodIsCash: true,
      exchangeRate: 0.74, amountCash: 7.4, rateSource: 'cash', transactionDate: '2027-03-03',
    });
    const over = await t.post('/cash/SGD/count', { counted: 95, date: '2027-03-04' });
    expect(over.body).toMatchObject({ balance: { balance: 95 }, createdTransactionId: null, createdEntryId: expect.any(String) });
    const same = await t.post('/cash/SGD/count', { counted: 95, date: '2027-03-04' });
    expect(same.body).toMatchObject({ createdTransactionId: null, createdEntryId: null });
  });

  it('asks for a category when the family has no active Other', async () => {
    await t.seed.db.run(`UPDATE expense_categories SET archived_at = datetime('now') WHERE lower(name) = 'other'`);
    await t.put('/cash/USD/start', { amount: 100, date: '2027-03-01' });
    const res = await t.post('/cash/USD/count', { counted: 60, date: '2027-03-02' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Choose a category for the unrecorded spending');
    const ok = await t.post('/cash/USD/count', { counted: 60, date: '2027-03-02', categoryId: food });
    expect(ok.body.balance.balance).toBe(60);
  });

  it("is closed to other families", async () => {
    const res = await t.api.get(`/trips/${t.tripId}/cash`, await t.otherFamilyAuth());
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 6: Run them and check they fail**

Run: `npx vitest --run server/__tests__/receiptEntry.routes.test.ts -t "cash on hand"`
Expected: FAIL with 404s (no route).

- [ ] **Step 7: Create `server/repositories/cashOnHandRepository.ts`**

```ts
// server/repositories/cashOnHandRepository.ts — starting cash, counting cash (receipt-first spec §1.9, §2.3).
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { cashBalances, CashBalance, CashEntry } from '../utils/cashOnHand';
import { round2, round6 } from '../utils/transactionRules';
import { TransactionRepository } from './transactionRepository';
import { ExpenseCategoryRepository } from './expenseCategoryRepository';
import { PaymentMethodRepository } from './paymentMethodRepository';

export const UNRECORDED_CASH = 'Unrecorded cash spending';

export class CashError extends Error {
  constructor(message: string, public status: 400 | 404 = 400) {
    super(message);
    this.name = 'CashError';
  }
}

export interface CashCountResult {
  balance: CashBalance;
  createdTransactionId: string | null;
  createdEntryId: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function readCurrency(raw: unknown): string {
  const currency = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) throw new CashError('Currency must be a 3-letter code');
  return currency;
}

function readDate(raw: unknown): string {
  if (typeof raw !== 'string' || !DATE_RE.test(raw)) throw new CashError('Date must be YYYY-MM-DD');
  return raw;
}

function readAmount(raw: unknown, message: string): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) throw new CashError(message);
  return round2(raw);
}

export class CashOnHandRepository {
  private db = getDb();
  private transactions = new TransactionRepository();
  private categories = new ExpenseCategoryRepository();
  private paymentMethods = new PaymentMethodRepository();

  async balances(tripId: string): Promise<CashBalance[]> {
    const db = await this.db;
    const entries: CashEntry[] = await db.all(
      `SELECT id, currency, kind, amount, exchange_rate AS exchangeRate, entry_date AS entryDate, created_at AS createdAt
       FROM trip_cash_entries WHERE trip_id = ?`,
      [tripId]
    );
    return cashBalances(await this.transactions.getTransactionsForTrip(tripId), entries);
  }

  async balance(tripId: string, currency: string): Promise<CashBalance> {
    return (await this.balances(tripId)).find(b => b.currency === currency) ?? { currency, balance: 0, start: null, history: [] };
  }

  // Creates or replaces the currency's starting amount.
  async setStart(tripId: string, rawCurrency: unknown, body: Record<string, unknown>): Promise<CashBalance> {
    const currency = readCurrency(rawCurrency);
    const amount = readAmount(body.amount, 'Amount must be 0 or more');
    let rate: number | null = null;
    if (body.exchangeRate !== undefined && body.exchangeRate !== null && body.exchangeRate !== '') {
      if (typeof body.exchangeRate !== 'number' || !Number.isFinite(body.exchangeRate) || body.exchangeRate <= 0) {
        throw new CashError('Exchange rate must be more than 0');
      }
      if (currency === 'USD') throw new CashError('USD cash has no exchange rate');
      rate = round6(body.exchangeRate);
    }
    const date = readDate(body.date);
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(`DELETE FROM trip_cash_entries WHERE trip_id = ? AND currency = ? AND kind = 'start'`, [tripId, currency]);
      await db.run(
        `INSERT INTO trip_cash_entries (id, trip_id, currency, kind, amount, exchange_rate, entry_date) VALUES (?, ?, ?, 'start', ?, ?, ?)`,
        [uuidv4(), tripId, currency, amount, rate, date]
      );
    });
    return this.balance(tripId, currency);
  }

  // Counted less than the balance: an "Unrecorded cash spending" expense. More: a correction entry.
  async count(tripId: string, familyId: string, rawCurrency: unknown, body: Record<string, unknown>): Promise<CashCountResult> {
    const currency = readCurrency(rawCurrency);
    const counted = readAmount(body.counted, 'Counted amount must be 0 or more');
    const date = readDate(body.date);
    const db = await this.db;
    return withTransaction(db, async () => {
      const diff = round2(counted - (await this.balance(tripId, currency)).balance);
      let createdTransactionId: string | null = null;
      let createdEntryId: string | null = null;
      if (diff > 0) {
        createdEntryId = uuidv4();
        await db.run(
          `INSERT INTO trip_cash_entries (id, trip_id, currency, kind, amount, entry_date) VALUES (?, ?, ?, 'correction', ?, ?)`,
          [createdEntryId, tripId, currency, diff, date]
        );
      } else if (diff < 0) {
        const spent = await this.transactions.addTripTransaction(tripId, {
          kind: 'expense',
          item: UNRECORDED_CASH,
          categoryId: await this.shortfallCategory(familyId, body.categoryId),
          transactionDate: date,
          paymentMethodId: await this.paymentMethods.cashId(familyId),
          ...(currency === 'USD' ? { amountCash: -diff } : { foreignCurrency: currency, foreignAmount: -diff, amountCash: 0 }),
        });
        createdTransactionId = spent.id;
      }
      return { balance: await this.balance(tripId, currency), createdTransactionId, createdEntryId };
    });
  }

  async removeEntry(tripId: string, entryId: string): Promise<void> {
    const db = await this.db;
    const result = await db.run(`DELETE FROM trip_cash_entries WHERE id = ? AND trip_id = ?`, [entryId, tripId]);
    if (!result.changes) throw new CashError('Cash entry not found', 404);
  }

  // The chosen category (the transaction repository validates it), else the family's active "Other".
  private async shortfallCategory(familyId: string, raw: unknown): Promise<string> {
    if (typeof raw === 'string' && raw) return raw;
    const other = (await this.categories.list(familyId)).find(c => c.name.trim().toLowerCase() === 'other');
    if (!other) throw new CashError('Choose a category for the unrecorded spending');
    return other.id;
  }
}
```

- [ ] **Step 8: Create `server/routes/tripCashRoutes.ts`**

```ts
// server/routes/tripCashRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { tripAccessMiddleware } from '../middleware/tripAccessMiddleware';
import { CashOnHandRepository } from '../repositories/cashOnHandRepository';
import { knownErrorStatus } from '../utils/httpErrors';

export const tripCashRouter = Router();
const repo = new CashOnHandRepository();

function sendError(res: Response, error: unknown, fallback: string) {
  const status = knownErrorStatus(error);
  if (status !== null) return res.status(status).json({ error: (error as Error).message });
  return res.status(500).json({ error: fallback });
}

tripCashRouter.get('/:tripId/cash', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.balances(req.trip!.id));
  } catch (error) {
    sendError(res, error, 'Failed to fetch cash on hand');
  }
});

tripCashRouter.put('/:tripId/cash/:currency/start', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.setStart(req.trip!.id, req.params.currency, req.body ?? {}));
  } catch (error) {
    sendError(res, error, 'Failed to set starting cash');
  }
});

tripCashRouter.post('/:tripId/cash/:currency/count', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.count(req.trip!.id, req.trip!.family_id, req.params.currency, req.body ?? {}));
  } catch (error) {
    sendError(res, error, 'Failed to count cash');
  }
});

tripCashRouter.delete('/:tripId/cash/entries/:entryId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    await repo.removeEntry(req.trip!.id, req.params.entryId);
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to remove cash entry');
  }
});
```

- [ ] **Step 9: Mount the router and map `CashError`**

In `server/routes.ts`, add after the `tripTransactionRouter` import (line 20):

```ts
import { tripCashRouter } from './routes/tripCashRoutes';
```

and after `router.use('/trips', tripTransactionRouter);` (line 2140):

```ts
router.use('/trips', tripCashRouter);
```

In `server/utils/httpErrors.ts`, add the import:

```ts
import { CashError } from '../repositories/cashOnHandRepository';
```

and add `|| error instanceof CashError` to the condition, after `ExpenseCategoryError`.

- [ ] **Step 10: Run the tests**

Run: `npx vitest --run server/utils/cashOnHand.test.ts server/__tests__/receiptEntry.routes.test.ts`
Expected: PASS.

Run: `npx tsc -p tsconfig.build.json --noEmit`
Expected: 0 errors.

- [ ] **Step 11: Commit**

```bash
git add server/utils/cashOnHand.ts server/utils/cashOnHand.test.ts server/repositories/cashOnHandRepository.ts server/routes/tripCashRoutes.ts server/routes.ts server/utils/httpErrors.ts server/__tests__/receiptEntry.routes.test.ts
git commit -m "feat(server): per-currency cash on hand with starting amount and cash counts" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 8: Vendor list

**Files:**
- Create: `server/repositories/expenseVendorRepository.ts`
- Create: `server/routes/expenseVendorRoutes.ts`
- Modify: `server/routes.ts`
- Test: `server/__tests__/receiptEntry.routes.test.ts` (append)

- [ ] **Step 1: Write the failing test**

Append to `server/__tests__/receiptEntry.routes.test.ts`:

```ts
describe('GET /api/expense-vendors', () => {
  it('lists distinct vendors from manual expenses, newest first', async () => {
    const visa = await t.paymentMethod('Visa');
    const add = (body: Row) => t.post('/transactions', { kind: 'expense', categoryId: food, amountCash: 5, ...body });
    await add({ item: 'grab' });
    await add({ item: 'Hawker' });
    await add({ item: 'Grab ', paymentMethodId: visa, tip: { amount: 1, paidWith: 'separate' } });
    await t.post('/transactions', { kind: 'withdrawal', item: 'ATM withdrawal', amountCash: 100 });
    await t.post('/cash/USD/count', { counted: 90, date: '2027-03-01' });

    const res = await t.api.get('/expense-vendors');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { name: 'Grab', categoryId: food, paymentMethodId: visa, count: 2, lastUsedAt: expect.any(String) },
      { name: 'Hawker', categoryId: food, paymentMethodId: null, count: 1, lastUsedAt: expect.any(String) },
    ]);

    await t.seed.db.run(`UPDATE payment_methods SET archived_at = datetime('now') WHERE id = ?`, [visa]);
    expect((await t.api.get('/expense-vendors')).body[0].paymentMethodId).toBeNull();
    expect((await t.api.get('/expense-vendors', await t.otherFamilyAuth())).body).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it and check it fails**

Run: `npx vitest --run server/__tests__/receiptEntry.routes.test.ts -t "expense-vendors"`
Expected: FAIL with 404.

- [ ] **Step 3: Create `server/repositories/expenseVendorRepository.ts`**

```ts
// server/repositories/expenseVendorRepository.ts — vendor type-ahead (receipt-first spec §2.2).
import { getDb } from '../db';
import { UNRECORDED_CASH } from './cashOnHandRepository';

export interface ExpenseVendor {
  name: string;
  /** From the most recent expense; null when archived. */
  categoryId: string | null;
  paymentMethodId: string | null;
  count: number;
  lastUsedAt: string;
}

export class ExpenseVendorRepository {
  private db = getDb();

  // Distinct trimmed names (case-insensitive; the newest spelling wins) of the family's manual expenses that aren't tips.
  async list(familyId: string): Promise<ExpenseVendor[]> {
    const db = await this.db;
    const rows = await db.all(
      `SELECT trim(t.item) AS name, t.created_at AS createdAt,
              CASE WHEN c.archived_at IS NULL THEN t.category_id END AS categoryId,
              CASE WHEN pm.archived_at IS NULL THEN t.payment_method_id END AS paymentMethodId
       FROM transactions t
       JOIN trips tr ON tr.id = t.trip_id
       LEFT JOIN expense_categories c ON c.id = t.category_id
       LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id
       WHERE tr.family_id = ? AND tr.deleted_at IS NULL
         AND t.kind = 'expense' AND t.booking_id IS NULL AND t.parent_transaction_id IS NULL
         AND t.item IS NOT NULL AND trim(t.item) != '' AND lower(trim(t.item)) != lower(?)
       ORDER BY t.created_at DESC, t.rowid DESC`,
      [familyId, UNRECORDED_CASH]
    );
    const byName = new Map<string, ExpenseVendor>();
    for (const r of rows) {
      const key = String(r.name).toLowerCase();
      const seen = byName.get(key);
      if (seen) {
        seen.count += 1;
        continue;
      }
      byName.set(key, {
        name: r.name, categoryId: r.categoryId ?? null, paymentMethodId: r.paymentMethodId ?? null, count: 1, lastUsedAt: r.createdAt,
      });
    }
    return [...byName.values()];
  }
}
```

- [ ] **Step 4: Create `server/routes/expenseVendorRoutes.ts`**

```ts
// server/routes/expenseVendorRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { ExpenseVendorRepository } from '../repositories/expenseVendorRepository';

export const expenseVendorRouter = Router();
const repo = new ExpenseVendorRepository();

expenseVendorRouter.get('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = req.user?.familyId;
  if (!familyId) return res.status(403).json({ error: 'Vendors belong to a family' });
  try {
    res.json(await repo.list(familyId));
  } catch (error) {
    res.status(500).json({ error: 'Failed to list vendors' });
  }
});
```

- [ ] **Step 5: Mount it in `server/routes.ts`**

Add the import next to the other router imports:

```ts
import { expenseVendorRouter } from './routes/expenseVendorRoutes';
```

and after `router.use('/expense-categories', expenseCategoryRouter);`:

```ts
router.use('/expense-vendors', expenseVendorRouter);
```

- [ ] **Step 6: Run all server tests and the type-check**

Run: `npx vitest --run server && npx tsc -p tsconfig.build.json --noEmit`
Expected: all server tests pass, apart from any failures already in the Task 0 baseline. 0 tsc errors.

- [ ] **Step 7: Commit**

```bash
git add server/repositories/expenseVendorRepository.ts server/routes/expenseVendorRoutes.ts server/routes.ts server/__tests__/receiptEntry.routes.test.ts
git commit -m "feat(server): expense vendor list for the type-ahead" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 9: Client types, API helpers, fixtures and currency options

**Files:**
- Modify: `client/src/types/trip.ts`
- Modify: `client/src/test-utils/transactions.ts`
- Create: `client/src/api/expenseVendorApi.ts`
- Modify: `client/src/api/tripApi.ts`
- Modify: `client/src/api/paymentMethodApi.ts`
- Modify: `client/src/utils/currencies.ts`
- Test: `client/src/__tests__/currencies.test.ts`

The server sends the shapes below (Tasks 3, 5, 6, 7, 8). The payment method refund flags are optional on the client so older fixtures keep type-checking. The server always sends them.

- [ ] **Step 1: Add the types**

In `client/src/types/trip.ts`:

1. In `interface Trip` (line 1), add after the last field:

```ts
  /** ISO code new manual expenses open in when the trip has none yet (null = USD). */
  defaultCurrency?: string | null;
```

2. Directly after the `WithdrawalMode` type (around line 316), add:

```ts
export type RefundStatus = 'none' | 'expected' | 'refunded';

export interface ForeignAmount {
  currency: string;
  amount: number;
}
```

3. In `interface TripTransaction`, add after `updatedAt`:

```ts
  /** Manual row with a foreign amount and no rate yet: amountCash is 0 and not real. */
  usdPending: boolean;
  /** While USD is pending: what was paid (a withdrawal's includes its ATM fee). */
  pendingForeign: ForeignAmount | null;
  /** 'cash': priced at a cash withdrawal's rate, which is not stored on the row. */
  rateSource: 'entered' | 'cash' | null;
  needsAttention: boolean;
  /** The user's own flag; needsAttention is this or usdPending. */
  needsAttentionManual: boolean;
  /** Set on a tip row: the expense it belongs to. */
  parentTransactionId: string | null;
  /** Set on an expense that has a linked tip row. */
  tipTransactionId: string | null;
  /** Tip already inside the amount, for reference (foreign currency when the row is foreign). */
  includedTip: number | null;
  /** Withdrawals: ATM fee in the withdrawal's currency, and its USD share once the rate is known. */
  atmFeeForeign: number | null;
  atmFeeCash: number | null;
  bankFeeCash: number;
  fxFeeRefund: RefundStatus;
  atmFeeRefund: RefundStatus;
  bankFeeRefund: RefundStatus;
  feesAwaitingRefund: { usd: number; foreign: ForeignAmount | null };
```

4. In `interface TransactionPayload`, add after the last field:

```ts
  needsAttention?: boolean;
  includedTip?: number | null;
  atmFeeForeign?: number | null;
  bankFeeCash?: number;
  fxFeeRefund?: RefundStatus;
  atmFeeRefund?: RefundStatus;
  bankFeeRefund?: RefundStatus;
  /** Create only: this row is the tip of that expense. */
  parentTransactionId?: string;
  /** Create of an expense only: also create its linked tip. */
  tip?: { amount: number; paidWith: 'separate' | 'cash' };
```

5. In `interface PaymentMethod` (around line 416), add after `isCash`:

```ts
  /** Fee refund defaults for new transactions paid with this method. */
  refundsFxFees?: boolean;
  refundsAtmFees?: boolean;
  refundsBankFees?: boolean;
```

6. At the end of the file, add:

```ts
export type RefundFlags = Partial<Pick<PaymentMethod, 'refundsFxFees' | 'refundsAtmFees' | 'refundsBankFees'>>;

/** A previous manual expense name, for the vendor type-ahead. */
export interface ExpenseVendor {
  name: string;
  categoryId: string | null;
  paymentMethodId: string | null;
  count: number;
  lastUsedAt: string;
}

export interface CashHistoryLine {
  date: string;
  label: string;
  /** Signed: + into the wallet, − out of it. */
  amount: number;
  transactionId: string | null;
  entryId: string | null;
}

export interface CashBalance {
  currency: string;
  balance: number;
  start: { entryId: string; amount: number; exchangeRate: number | null; date: string } | null;
  history: CashHistoryLine[];
}

export interface CashCountResult {
  balance: CashBalance;
  createdTransactionId: string | null;
  createdEntryId: string | null;
}
```

- [ ] **Step 2: Give the fixtures the new fields**

In `client/src/test-utils/transactions.ts`, replace the line `cost: 10, createdAt: '', updatedAt: '',` with:

```ts
    cost: 10, createdAt: '', updatedAt: '',
    usdPending: false, pendingForeign: null, rateSource: null, needsAttention: false, needsAttentionManual: false,
    parentTransactionId: null, tipTransactionId: null, includedTip: null,
    atmFeeForeign: null, atmFeeCash: null, bankFeeCash: 0,
    fxFeeRefund: 'none', atmFeeRefund: 'none', bankFeeRefund: 'none',
    feesAwaitingRefund: { usd: 0, foreign: null },
```

- [ ] **Step 3: Create the vendor API helper**

Create `client/src/api/expenseVendorApi.ts`:

```ts
import { ExpenseVendor } from '../types/trip';
import { getAuthToken } from '../api';

const API_BASE = '/api/expense-vendors';

function headers(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const expenseVendorApi = {
  // Family-wide, most recently used first; the form filters as the user types.
  list: async (): Promise<ExpenseVendor[]> => {
    const response = await fetch(API_BASE, { headers: headers() });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.error || `API Error: ${response.status}`);
    }
    return response.json();
  },
};
```

- [ ] **Step 4: Add the cash endpoints to `tripApi`**

In `client/src/api/tripApi.ts`, add `CashBalance, CashCountResult` to the `../types/trip` import list. Then add these entries to the `tripApi` object, directly after `deleteTripTransaction`:

```ts
  // Cash on hand per currency (USD always listed)
  getCash: async (tripId: string): Promise<CashBalance[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/cash`, { headers: authHeaders() });
    return handleResponse(response);
  },

  setCashStart: async (
    tripId: string, currency: string, body: { amount: number; exchangeRate: number | null; date: string },
  ): Promise<CashBalance> => {
    const response = await fetch(`${API_BASE}/${tripId}/cash/${currency}/start`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    return handleResponse(response);
  },

  countCash: async (
    tripId: string, currency: string, body: { counted: number; date: string; categoryId?: string },
  ): Promise<CashCountResult> => postJson(`${API_BASE}/${tripId}/cash/${currency}/count`, body),

  deleteCashEntry: async (tripId: string, entryId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/cash/entries/${entryId}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) await handleResponse(response);
  },
```

- [ ] **Step 5: Let `paymentMethodApi.update` send the refund flags**

In `client/src/api/paymentMethodApi.ts`, change the import to `import { PaymentMethod, RefundFlags } from '../types/trip';` and the `update` signature to:

```ts
  update: async (id: string, updates: { nickname?: string; archived?: boolean } & RefundFlags): Promise<PaymentMethod> =>
```

(The body line stays the same.)

- [ ] **Step 6: Write the failing currency options test**

Append to `client/src/__tests__/currencies.test.ts`:

```ts
import { currencyOptionsWithUsd } from '../utils/currencies';

describe('currencyOptionsWithUsd', () => {
  it('puts USD first, then the common currencies', () => {
    const options = currencyOptionsWithUsd();
    expect(options[0]).toEqual({ value: 'USD', label: 'USD — US dollar' });
    expect(options[1]).toEqual({ value: 'EUR', label: 'EUR — Euro' });
    expect(options.filter(o => o.value === 'USD')).toHaveLength(1);
  });

  it('keeps a saved code that is not in the list', () => {
    expect(currencyOptionsWithUsd('XAF').slice(0, 2).map(o => o.value)).toEqual(['USD', 'XAF']);
    expect(currencyOptionsWithUsd('USD').filter(o => o.value === 'USD')).toHaveLength(1);
  });
});
```

- [ ] **Step 7: Run it and check it fails**

Run: `npx vitest --run client/src/__tests__/currencies.test.ts`
Expected: FAIL. `currencyOptionsWithUsd` is not a function.

- [ ] **Step 8: Add `currencyOptionsWithUsd`**

Append to `client/src/utils/currencies.ts`:

```ts
// Manual expense currency select: USD first, then the common currencies (and a saved code outside the list).
export function currencyOptionsWithUsd(current?: string | null): { value: string; label: string }[] {
  return [{ value: 'USD', label: 'USD — US dollar' }, ...currencyOptions(current === 'USD' ? null : current)];
}
```

- [ ] **Step 9: Run the test and the client type-check**

Run: `npx vitest --run client/src/__tests__/currencies.test.ts && npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"`
Expected: tests PASS. The error count is no higher than the Task 0 baseline.

- [ ] **Step 10: Commit**

```bash
git add client/src/types/trip.ts client/src/test-utils/transactions.ts client/src/api/expenseVendorApi.ts client/src/api/tripApi.ts client/src/api/paymentMethodApi.ts client/src/utils/currencies.ts client/src/__tests__/currencies.test.ts
git commit -m "feat(client): types and API helpers for receipt-first entry" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 10: Entry currency and cash-rate hint

**Files:**
- Create: `client/src/utils/entryCurrency.ts`
- Test: `client/src/__tests__/entryCurrency.test.ts`
- Modify: `vitest.config.ts`

`entryCurrency` picks the currency a new manual row opens in (spec Decisions): the most recently **created** manual row's currency, else the trip default, else USD. `cashRateHint` mirrors the server's cash rate lookup (`server/utils/cashRate.ts`, Task 1) so the form can show the rate a Cash-paid row will get:
1. the latest tracked withdrawal in that currency, with an entered rate, on or before the date;
2. else the earliest one after the date;
3. else the starting-cash rate.

- [ ] **Step 1: Write the failing tests**

Create `client/src/__tests__/entryCurrency.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { cashRateHint, entryCurrency } from '../utils/entryCurrency';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';

describe('entryCurrency', () => {
  it('uses the most recently created manual row, ignoring booking rows', () => {
    const rows = [
      makeTransaction({ id: 'a', foreignCurrency: 'SGD', foreignAmount: 10, createdAt: '2026-12-14 10:00:00' }),
      makeTransaction({ id: 'b', foreignCurrency: 'THB', foreignAmount: 100, createdAt: '2026-12-15 09:00:00', transactionDate: '2026-12-01' }),
      makeBookingTransaction({ id: 'c', createdAt: '2026-12-16 09:00:00' }),
    ];
    expect(entryCurrency(rows, 'MYR')).toBe('THB');
  });

  it('returns USD when the last manual row was in USD', () => {
    const rows = [
      makeTransaction({ id: 'a', foreignCurrency: 'SGD', foreignAmount: 10, createdAt: '2026-12-14 10:00:00' }),
      makeTransaction({ id: 'b', createdAt: '2026-12-14 11:00:00' }),
    ];
    expect(entryCurrency(rows, 'SGD')).toBe('USD');
  });

  it('falls back to the trip default, then USD', () => {
    expect(entryCurrency([makeBookingTransaction()], 'SGD')).toBe('SGD');
    expect(entryCurrency([], null)).toBe('USD');
    expect(entryCurrency([], undefined)).toBe('USD');
  });
});

describe('cashRateHint', () => {
  const withdrawal = (id: string, date: string, rate: number | null, over: Record<string, unknown> = {}) => makeTransaction({
    id, kind: 'withdrawal', withdrawalMode: 'track', transactionDate: date, createdAt: `${date} 10:00:00`,
    foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: rate, rateSource: rate === null ? null : 'entered', ...over,
  });

  it('uses the latest withdrawal on or before the date', () => {
    const rows = [withdrawal('w1', '2026-12-10', 0.74), withdrawal('w2', '2026-12-14', 0.7457), withdrawal('w3', '2026-12-20', 0.75)];
    expect(cashRateHint(rows, 'SGD', '2026-12-15')).toEqual({ rate: 0.7457, date: '2026-12-14' });
    expect(cashRateHint(rows, 'SGD', '2026-12-14')).toEqual({ rate: 0.7457, date: '2026-12-14' });
  });

  it('falls back to the earliest later withdrawal, then the starting cash rate', () => {
    const rows = [withdrawal('w3', '2026-12-20', 0.75), withdrawal('w2', '2026-12-14', 0.7457)];
    expect(cashRateHint(rows, 'SGD', '2026-12-01')).toEqual({ rate: 0.7457, date: '2026-12-14' });
    expect(cashRateHint([], 'SGD', '2026-12-01', 0.73)).toEqual({ rate: 0.73, date: null });
    expect(cashRateHint([], 'SGD', '2026-12-01')).toBeNull();
  });

  it('ignores pending, spend-mode and other-currency withdrawals', () => {
    const rows = [
      withdrawal('p', '2026-12-10', null),
      withdrawal('s', '2026-12-10', 0.7, { withdrawalMode: 'spend' }),
      withdrawal('t', '2026-12-10', 0.03, { foreignCurrency: 'THB' }),
    ];
    expect(cashRateHint(rows, 'SGD', '2026-12-15')).toBeNull();
  });
});
```

- [ ] **Step 2: Register the test file**

In `vitest.config.ts`, add this line to the `include` array directly before `'src/**/*.test.{ts,tsx}',`:

```ts
      'client/src/__tests__/entryCurrency.test.ts', // Manual entry currency and cash rate hint
```

- [ ] **Step 3: Run it and check it fails**

Run: `npx vitest --run client/src/__tests__/entryCurrency.test.ts`
Expected: FAIL. `../utils/entryCurrency` can't be resolved.

- [ ] **Step 4: Implement**

Create `client/src/utils/entryCurrency.ts`:

```ts
// client/src/utils/entryCurrency.ts
import { TripTransaction } from '../types/trip';

// Currency a new manual expense or withdrawal opens in: the most recently created manual row's,
// else the trip default, else USD.
export function entryCurrency(rows: TripTransaction[], tripDefault: string | null | undefined): string {
  let latest: TripTransaction | null = null;
  for (const r of rows) {
    if (r.bookingId) continue;
    if (!latest || r.createdAt >= latest.createdAt) latest = r;
  }
  if (latest) return latest.foreignCurrency ?? 'USD';
  return tripDefault || 'USD';
}

export interface CashRateHint {
  rate: number;
  /** Date of the withdrawal the rate comes from; null = the starting-cash rate. */
  date: string | null;
}

const usable = (w: TripTransaction, currency: string) =>
  w.kind === 'withdrawal' && w.withdrawalMode === 'track' && w.foreignCurrency === currency
  && w.rateSource === 'entered' && w.exchangeRate !== null;

// The rate the server will price a Cash-paid `currency` row at (same order as server/utils/cashRate.ts).
export function cashRateHint(
  rows: TripTransaction[], currency: string, date: string, startRate: number | null = null,
): CashRateHint | null {
  let before: TripTransaction | null = null;
  let after: TripTransaction | null = null;
  for (const w of rows) {
    if (!usable(w, currency)) continue;
    if (w.transactionDate <= date) {
      const later = !before || w.transactionDate > before.transactionDate
        || (w.transactionDate === before.transactionDate && w.createdAt >= before.createdAt);
      if (later) before = w;
    } else {
      const earlier = !after || w.transactionDate < after.transactionDate
        || (w.transactionDate === after.transactionDate && w.createdAt < after.createdAt);
      if (earlier) after = w;
    }
  }
  const pick = before ?? after;
  if (pick) return { rate: pick.exchangeRate as number, date: pick.transactionDate };
  return startRate ? { rate: startRate, date: null } : null;
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/entryCurrency.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 6: Commit**

```bash
git add client/src/utils/entryCurrency.ts client/src/__tests__/entryCurrency.test.ts vitest.config.ts
git commit -m "feat(client): entry currency and cash rate hint" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 11: Manual entry draft model

**Files:**
- Create: `client/src/utils/entryDraft.ts`
- Test: `client/src/__tests__/entryDraft.test.ts`
- Modify: `vitest.config.ts`

A pure model of the receipt-first form, separate from `transactionDraft.ts`, which stays for booking rows.
- The receipt side: currency, amount, tip, ATM fee.
- The statement side: Charged (USD), rate, fees, refund statuses.

Of Charged (USD) and Rate, the one the user typed last is the source and the other is derived from it. The base for the derivation is the amount, plus the ATM fee for withdrawals. Clearing either clears both, which leaves the row USD-pending.

- [ ] **Step 1: Write the failing tests**

Create `client/src/__tests__/entryDraft.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  EntryDraft, applyRefundDefaults, editStatement, entryDraftError, entryDraftFromTransaction, entryPayload, isUsdPending,
  newEntryDraft, newTipDraft, setEntryAmount, setEntryAtmFee, setEntryCurrency, setEntryKind, setRefund,
} from '../utils/entryDraft';
import { makeTransaction } from '../test-utils/transactions';
import type { PaymentMethod } from '../types/trip';

const DAY = '2026-12-14';
const sgdLunch = (): EntryDraft => ({
  ...newEntryDraft('expense', 'SGD', DAY), item: 'Hawker', categoryId: 'food', amount: '18.40', paymentMethod: { id: 'visa' },
});
const method = (flags: Partial<PaymentMethod> = {}): PaymentMethod => ({
  id: 'visa', nickname: 'Visa', archived: false, isCash: false, transactionCount: 0, createdAt: '', updatedAt: '', ...flags,
});

describe('newEntryDraft / newTipDraft', () => {
  it('starts in the given currency with nothing on the statement side', () => {
    expect(newEntryDraft('expense', 'SGD', DAY)).toMatchObject({
      kind: 'expense', currency: 'SGD', transactionDate: DAY, item: '', tipMode: 'included', usdSource: null,
      refunds: { fx: 'none', atm: 'none', bank: 'none' }, withdrawalMode: 'track', statementOpen: false,
    });
    expect(newEntryDraft('withdrawal', 'SGD', DAY).item).toBe('ATM withdrawal');
  });

  it('starts a tip from its expense', () => {
    const parent = makeTransaction({ id: 'p', item: 'Grab', foreignCurrency: 'SGD', foreignAmount: 20, paymentMethodId: 'visa', transactionDate: DAY });
    expect(newTipDraft(parent)).toMatchObject({
      kind: 'expense', parentId: 'p', item: 'Grab', categoryId: 'food', currency: 'SGD', paymentMethod: { id: 'visa' }, transactionDate: DAY,
    });
  });
});

describe('statement side', () => {
  it('derives the rate from Charged (USD) and back', () => {
    const byUsd = editStatement(sgdLunch(), 'usd', '13.72');
    expect(byUsd).toMatchObject({ chargedUsd: '13.72', rate: '0.745652', usdSource: 'usd' });
    const byRate = editStatement(sgdLunch(), 'rate', '0.7457');
    expect(byRate).toMatchObject({ chargedUsd: '13.72', rate: '0.7457', usdSource: 'rate' });
    expect(editStatement(byRate, 'rate', '')).toMatchObject({ chargedUsd: '', rate: '', usdSource: null });
  });

  it('re-derives when the amount changes', () => {
    const d = editStatement(sgdLunch(), 'rate', '0.75');
    expect(setEntryAmount(d, '20').chargedUsd).toBe('15.00');
    const u = editStatement(sgdLunch(), 'usd', '15');
    expect(setEntryAmount(u, '20').rate).toBe('0.75');
  });

  it('prices a withdrawal on the amount plus the ATM fee', () => {
    const w = { ...newEntryDraft('withdrawal', 'SGD', DAY), amount: '200' };
    const d = editStatement(setEntryAtmFee(w, '5'), 'usd', '152.87');
    expect(d.rate).toBe('0.745707');
    expect(entryPayload(d, false)).toMatchObject({ amountCash: 149.14, exchangeRate: 0.745707, foreignAmount: 200, atmFeeForeign: 5 });
  });

  it('clears the statement side when the currency changes', () => {
    const d = editStatement(sgdLunch(), 'usd', '13.72');
    expect(setEntryCurrency(d, 'THB')).toMatchObject({ currency: 'THB', chargedUsd: '', rate: '', usdSource: null });
  });

  it('is pending while a foreign amount has no rate', () => {
    expect(isUsdPending(sgdLunch())).toBe(true);
    expect(isUsdPending(editStatement(sgdLunch(), 'usd', '13.72'))).toBe(false);
    expect(isUsdPending({ ...sgdLunch(), currency: 'USD' })).toBe(false);
    expect(isUsdPending({ ...sgdLunch(), amount: '' })).toBe(false);
  });
});

describe('setEntryKind', () => {
  it('swaps the default item and drops fields the other kind lacks', () => {
    const d = { ...newEntryDraft('expense', 'SGD', DAY), points: '500', loyaltyProgram: { id: 'lp' }, tipAmount: '3' };
    const w = setEntryKind(d, 'withdrawal');
    expect(w).toMatchObject({ kind: 'withdrawal', item: 'ATM withdrawal', points: '', loyaltyProgram: null, tipAmount: '' });
    expect(setEntryKind({ ...w, atmFee: '5' }, 'expense')).toMatchObject({ item: '', atmFee: '' });
    expect(setEntryKind({ ...d, item: 'DBS' }, 'withdrawal').item).toBe('DBS');
  });
});

describe('refund defaults', () => {
  it('follow the payment method until the user changes a select', () => {
    const d = applyRefundDefaults(sgdLunch(), method({ refundsFxFees: true, refundsAtmFees: true }));
    expect(d.refunds).toEqual({ fx: 'expected', atm: 'expected', bank: 'none' });
    const touched = setRefund(d, 'fx', 'none');
    expect(applyRefundDefaults(touched, method({ refundsFxFees: true, refundsBankFees: true })).refunds)
      .toEqual({ fx: 'none', atm: 'none', bank: 'expected' });
    expect(applyRefundDefaults(touched, null).refunds).toEqual({ fx: 'none', atm: 'none', bank: 'none' });
  });
});

describe('entryDraftError', () => {
  it('blocks only what can never be reconciled later', () => {
    const empty = newEntryDraft('expense', 'SGD', DAY);
    expect(entryDraftError(empty)).toBe('Enter the vendor');
    expect(entryDraftError({ ...empty, item: 'Hawker' })).toBe('Choose a category');
    expect(entryDraftError({ ...empty, item: 'Hawker', categoryId: 'food' })).toBe('Enter the amount');
    expect(entryDraftError(sgdLunch())).toBeNull();
    expect(entryDraftError({ ...sgdLunch(), amount: '-1' })).toBe('Amounts must be 0 or more');
    expect(entryDraftError({ ...sgdLunch(), tipAmount: '-1' })).toBe('Amounts must be 0 or more');
    expect(entryDraftError({ ...sgdLunch(), fxFee: '-1' })).toBe('Fees must be 0 or more');
    expect(entryDraftError({ ...sgdLunch(), points: '1.5' })).toBe('Points must be a whole number');
    expect(entryDraftError({ ...sgdLunch(), points: '500' })).toBe('Choose the loyalty program for these points');
  });

  it('checks withdrawals and tips', () => {
    const w = newEntryDraft('withdrawal', 'SGD', DAY);
    expect(entryDraftError(w)).toBe('Enter the amount withdrawn');
    expect(entryDraftError({ ...w, item: ' ' })).toBe('Enter a description');
    expect(entryDraftError({ ...w, amount: '200', atmFee: '-5' })).toBe('Fees must be 0 or more');
    const tip = { ...newEntryDraft('expense', 'SGD', DAY), parentId: 'p' };
    expect(entryDraftError(tip)).toBe('Enter the amount');
    expect(entryDraftError({ ...tip, amount: '3' })).toBeNull();
  });
});

describe('entryPayload', () => {
  it('saves a foreign expense with USD pending', () => {
    expect(entryPayload(sgdLunch(), false)).toEqual({
      kind: 'expense', transactionDate: DAY, amountCash: 0, amountPoints: 0, loyaltyProgramId: null, paymentMethodId: 'visa', notes: null,
      foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null,
      fxFeeCash: 0, bankFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null, fxFeeRefund: 'none', bankFeeRefund: 'none', needsAttention: false,
      item: 'Hawker', categoryId: 'food', includedTip: null,
    });
  });

  it('saves a USD expense and a reconciled foreign one', () => {
    expect(entryPayload({ ...sgdLunch(), currency: 'USD', amount: '12.5' }, false))
      .toMatchObject({ amountCash: 12.5, foreignCurrency: null, foreignAmount: null, exchangeRate: null });
    const d = { ...editStatement(sgdLunch(), 'usd', '13.72'), fxFee: '0.41', refunds: { fx: 'expected' as const, atm: 'none' as const, bank: 'none' as const } };
    expect(entryPayload(d, false)).toMatchObject({ amountCash: 13.72, exchangeRate: 0.745652, fxFeeCash: 0.41, fxFeeRefund: 'expected' });
  });

  it('sends the tip by mode on create, and only the included tip on edit', () => {
    const d = { ...sgdLunch(), tipAmount: '3' };
    expect(entryPayload(d, false)).toMatchObject({ includedTip: 3 });
    expect(entryPayload(d, false)).not.toHaveProperty('tip');
    expect(entryPayload({ ...d, tipMode: 'separate' }, false)).toMatchObject({ includedTip: null, tip: { amount: 3, paidWith: 'separate' } });
    expect(entryPayload({ ...d, tipMode: 'cash' }, false)).toMatchObject({ tip: { amount: 3, paidWith: 'cash' } });
    const edit = entryPayload({ ...d, tipMode: 'separate' }, true);
    expect(edit).toMatchObject({ includedTip: 3 });
    expect(edit).not.toHaveProperty('tip');
    expect(edit).not.toHaveProperty('kind');
  });

  it('creates a tip with its parent and never sends item or category for it', () => {
    const tip = { ...newEntryDraft('expense', 'SGD', DAY), parentId: 'p', item: 'Grab', categoryId: 'food', amount: '3' };
    const created = entryPayload(tip, false);
    expect(created).toMatchObject({ kind: 'expense', parentTransactionId: 'p', foreignAmount: 3 });
    expect(created).not.toHaveProperty('item');
    expect(created).not.toHaveProperty('categoryId');
    expect(entryPayload(tip, true)).not.toHaveProperty('parentTransactionId');
  });

  it('saves a withdrawal without sending a mode', () => {
    const w = { ...newEntryDraft('withdrawal', 'SGD', DAY), amount: '200', atmFee: '5', refunds: { fx: 'none' as const, atm: 'expected' as const, bank: 'none' as const } };
    const p = entryPayload(w, false);
    expect(p).toMatchObject({
      kind: 'withdrawal', item: 'ATM withdrawal', amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: null,
      atmFeeForeign: 5, atmFeeRefund: 'expected',
    });
    expect(p).not.toHaveProperty('withdrawalMode');
    expect(p).not.toHaveProperty('categoryId');
  });

  it('sends the manual needs-attention flag', () => {
    expect(entryPayload({ ...sgdLunch(), needsAttention: true }, true)).toMatchObject({ needsAttention: true });
  });
});

describe('entryDraftFromTransaction', () => {
  it('reads a reconciled foreign expense and opens the statement', () => {
    const t = makeTransaction({
      item: 'Hawker', foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: 0.745652, amountCash: 13.72, rateSource: 'entered',
      includedTip: 2, fxFeeCash: 0.41, fxFeeRefund: 'expected', needsAttentionManual: true, paymentMethodId: 'visa',
    });
    expect(entryDraftFromTransaction(t)).toMatchObject({
      kind: 'expense', item: 'Hawker', currency: 'SGD', amount: '18.4', tipAmount: '2', chargedUsd: '13.72', rate: '0.745652',
      usdSource: 'usd', fxFee: '0.41', refunds: { fx: 'expected', atm: 'none', bank: 'none' }, needsAttention: true, statementOpen: true,
      paymentMethod: { id: 'visa' },
    });
  });

  it('leaves a cash-rate row and a pending row unpriced', () => {
    const cash = makeTransaction({ foreignCurrency: 'SGD', foreignAmount: 30, exchangeRate: 0.745, amountCash: 22.35, rateSource: 'cash' });
    expect(entryDraftFromTransaction(cash)).toMatchObject({ amount: '30', chargedUsd: '', rate: '', usdSource: null, statementOpen: false });
    const pending = makeTransaction({ foreignCurrency: 'SGD', foreignAmount: 18.4, amountCash: 0, usdPending: true });
    expect(entryDraftFromTransaction(pending)).toMatchObject({ amount: '18.4', rate: '' });
  });

  it('reads a withdrawal, re-deriving its charge from the rate', () => {
    const w = makeTransaction({
      kind: 'withdrawal', item: 'ATM withdrawal', withdrawalMode: 'spend', foreignCurrency: 'SGD', foreignAmount: 200, atmFeeForeign: 5,
      exchangeRate: 0.7457, amountCash: 149.14, rateSource: 'entered',
    });
    expect(entryDraftFromTransaction(w)).toMatchObject({
      kind: 'withdrawal', amount: '200', atmFee: '5', rate: '0.7457', chargedUsd: '152.87', usdSource: 'rate', withdrawalMode: 'spend',
    });
  });

  it('reads a USD row and a tip row', () => {
    expect(entryDraftFromTransaction(makeTransaction())).toMatchObject({ currency: 'USD', amount: '10', statementOpen: false });
    expect(entryDraftFromTransaction(makeTransaction({ parentTransactionId: 'p' })).parentId).toBe('p');
  });
});
```

- [ ] **Step 2: Register the test file**

In `vitest.config.ts`, add directly before `'src/**/*.test.{ts,tsx}',`:

```ts
      'client/src/__tests__/entryDraft.test.ts', // Receipt-first form draft, validation and payload
```

- [ ] **Step 3: Run it and check it fails**

Run: `npx vitest --run client/src/__tests__/entryDraft.test.ts`
Expected: FAIL. `../utils/entryDraft` can't be resolved.

- [ ] **Step 4: Implement**

Create `client/src/utils/entryDraft.ts`:

```ts
// client/src/utils/entryDraft.ts
// The receipt-first form for manual expenses, tips and cash withdrawals (spec §3.1). The receipt side
// (currency, amount, tip, ATM fee) is entered on the go; the statement side (USD, rate, fees) may stay
// empty until the card statement arrives, which leaves the row USD-pending.
import { PaymentMethod, RefundStatus, TransactionPayload, TripTransaction } from '../types/trip';
import { PickerValue, loyaltyProgramPayload, paymentMethodPayload, pickerFromId } from './pickerValue';
import { round2, round6 } from './transactionMath';
import { todayLocal } from './priceEntry';
import { DEFAULT_WITHDRAWAL_ITEM } from './transactionDraft';

export type EntryKind = 'expense' | 'withdrawal';
export type TipMode = 'included' | 'separate' | 'cash';
export type FeeKey = 'fx' | 'atm' | 'bank';

export const FEE_KEYS: FeeKey[] = ['fx', 'atm', 'bank'];

export interface EntryDraft {
  kind: EntryKind;
  /** Set on a tip: the expense it belongs to (its item and category come from there). */
  parentId: string | null;
  /** Vendor (expenses) or description (withdrawals). */
  item: string;
  transactionDate: string;
  categoryId: string | null;
  /** 'USD' or an ISO code. */
  currency: string;
  /** What the receipt says, in `currency`; for withdrawals the amount withdrawn. */
  amount: string;
  points: string;
  loyaltyProgram: PickerValue;
  paymentMethod: PickerValue;
  notes: string;
  /** Expenses that aren't tips. */
  tipAmount: string;
  tipMode: TipMode;
  /** Withdrawals, in `currency`. */
  atmFee: string;
  /** Foreign rows: the USD charged on the statement and the rate. */
  chargedUsd: string;
  rate: string;
  /** Which of chargedUsd / rate the user typed last; the other is derived. */
  usdSource: 'usd' | 'rate' | null;
  fxFee: string;
  bankFee: string;
  otherFees: string;
  otherFeesLabel: string;
  refunds: Record<FeeKey, RefundStatus>;
  /** Refund selects the user changed; payment method defaults leave them alone. */
  refundTouched: FeeKey[];
  /** The manual needs-attention flag. */
  needsAttention: boolean;
  /** Kept from an existing row; new withdrawals always track. */
  withdrawalMode: 'track' | 'spend';
  statementOpen: boolean;
}

const positive = (s: string): number | null => {
  const n = Number(s);
  return s.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
};
const text = (n: number | null | undefined) => (n ? String(n) : '');
const isNumber = (s: string) => s.trim() !== '' && Number.isFinite(Number(s));
const badMoney = (s: string) => s.trim() !== '' && !(isNumber(s) && Number(s) >= 0);

export const isForeign = (d: EntryDraft) => d.currency !== 'USD';

// What the card was charged for, in the draft's currency: the amount, plus a withdrawal's ATM fee.
export function chargedForeign(d: EntryDraft): number | null {
  const amount = positive(d.amount);
  if (amount === null) return null;
  return round2(amount + (d.kind === 'withdrawal' ? positive(d.atmFee) ?? 0 : 0));
}

// Re-derives whichever of chargedUsd / rate the user did not type.
export function syncStatement(d: EntryDraft): EntryDraft {
  const base = chargedForeign(d);
  if (d.usdSource === 'usd') {
    const usd = positive(d.chargedUsd);
    return { ...d, rate: usd !== null && base !== null ? String(round6(usd / base)) : '' };
  }
  if (d.usdSource === 'rate') {
    const rate = positive(d.rate);
    return { ...d, chargedUsd: rate !== null && base !== null ? round2(rate * base).toFixed(2) : '' };
  }
  return d;
}

// Clearing either field clears both: the row goes back to USD-pending.
export function editStatement(d: EntryDraft, field: 'usd' | 'rate', value: string): EntryDraft {
  if (!value.trim()) return { ...d, chargedUsd: '', rate: '', usdSource: null };
  return syncStatement(field === 'usd' ? { ...d, chargedUsd: value, usdSource: 'usd' } : { ...d, rate: value, usdSource: 'rate' });
}

export function newEntryDraft(kind: EntryKind, currency: string, today = todayLocal()): EntryDraft {
  return {
    kind, parentId: null, item: kind === 'withdrawal' ? DEFAULT_WITHDRAWAL_ITEM : '', transactionDate: today, categoryId: null,
    currency: currency || 'USD', amount: '', points: '', loyaltyProgram: null, paymentMethod: null, notes: '',
    tipAmount: '', tipMode: 'included', atmFee: '', chargedUsd: '', rate: '', usdSource: null,
    fxFee: '', bankFee: '', otherFees: '', otherFeesLabel: '',
    refunds: { fx: 'none', atm: 'none', bank: 'none' }, refundTouched: [], needsAttention: false,
    withdrawalMode: 'track', statementOpen: false,
  };
}

// A tip for `parent`: same currency, date and payment method to start with.
export function newTipDraft(parent: TripTransaction): EntryDraft {
  return {
    ...newEntryDraft('expense', parent.foreignCurrency ?? 'USD', parent.transactionDate),
    parentId: parent.id, item: parent.item ?? '', categoryId: parent.categoryId, paymentMethod: pickerFromId(parent.paymentMethodId),
  };
}

export function hasStatementData(d: EntryDraft): boolean {
  return Boolean(d.chargedUsd || d.rate || positive(d.fxFee) || positive(d.bankFee) || positive(d.otherFees));
}

export function entryDraftFromTransaction(t: TripTransaction): EntryDraft {
  const kind: EntryKind = t.kind === 'withdrawal' ? 'withdrawal' : 'expense';
  const foreign = t.foreignCurrency !== null;
  // A cash-rate row leaves rate and USD empty so saving keeps the rate derived (spec §1.3).
  const entered = foreign && t.rateSource === 'entered' && t.exchangeRate !== null;
  const base: EntryDraft = {
    ...newEntryDraft(kind, t.foreignCurrency ?? 'USD', t.transactionDate),
    parentId: t.parentTransactionId,
    item: t.item ?? '',
    categoryId: t.categoryId,
    amount: text(foreign ? t.foreignAmount : t.amountCash),
    points: t.amountPoints ? String(t.amountPoints) : '',
    loyaltyProgram: pickerFromId(t.loyaltyProgramId),
    paymentMethod: pickerFromId(t.paymentMethodId),
    notes: t.notes ?? '',
    tipAmount: text(t.includedTip),
    atmFee: text(t.atmFeeForeign),
    fxFee: text(t.fxFeeCash),
    bankFee: text(t.bankFeeCash),
    otherFees: text(t.otherFeesCash),
    otherFeesLabel: t.otherFeesLabel ?? '',
    refunds: { fx: t.fxFeeRefund, atm: t.atmFeeRefund, bank: t.bankFeeRefund },
    needsAttention: t.needsAttentionManual,
    withdrawalMode: t.withdrawalMode ?? 'track',
  };
  // Expenses keep their stored USD and rate; a withdrawal's charge (withdrawn + ATM fee) is re-derived from its rate.
  let priced = base;
  if (entered && kind === 'expense') {
    priced = { ...base, chargedUsd: t.amountCash.toFixed(2), rate: String(t.exchangeRate), usdSource: 'usd' };
  } else if (entered) {
    priced = syncStatement({ ...base, rate: String(t.exchangeRate), usdSource: 'rate' });
  }
  return { ...priced, statementOpen: hasStatementData(priced) };
}

export function setEntryKind(d: EntryDraft, kind: EntryKind): EntryDraft {
  const itemIsDefault = !d.item.trim() || d.item === DEFAULT_WITHDRAWAL_ITEM;
  return syncStatement({
    ...d,
    kind,
    item: itemIsDefault ? (kind === 'withdrawal' ? DEFAULT_WITHDRAWAL_ITEM : '') : d.item,
    points: kind === 'withdrawal' ? '' : d.points,
    loyaltyProgram: kind === 'withdrawal' ? null : d.loyaltyProgram,
    tipAmount: kind === 'withdrawal' ? '' : d.tipAmount,
    atmFee: kind === 'expense' ? '' : d.atmFee,
  });
}

// A rate belongs to one currency, so switching drops the statement amounts.
export function setEntryCurrency(d: EntryDraft, currency: string): EntryDraft {
  return { ...d, currency, chargedUsd: '', rate: '', usdSource: null };
}

export const setEntryAmount = (d: EntryDraft, amount: string) => syncStatement({ ...d, amount });
export const setEntryAtmFee = (d: EntryDraft, atmFee: string) => syncStatement({ ...d, atmFee });

const FLAG: Record<FeeKey, 'refundsFxFees' | 'refundsAtmFees' | 'refundsBankFees'> = {
  fx: 'refundsFxFees', atm: 'refundsAtmFees', bank: 'refundsBankFees',
};

// Sets each untouched refund select from the payment method's defaults (spec §1.7).
export function applyRefundDefaults(d: EntryDraft, method: PaymentMethod | null | undefined): EntryDraft {
  const refunds = { ...d.refunds };
  for (const key of FEE_KEYS) {
    if (!d.refundTouched.includes(key)) refunds[key] = method?.[FLAG[key]] ? 'expected' : 'none';
  }
  return { ...d, refunds };
}

export function setRefund(d: EntryDraft, key: FeeKey, status: RefundStatus): EntryDraft {
  return {
    ...d,
    refunds: { ...d.refunds, [key]: status },
    refundTouched: d.refundTouched.includes(key) ? d.refundTouched : [...d.refundTouched, key],
  };
}

export function isUsdPending(d: EntryDraft): boolean {
  return isForeign(d) && positive(d.amount) !== null && positive(d.rate) === null;
}

// A missing USD amount is not an error: the row saves as pending and is flagged Needs attention.
export function entryDraftError(d: EntryDraft): string | null {
  if (!d.parentId) {
    if (!d.item.trim()) return d.kind === 'withdrawal' ? 'Enter a description' : 'Enter the vendor';
    if (d.kind === 'expense' && !d.categoryId) return 'Choose a category';
  }
  if ([d.amount, d.tipAmount, d.chargedUsd, d.rate].some(badMoney)) return 'Amounts must be 0 or more';
  if ([d.atmFee, d.fxFee, d.bankFee, d.otherFees].some(badMoney)) return 'Fees must be 0 or more';
  if (d.points.trim() && !(isNumber(d.points) && Number.isInteger(Number(d.points)))) return 'Points must be a whole number';
  const amount = Number(d.amount || 0);
  const points = d.kind === 'withdrawal' ? 0 : Number(d.points || 0);
  if (d.kind === 'withdrawal') return amount > 0 ? null : 'Enter the amount withdrawn';
  if (points < 0) return 'Amounts must be 0 or more';
  if (!(amount > 0) && points === 0) return 'Enter the amount';
  if (points !== 0 && !d.loyaltyProgram) return 'Choose the loyalty program for these points';
  return null;
}

// `kind` and a new tip are sent on create only. Tips never send item/category (the server copies the parent's);
// withdrawals never send a mode (new ones track; existing ones keep theirs).
export function entryPayload(d: EntryDraft, isEdit: boolean): TransactionPayload {
  const amount = round2(Number(d.amount || 0));
  const foreign = isForeign(d) && amount > 0;
  const rate = foreign ? positive(d.rate) : null;
  let amountCash = amount;
  if (foreign) {
    if (rate === null) amountCash = 0;
    else if (d.kind === 'expense') amountCash = round2(Number(d.chargedUsd));
    else amountCash = round2(amount * rate);
  }
  const points = d.kind === 'withdrawal' ? 0 : Math.trunc(Number(d.points || 0));
  const loyalty = points === 0 ? { loyaltyProgramId: null } : d.loyaltyProgram ? loyaltyProgramPayload(d.loyaltyProgram) : {};
  const payload: TransactionPayload = {
    ...(isEdit ? {} : { kind: d.kind }),
    transactionDate: d.transactionDate || todayLocal(),
    amountCash,
    amountPoints: points,
    ...loyalty,
    ...paymentMethodPayload(d.paymentMethod),
    notes: d.notes.trim() || null,
    foreignCurrency: foreign ? d.currency : null,
    foreignAmount: foreign ? amount : null,
    exchangeRate: rate === null ? null : round6(rate),
    fxFeeCash: round2(Number(d.fxFee || 0)),
    bankFeeCash: round2(Number(d.bankFee || 0)),
    otherFeesCash: round2(Number(d.otherFees || 0)),
    otherFeesLabel: d.otherFeesLabel.trim() || null,
    fxFeeRefund: d.refunds.fx,
    bankFeeRefund: d.refunds.bank,
    needsAttention: d.needsAttention,
  };
  if (d.kind === 'withdrawal') {
    const atm = round2(Number(d.atmFee || 0));
    Object.assign(payload, { item: d.item.trim(), atmFeeForeign: atm > 0 ? atm : null, atmFeeRefund: d.refunds.atm });
  } else if (d.parentId) {
    if (!isEdit) payload.parentTransactionId = d.parentId;
  } else {
    const tip = round2(Number(d.tipAmount || 0));
    const included = isEdit || d.tipMode === 'included';
    Object.assign(payload, { item: d.item.trim(), categoryId: d.categoryId, includedTip: included && tip > 0 ? tip : null });
    if (!included && tip > 0) payload.tip = { amount: tip, paidWith: d.tipMode === 'cash' ? 'cash' : 'separate' };
  }
  return payload;
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/entryDraft.test.ts`
Expected: PASS (all tests).

- [ ] **Step 6: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"`
Expected: no higher than the Task 0 baseline.

```bash
git add client/src/utils/entryDraft.ts client/src/__tests__/entryDraft.test.ts vitest.config.ts
git commit -m "feat(client): receipt-first entry draft model" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 12: Ledger formatting and summary helpers

**Files:**
- Modify: `client/src/utils/expenseFormat.ts`
- Modify: `client/src/utils/expenseSummary.ts`
- Test: `client/src/__tests__/expenseFormat.test.ts`, `client/src/__tests__/expenseSummary.test.ts`

`Intl` puts a no-break space (U+00A0) between a currency code and the number ("SGD 18.40"). Unit tests compare through `plain()`, which turns it into a normal space. Testing Library's `getByText` already collapses whitespace, so component tests can use plain spaces.

`cashOnHand()` is **not** removed here: `ExpenseSummary.tsx` still uses it until Task 15.

- [ ] **Step 1: Write the failing format tests**

In `client/src/__tests__/expenseFormat.test.ts`, change the import to:

```ts
import { dayHeading, foreignLine, formatCurrency, monthDay, pointsLabel, shortDate, tipLine, withdrawalLine } from '../utils/expenseFormat';
```

and append:

```ts
const plain = (s: string | null) => (s === null ? null : s.replace(/\u00a0/g, ' '));

describe('receipt-first formatting', () => {
  it('marks fees awaiting or past refund and shows the bank fee', () => {
    const t = makeTransaction({
      amountCash: 13.72, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: 0.745652,
      fxFeeCash: 0.41, fxFeeRefund: 'expected', bankFeeCash: 1, bankFeeRefund: 'refunded',
    });
    expect(plain(foreignLine(t))).toBe('SGD 18.40 @ 0.745652 = $13.72 + $0.41 FX fee (refund expected) + $1.00 bank fee (refunded)');
  });

  it('leaves out the $0 USD of a pending row', () => {
    const t = makeTransaction({ amountCash: 0, usdPending: true, foreignCurrency: 'SGD', foreignAmount: 18.4, fxFeeCash: 0.41 });
    expect(foreignLine(t)).toBe('$0.41 FX fee');
    expect(foreignLine({ ...t, fxFeeCash: 0 })).toBeNull();
  });

  it('describes a withdrawal as cash in plus its fees', () => {
    const w = makeTransaction({
      kind: 'withdrawal', withdrawalMode: 'track', foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.7457, amountCash: 149.14,
      atmFeeForeign: 5, atmFeeRefund: 'expected', bankFeeCash: 2,
    });
    expect(plain(withdrawalLine(w))).toBe('+SGD 200.00 cash · ATM fee SGD 5.00 (refund expected) · $2.00 bank fee');
    const legacy = makeTransaction({ kind: 'withdrawal', amountCash: 216.2, otherFeesCash: 5, otherFeesLabel: 'ATM fee' });
    expect(withdrawalLine(legacy)).toBe('+$216.20 cash · $5.00 ATM fee');
  });

  it('describes a tip with its short date', () => {
    expect(monthDay('2026-12-14')).toBe('Dec 14');
    expect(plain(tipLine(makeTransaction({ foreignCurrency: 'SGD', foreignAmount: 3, transactionDate: '2026-12-14' })))).toBe('↳ Tip SGD 3.00 · Dec 14');
    expect(tipLine(makeTransaction({ amountCash: 2 }))).toBe('↳ Tip $2.00 · Sep 29');
  });
});
```

- [ ] **Step 2: Write the failing summary tests**

In `client/src/__tests__/expenseSummary.test.ts`, change the import line to:

```ts
import {
  NO_FILTERS, NO_PAYMENT_METHOD, UNCATEGORIZED, awaitingRefundLine, byCategory, cashOnHand, filterRows, ledgerRows, pendingLine,
  pointsByProgram, sortRows,
} from '../utils/expenseSummary';
```

and append:

```ts
const plain = (s: string | null) => (s === null ? null : s.replace(/\u00a0/g, ' '));

describe('filterRows — needs attention', () => {
  it('keeps only flagged rows', () => {
    const rows = [makeTransaction({ id: 'a', needsAttention: true }), makeTransaction({ id: 'b' })];
    expect(filterRows(rows, { ...NO_FILTERS, needsAttention: true }).map(r => r.id)).toEqual(['a']);
    expect(filterRows(rows, NO_FILTERS).map(r => r.id)).toEqual(['a', 'b']);
  });
});

describe('ledgerRows', () => {
  const rows = [
    makeTransaction({ id: 'a', transactionDate: '2026-12-14', cost: 20, tipTransactionId: 'a-tip' }),
    makeTransaction({ id: 'b', transactionDate: '2026-12-15', cost: 5, categoryId: 'gifts' }),
    makeTransaction({ id: 'a-tip', parentTransactionId: 'a', transactionDate: '2026-12-16', cost: 3, needsAttention: true }),
  ];
  const ids = (list: { id: string }[]) => list.map(r => r.id);

  it('puts each tip right after its parent and sorts parents only', () => {
    expect(ids(ledgerRows(rows, NO_FILTERS, 'date-asc'))).toEqual(['a', 'a-tip', 'b']);
    expect(ids(ledgerRows(rows, NO_FILTERS, 'date-desc'))).toEqual(['b', 'a', 'a-tip']);
  });

  it('keeps a parent when it or its tip matches the filters', () => {
    expect(ids(ledgerRows(rows, { ...NO_FILTERS, needsAttention: true }, 'date-asc'))).toEqual(['a', 'a-tip']);
    expect(ids(ledgerRows(rows, { ...NO_FILTERS, categoryIds: ['gifts'] }, 'date-asc'))).toEqual(['b']);
  });

  it('shows a tip whose parent is missing on its own', () => {
    expect(ids(ledgerRows([rows[2]], NO_FILTERS, 'date-asc'))).toEqual(['a-tip']);
  });
});

describe('pendingLine / awaitingRefundLine', () => {
  it('sums pending foreign amounts per currency, leaving out withdrawals', () => {
    const rows = [
      makeTransaction({ id: 'a', usdPending: true, pendingForeign: { currency: 'SGD', amount: 18.4 } }),
      makeTransaction({ id: 'b', usdPending: true, pendingForeign: { currency: 'SGD', amount: 1.6 } }),
      makeTransaction({ id: 'c', usdPending: true, pendingForeign: { currency: 'MYR', amount: 30 } }),
      makeTransaction({ id: 'w', kind: 'withdrawal', usdPending: true, pendingForeign: { currency: 'SGD', amount: 205 } }),
      makeTransaction({ id: 'd' }),
    ];
    expect(plain(pendingLine(rows))).toBe('+ 3 not yet in USD (MYR 30.00, SGD 20.00)');
    expect(pendingLine([makeTransaction()])).toBeNull();
  });

  it('sums fees awaiting refund in USD and per foreign currency', () => {
    const rows = [
      makeTransaction({ id: 'a', feesAwaitingRefund: { usd: 0.41, foreign: null } }),
      makeTransaction({ id: 'b', feesAwaitingRefund: { usd: 2, foreign: { currency: 'SGD', amount: 5 } } }),
      makeTransaction({ id: 'c' }),
    ];
    expect(plain(awaitingRefundLine(rows))).toBe('Fees awaiting refund: $2.41 + SGD 5.00');
    expect(awaitingRefundLine([makeTransaction()])).toBeNull();
  });
});
```

- [ ] **Step 3: Run them and check they fail**

Run: `npx vitest --run client/src/__tests__/expenseFormat.test.ts client/src/__tests__/expenseSummary.test.ts`
Expected: FAIL. `withdrawalLine`, `tipLine`, `monthDay`, `ledgerRows`, `pendingLine` and `awaitingRefundLine` are not functions.

- [ ] **Step 4: Implement the format helpers**

In `client/src/utils/expenseFormat.ts`:

1. Change the import to `import { RefundStatus, TripTransaction } from '../types/trip';`.
2. Add after `dayHeading`:

```ts
/** "Dec 14" */
export function monthDay(ymd: string): string {
  const [y, m, d] = parts(ymd);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const REFUND_SUFFIX: Record<RefundStatus, string> = { none: '', expected: ' (refund expected)', refunded: ' (refunded)' };
const refundSuffix = (status: RefundStatus | undefined) => REFUND_SUFFIX[status ?? 'none'];
```

3. Replace the `ForeignParts` type and `foreignLine` with:

```ts
type ForeignParts = Pick<TripTransaction,
  'foreignCurrency' | 'foreignAmount' | 'exchangeRate' | 'amountCash' | 'fxFeeCash' | 'otherFeesCash' | 'otherFeesLabel'>
  & Partial<Pick<TripTransaction, 'usdPending' | 'bankFeeCash' | 'fxFeeRefund' | 'bankFeeRefund'>>;

// "€12.50 @ 1.0824 = $13.53 + $0.41 FX fee (refund expected) + $5.00 ATM fee"; zero parts are left out, and so is
// the $0 of a USD-pending row; null when there is nothing to add.
export function foreignLine(t: ForeignParts): string | null {
  const out: string[] = [];
  if (t.foreignCurrency && t.foreignAmount != null && t.exchangeRate != null) {
    out.push(`${formatCurrency(t.foreignAmount, t.foreignCurrency)} @ ${t.exchangeRate} = ${formatMoney(Math.abs(t.amountCash))}`);
  }
  const fees: string[] = [];
  if (t.fxFeeCash) fees.push(`${formatMoney(t.fxFeeCash)} FX fee${refundSuffix(t.fxFeeRefund)}`);
  if (t.bankFeeCash) fees.push(`${formatMoney(t.bankFeeCash)} bank fee${refundSuffix(t.bankFeeRefund)}`);
  if (t.otherFeesCash) fees.push(`${formatMoney(t.otherFeesCash)} ${t.otherFeesLabel || 'other fees'}`);
  if (fees.length === 0) return out[0] ?? null;
  if (out.length === 0 && !t.usdPending) out.push(formatMoney(Math.abs(t.amountCash)));
  return [...out, ...fees].join(' + ');
}

// A tracked withdrawal: "+SGD 200.00 cash · ATM fee SGD 5.00 (refund expected) · $2.00 bank fee".
export function withdrawalLine(t: TripTransaction): string {
  const currency = t.foreignCurrency ?? 'USD';
  const out = [`+${formatCurrency(t.foreignAmount ?? t.amountCash, currency)} cash`];
  if (t.atmFeeForeign) out.push(`ATM fee ${formatCurrency(t.atmFeeForeign, currency)}${refundSuffix(t.atmFeeRefund)}`);
  if (t.bankFeeCash) out.push(`${formatMoney(t.bankFeeCash)} bank fee${refundSuffix(t.bankFeeRefund)}`);
  if (t.fxFeeCash) out.push(`${formatMoney(t.fxFeeCash)} FX fee${refundSuffix(t.fxFeeRefund)}`);
  if (t.otherFeesCash) out.push(`${formatMoney(t.otherFeesCash)} ${t.otherFeesLabel || 'other fees'}`);
  return out.join(' · ');
}

// A linked tip, as shown on its expense's form: "↳ Tip SGD 3.00 · Dec 14".
export function tipLine(t: TripTransaction): string {
  return `↳ Tip ${formatCurrency(t.foreignAmount ?? t.amountCash, t.foreignCurrency ?? 'USD')} · ${monthDay(t.transactionDate)}`;
}
```

- [ ] **Step 5: Implement the summary helpers**

In `client/src/utils/expenseSummary.ts`:

1. Replace the first two import lines with:

```ts
import { ExpenseCategory, ForeignAmount, TripTransaction } from '../types/trip';
import { round2 } from './transactionMath';
import { formatMoney } from './money';
import { formatCurrency } from './expenseFormat';
```

2. Replace `ExpenseFilters`, `NO_FILTERS` and `filterRows` with:

```ts
export interface ExpenseFilters {
  /** Empty = all. May include UNCATEGORIZED. */
  categoryIds: string[];
  /** null = all; may be NO_PAYMENT_METHOD. */
  paymentMethodId: string | null;
  /** Only rows flagged Needs attention. */
  needsAttention?: boolean;
}

export const NO_FILTERS: ExpenseFilters = { categoryIds: [], paymentMethodId: null, needsAttention: false };

export function filterRows(rows: TripTransaction[], f: ExpenseFilters): TripTransaction[] {
  return rows.filter(r => {
    if (f.categoryIds.length && !f.categoryIds.includes(r.categoryId ?? UNCATEGORIZED)) return false;
    if (f.paymentMethodId !== null && (r.paymentMethodId ?? NO_PAYMENT_METHOD) !== f.paymentMethodId) return false;
    if (f.needsAttention && !r.needsAttention) return false;
    return true;
  });
}
```

3. Append at the end of the file:

```ts
// Ledger order: parents filtered and sorted, each followed by its tip. A parent stays when it or its tip matches;
// a tip whose parent is not in `rows` stands on its own.
export function ledgerRows(rows: TripTransaction[], filters: ExpenseFilters, sort: ExpenseSort): TripTransaction[] {
  const ids = new Set(rows.map(r => r.id));
  const tips = new Map<string, TripTransaction>();
  const parents: TripTransaction[] = [];
  for (const r of rows) {
    if (r.parentTransactionId && ids.has(r.parentTransactionId)) tips.set(r.parentTransactionId, r);
    else parents.push(r);
  }
  const matching = new Set(filterRows(rows, filters).map(r => r.id));
  const shown = parents.filter(p => matching.has(p.id) || matching.has(tips.get(p.id)?.id ?? ''));
  const out: TripTransaction[] = [];
  for (const p of sortRows(shown, sort)) {
    out.push(p);
    const tip = tips.get(p.id);
    if (tip) out.push(tip);
  }
  return out;
}

function sumByCurrency(items: ForeignAmount[]): ForeignAmount[] {
  const sums = new Map<string, number>();
  for (const i of items) sums.set(i.currency, (sums.get(i.currency) ?? 0) + i.amount);
  return [...sums.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => ({ currency, amount: round2(amount) }));
}

// "+ 3 not yet in USD (MYR 30.00, SGD 20.00)"; null when nothing is pending. Withdrawals are left out:
// their cash is not spending.
export function pendingLine(rows: TripTransaction[]): string | null {
  const pending = rows.filter(r => r.usdPending && r.pendingForeign && r.kind !== 'withdrawal');
  if (pending.length === 0) return null;
  const sums = sumByCurrency(pending.map(r => r.pendingForeign as ForeignAmount));
  return `+ ${pending.length} not yet in USD (${sums.map(s => formatCurrency(s.amount, s.currency)).join(', ')})`;
}

// "Fees awaiting refund: $2.41 + SGD 5.00"; null when none.
export function awaitingRefundLine(rows: TripTransaction[]): string | null {
  const usd = round2(rows.reduce((sum, r) => sum + r.feesAwaitingRefund.usd, 0));
  const foreign = sumByCurrency(rows.flatMap(r => (r.feesAwaitingRefund.foreign ? [r.feesAwaitingRefund.foreign] : [])));
  const parts = [...(usd ? [formatMoney(usd)] : []), ...foreign.map(f => formatCurrency(f.amount, f.currency))];
  return parts.length ? `Fees awaiting refund: ${parts.join(' + ')}` : null;
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest --run client/src/__tests__/expenseFormat.test.ts client/src/__tests__/expenseSummary.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add client/src/utils/expenseFormat.ts client/src/utils/expenseSummary.ts client/src/__tests__/expenseFormat.test.ts client/src/__tests__/expenseSummary.test.ts
git commit -m "feat(client): ledger lines for pending rows, tips, withdrawals and fee refunds" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 13: Receipt-first form — field components and `ManualTransactionModal`

**Files:**
- Create: `client/src/components/RefundStatusSelect.tsx`
- Create: `client/src/components/VendorAutocomplete.tsx`
- Create: `client/src/components/EntryAmountFields.tsx`
- Create: `client/src/components/TipFields.tsx`
- Create: `client/src/components/StatementDetails.tsx`
- Create: `client/src/components/WithdrawalFields.tsx`
- Create: `client/src/components/ManualTransactionModal.tsx`
- Test: `client/src/__tests__/ManualTransactionModal.test.tsx`
- Modify: `vitest.config.ts`

The field components are tested through the modal. On mobile, the fields go in this order:
1. type toggle;
2. vendor;
3. date + category;
4. currency + amount;
5. points;
6. payment method;
7. tip (or the ATM fee for a withdrawal);
8. statement details;
9. notes;
10. the needs-attention checkbox (edit only).

- [ ] **Step 1: Write the failing tests**

Create `client/src/__tests__/ManualTransactionModal.test.tsx`:

```tsx
// client/src/__tests__/ManualTransactionModal.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { makeTransaction } from '../test-utils/transactions';

vi.mock('../api/tripApi', () => ({
  tripApi: { createTripTransaction: vi.fn(), updateTripTransaction: vi.fn(), deleteTripTransaction: vi.fn() },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: {
    list: vi.fn().mockResolvedValue([
      {
        id: 'pm1', nickname: 'Visa 2002', archived: false, isCash: false, transactionCount: 1, createdAt: '', updatedAt: '',
        refundsFxFees: true, refundsAtmFees: true, refundsBankFees: true,
      },
      { id: 'cash', nickname: 'Cash', archived: false, isCash: true, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/loyaltyProgramApi', () => ({ loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'food', name: 'Food', position: 2, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'cw', name: 'Cash withdrawal', position: 9, systemKey: 'cash_withdrawal', archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/expenseVendorApi', () => ({
  expenseVendorApi: {
    list: vi.fn().mockResolvedValue([
      { name: 'Grab', categoryId: 'food', paymentMethodId: 'pm1', count: 3, lastUsedAt: '2026-12-13 10:00:00' },
    ]),
  },
}));

import { tripApi } from '../api/tripApi';
import { ManualTransactionModal } from '../components/ManualTransactionModal';

const create = tripApi.createTripTransaction as ReturnType<typeof vi.fn>;
const update = tripApi.updateTripTransaction as ReturnType<typeof vi.fn>;

function renderManual(props: Partial<React.ComponentProps<typeof ManualTransactionModal>> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  renderWithMantine(
    <ManualTransactionModal opened tripId="trip-1" transaction={null} defaultCurrency="SGD" onClose={onClose} onSaved={onSaved} {...props} />,
  );
  return { onClose, onSaved };
}

async function pickOption(label: string, option: string) {
  fireEvent.click(await screen.findByRole('textbox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

async function fillReceipt(vendor: string, amount: string) {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Vendor' }), { target: { value: vendor } });
  await pickOption('Category', 'Food');
  fireEvent.change(screen.getByLabelText('Amount (SGD)'), { target: { value: amount } });
}

describe('ManualTransactionModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    create.mockResolvedValue({});
    update.mockResolvedValue({});
  });
  afterEach(() => cleanup());

  it('opens in the entry currency and saves without a USD amount', async () => {
    const { onSaved } = renderManual();
    expect(await screen.findByText('Add expense', { selector: 'h2' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /Needs attention/ })).toBeNull();
    await fillReceipt('Hawker stall', '18.40');
    expect(screen.getByText('⚠ USD amount not entered — will be marked Needs attention')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      kind: 'expense', item: 'Hawker stall', categoryId: 'food', amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null,
    })));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('only blocks what cannot be reconciled later', async () => {
    renderManual();
    fireEvent.click(await screen.findByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Enter the vendor')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it('fills an empty category and payment method from a picked vendor', async () => {
    renderManual();
    const vendor = await screen.findByRole('textbox', { name: 'Vendor' });
    fireEvent.change(vendor, { target: { value: 'Gr' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Grab' }));
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'Category' }) as HTMLInputElement).value).toBe('Food'));
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'Payment method' }) as HTMLInputElement).value).toBe('Visa 2002'));
    expect((vendor as HTMLInputElement).value).toBe('Grab');
  });

  it('sends a separate tip as a linked row', async () => {
    renderManual();
    await fillReceipt('Grab', '20');
    fireEvent.change(screen.getByLabelText('Tip (SGD)'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Separate charge' }));
    expect(screen.getByText('Charged on its own (e.g. a ride tip); saved as a linked tip.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      foreignAmount: 20, includedTip: null, tip: { amount: 3, paidWith: 'separate' },
    })));
  });

  it('defaults fee refunds from the payment method until a select is changed', async () => {
    renderManual();
    await pickOption('Payment method', 'Visa 2002');
    fireEvent.click(screen.getByRole('button', { name: 'Statement details' }));
    const fx = () => screen.getByLabelText('FX fee refund') as HTMLSelectElement;
    const bank = () => screen.getByLabelText('Bank fee refund') as HTMLSelectElement;
    await waitFor(() => expect(fx().value).toBe('expected'));
    expect(bank().value).toBe('expected');
    fireEvent.change(fx(), { target: { value: 'refunded' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Payment method' }), { target: { value: 'Cash' } });
    await waitFor(() => expect(bank().value).toBe('none'));
    expect(fx().value).toBe('refunded');
  });

  it('derives the rate from the charged USD', async () => {
    renderManual();
    await fillReceipt('Hawker stall', '18.40');
    fireEvent.click(screen.getByRole('button', { name: 'Statement details' }));
    fireEvent.change(screen.getByLabelText('Charged (USD)'), { target: { value: '13.72' } });
    const rate = screen.getByLabelText('Rate (USD per SGD)') as HTMLInputElement;
    expect(rate.value).toBe('0.745652');
    expect(rate.getAttribute('data-computed')).toBe('true');
    expect(screen.queryByText(/USD amount not entered/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      amountCash: 13.72, exchangeRate: 0.745652, foreignAmount: 18.4,
    })));
  });

  it('shows the cash rate instead of the warning when paying cash', async () => {
    const withdrawal = makeTransaction({
      id: 'w1', kind: 'withdrawal', withdrawalMode: 'track', foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.7457,
      rateSource: 'entered', amountCash: 149.14, transactionDate: '2026-12-14',
    });
    renderManual({ tripTransactions: [withdrawal] });
    fireEvent.change(await screen.findByLabelText('Amount (SGD)'), { target: { value: '30' } });
    await pickOption('Payment method', 'Cash');
    expect(await screen.findByText('Rate 0.7457 from your cash withdrawal (Dec 14)')).toBeTruthy();
    expect(screen.queryByText(/USD amount not entered/)).toBeNull();
  });

  it('adds a withdrawal with its ATM fee and previews cash on hand', async () => {
    renderManual({
      cashBalances: [
        { currency: 'SGD', balance: 42.5, start: null, history: [] },
        { currency: 'USD', balance: 0, start: null, history: [] },
      ],
    });
    fireEvent.click(await screen.findByRole('radio', { name: 'Cash withdrawal' }));
    expect(await screen.findByText('Add cash withdrawal', { selector: 'h2' })).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Description' }) as HTMLInputElement).value).toBe('ATM withdrawal');
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Withdrawn from' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Withdrawn (SGD)'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('ATM fee (SGD)'), { target: { value: '5' } });
    expect(screen.getByText('Cash on hand: SGD 42.50 → SGD 242.50')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add cash withdrawal' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      kind: 'withdrawal', item: 'ATM withdrawal', foreignAmount: 200, atmFeeForeign: 5, amountCash: 0, exchangeRate: null,
    })));
    expect(create.mock.calls[0][1]).not.toHaveProperty('withdrawalMode');
  });

  it('adds a tip to an expense', async () => {
    const parent = makeTransaction({ id: 'p1', item: 'Grab', foreignCurrency: 'SGD', foreignAmount: 20, paymentMethodId: 'pm1' });
    renderManual({ parentTransaction: parent });
    expect(await screen.findByText('Add tip', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Tip for Grab · Food')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Vendor' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (SGD)'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tip' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      kind: 'expense', parentTransactionId: 'p1', foreignAmount: 3, paymentMethodId: 'pm1',
    })));
  });

  it('edits a tip without vendor, category or tip fields', async () => {
    const tip = makeTransaction({
      id: 'tip1', item: 'Grab', parentTransactionId: 'p1', foreignCurrency: 'SGD', foreignAmount: 3, amountCash: 0, usdPending: true,
    });
    renderManual({ transaction: tip });
    expect(await screen.findByText('Edit tip', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Tip for Grab · Food')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
    expect(screen.queryByLabelText(/tip \(/i)).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (SGD)'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('trip-1', 'tip1', expect.objectContaining({ foreignAmount: 4 })));
    expect(update.mock.calls[0][2]).not.toHaveProperty('item');
    expect(update.mock.calls[0][2]).not.toHaveProperty('categoryId');
  });

  it("opens an expense's linked tip, or adds one", async () => {
    const parent = makeTransaction({ id: 'p1', item: 'Grab', foreignCurrency: 'SGD', foreignAmount: 20, tipTransactionId: 'tip1' });
    const tip = makeTransaction({ id: 'tip1', parentTransactionId: 'p1', foreignCurrency: 'SGD', foreignAmount: 3, transactionDate: '2026-12-14' });
    const onOpenTip = vi.fn();
    renderManual({ transaction: parent, tripTransactions: [parent, tip], onOpenTip });
    fireEvent.click(await screen.findByText('↳ Tip SGD 3.00 · Dec 14'));
    expect(onOpenTip).toHaveBeenCalledWith(parent, tip);
    cleanup();
    renderManual({ transaction: { ...parent, tipTransactionId: null }, onOpenTip });
    fireEvent.click(await screen.findByRole('button', { name: 'Add tip' }));
    expect(onOpenTip).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'p1' }), null);
  });

  it('flags a row for attention when editing', async () => {
    renderManual({ transaction: makeTransaction() });
    fireEvent.click(await screen.findByRole('checkbox', { name: /Needs attention/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('trip-1', 't1', expect.objectContaining({ needsAttention: true, amountCash: 10 })));
  });

  it('deletes an expense together with its tip after confirming', async () => {
    (tripApi.deleteTripTransaction as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    const { onSaved } = renderManual({ transaction: makeTransaction({ id: 'p1', tipTransactionId: 'tip1' }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Delete this expense and its tip?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(tripApi.deleteTripTransaction).toHaveBeenCalledWith('trip-1', 'p1'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
});
```

- [ ] **Step 2: Register the test file**

In `vitest.config.ts`, add directly before `'src/**/*.test.{ts,tsx}',`:

```ts
      'client/src/__tests__/ManualTransactionModal.test.tsx', // Receipt-first expense / tip / withdrawal form
```

- [ ] **Step 3: Run it and check it fails**

Run: `npx vitest --run client/src/__tests__/ManualTransactionModal.test.tsx`
Expected: FAIL. `../components/ManualTransactionModal` can't be resolved.

- [ ] **Step 4: Create `RefundStatusSelect`**

Create `client/src/components/RefundStatusSelect.tsx`:

```tsx
// client/src/components/RefundStatusSelect.tsx
import { NativeSelect } from '@mantine/core';
import { RefundStatus } from '../types/trip';

const OPTIONS: { value: RefundStatus; label: string }[] = [
  { value: 'none', label: 'No refund' },
  { value: 'expected', label: 'Refund expected' },
  { value: 'refunded', label: 'Refunded' },
];

interface RefundStatusSelectProps {
  label: string;
  value: RefundStatus;
  onChange: (value: RefundStatus) => void;
}

// A fee's refund status. Expected and refunded fees are left out of totals.
export function RefundStatusSelect({ label, value, onChange }: RefundStatusSelectProps) {
  return <NativeSelect label={label} data={OPTIONS} value={value} onChange={e => onChange(e.currentTarget.value as RefundStatus)} />;
}
```

- [ ] **Step 5: Create `VendorAutocomplete`**

Create `client/src/components/VendorAutocomplete.tsx`:

```tsx
// client/src/components/VendorAutocomplete.tsx
import { Autocomplete } from '@mantine/core';
import { ExpenseVendor } from '../types/trip';

interface VendorAutocompleteProps {
  value: string;
  /** Most recently used first. */
  vendors: ExpenseVendor[];
  onChange: (value: string) => void;
  /** A suggestion was chosen; the form fills an empty category and payment method from it. */
  onPick: (vendor: ExpenseVendor) => void;
}

// Free text, with the family's previous vendors as suggestions so repeat vendors are spelled the same.
export function VendorAutocomplete({ value, vendors, onChange, onPick }: VendorAutocompleteProps) {
  return (
    <Autocomplete
      label="Vendor" required placeholder="e.g. Grab, Din Tai Fung" data={vendors.map(v => v.name)} value={value} limit={8}
      onChange={onChange}
      onOptionSubmit={name => {
        const vendor = vendors.find(v => v.name === name);
        if (vendor) onPick(vendor);
      }}
      comboboxProps={{ keepMounted: false }}
    />
  );
}
```

- [ ] **Step 6: Create `EntryAmountFields`**

Create `client/src/components/EntryAmountFields.tsx`:

```tsx
// client/src/components/EntryAmountFields.tsx
import { useId } from 'react';
import { SimpleGrid, TextInput } from '@mantine/core';
import { currencyOptionsWithUsd } from '../utils/currencies';
import { EntryKind } from '../utils/entryDraft';
import { ResponsiveSelect } from './ResponsiveSelect';

interface EntryAmountFieldsProps {
  kind: EntryKind;
  currency: string;
  amount: string;
  onCurrency: (currency: string) => void;
  onAmount: (amount: string) => void;
}

// The receipt's currency beside its amount; USD is just one of the currencies here.
export function EntryAmountFields({ kind, currency, amount, onCurrency, onAmount }: EntryAmountFieldsProps) {
  const uid = useId();
  return (
    <SimpleGrid cols={2} spacing="xs">
      <ResponsiveSelect
        id={`${uid}-currency`} label="Currency" searchable allowDeselect={false} data={currencyOptionsWithUsd(currency)}
        value={currency} onChange={v => onCurrency(v ?? 'USD')} comboboxProps={{ zIndex: 400 }}
      />
      <TextInput
        id={`${uid}-amount`} label={`${kind === 'withdrawal' ? 'Withdrawn' : 'Amount'} (${currency})`}
        type="number" inputMode="decimal" step="0.01" value={amount} onChange={e => onAmount(e.currentTarget.value)}
      />
    </SimpleGrid>
  );
}
```

- [ ] **Step 7: Create `TipFields`**

Create `client/src/components/TipFields.tsx`:

```tsx
// client/src/components/TipFields.tsx
import { useId } from 'react';
import { Anchor, Button, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { TripTransaction } from '../types/trip';
import { TipMode } from '../utils/entryDraft';
import { tipLine } from '../utils/expenseFormat';

interface TipFieldsProps {
  currency: string;
  /** Editing: the field is the included tip, and a linked tip is opened instead of created here. */
  isEdit: boolean;
  amount: string;
  mode: TipMode;
  onAmount: (amount: string) => void;
  onMode: (mode: TipMode) => void;
  /** Editing: the expense's linked tip row, if any. */
  tip?: TripTransaction | null;
  /** Editing: opens the linked tip, or a new one when there is none. */
  onOpenTip?: () => void;
}

const MODES = [
  { label: 'Included', value: 'included' },
  { label: 'Separate charge', value: 'separate' },
  { label: 'Cash', value: 'cash' },
];

const HELP: Record<TipMode, string> = {
  included: 'Already in the amount; kept for reference.',
  separate: 'Charged on its own (e.g. a ride tip); saved as a linked tip.',
  cash: 'Paid from cash on hand; saved as a linked tip.',
};

export function TipFields({ currency, isEdit, amount, mode, onAmount, onMode, tip, onOpenTip }: TipFieldsProps) {
  const uid = useId();
  const input = (label: string) => (
    <TextInput
      id={`${uid}-tip`} label={label} type="number" inputMode="decimal" step="0.01" value={amount}
      onChange={e => onAmount(e.currentTarget.value)}
    />
  );
  if (!isEdit) {
    return (
      <Stack gap={4}>
        {input(`Tip (${currency})`)}
        <SegmentedControl aria-label="Tip paid" fullWidth size="xs" data={MODES} value={mode} onChange={v => onMode(v as TipMode)} />
        <Text size="xs" c="dimmed">{HELP[mode]}</Text>
      </Stack>
    );
  }
  return (
    <Stack gap={4}>
      {input(`Included tip (${currency})`)}
      {tip ? (
        <Anchor component="button" type="button" size="sm" ta="left" onClick={onOpenTip}>{tipLine(tip)}</Anchor>
      ) : onOpenTip ? (
        <Button variant="subtle" size="compact-sm" leftSection={<IconPlus size={14} />} onClick={onOpenTip} style={{ alignSelf: 'flex-start' }}>
          Add tip
        </Button>
      ) : null}
    </Stack>
  );
}
```

- [ ] **Step 8: Create `StatementDetails`**

Create `client/src/components/StatementDetails.tsx`:

```tsx
// client/src/components/StatementDetails.tsx
import { ReactNode, useId } from 'react';
import { Button, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { EntryDraft, editStatement, isForeign, isUsdPending, setRefund } from '../utils/entryDraft';
import { CashRateHint } from '../utils/entryCurrency';
import { monthDay } from '../utils/expenseFormat';
import { RefundStatusSelect } from './RefundStatusSelect';

interface StatementDetailsProps {
  draft: EntryDraft;
  onChange: (draft: EntryDraft) => void;
  /** Cash-paid foreign rows with no typed rate: the rate the server will use. */
  cashHint: CashRateHint | null;
}

const COMPUTED = {
  'data-computed': 'true',
  description: 'Calculated',
  styles: { input: { backgroundColor: 'var(--mantine-color-gray-1)' } },
};

// What the card statement says: the USD charged, the rate, fees and their refunds. May stay empty until reconciling.
export function StatementDetails({ draft, onChange, cashHint }: StatementDetailsProps) {
  const uid = useId();
  const set = (patch: Partial<EntryDraft>) => onChange({ ...draft, ...patch });
  const derived = draft.usdSource === 'usd' ? 'rate' : draft.usdSource === 'rate' ? 'usd' : null;
  const fee = (key: 'fxFee' | 'bankFee' | 'otherFees', label: string) => (
    <TextInput
      id={`${uid}-${key}`} label={label} type="number" inputMode="decimal" step="0.01" value={draft[key]}
      onChange={e => set({ [key]: e.currentTarget.value })}
    />
  );

  let hint: ReactNode = null;
  if (cashHint) {
    const source = cashHint.date ? `cash withdrawal (${monthDay(cashHint.date)})` : 'starting cash';
    hint = <Text size="xs" c="dimmed">{`Rate ${cashHint.rate} from your ${source}`}</Text>;
  } else if (isUsdPending(draft)) {
    hint = <Text size="xs" c="orange">⚠ USD amount not entered — will be marked Needs attention</Text>;
  }

  return (
    <Stack gap="xs">
      <Button
        variant="subtle" size="compact-sm" style={{ alignSelf: 'flex-start' }} aria-expanded={draft.statementOpen}
        leftSection={draft.statementOpen ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
        onClick={() => set({ statementOpen: !draft.statementOpen })}
      >
        Statement details
      </Button>
      {hint}
      {draft.statementOpen && (
        <Stack gap="xs">
          {isForeign(draft) && (
            <SimpleGrid cols={2} spacing="xs">
              <TextInput
                id={`${uid}-usd`} label="Charged (USD)" type="number" inputMode="decimal" step="0.01" value={draft.chargedUsd}
                onChange={e => onChange(editStatement(draft, 'usd', e.currentTarget.value))}
                {...(derived === 'usd' ? COMPUTED : draft.kind === 'withdrawal' ? { description: 'Withdrawn + ATM fee' } : {})}
              />
              <TextInput
                id={`${uid}-rate`} label={`Rate (USD per ${draft.currency})`} type="number" inputMode="decimal" step="any" value={draft.rate}
                onChange={e => onChange(editStatement(draft, 'rate', e.currentTarget.value))}
                {...(derived === 'rate' ? COMPUTED : {})}
              />
            </SimpleGrid>
          )}
          <SimpleGrid cols={2} spacing="xs">
            {fee('fxFee', 'FX fee (USD)')}
            <RefundStatusSelect label="FX fee refund" value={draft.refunds.fx} onChange={s => onChange(setRefund(draft, 'fx', s))} />
            {fee('bankFee', 'Bank fee (USD)')}
            <RefundStatusSelect label="Bank fee refund" value={draft.refunds.bank} onChange={s => onChange(setRefund(draft, 'bank', s))} />
            {fee('otherFees', 'Other fees (USD)')}
            <TextInput
              id={`${uid}-other-label`} label="Other fee label" maxLength={60} placeholder="e.g. Service charge" value={draft.otherFeesLabel}
              onChange={e => set({ otherFeesLabel: e.currentTarget.value })}
            />
          </SimpleGrid>
        </Stack>
      )}
    </Stack>
  );
}
```

- [ ] **Step 9: Create `WithdrawalFields`**

Create `client/src/components/WithdrawalFields.tsx`:

```tsx
// client/src/components/WithdrawalFields.tsx
import { useId } from 'react';
import { SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { EntryDraft, setEntryAtmFee, setRefund } from '../utils/entryDraft';
import { formatCurrency } from '../utils/expenseFormat';
import { round2 } from '../utils/transactionMath';
import { RefundStatusSelect } from './RefundStatusSelect';

interface WithdrawalFieldsProps {
  draft: EntryDraft;
  onChange: (draft: EntryDraft) => void;
  /** Cash on hand in the draft's currency without this withdrawal; null while unknown. */
  cashBefore: number | null;
}

// The ATM fee is shown on the ATM in the local currency and charged to the card with the cash.
export function WithdrawalFields({ draft, onChange, cashBefore }: WithdrawalFieldsProps) {
  const uid = useId();
  const after = cashBefore === null ? null : round2(cashBefore + (Number(draft.amount) || 0));
  return (
    <Stack gap={4}>
      <SimpleGrid cols={2} spacing="xs">
        <TextInput
          id={`${uid}-atm`} label={`ATM fee (${draft.currency})`} type="number" inputMode="decimal" step="0.01" value={draft.atmFee}
          onChange={e => onChange(setEntryAtmFee(draft, e.currentTarget.value))}
        />
        <RefundStatusSelect label="ATM fee refund" value={draft.refunds.atm} onChange={s => onChange(setRefund(draft, 'atm', s))} />
      </SimpleGrid>
      {draft.withdrawalMode === 'spend' ? (
        <Text size="xs" c="dimmed">Counted as spending (older withdrawal)</Text>
      ) : cashBefore !== null && after !== null ? (
        <Text size="xs" c="dimmed">{`Cash on hand: ${formatCurrency(cashBefore, draft.currency)} → ${formatCurrency(after, draft.currency)}`}</Text>
      ) : null}
    </Stack>
  );
}
```

- [ ] **Step 10: Create `ManualTransactionModal`**

Create `client/src/components/ManualTransactionModal.tsx`:

```tsx
// client/src/components/ManualTransactionModal.tsx
import { useEffect, useId, useState } from 'react';
import { Alert, Button, Checkbox, Group, Modal, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { CashBalance, ExpenseVendor, PaymentMethod, TripTransaction } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { expenseVendorApi } from '../api/expenseVendorApi';
import { PickerValue, pickerId } from '../utils/pickerValue';
import { round2 } from '../utils/transactionMath';
import { cashRateHint } from '../utils/entryCurrency';
import {
  EntryDraft, EntryKind, applyRefundDefaults, entryDraftError, entryDraftFromTransaction, entryPayload, isForeign,
  newEntryDraft, newTipDraft, setEntryAmount, setEntryCurrency, setEntryKind,
} from '../utils/entryDraft';
import { hasPoints, usePointsToggle } from '../utils/pointsToggle';
import { PaymentMethodSelect } from './PaymentMethodSelect';
import { PointsToggle } from './PointsToggle';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { VendorAutocomplete } from './VendorAutocomplete';
import { EntryAmountFields } from './EntryAmountFields';
import { TipFields } from './TipFields';
import { StatementDetails } from './StatementDetails';
import { WithdrawalFields } from './WithdrawalFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

export interface ManualTransactionModalProps {
  opened: boolean;
  tripId: string;
  /** null = add. */
  transaction: TripTransaction | null;
  /** Kind of a new row; ignored when editing or adding a tip. */
  kind?: EntryKind;
  /** Adding a tip: the expense it belongs to. */
  parentTransaction?: TripTransaction | null;
  /** The trip's ledger: linked tips and the cash rate hint. */
  tripTransactions?: TripTransaction[];
  /** Currency a new expense or withdrawal opens in. */
  defaultCurrency?: string;
  /** Cash on hand, for the withdrawal preview and the starting-cash rate. */
  cashBalances?: CashBalance[];
  /** Opens the tip of `parent`; `tip` null = add one. */
  onOpenTip?: (parent: TripTransaction, tip: TripTransaction | null) => void;
  onClose: () => void;
  onSaved: () => void;
}

const KIND_OPTIONS = [
  { label: 'Expense', value: 'expense' },
  { label: 'Cash withdrawal', value: 'withdrawal' },
];

const NO_ROWS: TripTransaction[] = [];

const findMethod = (methods: PaymentMethod[], value: PickerValue) => methods.find(m => m.id === pickerId(value)) ?? null;

// Receipt-first form for manual expenses, tips and cash withdrawals: only the receipt is needed to save;
// the statement side can be filled in when reconciling.
export function ManualTransactionModal({
  opened, tripId, transaction, kind = 'expense', parentTransaction = null, tripTransactions = NO_ROWS,
  defaultCurrency = 'USD', cashBalances, onOpenTip, onClose, onSaved,
}: ManualTransactionModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const initialDraft = (): EntryDraft => {
    if (transaction) return entryDraftFromTransaction(transaction);
    if (parentTransaction) return newTipDraft(parentTransaction);
    return newEntryDraft(kind, defaultCurrency);
  };
  const [draft, setDraft] = useState<EntryDraft>(initialDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [vendors, setVendors] = useState<ExpenseVendor[]>([]);
  const uid = useId();
  useReportNestedModal(opened);

  // Re-derive the draft in the same render the modal opens or switches row, so "Use points" never sees the previous one.
  const formKey = opened
    ? transaction?.id ?? (parentTransaction ? `tip:${parentTransaction.id}` : `new:${kind}:${defaultCurrency}`)
    : null;
  const [seenFormKey, setSeenFormKey] = useState(formKey);
  if (seenFormKey !== formKey) {
    setSeenFormKey(formKey);
    if (opened) {
      const fresh = initialDraft();
      setDraft(transaction ? fresh : applyRefundDefaults(fresh, findMethod(methods, fresh.paymentMethod)));
      setError(null);
      setConfirmingDelete(false);
    }
  }

  useEffect(() => {
    if (!opened) return undefined;
    let alive = true;
    expenseVendorApi.list().then(list => { if (alive) setVendors(list); }).catch(() => {});
    return () => { alive = false; };
  }, [opened]);

  const set = (patch: Partial<EntryDraft>) => setDraft(prev => ({ ...prev, ...patch }));
  const points = usePointsToggle({ hasPoints: hasPoints(draft.points), clear: () => set({ points: '' }), resetKey: formKey });

  const isTip = Boolean(draft.parentId);
  const isWithdrawal = draft.kind === 'withdrawal';
  const noun = isTip ? 'tip' : isWithdrawal ? 'cash withdrawal' : 'expense';
  const title = `${transaction ? 'Edit' : 'Add'} ${noun}`;
  const tipOf = transaction ?? parentTransaction;
  const tipHeader = isTip && tipOf ? `Tip for ${tipOf.item ?? ''} · ${tipOf.categoryName}` : null;
  const linkedTip = transaction?.tipTransactionId ? tripTransactions.find(r => r.id === transaction.tipTransactionId) ?? null : null;

  const cashMethod = methods.find(m => m.isCash) ?? null;
  const payingCash = cashMethod !== null && pickerId(draft.paymentMethod) === cashMethod.id;
  const balance = cashBalances?.find(b => b.currency === draft.currency) ?? null;
  const cashHint = !isWithdrawal && payingCash && isForeign(draft) && !draft.rate.trim()
    ? cashRateHint(tripTransactions, draft.currency, draft.transactionDate, balance?.start?.exchangeRate ?? null)
    : null;
  // An edited tracked withdrawal is already in the balance; take it out for the "before" figure.
  const alreadyCounted = transaction?.kind === 'withdrawal' && transaction.withdrawalMode === 'track'
    && (transaction.foreignCurrency ?? 'USD') === draft.currency
    ? transaction.foreignAmount ?? transaction.amountCash : 0;
  const cashBefore = cashBalances ? round2((balance?.balance ?? 0) - alreadyCounted) : null;

  const onMethodsLoaded = (list: PaymentMethod[]) => {
    setMethods(list);
    if (!transaction) setDraft(prev => applyRefundDefaults(prev, findMethod(list, prev.paymentMethod)));
  };
  const changeMethod = (paymentMethod: PickerValue) =>
    setDraft(prev => applyRefundDefaults({ ...prev, paymentMethod }, findMethod(methods, paymentMethod)));
  const pickVendor = (vendor: ExpenseVendor) => setDraft(prev => {
    let next: EntryDraft = { ...prev, item: vendor.name, categoryId: prev.categoryId ?? vendor.categoryId };
    if (!prev.paymentMethod && vendor.paymentMethodId) {
      const paymentMethod = { id: vendor.paymentMethodId };
      next = applyRefundDefaults({ ...next, paymentMethod }, findMethod(methods, paymentMethod));
    }
    return next;
  });

  const submit = async () => {
    const invalid = entryDraftError(draft);
    if (invalid) {
      setError(invalid);
      return;
    }
    const payload = entryPayload(draft, Boolean(transaction));
    try {
      setSaving(true);
      setError(null);
      if (transaction) await tripApi.updateTripTransaction(tripId, transaction.id, payload);
      else await tripApi.createTripTransaction(tripId, payload);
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
      {tipHeader && <Text size="sm" fw={500} mb="xs">{tipHeader}</Text>}
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <Stack gap="xs">
        {!transaction && !isTip && (
          <SegmentedControl
            aria-label="Type" fullWidth data={KIND_OPTIONS} value={draft.kind}
            onChange={v => setDraft(prev => setEntryKind(prev, v as EntryKind))}
          />
        )}
        {!isTip && (isWithdrawal ? (
          <TextInput id={`${uid}-item`} label="Description" required value={draft.item} onChange={e => set({ item: e.currentTarget.value })} />
        ) : (
          <VendorAutocomplete value={draft.item} vendors={vendors} onChange={item => set({ item })} onPick={pickVendor} />
        ))}
        <SimpleGrid cols={2} spacing="xs">
          <TextInput
            id={`${uid}-date`} label="Date" type="date" value={draft.transactionDate}
            onChange={e => set({ transactionDate: e.currentTarget.value })}
          />
          {!isTip && !isWithdrawal && (
            <ExpenseCategorySelect required value={draft.categoryId} onChange={categoryId => set({ categoryId })} />
          )}
        </SimpleGrid>
        <EntryAmountFields
          kind={draft.kind} currency={draft.currency} amount={draft.amount}
          onCurrency={currency => setDraft(prev => setEntryCurrency(prev, currency))}
          onAmount={amount => setDraft(prev => setEntryAmount(prev, amount))}
        />
        {!isTip && !isWithdrawal && (
          <>
            <PointsToggle control={points} />
            {points.show && (
              <TextInput id={`${uid}-points`} label="Points" type="number" step="1" value={draft.points}
                onChange={e => set({ points: e.currentTarget.value })} />
            )}
            {Number(draft.points || 0) !== 0 && (
              <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={loyaltyProgram => set({ loyaltyProgram })} />
            )}
          </>
        )}
        <PaymentMethodSelect
          value={draft.paymentMethod} onChange={changeMethod} onLoaded={onMethodsLoaded}
          label={isWithdrawal ? 'Withdrawn from' : undefined}
        />
        {!isTip && !isWithdrawal && (
          <TipFields
            currency={draft.currency} isEdit={Boolean(transaction)} amount={draft.tipAmount} mode={draft.tipMode}
            onAmount={tipAmount => set({ tipAmount })} onMode={tipMode => set({ tipMode })}
            tip={linkedTip} onOpenTip={transaction && onOpenTip ? () => onOpenTip(transaction, linkedTip) : undefined}
          />
        )}
        {isWithdrawal && <WithdrawalFields draft={draft} onChange={setDraft} cashBefore={cashBefore} />}
        <StatementDetails draft={draft} onChange={setDraft} cashHint={cashHint} />
        <Textarea id={`${uid}-notes`} label="Notes" rows={2} placeholder="Optional"
          value={draft.notes} onChange={e => set({ notes: e.currentTarget.value })} />
        {transaction && (
          <Checkbox
            label="Needs attention" description="Keep flagged until you review it. Rows without a USD amount are flagged automatically."
            checked={draft.needsAttention} onChange={e => set({ needsAttention: e.currentTarget.checked })}
          />
        )}
      </Stack>
      <Group mt="md" justify="space-between" gap="xs">
        <div>
          {transaction && (confirmingDelete ? (
            <Group gap={4}>
              <Text size="sm">{transaction.tipTransactionId ? `Delete this ${noun} and its tip?` : `Delete this ${noun}?`}</Text>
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

- [ ] **Step 11: Run the tests**

Run: `npx vitest --run client/src/__tests__/ManualTransactionModal.test.tsx`
Expected: PASS (13 tests).

If "fills an empty category and payment method from a picked vendor" can't find the option, the vendor list probably resolved after the dropdown rendered with no data. Add `await waitFor(() => expect(expenseVendorApi.list).toHaveBeenCalled());` before typing. Import `expenseVendorApi` from `'../api/expenseVendorApi'` in the test. Do not change the component.

- [ ] **Step 12: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"`
Expected: no higher than the Task 0 baseline.

```bash
git add client/src/components/RefundStatusSelect.tsx client/src/components/VendorAutocomplete.tsx client/src/components/EntryAmountFields.tsx client/src/components/TipFields.tsx client/src/components/StatementDetails.tsx client/src/components/WithdrawalFields.tsx client/src/components/ManualTransactionModal.tsx client/src/__tests__/ManualTransactionModal.test.tsx vitest.config.ts
git commit -m "feat(client): receipt-first form for manual expenses, tips and withdrawals" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 14: Split `TransactionFormModal` into booking form + dispatcher

**Files:**
- Create: `client/src/components/BookingTransactionModal.tsx`
- Modify (rewrite): `client/src/components/TransactionFormModal.tsx`
- Modify: `client/src/__tests__/TransactionFormModal.test.tsx` (mocks at lines 9–38; lines 286–513 are replaced)

Booking payments and refunds keep today's form unchanged, including the cash-rate auto-fill (see Deviation 6). `TransactionFormModal` keeps its props, so `BookingTransactionList` and `ExpensesTab` need no change for this task. It sends trip-mode non-booking rows to `ManualTransactionModal` and everything else to `BookingTransactionModal`.

- [ ] **Step 1: Rework the tests first**

In `client/src/__tests__/TransactionFormModal.test.tsx`, add this mock directly after the `expenseCategoryApi` mock (after line 38):

```tsx
vi.mock('../api/expenseVendorApi', () => ({ expenseVendorApi: { list: vi.fn().mockResolvedValue([]) } }));
```

Replace everything from line 286 (`describe('TransactionFormModal — trip mode', () => {`) to the end of the file with:

```tsx
describe('TransactionFormModal — trip mode', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  const renderTrip = (props: Partial<React.ComponentProps<typeof TransactionFormModal>> = {}) =>
    renderModal({ mode: 'trip', bookingId: undefined, ...props });

  it('opens the receipt-first form for manual rows', async () => {
    renderTrip({ defaultCurrency: 'SGD' });
    expect(await screen.findByRole('textbox', { name: 'Vendor' })).toBeTruthy();
    expect(screen.getByLabelText('Amount (SGD)')).toBeTruthy();
    expect(screen.queryByLabelText('Amount (cash)')).toBeNull();
  });

  it('opens a withdrawal in the receipt-first form', async () => {
    renderTrip({ kind: 'withdrawal' });
    expect(await screen.findByText('Add cash withdrawal', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByLabelText('Withdrawn (USD)')).toBeTruthy();
  });

  it('edits a booking row from the ledger in the booking form', async () => {
    renderTrip({ transaction: makeBookingTransaction() });
    expect(await screen.findByText('Edit transaction', { selector: 'h2' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Vendor' })).toBeNull();
    expect(screen.getByLabelText('Amount (cash)')).toBeTruthy();
  });

  it('never offers the Cash withdrawal category', async () => {
    renderTrip();
    fireEvent.click(await screen.findByRole('textbox', { name: 'Category' }));
    expect(await screen.findByRole('option', { name: 'Food' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Cash withdrawal' })).toBeNull();
  });
});

describe('TransactionFormModal — booking foreign currency & fees', () => {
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
  const cashTrip = [eurLunch, eurWithdrawal];
  const rateInput = () => screen.getByLabelText('Rate (USD per EUR)') as HTMLInputElement;
  const usdInput = () => screen.getByLabelText('Amount (cash)') as HTMLInputElement;

  it('adds a foreign payment: USD from amount × rate, fees in the total', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    renderModal({ tripTransactions: [eurLunch] });
    await screen.findByText('Add transaction', { selector: 'h2' });
    openPanel();
    expect(screen.getByLabelText('Rate (USD per EUR)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByLabelText('Rate (USD per EUR)'), { target: { value: '1.0824' } });
    expect(usdInput().value).toBe('13.53');
    expect(usdInput().getAttribute('data-computed')).toBe('true');
    expect(screen.getByText('= €12.50 × 1.0824')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('FX fee (USD)'), { target: { value: '0.41' } });
    expect(screen.getByText('Total cost $13.94 = $13.53 + $0.41 FX fee')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41, otherFeesCash: 0,
    })));
  });

  it('opens the panel when editing a foreign row; a new USD amount recomputes the rate', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    renderModal({
      transaction: makeBookingTransaction({
        id: 't9', bookingId: 'b1', amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, cost: 13.53,
      }),
    });
    expect(((await screen.findByLabelText('Foreign amount')) as HTMLInputElement).value).toBe('12.5');
    fireEvent.change(usdInput(), { target: { value: '14' } });
    expect((screen.getByLabelText(/Rate \(USD per EUR\)/) as HTMLInputElement).value).toBe('1.12');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', 't9', expect.objectContaining({
      amountCash: 14, foreignAmount: 12.5, exchangeRate: 1.12,
    })));
  });

  it('fills the tracked withdrawal rate once a foreign amount is typed for cash', async () => {
    renderModal({ tripTransactions: cashTrip });
    await pickOption('Payment method', 'Cash');
    openPanel();
    expect(rateInput().value).toBe('');
    expect(rateInput().placeholder).toBe('1.081');
    expect(screen.getByText('Rate 1.081 from your cash withdrawal')).toBeTruthy();
    expect(usdInput().value).toBe('');
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '30' } });
    expect(rateInput().value).toBe('1.081');
    expect(usdInput().value).toBe('32.43');
  });

  it('keeps an emptied cash rate empty so another can be typed', async () => {
    renderModal({ tripTransactions: cashTrip });
    await pickOption('Payment method', 'Cash');
    openPanel();
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '30' } });
    expect(rateInput().value).toBe('1.081');
    fireEvent.change(rateInput(), { target: { value: '' } });
    expect(rateInput().value).toBe('');
    fireEvent.change(rateInput(), { target: { value: '1.1' } });
    expect(rateInput().value).toBe('1.1');
    expect(usdInput().value).toBe('33.00');
  });

  it('does not turn a USD cash payment into a foreign one by opening the panel', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    renderModal({ tripTransactions: cashTrip });
    await pickOption('Payment method', 'Cash');
    fireEvent.change(usdInput(), { target: { value: '20' } });
    openPanel();
    expect(rateInput().value).toBe('');
    expect((screen.getByLabelText('Foreign amount') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      amountCash: 20, foreignCurrency: null, foreignAmount: null, exchangeRate: null,
    })));
  });

  it('leaves the rate empty when the panel is opened and collapsed before USD is typed', async () => {
    renderModal({ tripTransactions: cashTrip });
    await pickOption('Payment method', 'Cash');
    openPanel();
    openPanel();
    fireEvent.change(usdInput(), { target: { value: '20' } });
    openPanel();
    expect(rateInput().value).toBe('');
    expect((screen.getByLabelText('Foreign amount') as HTMLInputElement).value).toBe('');
  });

  it('does not fill the rate for a non-cash payment method', async () => {
    renderModal({ tripTransactions: cashTrip });
    await pickOption('Payment method', 'Southwest CC 1234');
    openPanel();
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '30' } });
    expect(rateInput().value).toBe('');
    expect(usdInput().value).toBe('');
  });

  it('rejects foreign details without a currency', async () => {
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

The trip-mode tests that were removed are now covered by `ManualTransactionModal.test.tsx` (Task 13).

- [ ] **Step 2: Run the tests and check they fail**

Run: `npx vitest --run client/src/__tests__/TransactionFormModal.test.tsx`
Expected: FAIL. The two receipt-first tests fail because today's form has no Vendor field or 'Withdrawn (USD)' label. The booking tests still pass.

- [ ] **Step 3: Create `BookingTransactionModal`**

Create `client/src/components/BookingTransactionModal.tsx`. It is today's `TransactionFormModal` with the trip-only parts removed: the kind toggle, item, expense category, withdrawal radio, delete, and the tracked-withdrawal cost branch.

```tsx
// client/src/components/BookingTransactionModal.tsx
import { useEffect, useId, useRef, useState } from 'react';
import { Alert, Button, Group, Modal, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { PaymentMethod, TripTransaction } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { formatMoney } from '../utils/money';
import { computedField, editTriad, round2 } from '../utils/transactionMath';
import { formatCurrency } from '../utils/expenseFormat';
import { cashWithdrawalRate, defaultForeignCurrency } from '../utils/foreignDefaults';
import { TransactionDraft, draftFromTransaction, newTransactionDraft, transactionDraftError, transactionPayload } from '../utils/transactionDraft';
import { hasPoints, usePointsToggle } from '../utils/pointsToggle';
import { PaymentMethodSelect } from './PaymentMethodSelect';
import { PointsToggle } from './PointsToggle';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { ForeignCurrencyFields } from './ForeignCurrencyFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

export interface BookingTransactionModalProps {
  opened: boolean;
  tripId: string;
  /** Defaults to the edited transaction's booking. */
  bookingId?: string;
  /** null = add a new transaction */
  transaction: TripTransaction | null;
  /** Kind for a new transaction; an edited one keeps its own. */
  kind?: 'payment' | 'refund';
  /** The trip's ledger, for the default currency and the cash rate. */
  tripTransactions?: TripTransaction[];
  /** Offer the category of an activity booking's payment (changes the booking's category). */
  editBookingCategory?: boolean;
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

const NO_ROWS: TripTransaction[] = [];

// "Total cost $13.94 = $13.53 + $0.41 FX fee"; null when there are no fees.
function totalCostLine(d: TransactionDraft): string | null {
  const fx = Number(d.money.fxFee) || 0;
  const other = Number(d.money.otherFees) || 0;
  if (fx <= 0 && other <= 0) return null;
  const base = Number(d.money.triad.usd) || 0;
  const parts = [formatMoney(base)];
  if (fx > 0) parts.push(`${formatMoney(fx)} FX fee`);
  if (other > 0) parts.push(`${formatMoney(other)} ${d.money.otherFeesLabel.trim() || 'other fees'}`);
  return `Total cost ${formatMoney(round2(base + fx + other))} = ${parts.join(' + ')}`;
}

// Identifies the Cash payment method when it is the one selected; null otherwise.
function payingCashKey(d: TransactionDraft, cashMethodId: string | null): string | null {
  const pm = d.paymentMethod;
  return cashMethodId && pm && 'id' in pm && pm.id === cashMethodId ? pm.id : null;
}

// Payments and refunds of one booking.
export function BookingTransactionModal({
  opened, tripId, bookingId, transaction, kind = 'payment', tripTransactions = NO_ROWS, editBookingCategory = false, onClose, onSaved,
}: BookingTransactionModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState<TransactionDraft>(() => (transaction ? draftFromTransaction(transaction) : newTransactionDraft(kind)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cashMethodId, setCashMethodId] = useState<string | null>(null);
  const uid = useId();
  useReportNestedModal(opened);

  // Re-derive the draft in the same render the modal opens or switches transaction, so "Use points" never sees the previous one.
  const formKey = opened ? (transaction?.id ?? `new:${kind}`) : null;
  const [seenFormKey, setSeenFormKey] = useState(formKey);
  if (seenFormKey !== formKey) {
    setSeenFormKey(formKey);
    if (opened) setDraft(transaction ? draftFromTransaction(transaction) : newTransactionDraft(kind));
  }

  useEffect(() => {
    if (opened) {
      setDraft(transaction ? draftFromTransaction(transaction) : newTransactionDraft(kind));
      setError(null);
    }
  }, [opened, transaction, kind]);

  // Cash spent in a currency withdrawn on this trip suggests that withdrawal's rate. It never creates foreign data itself:
  // it fills the rate only once a foreign amount is typed (and USD is not), and once per currency and payment method.
  const cashMethodKey = payingCashKey(draft, cashMethodId);
  const suggestedCashRate = cashMethodKey ? cashWithdrawalRate(tripTransactions, draft.money.currency) : null;
  const appliedCashRates = useRef(new Set<string>());
  useEffect(() => {
    if (opened) appliedCashRates.current.clear();
  }, [opened, transaction]);
  useEffect(() => {
    const { triad, currency } = draft.money;
    if (!triad.foreign.trim()) {
      appliedCashRates.current.clear();
      return;
    }
    if (!cashMethodKey || suggestedCashRate === null) return;
    const key = `${currency}|${cashMethodKey}`;
    if (appliedCashRates.current.has(key)) return;
    if (!triad.sources.includes('foreign')) return;
    appliedCashRates.current.add(key);
    if (triad.rate.trim() || triad.sources.includes('usd')) return;
    setDraft(prev => ({ ...prev, money: { ...prev.money, triad: editTriad(prev.money.triad, 'rate', String(suggestedCashRate)) } }));
  }, [cashMethodKey, suggestedCashRate, draft.money]);

  const set = (patch: Partial<TransactionDraft>) => setDraft(prev => ({ ...prev, ...patch }));
  const points = usePointsToggle({
    hasPoints: hasPoints(draft.points),
    clear: () => set({ points: '' }),
    resetKey: formKey,
  });
  const setUsd = (value: string) => setDraft(prev => ({ ...prev, money: { ...prev.money, triad: editTriad(prev.money.triad, 'usd', value) } }));

  const isRefund = draft.kind === 'refund';
  const showBookingCategory = editBookingCategory && Boolean(transaction?.categoryEditable);
  const noun = isRefund ? 'refund' : 'transaction';
  const title = `${transaction ? 'Edit' : 'Add'} ${noun}`;
  const showLoyalty = Number(draft.points || 0) !== 0;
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
    if (showBookingCategory && draft.categoryId !== transaction?.categoryId) payload.categoryId = draft.categoryId;
    try {
      setSaving(true);
      setError(null);
      if (!targetBookingId) throw new Error('Missing booking');
      if (transaction) await tripApi.updateBookingTransaction(tripId, targetBookingId, transaction.id, payload);
      else await tripApi.addBookingTransaction(tripId, targetBookingId, payload);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${noun}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title={title} size="md" zIndex={300} fullScreen={isMobile} centered={!isMobile}>
      {transaction?.bookingId && (
        <Text size="sm" fw={500}>{showBookingCategory ? transaction.label : `${transaction.label} · ${transaction.categoryName}`}</Text>
      )}
      {transaction && <Text size="sm" c="dimmed" mb="sm">{transactionSummary(transaction)}</Text>}
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-date`} label="Date" type="date" value={draft.transactionDate}
            onChange={e => set({ transactionDate: e.currentTarget.value })} />
          {showBookingCategory && (
            <Stack gap={2}>
              <ExpenseCategorySelect clearable value={draft.categoryId} onChange={categoryId => set({ categoryId })} />
              <Text size="xs" c="dimmed">Applies to every payment on this booking.</Text>
            </Stack>
          )}
        </SimpleGrid>
        <PointsToggle control={points} />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-cash`} label={`${isRefund ? 'Refund' : 'Amount'} (cash)`}
            type="number" step="0.01" value={draft.money.triad.usd} onChange={e => setUsd(e.currentTarget.value)}
            description={usdHint}
            {...(usdComputed ? { 'data-computed': 'true', styles: { input: { backgroundColor: 'var(--mantine-color-gray-1)' } } } : {})} />
          {points.show && (
            <TextInput id={`${uid}-points`} label={`${isRefund ? 'Refund' : 'Amount'} (points)`}
              type="number" step="1" value={draft.points} onChange={e => set({ points: e.currentTarget.value })} />
          )}
        </SimpleGrid>
        {showLoyalty && (
          <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={loyaltyProgram => set({ loyaltyProgram })} />
        )}
        {showLoyalty && !draft.loyaltyProgram && (
          <Text size="xs" c="dimmed">Leave empty to use the booking's program.</Text>
        )}
        <PaymentMethodSelect
          value={draft.paymentMethod} onChange={paymentMethod => set({ paymentMethod })} onLoaded={onMethodsLoaded}
          label={isRefund ? 'Refund to' : undefined}
        />
        <Textarea id={`${uid}-notes`} label="Notes" rows={3} placeholder="Optional, e.g. paste the fee/tax breakdown"
          value={draft.notes} onChange={e => set({ notes: e.currentTarget.value })} />
        <ForeignCurrencyFields
          value={draft.money} onChange={money => set({ money })} defaultCurrency={defaultForeignCurrency(tripTransactions)}
          suggestedRate={suggestedCashRate} suggestedRateLabel="from your cash withdrawal"
        />
        {costLine && <Text size="sm" fw={500}>{costLine}</Text>}
      </Stack>
      <Group mt="md" justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} loading={saving}>{transaction ? 'Save' : title}</Button>
      </Group>
    </Modal>
  );
}
```

- [ ] **Step 4: Rewrite `TransactionFormModal` as the dispatcher**

Replace the whole of `client/src/components/TransactionFormModal.tsx` with:

```tsx
// client/src/components/TransactionFormModal.tsx
import { CashBalance, TransactionKind, TripTransaction } from '../types/trip';
import { BookingTransactionModal } from './BookingTransactionModal';
import { ManualTransactionModal } from './ManualTransactionModal';

export { transactionSummary } from './BookingTransactionModal';

interface TransactionFormModalProps {
  opened: boolean;
  tripId: string;
  /** 'booking': payments/refunds of one booking. 'trip': the expenses ledger (manual rows, or a booking row opened from it). */
  mode: 'booking' | 'trip';
  /** Booking rows; defaults to the edited transaction's booking. */
  bookingId?: string;
  /** null = add a new transaction */
  transaction: TripTransaction | null;
  /** Kind for a new transaction; an edited one keeps its own. Defaults: payment (booking), expense (trip). */
  kind?: TransactionKind;
  /** Trip mode, adding a tip: the expense it belongs to. */
  parentTransaction?: TripTransaction | null;
  /** The trip's ledger: default currency, cash rates and linked tips. */
  tripTransactions?: TripTransaction[];
  /** Trip mode: the currency a new manual row opens in. */
  defaultCurrency?: string;
  /** Trip mode: cash on hand per currency. */
  cashBalances?: CashBalance[];
  /** Trip mode: open (or add) the tip of an expense. */
  onOpenTip?: (parent: TripTransaction, tip: TripTransaction | null) => void;
  /** Offer the category of an activity booking's payment (changes the booking's category). */
  editBookingCategory?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

// Manual trip rows get the receipt-first form; booking payments and refunds keep the booking form.
export function TransactionFormModal({
  opened, tripId, mode, bookingId, transaction, kind, parentTransaction, tripTransactions, defaultCurrency, cashBalances, onOpenTip,
  editBookingCategory, onClose, onSaved,
}: TransactionFormModalProps) {
  if (mode === 'trip' && !transaction?.bookingId) {
    return (
      <ManualTransactionModal
        opened={opened} tripId={tripId} transaction={transaction} kind={kind === 'withdrawal' ? 'withdrawal' : 'expense'}
        parentTransaction={parentTransaction} tripTransactions={tripTransactions} defaultCurrency={defaultCurrency}
        cashBalances={cashBalances} onOpenTip={onOpenTip} onClose={onClose} onSaved={onSaved}
      />
    );
  }
  return (
    <BookingTransactionModal
      opened={opened} tripId={tripId} bookingId={bookingId} transaction={transaction} kind={kind === 'refund' ? 'refund' : 'payment'}
      tripTransactions={tripTransactions} editBookingCategory={editBookingCategory} onClose={onClose} onSaved={onSaved}
    />
  );
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/TransactionFormModal.test.tsx client/src/__tests__/ManualTransactionModal.test.tsx client/src/__tests__/BookingTransactionList.test.tsx`
Expected: PASS.

- [ ] **Step 6: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"`
Expected: no higher than the Task 0 baseline. `setDraftKind` and `isBookingKind` stay in `transactionDraft.ts`, since its own tests still use them.

```bash
git add client/src/components/BookingTransactionModal.tsx client/src/components/TransactionFormModal.tsx client/src/__tests__/TransactionFormModal.test.tsx
git commit -m "refactor(client): booking transaction form split from the receipt-first form" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 15: Ledger and summary — attention, pending amounts, tips, footer lines

**Files:**
- Modify: `client/src/components/ExpenseLedger.tsx`
- Modify: `client/src/components/ExpenseSummary.tsx`
- Modify: `client/src/utils/expenseSummary.ts` (remove `CashOnHand` / `cashOnHand`)
- Test: `client/src/__tests__/ExpenseLedger.test.tsx`, `client/src/__tests__/ExpenseSummary.test.tsx`, `client/src/__tests__/expenseSummary.test.ts`

The ledger still receives `TripTransaction[]`. `ExpensesTab` (Task 17) passes `ledgerRows(...)`, so each tip already follows its expense. The ledger treats a row as a tip when its `parentTransactionId` is one of the given rows.

- [ ] **Step 1: Update and add the ledger tests**

In `client/src/__tests__/ExpenseLedger.test.tsx`:

1. In the test "shows a tracked withdrawal as its fees with the cash struck through", replace

```tsx
    expect(within(atm).getByText('$216.20 + $5.00 ATM fee')).toBeTruthy();
```

with

```tsx
    expect(within(atm).getByText('+$216.20 cash · $5.00 ATM fee')).toBeTruthy();
```

2. Append:

```tsx
describe('ExpenseLedger — receipt-first rows', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  const grab = makeTransaction({
    id: 'p1', item: 'Grab', label: 'Grab', transactionDate: '2026-12-14', amountCash: 0, cost: 0,
    foreignCurrency: 'SGD', foreignAmount: 20, usdPending: true, pendingForeign: { currency: 'SGD', amount: 20 },
    needsAttention: true, tipTransactionId: 'tip1',
  });
  const tip = makeTransaction({
    id: 'tip1', item: 'Grab', label: 'Grab', parentTransactionId: 'p1', transactionDate: '2026-12-15', amountCash: 2.24, cost: 2.24,
    foreignCurrency: 'SGD', foreignAmount: 3, exchangeRate: 0.7467, rateSource: 'entered', fxFeeCash: 0.05, fxFeeRefund: 'expected',
    feesAwaitingRefund: { usd: 0.05, foreign: null },
  });
  const show = (mobile = false) => {
    setMobileViewport(mobile);
    renderWithMantine(<ExpenseLedger rows={[grab, tip]} onOpen={vi.fn()} onOpenBooking={vi.fn()} />);
  };

  it('flags rows needing attention and shows the receipt amount while USD is pending', () => {
    show();
    const row = screen.getByRole('button', { name: 'Grab' }).closest('tr')!;
    expect(within(row).getByRole('img', { name: /Needs attention/ })).toBeTruthy();
    expect(within(row).getByText('SGD 20.00').style.fontStyle).toBe('italic');
    expect(within(row).getByText('USD not entered')).toBeTruthy();
    expect(within(row).queryByText('$0.00')).toBeNull();
  });

  it('nests a tip right under its expense', () => {
    show();
    const trs = screen.getAllByRole('row');
    const parent = screen.getByRole('button', { name: 'Grab' }).closest('tr')!;
    const next = trs[trs.indexOf(parent) + 1];
    expect(within(next).getByRole('button', { name: '↳ Tip' })).toBeTruthy();
    expect(within(next).getByText('SGD 3.00 @ 0.7467 = $2.24 + $0.05 FX fee (refund expected)')).toBeTruthy();
    expect(within(next).queryByRole('img', { name: /Needs attention/ })).toBeNull();
  });

  it('adds pending and awaiting-refund lines to the footer', () => {
    show();
    const footer = screen.getByText('Total (2)').closest('tfoot')!;
    expect(within(footer).getByText('$2.24')).toBeTruthy();
    expect(within(footer).getByText('+ 1 not yet in USD (SGD 20.00)')).toBeTruthy();
    expect(within(footer).getByText('Fees awaiting refund: $0.05')).toBeTruthy();
  });

  it("keeps a tip in its expense's day on mobile, with the tip's own date", () => {
    show(true);
    expect(screen.getByText('Mon, Dec 14')).toBeTruthy();
    expect(screen.queryByText('Tue, Dec 15')).toBeNull();
    expect(screen.getAllByTestId('expense-card')).toHaveLength(2);
    expect(screen.getByText('Dec 15 · Food')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Update the summary tests**

In `client/src/__tests__/ExpenseSummary.test.tsx`:

1. Delete the `withdrawal` and `cashLunch` constants and the whole test `it('shows cash on hand only with a tracked withdrawal', ...)`.
2. Add this test inside the `describe('ExpenseSummary', ...)` block:

```tsx
  it('lists amounts not yet in USD and fees awaiting refund', () => {
    const pending = makeTransaction({
      id: 'p', amountCash: 0, cost: 0, foreignCurrency: 'SGD', foreignAmount: 18.4,
      usdPending: true, pendingForeign: { currency: 'SGD', amount: 18.4 },
    });
    const fee = makeTransaction({ id: 'f', feesAwaitingRefund: { usd: 0.41, foreign: null } });
    renderWithMantine(<ExpenseSummary rows={[...rows, pending, fee]} categories={categories} />);
    expect(screen.getByText('+ 1 not yet in USD (SGD 18.40)')).toBeTruthy();
    expect(screen.getByText('Fees awaiting refund: $0.41')).toBeTruthy();
    expect(screen.queryByText('Cash on hand')).toBeNull();
  });
```

In `client/src/__tests__/expenseSummary.test.ts`:

1. Delete the whole `describe('cashOnHand', () => { ... });` block. It starts at the line `describe('cashOnHand', () => {` and ends just before `describe('filterRows', () => {`.
2. Change the import (as edited in Task 12) to:

```ts
import {
  NO_FILTERS, NO_PAYMENT_METHOD, UNCATEGORIZED, awaitingRefundLine, byCategory, filterRows, ledgerRows, pendingLine,
  pointsByProgram, sortRows,
} from '../utils/expenseSummary';
```

- [ ] **Step 3: Run them and check they fail**

Run: `npx vitest --run client/src/__tests__/ExpenseLedger.test.tsx client/src/__tests__/ExpenseSummary.test.tsx client/src/__tests__/expenseSummary.test.ts`
Expected: FAIL. The ledger has no attention icon, '↳ Tip' or footer lines, and the summary has no pending line.

- [ ] **Step 4: Rewrite `ExpenseLedger`**

Replace the whole of `client/src/components/ExpenseLedger.tsx` with:

```tsx
// client/src/components/ExpenseLedger.tsx
import { CSSProperties, Fragment, MouseEvent, ReactNode } from 'react';
import { Anchor, Badge, Button, Card, Group, Stack, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { TripTransaction } from '../types/trip';
import { formatMoney } from '../utils/money';
import { dayHeading, foreignLine, formatCurrency, monthDay, pointsLabel, shortDate, withdrawalLine } from '../utils/expenseFormat';
import { awaitingRefundLine, pendingLine, pointsByProgram } from '../utils/expenseSummary';
import { AttentionIcon } from './AttentionIcon';

interface ExpenseLedgerProps {
  /** Already filtered and sorted, each tip right after its expense (see `ledgerRows`). */
  rows: TripTransaction[];
  onOpen: (row: TripTransaction) => void;
  onOpenBooking: (elementId: string) => void;
}

const signedPoints = (r: TripTransaction) => (r.kind === 'refund' ? -r.amountPoints : r.amountPoints);
const isTracked = (r: TripTransaction) => r.kind === 'withdrawal' && r.withdrawalMode === 'track';
// A USD-pending expense shows its receipt amount in place of $0. A withdrawal's cash is not spending, so it keeps its fees.
const pendingAmount = (r: TripTransaction) => (r.usdPending && r.pendingForeign && r.kind !== 'withdrawal' ? r.pendingForeign : null);
const TIP_STYLE: CSSProperties = { paddingLeft: 16, borderLeft: '3px solid var(--mantine-color-gray-4)' };

function Amount({ row, maw = 140 }: { row: TripTransaction; maw?: number }) {
  const points = signedPoints(row);
  const pending = pendingAmount(row);
  return (
    <Stack gap={0} align="flex-end" style={{ flexShrink: 0 }}>
      {/* Cash and points always stack so the points badge wraps instead of truncating or crowding its neighbours. */}
      <Group gap={2} justify="flex-end" wrap="nowrap" style={{ flexDirection: 'column', alignItems: 'flex-end' }}>
        {pending ? (
          <Text size="sm" fs="italic" c="dimmed">{formatCurrency(pending.amount, pending.currency)}</Text>
        ) : (row.cost !== 0 || points === 0 || isTracked(row)) && (
          <Text size="sm" fw={500}>{formatMoney(row.cost)}</Text>
        )}
        {points !== 0 && (
          <Badge
            variant="light" size="sm" tt="none" maw={maw} h="auto" style={{ flexShrink: 0 }}
            styles={{ label: { whiteSpace: 'normal', textAlign: 'right', overflowWrap: 'anywhere' } }}
          >
            {pointsLabel(points, row.loyaltyProgramName)}
          </Badge>
        )}
      </Group>
      {isTracked(row) && !row.usdPending && (
        <Text size="xs" c="dimmed">
          <Text span td="line-through" inherit>{formatMoney(row.amountCash)}</Text>{' tracking cash'}
        </Text>
      )}
    </Stack>
  );
}

interface ItemCellProps {
  row: TripTransaction;
  isTip: boolean;
  onOpenBooking: (elementId: string) => void;
}

function ItemCell({ row, isTip, onOpenBooking }: ItemCellProps) {
  const line = row.kind === 'withdrawal' ? withdrawalLine(row) : foreignLine(row);
  const openBooking = (e: MouseEvent) => {
    e.stopPropagation();
    if (row.elementId) onOpenBooking(row.elementId);
  };
  return (
    <Stack gap={0} style={{ minWidth: 0, flex: 1, ...(isTip ? TIP_STYLE : {}) }}>
      <Group gap={6} wrap="wrap">
        {/* The row handles the click; the button makes it reachable by keyboard. */}
        <Anchor component="button" type="button" size="sm" c="inherit" fw={500} ta="left" style={{ wordBreak: 'break-word' }}>
          {isTip ? '↳ Tip' : row.label}
        </Anchor>
        {row.needsAttention && <AttentionIcon size={14} note={row.usdPending ? 'USD amount not entered' : null} />}
        {row.bookingId && <span role="img" aria-label="Booking">🔗</span>}
        {row.kind === 'refund' && <Badge size="xs" color="teal" variant="light">Refund</Badge>}
        {row.bookingId && row.elementId && (
          <Button size="compact-xs" variant="subtle" onClick={openBooking} style={{ flexShrink: 0 }}>Open booking</Button>
        )}
      </Group>
      {line && <Text size="xs" c="dimmed" style={{ wordBreak: 'break-word' }}>{line}</Text>}
      {row.usdPending && <Text size="xs" c="orange">USD not entered</Text>}
    </Stack>
  );
}

function Footer({ rows }: { rows: TripTransaction[] }) {
  const total = rows.reduce((sum, r) => sum + r.cost, 0);
  const pending = pendingLine(rows);
  const awaiting = awaitingRefundLine(rows);
  return (
    <Stack gap={2} align="flex-end">
      <Group gap={6} justify="flex-end">
        <Text size="sm" fw={700}>{`Total (${rows.length})`}</Text>
        <Text size="sm" fw={700}>{formatMoney(total)}</Text>
        {pointsByProgram(rows).map(p => (
          <Badge key={p.programId ?? 'unknown'} variant="light" size="sm" tt="none">{pointsLabel(p.points, p.name)}</Badge>
        ))}
      </Group>
      {pending && <Text size="xs" c="dimmed">{pending}</Text>}
      {awaiting && <Text size="xs" c="dimmed">{awaiting}</Text>}
    </Stack>
  );
}

// All trip spending: desktop table, or cards grouped by day on small screens. Clicking a row edits it.
export function ExpenseLedger({ rows, onOpen, onOpenBooking }: ExpenseLedgerProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 61.99em)'));
  const ids = new Set(rows.map(r => r.id));
  const isTip = (r: TripTransaction) => Boolean(r.parentTransactionId && ids.has(r.parentTransactionId));

  if (isMobile) {
    // A tip stays in its expense's day, even when it was charged later.
    const groups: { date: string; rows: TripTransaction[] }[] = [];
    for (const r of rows) {
      const last = groups[groups.length - 1];
      if (last && (last.date === r.transactionDate || isTip(r))) last.rows.push(r);
      else groups.push({ date: r.transactionDate, rows: [r] });
    }
    return (
      <Stack gap="sm">
        {groups.map(g => (
          <Fragment key={`${g.date}-${g.rows[0].id}`}>
            <Text size="sm" fw={700} c="dimmed">{dayHeading(g.date)}</Text>
            {g.rows.map(r => {
              const otherDay = r.transactionDate !== g.date ? monthDay(r.transactionDate) : null;
              const meta: ReactNode[] = [otherDay, r.categoryName, r.paymentMethodNickname, r.notes].filter(Boolean);
              return (
                <Card key={r.id} withBorder padding="xs" onClick={() => onOpen(r)} style={{ cursor: 'pointer' }} data-testid="expense-card">
                  <Group justify="space-between" wrap="nowrap" align="flex-start">
                    <ItemCell row={r} isTip={isTip(r)} onOpenBooking={onOpenBooking} />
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
            <Table.Td><ItemCell row={r} isTip={isTip(r)} onOpenBooking={onOpenBooking} /></Table.Td>
            <Table.Td>{r.categoryName}</Table.Td>
            <Table.Td ta="right"><Amount row={r} maw={180} /></Table.Td>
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

- [ ] **Step 5: Update `ExpenseSummary`**

In `client/src/components/ExpenseSummary.tsx`:

1. Change the two utility imports to the following. `formatCurrency` is dropped because only the cash block used it.

```tsx
import { pointsLabel } from '../utils/expenseFormat';
import { awaitingRefundLine, byCategory, pendingLine, pointsByProgram } from '../utils/expenseSummary';
```

2. Change the comment above the component to `// Category totals (USD), points per program, and what is not yet in USD or awaiting a fee refund.` Replace `const cash = useMemo(() => cashOnHand(rows), [rows]);` with:

```tsx
  const pending = useMemo(() => pendingLine(rows), [rows]);
  const awaiting = useMemo(() => awaitingRefundLine(rows), [rows]);
```

3. Replace the whole `{cash.length > 0 && ( ... )}` block (the "Cash on hand" block) with:

```tsx
      {(pending || awaiting) && (
        <Stack gap={2}>
          {pending && <Text size="sm">{pending}</Text>}
          {awaiting && <Text size="sm">{awaiting}</Text>}
        </Stack>
      )}
```

- [ ] **Step 6: Remove `cashOnHand`**

In `client/src/utils/expenseSummary.ts`, delete the `CashOnHand` interface, the `amountIn` and `currencyOf` constants, and the `cashOnHand` function. That is everything from `export interface CashOnHand {` to the closing `}` of `cashOnHand`. The Expenses tab now gets cash on hand from the server (Task 16 and Task 17).

Run: `grep -rn "cashOnHand\|amountIn\|currencyOf" client/src`
Expected: no output.

- [ ] **Step 7: Run the tests**

Run: `npx vitest --run client/src/__tests__/ExpenseLedger.test.tsx client/src/__tests__/ExpenseSummary.test.tsx client/src/__tests__/expenseSummary.test.ts`
Expected: PASS.

- [ ] **Step 8: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"`
Expected: no higher than the Task 0 baseline.

```bash
git add client/src/components/ExpenseLedger.tsx client/src/components/ExpenseSummary.tsx client/src/utils/expenseSummary.ts client/src/__tests__/ExpenseLedger.test.tsx client/src/__tests__/ExpenseSummary.test.tsx client/src/__tests__/expenseSummary.test.ts
git commit -m "feat(client): ledger shows needs attention, pending amounts, linked tips and refund lines" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 16: `CashOnHandDrawer`

**Files:**
- Create: `client/src/components/CashOnHandDrawer.tsx`
- Test: `client/src/__tests__/CashOnHandDrawer.test.tsx`
- Modify: `vitest.config.ts`

The drawer shows the server's balances (Task 7), which `ExpensesTab` passes in. Any change calls `onChanged`, and the tab then reloads the balances and the rows: a shortfall count creates an expense.

- [ ] **Step 1: Write the failing tests**

Create `client/src/__tests__/CashOnHandDrawer.test.tsx`:

```tsx
// client/src/__tests__/CashOnHandDrawer.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import type { CashBalance } from '../types/trip';

vi.mock('../api/tripApi', () => ({
  tripApi: { setCashStart: vi.fn(), countCash: vi.fn(), deleteCashEntry: vi.fn() },
}));
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'food', name: 'Food', position: 2, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'other', name: 'Other', position: 8, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));

import { tripApi } from '../api/tripApi';
import { CashOnHandDrawer } from '../components/CashOnHandDrawer';

const sgd: CashBalance = {
  currency: 'SGD', balance: 212.4, start: { entryId: 's1', amount: 50, exchangeRate: 0.74, date: '2026-12-13' },
  history: [
    { date: '2026-12-13', label: 'Starting cash', amount: 50, transactionId: null, entryId: 's1' },
    { date: '2026-12-14', label: 'ATM withdrawal', amount: 200, transactionId: 'w1', entryId: null },
    { date: '2026-12-14', label: 'Hawker', amount: -37.6, transactionId: 'e1', entryId: null },
  ],
};
const usd: CashBalance = {
  currency: 'USD', balance: 40, start: { entryId: 's2', amount: 40, exchangeRate: null, date: '2026-12-10' },
  history: [{ date: '2026-12-10', label: 'Starting cash', amount: 40, transactionId: null, entryId: 's2' }],
};

function renderDrawer() {
  const onChanged = vi.fn();
  renderWithMantine(
    <CashOnHandDrawer opened tripId="trip-1" balances={[sgd, usd]} initialCurrency="SGD" onClose={vi.fn()} onChanged={onChanged} />,
  );
  return { onChanged };
}

describe('CashOnHandDrawer', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("shows the selected currency's balance and history", async () => {
    renderDrawer();
    expect(await screen.findByText('Balance SGD 212.40')).toBeTruthy();
    const history = screen.getByRole('table', { name: 'Cash history SGD' });
    expect(within(history).getAllByRole('row')).toHaveLength(3);
    expect(within(history).getByText('+SGD 200.00')).toBeTruthy();
    expect(within(history).getByText('-SGD 37.60')).toBeTruthy();
    expect(within(history).getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('radio', { name: 'USD' }));
    expect(await screen.findByText('Balance $40.00')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Cash history USD' })).toBeTruthy();
  });

  it('removes a starting or correction entry', async () => {
    (tripApi.deleteCashEntry as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    const { onChanged } = renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Starting cash' }));
    await waitFor(() => expect(tripApi.deleteCashEntry).toHaveBeenCalledWith('trip-1', 's1'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('edits the starting amount, prefilled from the current one', async () => {
    (tripApi.setCashStart as ReturnType<typeof vi.fn>).mockResolvedValue(sgd);
    const { onChanged } = renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Set starting amount…' }));
    const amount = screen.getByLabelText('Starting amount (SGD)') as HTMLInputElement;
    expect(amount.value).toBe('50');
    expect((screen.getByLabelText('Rate (USD per SGD)') as HTMLInputElement).value).toBe('0.74');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-12-13');
    fireEvent.change(amount, { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save starting amount' }));
    await waitFor(() => expect(tripApi.setCashStart).toHaveBeenCalledWith('trip-1', 'SGD', { amount: 100, exchangeRate: 0.74, date: '2026-12-13' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('records a shortfall when the count is lower than the balance', async () => {
    (tripApi.countCash as ReturnType<typeof vi.fn>).mockResolvedValue({
      balance: { ...sgd, balance: 200 }, createdTransactionId: 'x1', createdEntryId: null,
    });
    const { onChanged } = renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Count cash…' }));
    expect(screen.getByText('Leave empty to use Other')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Counted (SGD)'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save count' }));
    await waitFor(() => expect(tripApi.countCash).toHaveBeenCalledWith('trip-1', 'SGD', { counted: 200, date: '2026-12-15' }));
    expect(await screen.findByText('Recorded SGD 12.40 as Unrecorded cash spending')).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();
  });

  it('rejects a negative count', async () => {
    renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Count cash…' }));
    fireEvent.change(screen.getByLabelText('Counted (SGD)'), { target: { value: '-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save count' }));
    expect(await screen.findByText('Enter an amount of 0 or more')).toBeTruthy();
    expect(tripApi.countCash).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Register the test file**

In `vitest.config.ts`, add directly before `'src/**/*.test.{ts,tsx}',`:

```ts
      'client/src/__tests__/CashOnHandDrawer.test.tsx', // Cash on hand drawer: balances, start, count
```

- [ ] **Step 3: Run it and check it fails**

Run: `npx vitest --run client/src/__tests__/CashOnHandDrawer.test.tsx`
Expected: FAIL. `../components/CashOnHandDrawer` can't be resolved.

- [ ] **Step 4: Create `CashOnHandDrawer`**

Create `client/src/components/CashOnHandDrawer.tsx`:

```tsx
// client/src/components/CashOnHandDrawer.tsx
import { useEffect, useId, useState } from 'react';
import {
  ActionIcon, Alert, Button, Drawer, Group, SegmentedControl, SimpleGrid, Stack, Table, Text, TextInput,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconTrash } from '@tabler/icons-react';
import { CashBalance } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { currencyOptionsWithUsd } from '../utils/currencies';
import { formatCurrency, monthDay } from '../utils/expenseFormat';
import { todayLocal } from '../utils/priceEntry';
import { round2 } from '../utils/transactionMath';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { ResponsiveSelect } from './ResponsiveSelect';

interface CashOnHandDrawerProps {
  opened: boolean;
  tripId: string;
  /** From `tripApi.getCash`. */
  balances: CashBalance[];
  /** Currency shown when the drawer opens. */
  initialCurrency?: string;
  onClose: () => void;
  /** Cash changed (start, count, removed entry): reload balances and rows. */
  onChanged: () => void;
}

type Form = 'start' | 'count' | null;

const emptyBalance = (currency: string): CashBalance => ({ currency, balance: 0, start: null, history: [] });
const signed = (amount: number, currency: string) =>
  `${amount > 0 ? '+' : amount < 0 ? '-' : ''}${formatCurrency(Math.abs(amount), currency)}`;
const amountOk = (s: string) => s.trim() !== '' && Number.isFinite(Number(s)) && Number(s) >= 0;

// Cash per currency for the trip: history, a starting amount, and counting what is left.
export function CashOnHandDrawer({ opened, tripId, balances, initialCurrency, onClose, onChanged }: CashOnHandDrawerProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const uid = useId();
  const firstCurrency = () => initialCurrency ?? balances[0]?.currency ?? 'USD';
  const [currency, setCurrency] = useState(firstCurrency);
  const [form, setForm] = useState<Form>(null);
  const [startCurrency, setStartCurrency] = useState(currency);
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!opened) return;
    setCurrency(firstCurrency());
    setForm(null);
    setError(null);
    setMessage(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const find = (code: string) => balances.find(b => b.currency === code) ?? emptyBalance(code);
  const list = balances.some(b => b.currency === currency) ? balances : [...balances, emptyBalance(currency)];
  const selected = find(currency);

  const fillStart = (code: string) => {
    const start = find(code).start;
    setStartCurrency(code);
    setAmount(start ? String(start.amount) : '');
    setRate(start?.exchangeRate ? String(start.exchangeRate) : '');
    setDate(start?.date ?? todayLocal());
  };
  const openStart = () => {
    fillStart(currency);
    setError(null);
    setForm('start');
  };
  const openCount = () => {
    setAmount('');
    setDate(todayLocal());
    setCategoryId(null);
    setError(null);
    setForm('count');
  };

  const run = async (action: () => Promise<string | null>) => {
    try {
      setBusy(true);
      setError(null);
      setMessage(await action());
      setForm(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cash');
    } finally {
      setBusy(false);
    }
  };

  const saveStart = () => {
    if (!amountOk(amount)) {
      setError('Enter an amount of 0 or more');
      return;
    }
    const r = startCurrency !== 'USD' && rate.trim() ? Number(rate) : null;
    if (r !== null && !(r > 0)) {
      setError('Rate must be more than 0');
      return;
    }
    run(async () => {
      await tripApi.setCashStart(tripId, startCurrency, { amount: round2(Number(amount)), exchangeRate: r, date });
      setCurrency(startCurrency);
      return null;
    });
  };

  const saveCount = () => {
    if (!amountOk(amount)) {
      setError('Enter an amount of 0 or more');
      return;
    }
    const counted = round2(Number(amount));
    const diff = round2(counted - selected.balance);
    run(async () => {
      const result = await tripApi.countCash(tripId, currency, { counted, date, ...(categoryId ? { categoryId } : {}) });
      if (result.createdTransactionId) return `Recorded ${formatCurrency(-diff, currency)} as Unrecorded cash spending`;
      if (result.createdEntryId) return `Added a correction of ${formatCurrency(diff, currency)}`;
      return 'The count matches';
    });
  };

  const removeEntry = (entryId: string) => run(async () => {
    await tripApi.deleteCashEntry(tripId, entryId);
    return null;
  });

  return (
    <Drawer
      opened={opened} onClose={onClose} title="Cash on hand" zIndex={300}
      position={isMobile ? 'bottom' : 'right'} size={isMobile ? '85%' : 'md'}
    >
      <Stack gap="sm">
        {error && <Alert color="red">{error}</Alert>}
        {message && <Alert color="teal">{message}</Alert>}
        <SegmentedControl
          aria-label="Currency" data={list.map(b => b.currency)} value={currency}
          onChange={code => { setCurrency(code); setForm(null); }}
        />
        <Text fw={700}>{`Balance ${formatCurrency(selected.balance, currency)}`}</Text>
        {selected.history.length === 0 ? (
          <Text size="sm" c="dimmed">No cash activity yet</Text>
        ) : (
          <Table fz="sm" verticalSpacing={4} aria-label={`Cash history ${currency}`}>
            <Table.Tbody>
              {selected.history.map((line, i) => (
                <Table.Tr key={line.entryId ?? line.transactionId ?? i}>
                  <Table.Td>{monthDay(line.date)}</Table.Td>
                  <Table.Td>{line.label}</Table.Td>
                  <Table.Td ta="right">{signed(line.amount, currency)}</Table.Td>
                  <Table.Td w={36}>
                    {line.entryId && (
                      <ActionIcon
                        variant="subtle" color="red" size="sm" aria-label={`Remove ${line.label}`} disabled={busy}
                        onClick={() => removeEntry(line.entryId as string)}
                      >
                        <IconTrash size={14} />
                      </ActionIcon>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
        <Group gap="xs">
          <Button variant="light" size="xs" onClick={openStart}>Set starting amount…</Button>
          <Button variant="light" size="xs" onClick={openCount}>Count cash…</Button>
        </Group>
        {form === 'start' && (
          <Stack gap="xs">
            <ResponsiveSelect
              id={`${uid}-start-currency`} label="Currency" searchable allowDeselect={false}
              data={currencyOptionsWithUsd(startCurrency)} value={startCurrency}
              onChange={code => fillStart(code ?? 'USD')} comboboxProps={{ zIndex: 400 }}
            />
            <SimpleGrid cols={2} spacing="xs">
              <TextInput
                id={`${uid}-start-amount`} label={`Starting amount (${startCurrency})`} type="number" inputMode="decimal" step="0.01"
                value={amount} onChange={e => setAmount(e.currentTarget.value)}
              />
              {startCurrency !== 'USD' && (
                <TextInput
                  id={`${uid}-start-rate`} label={`Rate (USD per ${startCurrency})`} type="number" inputMode="decimal" step="any"
                  placeholder="Optional" value={rate} onChange={e => setRate(e.currentTarget.value)}
                />
              )}
            </SimpleGrid>
            <TextInput id={`${uid}-start-date`} label="Date" type="date" value={date} onChange={e => setDate(e.currentTarget.value)} />
            <Group justify="flex-end" gap="xs">
              <Button variant="default" size="xs" onClick={() => setForm(null)}>Cancel</Button>
              <Button size="xs" onClick={saveStart} loading={busy}>Save starting amount</Button>
            </Group>
          </Stack>
        )}
        {form === 'count' && (
          <Stack gap="xs">
            <SimpleGrid cols={2} spacing="xs">
              <TextInput
                id={`${uid}-counted`} label={`Counted (${currency})`} type="number" inputMode="decimal" step="0.01"
                value={amount} onChange={e => setAmount(e.currentTarget.value)}
              />
              <TextInput id={`${uid}-count-date`} label="Date" type="date" value={date} onChange={e => setDate(e.currentTarget.value)} />
            </SimpleGrid>
            <ExpenseCategorySelect label="Shortfall category" clearable value={categoryId} onChange={setCategoryId} />
            <Text size="xs" c="dimmed">Leave empty to use Other</Text>
            <Group justify="flex-end" gap="xs">
              <Button variant="default" size="xs" onClick={() => setForm(null)}>Cancel</Button>
              <Button size="xs" onClick={saveCount} loading={busy}>Save count</Button>
            </Group>
          </Stack>
        )}
      </Stack>
    </Drawer>
  );
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/CashOnHandDrawer.test.tsx`
Expected: PASS (5 tests).

- [ ] **Step 6: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"`
Expected: no higher than the Task 0 baseline.

```bash
git add client/src/components/CashOnHandDrawer.tsx client/src/__tests__/CashOnHandDrawer.test.tsx vitest.config.ts
git commit -m "feat(client): cash on hand drawer" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 17: Expenses tab — toolbar, entry currency, tips and cash

**Files:**
- Modify (rewrite): `client/src/components/ExpensesTab.tsx`
- Test: `client/src/__tests__/ExpensesTab.test.tsx`

Toolbar, always shown:
1. a "Trip currency" select;
2. "⚠ Needs attention · N", which toggles the filter and is shown when N > 0 or the filter is on;
3. the Cash chip, which opens the drawer;
4. the single "Add expense" button.

The filter row is shown only once there are rows. The ledger gets `ledgerRows(...)` and the summary gets `filterRows(...)`. New manual rows open in `currencyOverride ?? entryCurrency(rows, trip default)`. The override is set when the Trip currency select changes and cleared after a manual save (Deviation 5).

- [ ] **Step 1: Update the test mocks**

In `client/src/__tests__/ExpensesTab.test.tsx`, replace the `tripApi` mock with:

```tsx
vi.mock('../api/tripApi', () => ({
  tripApi: {
    listTripTransactions: vi.fn(), createTripTransaction: vi.fn(), updateTripTransaction: vi.fn(), deleteTripTransaction: vi.fn(),
    addBookingTransaction: vi.fn(), updateBookingTransaction: vi.fn(),
    getTrip: vi.fn(), updateTrip: vi.fn(), getCash: vi.fn(), setCashStart: vi.fn(), countCash: vi.fn(), deleteCashEntry: vi.fn(),
  },
}));
vi.mock('../api/expenseVendorApi', () => ({ expenseVendorApi: { list: vi.fn().mockResolvedValue([]) } }));
```

Replace the `beforeEach` in `describe('ExpensesTab', ...)` with:

```tsx
  beforeEach(() => {
    vi.clearAllMocks();
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, pizza, cafe]);
    (tripApi.getTrip as any).mockResolvedValue({ id: 'trip-1', name: 'Trip', defaultCurrency: null });
    (tripApi.updateTrip as any).mockResolvedValue({});
    (tripApi.getCash as any).mockResolvedValue([{ currency: 'USD', balance: 0, start: null, history: [] }]);
  });
```

- [ ] **Step 2: Write the failing tests**

Append inside `describe('ExpensesTab', ...)`, after the 'shows a load error' test:

```tsx
  it('filters to rows needing attention', async () => {
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, { ...pizza, needsAttention: true }, cafe]);
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    const toggle = screen.getByRole('button', { name: '⚠ Needs attention · 1' });
    fireEvent.click(toggle);
    await waitFor(() => expect(ledgerItems()).toEqual(['Zeeks Pizza']));
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    await waitFor(() => expect(ledgerItems()).toEqual(['Coast Hotel', 'Zeeks Pizza', 'Compass Cafe']));
  });

  it('hides the attention toggle when nothing needs attention', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    expect(screen.queryByRole('button', { name: /Needs attention/ })).toBeNull();
  });

  it('shows cash on hand and opens the drawer', async () => {
    (tripApi.getCash as any).mockResolvedValue([
      { currency: 'SGD', balance: 212.4, start: null, history: [] },
      { currency: 'USD', balance: 40, start: null, history: [] },
    ]);
    renderTab();
    fireEvent.click(await screen.findByText('Cash: SGD 212.40 · $40.00'));
    const drawer = await screen.findByRole('dialog', { name: 'Cash on hand' });
    expect(within(drawer).getByText('Balance $40.00')).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('radio', { name: 'SGD' }));
    expect(await within(drawer).findByText('Balance SGD 212.40')).toBeTruthy();
  });

  it('saves the trip currency and opens the next expense in it', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Trip currency', 'SGD — Singapore dollar');
    await waitFor(() => expect(tripApi.updateTrip).toHaveBeenCalledWith('trip-1', { defaultCurrency: 'SGD' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' });
    expect(within(dialog).getByLabelText('Amount (SGD)')).toBeTruthy();
  });

  it('opens a new expense in the currency of the last manual entry', async () => {
    const hawker = makeTransaction({
      id: 'e3', item: 'Hawker', label: 'Hawker', transactionDate: '2026-10-01', foreignCurrency: 'MYR', foreignAmount: 10,
      amountCash: 0, cost: 0, usdPending: true, pendingForeign: { currency: 'MYR', amount: 10 }, createdAt: '2026-10-01 12:00:00',
    });
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, pizza, hawker]);
    (tripApi.getTrip as any).mockResolvedValue({ id: 'trip-1', name: 'Trip', defaultCurrency: 'SGD' });
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' });
    expect(within(dialog).getByLabelText('Amount (MYR)')).toBeTruthy();
  });

  it('lists a tip under its expense and opens it from the expense', async () => {
    const grab = makeTransaction({
      id: 'g1', item: 'Grab', label: 'Grab', transactionDate: '2026-12-14', foreignCurrency: 'SGD', foreignAmount: 20,
      exchangeRate: 0.7455, rateSource: 'entered', amountCash: 14.91, cost: 14.91, tipTransactionId: 'g1-tip',
    });
    const tip = makeTransaction({
      id: 'g1-tip', item: 'Grab', label: 'Grab', parentTransactionId: 'g1', transactionDate: '2026-12-15', foreignCurrency: 'SGD',
      foreignAmount: 3, amountCash: 0, cost: 0, usdPending: true, pendingForeign: { currency: 'SGD', amount: 3 }, needsAttention: true,
    });
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, tip, grab]);
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    expect(ledgerItems()).toEqual(['Coast Hotel', 'Grab', '↳ Tip']);
    fireEvent.click(screen.getByRole('button', { name: 'Grab' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit expense' });
    fireEvent.click(within(dialog).getByText('↳ Tip SGD 3.00 · Dec 15'));
    const tipDialog = await screen.findByRole('dialog', { name: 'Edit tip' });
    expect(within(tipDialog).getByText('Tip for Grab · Food')).toBeTruthy();
  });
```

In the existing test 'shows an empty state that adds an expense', nothing changes. The toolbar's "Add expense" is the only one, and the filter row (with its "Category" textbox) stays hidden.

- [ ] **Step 3: Run them and check they fail**

Run: `npx vitest --run client/src/__tests__/ExpensesTab.test.tsx`
Expected: FAIL. The new tests fail: there is no attention toggle, Cash chip or Trip currency select, and the tip is not nested.

- [ ] **Step 4: Rewrite `ExpensesTab`**

Replace the whole of `client/src/components/ExpensesTab.tsx` with:

```tsx
// client/src/components/ExpensesTab.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Grid, Group, Loader, MultiSelect, Select, Stack, Text } from '@mantine/core';
import { IconCash, IconPlus } from '@tabler/icons-react';
import { CashBalance, ExpenseCategory, PaymentMethod, TripTransaction } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { expenseCategoryApi } from '../api/expenseCategoryApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import {
  ExpenseFilters, ExpenseSort, NO_FILTERS, NO_PAYMENT_METHOD, UNCATEGORIZED, filterRows, ledgerRows,
} from '../utils/expenseSummary';
import { round2 } from '../utils/transactionMath';
import { entryCurrency } from '../utils/entryCurrency';
import { currencyOptions } from '../utils/currencies';
import { formatCurrency } from '../utils/expenseFormat';
import { ExpenseLedger } from './ExpenseLedger';
import { ExpenseSummary } from './ExpenseSummary';
import { TransactionFormModal } from './TransactionFormModal';
import { CashOnHandDrawer } from './CashOnHandDrawer';
import { ResponsiveSelect } from './ResponsiveSelect';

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
  /** Adding a tip to this expense. */
  parent: TripTransaction | null;
}

// "Cash: SGD 212.40 · $40.00": every currency with cash, else $0.00.
function cashLabel(balances: CashBalance[]): string {
  const held = balances.filter(b => b.balance !== 0);
  const parts = held.length ? held.map(b => formatCurrency(b.balance, b.currency)) : [formatCurrency(0, 'USD')];
  return `Cash: ${parts.join(' · ')}`;
}

export function ExpensesTab({ tripId, refreshKey, onOpenBooking, onBookingsChanged, onTotalChange }: ExpensesTabProps) {
  const [rows, setRows] = useState<TripTransaction[] | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [cash, setCash] = useState<CashBalance[]>([]);
  const [tripCurrency, setTripCurrency] = useState<string | null>(null);
  // Set by the Trip currency select: the next new entry opens in it even though no row uses it yet.
  const [currencyOverride, setCurrencyOverride] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<ExpenseFilters>(NO_FILTERS);
  const [sort, setSort] = useState<ExpenseSort>('date-asc');
  // The transaction stays set after closing so the modal doesn't change title while it fades out.
  const [modal, setModal] = useState<ModalState>({ open: false, transaction: null, parent: null });
  const [cashOpen, setCashOpen] = useState(false);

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

  const loadCash = useCallback(async () => {
    try {
      setCash(await tripApi.getCash(tripId));
    } catch {
      setCash([]);
    }
  }, [tripId]);

  useEffect(() => {
    loadRows();
    loadCash();
  }, [loadRows, loadCash, refreshKey]);

  useEffect(() => {
    let alive = true;
    tripApi.getTrip(tripId).then(trip => { if (alive) setTripCurrency(trip.defaultCurrency ?? null); }).catch(() => {});
    return () => { alive = false; };
  }, [tripId]);

  useEffect(() => {
    let alive = true;
    expenseCategoryApi.list(true).then(list => { if (alive) setCategories(list); }).catch(() => {});
    paymentMethodApi.list(true).then(list => { if (alive) setMethods(list); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const shown = useMemo(() => ledgerRows(rows ?? [], filters, sort), [rows, filters, sort]);
  const filtered = useMemo(() => filterRows(rows ?? [], filters), [rows, filters]);
  const attentionCount = useMemo(() => (rows ?? []).filter(r => r.needsAttention).length, [rows]);
  const newCurrency = currencyOverride ?? entryCurrency(rows ?? [], tripCurrency);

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

  const changeTripCurrency = async (value: string | null) => {
    const previous = tripCurrency;
    setTripCurrency(value);
    setCurrencyOverride(value ?? 'USD');
    try {
      await tripApi.updateTrip(tripId, { defaultCurrency: value });
    } catch (err) {
      setTripCurrency(previous);
      setError(err instanceof Error ? err.message : 'Failed to save the trip currency');
    }
  };

  const openAdd = () => setModal({ open: true, transaction: null, parent: null });
  const openRow = (row: TripTransaction) => setModal({ open: true, transaction: row, parent: null });
  const openTip = (parent: TripTransaction, tip: TripTransaction | null) =>
    setModal({ open: true, transaction: tip, parent: tip ? null : parent });
  const close = () => setModal(m => ({ ...m, open: false }));
  const saved = async () => {
    const wasBooking = Boolean(modal.transaction?.bookingId);
    if (!wasBooking) setCurrencyOverride(null);
    close();
    await Promise.all([loadRows(), loadCash()]);
    if (wasBooking) onBookingsChanged();
  };
  const cashChanged = () => Promise.all([loadRows(), loadCash()]);

  let body;
  if (rows === null) {
    body = error ? null : <Group justify="center" p="xl"><Loader size="sm" /></Group>;
  } else if (rows.length === 0) {
    body = <Text c="dimmed" ta="center" p="xl">No expenses yet</Text>;
  } else {
    body = (
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, md: 8 }} order={{ base: 2, md: 1 }}>
          {shown.length === 0
            ? <Text c="dimmed" p="md">No expenses match these filters</Text>
            : <ExpenseLedger rows={shown} onOpen={openRow} onOpenBooking={onOpenBooking} />}
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }} order={{ base: 1, md: 2 }}>
          <ExpenseSummary rows={filtered} categories={categories} />
        </Grid.Col>
      </Grid>
    );
  }

  return (
    <Stack gap="md">
      {error && <Alert color="red">{error}</Alert>}
      <Group align="flex-end" gap="sm" wrap="wrap">
        <ResponsiveSelect
          label="Trip currency" placeholder="USD" clearable searchable data={currencyOptions(tripCurrency)}
          value={tripCurrency} onChange={changeTripCurrency}
        />
        {(attentionCount > 0 || filters.needsAttention) && (
          <Button
            variant={filters.needsAttention ? 'filled' : 'light'} color="orange" aria-pressed={Boolean(filters.needsAttention)}
            onClick={() => setFilters(f => ({ ...f, needsAttention: !f.needsAttention }))}
          >
            {`⚠ Needs attention · ${attentionCount}`}
          </Button>
        )}
        <Button variant="light" leftSection={<IconCash size={16} />} onClick={() => setCashOpen(true)}>{cashLabel(cash)}</Button>
        <div style={{ marginLeft: 'auto' }}>
          <Button leftSection={<IconPlus size={16} />} onClick={openAdd}>Add expense</Button>
        </div>
      </Group>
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
        </Group>
      )}
      {body}
      <TransactionFormModal
        opened={modal.open}
        tripId={tripId}
        mode={modal.transaction?.bookingId ? 'booking' : 'trip'}
        transaction={modal.transaction}
        parentTransaction={modal.parent}
        tripTransactions={rows ?? undefined}
        defaultCurrency={newCurrency}
        cashBalances={cash}
        onOpenTip={openTip}
        editBookingCategory
        onClose={close}
        onSaved={saved}
      />
      <CashOnHandDrawer
        opened={cashOpen} tripId={tripId} balances={cash} initialCurrency={newCurrency}
        onClose={() => setCashOpen(false)} onChanged={cashChanged}
      />
    </Stack>
  );
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest --run client/src/__tests__/ExpensesTab.test.tsx`
Expected: PASS. `IconCash` is in `@tabler/icons-react` 3.x, and the select tests in this file use the desktop layout, like the existing `choose('Sort', ...)` calls.

- [ ] **Step 6: Run the page test that hosts the tab**

Run: `npx vitest --run client/src/__tests__/TripDetailPage.test.tsx`
Expected: PASS. That test mocks `../components/ExpensesTab`, so the new `getTrip` and `getCash` calls don't change its `getTrip` call counts.

- [ ] **Step 7: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"`
Expected: no higher than the Task 0 baseline.

```bash
git add client/src/components/ExpensesTab.tsx client/src/__tests__/ExpensesTab.test.tsx
git commit -m "feat(client): expenses toolbar with trip currency, needs-attention filter and cash on hand" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 18: Payment method refund settings in Settings

**Files:**
- Modify: `client/src/components/SettingsPaymentMethods.tsx`
- Test: `client/src/__tests__/SettingsPaymentMethods.test.tsx`

- [ ] **Step 1: Write the failing tests**

In `client/src/__tests__/SettingsPaymentMethods.test.tsx`, replace the `method` helper with:

```tsx
type MethodExtra = Partial<{
  archived: boolean; isCash: boolean; transactionCount: number;
  refundsFxFees: boolean; refundsAtmFees: boolean; refundsBankFees: boolean;
}>;
const method = (id: string, nickname: string, extra: MethodExtra = {}) => ({
  id, nickname, archived: false, isCash: false, transactionCount: 0, createdAt: '', updatedAt: '',
  refundsFxFees: false, refundsAtmFees: false, refundsBankFees: false, ...extra,
});
```

Append inside `describe('SettingsPaymentMethods', ...)`:

```tsx
  it('saves which fees a method refunds', async () => {
    api.list.mockResolvedValue([
      method('pm1', 'Visa - 1234', { refundsFxFees: true }),
      method('cash', 'Cash', { isCash: true }),
    ]);
    api.update.mockResolvedValue(method('pm1', 'Visa - 1234'));
    renderWithMantine(<SettingsPaymentMethods />);
    const fx = (await screen.findByRole('checkbox', { name: 'Refunds FX fees for Visa - 1234' })) as HTMLInputElement;
    expect(fx.checked).toBe(true);
    const atm = screen.getByRole('checkbox', { name: 'Refunds ATM fees for Visa - 1234' }) as HTMLInputElement;
    expect(atm.checked).toBe(false);
    expect(screen.queryByRole('checkbox', { name: /for Cash$/ })).toBeNull();
    await userEvent.click(atm);
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('pm1', { refundsAtmFees: true }));
    await userEvent.click(fx);
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('pm1', { refundsFxFees: false }));
  });
```

- [ ] **Step 2: Run it and check it fails**

Run: `npx vitest --run client/src/__tests__/SettingsPaymentMethods.test.tsx`
Expected: FAIL. No checkbox "Refunds FX fees for Visa - 1234".

- [ ] **Step 3: Add the checkboxes**

In `client/src/components/SettingsPaymentMethods.tsx`:

1. Add `Checkbox` to the `@mantine/core` import, and change the types import to `import { PaymentMethod, RefundFlags } from '../types/trip';`.
2. Below `const countLabel = ...`, add:

```tsx
const REFUND_FLAGS: { key: keyof RefundFlags; label: string }[] = [
  { key: 'refundsFxFees', label: 'Refunds FX fees' },
  { key: 'refundsAtmFees', label: 'Refunds ATM fees' },
  { key: 'refundsBankFees', label: 'Refunds bank fees' },
];
```

3. In the nickname cell, replace the non-renaming branch, i.e. the `<Group gap="xs">` that holds the nickname and badges, with:

```tsx
                      <Stack gap={4}>
                        <Group gap="xs">
                          <Text size="sm">{m.nickname}</Text>
                          {m.archived && <Badge size="xs" color="gray">Archived</Badge>}
                          {m.isCash && <Badge size="xs" color="gray" leftSection={<IconLock size={10} />}>Built-in</Badge>}
                        </Group>
                        {/* New expenses on this method start with these fees marked "refund expected". */}
                        {!m.isCash && (
                          <Group gap="sm">
                            {REFUND_FLAGS.map(f => (
                              <Checkbox
                                key={f.key} size="xs" label={f.label} aria-label={`${f.label} for ${m.nickname}`}
                                checked={Boolean(m[f.key])}
                                onChange={e => {
                                  const checked = e.currentTarget.checked;
                                  run(() => paymentMethodApi.update(m.id, { [f.key]: checked } as RefundFlags));
                                }}
                              />
                            ))}
                          </Group>
                        )}
                      </Stack>
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest --run client/src/__tests__/SettingsPaymentMethods.test.tsx`
Expected: PASS.

- [ ] **Step 5: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"`
Expected: no higher than the Task 0 baseline.

```bash
git add client/src/components/SettingsPaymentMethods.tsx client/src/__tests__/SettingsPaymentMethods.test.tsx
git commit -m "feat(client): per payment method fee refund defaults in settings" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

## Task 19: Docs and full verification

**Files:**
- Modify: `docs/ServerAPIUsage.md`
- Modify: `client/src/APIUsage.md`
- Modify: `client/src/components/ComponentUsage.md`

- [ ] **Step 1: Server API docs**

In `docs/ServerAPIUsage.md`:

1. Under `- PUT /trips/:tripId`, add a bullet after its `Purpose` line:

```markdown
  - Also accepts `defaultCurrency` (3-letter code, uppercased, or null; 400 "defaultCurrency must be a 3-letter currency code"). Trip responses include it. New manual expenses open in it until the trip has a manual row.
```

2. Under `- GET /trips/:tripId/transactions, POST …/transactions, …`, add these bullets before its `Client helper` line:

```markdown
  - Receipt-first fields (manual rows): `needsAttention` (manual flag), `includedTip` (expenses, ≥ 0, in the row's currency, informational), `atmFeeForeign` (withdrawals, in the row's currency), `bankFeeCash` (USD), `fxFeeRefund` / `atmFeeRefund` / `bankFeeRefund` (`'none' | 'expected' | 'refunded'`; when omitted they default from the payment method's refund flags). POST also takes `parentTransactionId` (add a tip to that expense) or `tip: { amount, paidWith: 'separate' | 'cash' }` (create the expense and its tip together). Tips reject `item` and `categoryId` (they copy the parent's); one tip per expense; no tip on a tip. Deleting an expense deletes its tip.
  - USD pending: a manual row may have `foreignCurrency` + `foreignAmount` with `exchangeRate` null and `amountCash` 0. A Cash-paid foreign row with no rate is priced at read time from the trip's tracked withdrawals in that currency (latest on or before its date, else the earliest after, else the starting cash rate); `rateSource` is `'cash'`. New withdrawals are always `track`; the mode can't change.
  - Response adds `usdPending`, `pendingForeign`, `rateSource`, `needsAttention` (manual flag or USD pending), `needsAttentionManual`, `parentTransactionId`, `tipTransactionId`, `includedTip`, `atmFeeForeign`, `atmFeeCash`, `bankFeeCash`, the three refund statuses and `feesAwaitingRefund: { usd, foreign }`. `cost` leaves out fees whose refund is expected or done.
```

3. Directly after the `tripApi.listBookingTransactions…` bullet group (before `- POST /trips/:tripId/elements/:elementId/rooms…`), add:

```markdown
- GET /trips/:tripId/cash
  - Purpose: Cash on hand per currency (foreign currencies A–Z, then USD, which is always listed): `[{ currency, balance, start: { entryId, amount, exchangeRate, date } | null, history: [{ date, label, amount, transactionId, entryId }] }]`. Balance = starting amount + tracked withdrawals − Cash-paid rows (booking payments included) + Cash refunds + corrections.
  - Client helper: `tripApi.getCash`

- PUT /trips/:tripId/cash/:currency/start
  - Purpose: Body `{ amount ≥ 0, exchangeRate?: > 0 | null, date }`. Creates or replaces the starting amount (USD takes no rate). Returns the currency's balance.
  - Client helper: `tripApi.setCashStart`

- POST /trips/:tripId/cash/:currency/count
  - Purpose: Body `{ counted ≥ 0, date, categoryId? }`. Less than the balance: creates an "Unrecorded cash spending" expense paid with Cash (category: `categoryId`, else the family's "Other"). More: adds a correction entry. Returns `{ balance, createdTransactionId, createdEntryId }`.
  - Client helper: `tripApi.countCash`

- DELETE /trips/:tripId/cash/entries/:entryId
  - Purpose: Removes a starting or correction entry. 204; 404 when not on this trip.
  - Client helper: `tripApi.deleteCashEntry`
```

4. In the Payment Methods section:
   - In the `GET /payment-methods` purpose, change `{ id, nickname, archived, isCash, transactionCount, createdAt, updatedAt }` to `{ id, nickname, archived, isCash, refundsFxFees, refundsAtmFees, refundsBankFees, transactionCount, createdAt, updatedAt }`.
   - Replace the `PATCH /payment-methods/:id` purpose with `Body { nickname?, archived?, refundsFxFees?, refundsAtmFees?, refundsBankFees? }. Rename and/or archive/unarchive, or set which fees the method refunds (new rows default those fees to "refund expected"; the Cash method can't set them, 400); 409 when the result duplicates an active nickname; 404 outside the family.`

5. Directly before the `## Loyalty Programs` heading's preceding `---`, add a section:

```markdown
## Expense Vendors

- GET /expense-vendors
  - Purpose: Previous manual expense names across the family's trips, for the vendor type-ahead: `[{ name, categoryId, paymentMethodId, count, lastUsedAt }]`, most recently used first; case-insensitive duplicates are merged (latest spelling wins); tips and "Unrecorded cash spending" are left out; archived category or method come back as null.
  - Client helper: `expenseVendorApi.list`

---

```

- [ ] **Step 2: Client API usage map**

In `client/src/APIUsage.md`:

1. Replace the `listTripTransactions` → ExpensesTab line with:

```markdown
  - client/src/components/ExpensesTab.tsx (ledger, summary, entry currency, and the rows passed to `TransactionFormModal` for linked tips and the cash rate hint)
```

2. Replace the `createTripTransaction`, `updateTripTransaction`, `deleteTripTransaction` entry's file line with:

```markdown
  - client/src/components/ManualTransactionModal.tsx (expenses, tips and cash withdrawals; payload from `entryPayload` in `utils/entryDraft.ts`; opened through `TransactionFormModal` in trip mode)
```

3. Change the `addBookingTransaction`, `updateBookingTransaction` file line to `client/src/components/BookingTransactionModal.tsx (opened through `TransactionFormModal` from `BookingTransactionList.tsx` and from booking rows in `ExpensesTab.tsx`; `kind` `payment` or `refund` on add only)`.

4. Add after that entry:

```markdown
- `getTrip`, `updateTrip` (`defaultCurrency`):
  - client/src/components/ExpensesTab.tsx (Trip currency select; `getTrip` is also used by `pages/TripDetailPage.tsx` and others for the trip itself)
- `getCash`:
  - client/src/components/ExpensesTab.tsx (Cash chip, `CashOnHandDrawer` balances, withdrawal preview in `ManualTransactionModal`)
- `setCashStart`, `countCash`, `deleteCashEntry`:
  - client/src/components/CashOnHandDrawer.tsx
```

5. In the Payment methods section, change the `create, update, remove` line to:

```markdown
  - client/src/components/SettingsPaymentMethods.tsx (`update` also sets `refundsFxFees` / `refundsAtmFees` / `refundsBankFees`; forms create new methods by sending `paymentMethodName`; see `CreatableAutocomplete`)
```

6. After the Expense categories section, add:

```markdown
### Expense vendors (`client/src/api/expenseVendorApi.ts`)
- `expenseVendorApi.list`:
  - client/src/components/ManualTransactionModal.tsx (suggestions for `VendorAutocomplete`; picking one fills an empty category and payment method)
```

- [ ] **Step 3: Component usage map**

In `client/src/components/ComponentUsage.md`:

1. Replace the `### TransactionFormModal` entry (heading through its description paragraph) with:

```markdown
### TransactionFormModal
**Used in:**
  - `BookingTransactionList` (`mode="booking"`)
  - `ExpensesTab` (`mode="trip"`; booking rows open in booking mode)

Dispatcher with the same props for both callers. Manual trip rows go to `ManualTransactionModal`; booking payments and refunds go to `BookingTransactionModal`. Re-exports `transactionSummary`.

### BookingTransactionModal
**Used in:**
  - `TransactionFormModal`

A booking's payment or refund (full screen on mobile): amounts, "Use points" (`PointsToggle`) and loyalty program (empty = the booking's), payment method ("Refund to"), notes, `ForeignCurrencyFields` and a "Total cost" line when there are fees; an activity booking's category when `editBookingCategory`. When paying with Cash in a currency withdrawn on the trip, the withdrawal's rate is suggested and filled once a foreign amount is typed. Reports itself open through `NestedModalContext`.

### ManualTransactionModal
**Used in:**
  - `TransactionFormModal` (trip mode)

Receipt-first form for expenses, tips and cash withdrawals (full screen on mobile). Order: Expense | Cash withdrawal (add only), `VendorAutocomplete` (or Description), Date + Category, `EntryAmountFields`, points, payment method ("Withdrawn from"), `TipFields` or `WithdrawalFields`, `StatementDetails`, notes, and a "Needs attention" checkbox (edit only). Saves without a USD amount (the row is then flagged). A tip shows "Tip for <vendor> · <category>" and has no vendor, category or tip fields. Changing the payment method resets untouched fee refund selects to the method's defaults. Delete confirms ("… and its tip?" when there is one).

### VendorAutocomplete, EntryAmountFields, TipFields, StatementDetails, WithdrawalFields, RefundStatusSelect
**Used in:**
  - `ManualTransactionModal` (`RefundStatusSelect` inside `StatementDetails` and `WithdrawalFields`)

Field groups of the receipt-first form: vendor type-ahead; currency (USD first) + "Amount (CUR)"; tip amount with Included / Separate charge / Cash (edit: included tip plus the linked tip line or "Add tip"); collapsible statement side (Charged (USD) ⇄ Rate, FX / bank / other fees with refund status, pending warning or cash rate hint); ATM fee + refund and the cash-on-hand preview; No refund / Refund expected / Refunded.

### CashOnHandDrawer
**Used in:**
  - `ExpensesTab` (Cash chip)

Bottom sheet on mobile, right drawer on desktop: currency switch, balance, history (starting and correction entries can be removed), "Set starting amount…" (amount, optional rate, date) and "Count cash…" (counted, date, shortfall category; a shortfall becomes "Unrecorded cash spending").
```

2. In `### ForeignCurrencyFields`, change `**Used in:**` `- \`TransactionFormModal\`` to `- \`BookingTransactionModal\` (booking payments and refunds only)`.
3. Replace the `### ExpensesTab` description with: `Loads the trip ledger, trip default currency, cash balances, categories and payment methods. Toolbar: Trip currency, "⚠ Needs attention · N" filter, Cash chip (opens CashOnHandDrawer) and "Add expense"; Category / Payment method / Sort filters. Feeds \`ledgerRows\` (tips after their expense) to \`ExpenseLedger\` and the filtered rows to \`ExpenseSummary\`; opens \`TransactionFormModal\`, with new manual rows in the entry currency.`
4. Replace the `### ExpenseLedger` description with: `Table (Date, Item, Category, Amount, Payment method, Notes, total footer) or, on small screens, cards grouped by day. Booking rows show 🔗 and "Open booking"; rows needing attention show \`AttentionIcon\`; USD-pending rows show the receipt amount in italics and "USD not entered"; tips follow their expense as "↳ Tip"; withdrawals show "+SGD 200.00 cash · ATM fee …". The footer adds "not yet in USD" and "Fees awaiting refund" lines.`
5. Replace the `### ExpenseSummary` description with: `Totals by category, points per program, and the "not yet in USD" and "Fees awaiting refund" lines; collapsed to the total and points chips on small screens.`
6. Replace the `### SettingsPaymentMethods` description with: `Settings page to add, rename, archive/unarchive and delete (when unused) payment methods, and to tick which fees each card refunds (FX, ATM, bank; not for Cash).`
7. In `### ResponsiveSelect`, add `  - \`EntryAmountFields\`, \`CashOnHandDrawer\` (Currency)` and `  - \`ExpensesTab\` (Trip currency)` to its **Used in** list.
8. In `### AttentionIcon`, add `  - \`ExpenseLedger\` (transactions that need attention)` to its **Used in** list.

- [ ] **Step 4: Full verification**

Run:
```bash
npx vitest --run 2>&1 | tail -5
npx tsc -p tsconfig.build.json --noEmit 2>&1 | grep -c "error TS"
npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"
npm --prefix client run build 2>&1 | tail -3
```
Expected:
- tests pass, except failures that were already in the Task 0 baseline;
- server tsc errors: 0;
- the client tsc error count is no higher than the baseline;
- the client build succeeds.

Then check that nothing still refers to removed code:

Run: `grep -rn "cashOnHand(\|Item / merchant\|Track cash purchases" client/src --include=*.ts --include=*.tsx`
Expected: no output.

- [ ] **Step 5: Run the migration on a copy of the local database**

Don't use `run-migrations.cjs` here. It records what ran in the shared `server/migrations/migrations.json`. Instead, call the migration module directly on a copy:

```bash
cp data/travel-list.sqlite /tmp/receipt-first.sqlite
node -e "
const sqlite=require('sqlite'),sqlite3=require('sqlite3');
(async()=>{
  const db=await sqlite.open({filename:'/tmp/receipt-first.sqlite',driver:sqlite3.Database});
  const m=require('./server/migrations/migrations/20261210_01_receipt_first_entry.cjs');
  await m.up({db}); await m.up({db});
  const cols=(await db.all('PRAGMA table_info(transactions)')).map(c=>c.name);
  console.log(cols.includes('needs_attention')&&cols.includes('bank_fee_refund')?'up ok':'MISSING');
  await m.down({db});
  const after=(await db.all('PRAGMA table_info(transactions)')).map(c=>c.name);
  console.log(after.includes('needs_attention')?'DOWN FAILED':'down ok');
  await db.close();
})().catch(e=>{console.error(e);process.exit(1)});
"
rm /tmp/receipt-first.sqlite
```
Expected: `up ok` then `down ok`. If `data/travel-list.sqlite` doesn't exist, skip this step; the Task 2 migration test already covers up, re-run and down.

- [ ] **Step 6: Commit**

```bash
git add docs/ServerAPIUsage.md client/src/APIUsage.md client/src/components/ComponentUsage.md
git commit -m "docs: receipt-first expense entry API and component usage" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```
