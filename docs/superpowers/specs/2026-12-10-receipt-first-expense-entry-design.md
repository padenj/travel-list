# Receipt-First Expense Entry — Design

Date: 2026-12-10
Builds on: `2026-12-01-trip-expenses-design.md`, `2026-12-03-use-points-toggle-design.md`, `2026-12-05` trip notes / needs attention (migration `20261205_01_trip_notes_attention.cjs`)

## Goal

Expenses are mostly entered on a phone while travelling, from a receipt in the local currency. The USD amount, exchange rate and fees are only known later, from the card statement. This feature:

1. Lets a manual expense or cash withdrawal be saved with only receipt data: vendor, date, category, amount in the receipt's currency, optional tip, payment method.
2. Marks such rows **Needs attention** automatically until the USD amount is entered; a manual flag is also available.
3. Opens new entries in the currency used last on the trip (falling back to a trip default currency).
4. Tracks tips three ways: included in the charge, charged separately (linked row), or paid in cash (linked row).
5. Tracks withdrawal fees (ATM fee, bank fee) and FX fees with a refund status, defaulted per payment method.
6. Tracks **cash on hand** per currency per trip.

Booking payments and refunds keep today's behaviour (USD required, USD-first form).

## Decisions

| Topic | Decision |
|---|---|
| Category | Stays required. Pre-filled from the vendor's last expense. |
| Vendor | Type-ahead over the family's previous manual expense/withdrawal names, all trips. Picking one fills category and payment method when they are empty. |
| Needs attention | Shown when the manual flag is set **or** the USD amount is pending. The pending part clears itself once USD is known; the manual flag is cleared only by the user. |
| Tips | Optional tip on an expense: **Included** (informational field), **Separate charge** (linked row, same payment method), **Cash** (linked row, Cash payment method). At most one linked tip per expense. |
| Fee refunds | Each FX, ATM and bank fee has status `none` / `expected` / `refunded`, set per fee by hand. Defaults come from the payment method. Fees with `expected` or `refunded` are **excluded** from totals; a separate line shows fees awaiting refund. |
| ATM fee | Entered in the withdrawal's currency (as shown on the ATM); included in the single card charge. Bank fee is entered in USD. |
| Cash on hand | One balance per currency per trip: starting amount + tracked withdrawals − cash-paid rows + corrections. "Count cash" records a shortfall as an "Unrecorded cash spending" expense and a surplus as a balance correction. |
| Withdrawal mode | New withdrawals are always `track`. Existing `spend` rows keep their mode and are excluded from cash on hand. |
| Default currency | Currency of the most recently **created** manual row on the trip, else `trips.default_currency`, else USD. Booking payments open in USD. |
| Form | One form (approach A): currency-first for manual rows, statement details folded away. |

## 1. Data model

Migration `server/migrations/migrations/20261210_01_receipt_first_entry.cjs` (`.cjs`, the repo is ESM), idempotent; the same columns are added to the fresh schema in `server/db.ts`. No table rebuild.

### 1.1 `transactions` — new columns

```sql
ALTER TABLE transactions ADD COLUMN needs_attention INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN parent_transaction_id TEXT REFERENCES transactions(id) ON DELETE CASCADE;
ALTER TABLE transactions ADD COLUMN included_tip DECIMAL;            -- in the row's currency (foreign or USD)
ALTER TABLE transactions ADD COLUMN atm_fee_foreign DECIMAL;         -- withdrawals only, in the row's currency
ALTER TABLE transactions ADD COLUMN bank_fee_cash DECIMAL NOT NULL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN fx_fee_refund TEXT NOT NULL DEFAULT 'none' CHECK (fx_fee_refund IN ('none','expected','refunded'));
ALTER TABLE transactions ADD COLUMN atm_fee_refund TEXT NOT NULL DEFAULT 'none' CHECK (atm_fee_refund IN ('none','expected','refunded'));
ALTER TABLE transactions ADD COLUMN bank_fee_refund TEXT NOT NULL DEFAULT 'none' CHECK (bank_fee_refund IN ('none','expected','refunded'));
```

No index on `parent_transaction_id`: `SCHEMAS.indexes` in `server/db.ts` runs before migrations on existing databases (it would fail on the missing column), and tips are matched per trip in memory.

Existing rows get defaults; nothing is back-filled. Existing `other_fees_cash` / `other_fees_label` stay (no refund status).

Down migration drops the new columns (`ALTER TABLE … DROP COLUMN`), deleting tip rows (`parent_transaction_id IS NOT NULL`) first so their amounts are not left as unlinked expenses.

### 1.2 USD pending

A manual row (`expense` or `withdrawal`) is **USD pending** when `foreign_currency` and `foreign_amount` are set and `exchange_rate` is null and no cash rate applies (§1.3). While pending, `amount_cash` is stored as `0`.

The foreign triple rule from the trip-expenses spec becomes, for manual rows:

- `foreign_currency` and `foreign_amount` are both null or both set.
- `exchange_rate` may be null only when `amount_cash = 0` (USD pending). When set, the existing consistency check applies (withdrawals: §1.5).
- An amount is required: `amount_cash > 0` or `foreign_amount > 0` (or points, for expenses).

Booking rows (`payment`, `refund`) keep the old all-or-nothing triple and require a non-zero cash or points amount.

### 1.3 Cash rate (computed, not stored)

A row paid with the Cash payment method in a foreign currency, with no stored `exchange_rate`, takes a rate when the trip's transactions are read:

1. Rate of the latest non-pending `track` withdrawal in that currency dated on or before the row's date (ties: latest `created_at`).
2. Else the earliest such withdrawal after the row's date.
3. Else the rate of that currency's starting cash entry (§1.6), if it has one.
4. Else the row stays USD pending.

The row's USD value is then `round2(foreign_amount × rate)`, and `rateSource = 'cash'`. A rate the user types is stored and wins (`rateSource = 'entered'`). For manual rows this replaces the client-side "suggested cash rate" auto-fill (the manual form shows the computed rate as a hint); booking payments keep today's auto-fill. When editing a row whose `rateSource` is `'cash'`, the form leaves USD and rate empty so saving keeps the rate derived.

### 1.4 Tips

- A tip row is an `expense` with `parent_transaction_id` set. Its parent must be a manual `expense` with no parent of its own and no other tip (400 "This expense already has a tip" / "A tip can't have its own tip").
- On save, a tip row's `item` is the parent's `item` and its `category_id` the parent's; updating the parent's item or category updates the tip in the same DB transaction. Tip rows reject `item` and `categoryId` in their own payloads (400 "A tip takes its name and category from its expense").
- A tip row has its own date, currency/amount, payment method, USD/rate and fees, and can be USD pending.
- Deleting the parent deletes the tip (FK cascade; foreign keys are on). Deleting the tip leaves the parent.
- `included_tip`: informational, ≥ 0, in the row's currency; allowed on expenses only; does not change any amount.

### 1.5 Withdrawals and fees

- `foreign_amount` is the amount withdrawn (what goes into the wallet). `atm_fee_foreign` (≥ 0, withdrawals only, else 400 "Only a cash withdrawal has an ATM fee") is in the same currency.
- One card charge covers both. With USD charged `C` (from the statement), the client computes `rate = C / (foreign_amount + atm_fee_foreign)`, stores `amount_cash = round2(foreign_amount × rate)`, and the ATM fee's USD value is computed at read time as `round2(atm_fee_foreign × rate)`. Server consistency check for withdrawals: `|amount_cash − foreign_amount × rate| ≤` the existing tolerance.
- A USD withdrawal (no foreign currency) treats `atm_fee_foreign` as USD.
- `bank_fee_cash` (USD, ≥ 0) is allowed on any manual row. `fx_fee_cash` stays as today.
- New withdrawals are created with `withdrawal_mode = 'track'`. PATCH may not change a `spend` row to `track` or back (400 "Withdrawal mode can't change"); `spend` rows are only kept for existing data.

### 1.6 Cost

For each fee, it **counts** when its refund status is `none`:

```
feeUsd = (fx_fee_refund = 'none' ? fx_fee_cash : 0)
       + (bank_fee_refund = 'none' ? bank_fee_cash : 0)
       + (atm_fee_refund = 'none' ? atmFeeUsd : 0)        -- 0 while pending
       + other_fees_cash
base   = usd value (stored amount_cash, or cash-rate value), 0 while pending
cost   = track withdrawal: feeUsd ; otherwise: sign × base + feeUsd
```

`feesAwaitingRefund` per row: the USD fees with status `expected`, plus the ATM fee (in USD when known, else as a foreign amount). Refunded fees appear in neither.

### 1.7 `payment_methods` — refund defaults

```sql
ALTER TABLE payment_methods ADD COLUMN refunds_fx_fees INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payment_methods ADD COLUMN refunds_atm_fees INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payment_methods ADD COLUMN refunds_bank_fees INTEGER NOT NULL DEFAULT 0;
```

When a fee's refund status is omitted on create (or a fee goes from 0 to > 0 on update with the status omitted), it defaults to `expected` if the row's payment method has the matching flag, else `none`. The Cash method has all three off and cannot change them.

### 1.8 `trips.default_currency`

`ALTER TABLE trips ADD COLUMN default_currency TEXT` — 3-letter uppercase ISO code or null.

### 1.9 `trip_cash_entries`

```sql
CREATE TABLE trip_cash_entries (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  currency TEXT NOT NULL,                       -- 'USD' or ISO code
  kind TEXT NOT NULL CHECK (kind IN ('start','correction')),
  amount DECIMAL NOT NULL,                      -- start: ≥ 0; correction: > 0
  exchange_rate DECIMAL,                        -- start only, optional, USD per unit
  entry_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_trip_cash_entries_trip ON trip_cash_entries(trip_id);
CREATE UNIQUE INDEX idx_trip_cash_entries_start ON trip_cash_entries(trip_id, currency) WHERE kind = 'start';
```

Balance of currency `X` on a trip:

```
start amount (0 if none)
+ Σ foreign_amount of track withdrawals in X        (USD: amount_cash of track withdrawals with no foreign currency)
− Σ foreign_amount of Cash-method expenses in X      (tips included; USD: amount_cash with no foreign currency)
+ Σ foreign_amount of Cash-method refunds in X       (refund rows returned in cash)
+ Σ correction amounts in X
```

Currencies listed: USD, plus any currency with a start entry, a correction, a track withdrawal or a Cash-method row on the trip.

**Count cash** with counted amount `N` and computed balance `B`:
- `N < B`: creates a manual `expense`, item "Unrecorded cash spending", payment method Cash, currency `X` (foreign amount `B − N`; for USD, `amount_cash = B − N`), the chosen category (default: the family's active category named "Other", case-insensitive; if none, the request must include `categoryId`), date = count date. It prices via the cash rate (§1.3).
- `N > B`: creates a `correction` entry of `N − B`.
- `N = B`: no change.

## 2. Server and API

All trip routes under `tripAccessMiddleware`. `TransactionRepository` gains the rules above; cash on hand lives in a new `server/repositories/cashOnHandRepository.ts`; vendor lookup in `transactionRepository` (or a small `expenseVendorRepository.ts`).

### 2.1 Transactions

Existing routes (`/api/trips/:tripId/transactions`, booking transaction routes) accept these additional fields:

| Field | Notes |
|---|---|
| `needsAttention: boolean` | Manual flag (stored `needs_attention`). |
| `includedTip: number \| null` | Expenses only. |
| `atmFeeForeign: number \| null` | Withdrawals only. |
| `bankFeeCash: number` | Manual rows. |
| `fxFeeRefund`, `atmFeeRefund`, `bankFeeRefund` | `'none' \| 'expected' \| 'refunded'`; defaults per §1.7. |
| `parentTransactionId: string` | Create only — adds a tip to that expense (same trip). |
| `tip: { amount: number, paidWith: 'separate' \| 'cash' }` | Create of an expense only — creates parent and tip in one DB transaction. The tip gets the parent's currency (amount in that currency), date and category; payment method = parent's (`separate`) or the family's Cash method (`cash`). |

`exchangeRate` may be null and `amountCash` 0 on manual rows with a foreign amount (USD pending). Booking rows reject `parentTransactionId`, `tip`, `includedTip` and `atmFeeForeign` (400).

`TripTransaction` response adds:

```ts
{
  amountCash: number,                   // 0 while USD pending (check usdPending); cash-rate rows: derived USD
  usdPending: boolean,
  pendingForeign: { currency: string, amount: number } | null,   // amount incl. ATM fee for withdrawals
  rateSource: 'entered' | 'cash' | null,
  exchangeRate: number | null,          // stored or cash-derived
  needsAttention: boolean,              // needsAttentionManual || usdPending
  needsAttentionManual: boolean,
  parentTransactionId: string | null,
  tipTransactionId: string | null,
  includedTip: number | null,
  atmFeeForeign: number | null, atmFeeCash: number | null,
  bankFeeCash: number,
  fxFeeRefund, atmFeeRefund, bankFeeRefund: 'none' | 'expected' | 'refunded',
  feesAwaitingRefund: { usd: number, foreign: { currency: string, amount: number } | null },
  cost: number,                          // §1.6
  // existing fields unchanged
}
```

Tip rows' `label` is `Tip · <parent item>`.

### 2.2 Vendors

`GET /api/expense-vendors` → `[{ name, categoryId, paymentMethodId, count, lastUsedAt }]`: distinct trimmed `item` values (case-insensitive; most recent spelling wins) of the family's manual non-tip rows across all trips, excluding "Unrecorded cash spending". `categoryId` / `paymentMethodId` come from the most recent row (null if archived). Sorted by `lastUsedAt` desc. The client filters as the user types.

### 2.3 Cash on hand

| Method & path | Behaviour |
|---|---|
| `GET /api/trips/:tripId/cash` | `[{ currency, balance, start: {amount, exchangeRate, date} \| null, history: [{ date, label, amount, transactionId \| entryId }] }]` |
| `PUT /api/trips/:tripId/cash/:currency/start` | `{ amount ≥ 0, exchangeRate?: > 0 \| null, date }` — creates or replaces the start entry. |
| `POST /api/trips/:tripId/cash/:currency/count` | `{ counted ≥ 0, date, categoryId? }` → `{ balance, createdTransactionId?, createdEntryId? }` (§1.9). |
| `DELETE /api/trips/:tripId/cash/entries/:entryId` | Removes a start or correction entry. 204. |

Currency in the path is uppercased and must be `USD` or a 3-letter code (400).

### 2.4 Payment methods and trips

- Payment method create/PATCH accept `refundsFxFees`, `refundsAtmFees`, `refundsBankFees` (booleans); the list returns them.
- Trip update (`PUT /api/trips/:tripId`) accepts `defaultCurrency` (3-letter code, uppercased, or null); trip responses include it.

## 3. Client

### 3.1 Transaction form

`TransactionFormModal` keeps the modal shell, kind toggle, save/delete, and splits its manual-row fields into components (in `client/src/components/`):

| Component | Purpose |
|---|---|
| `VendorAutocomplete` | Vendor input with suggestions from `/api/expense-vendors`. Selecting a vendor fills category and payment method only if they are empty. |
| `EntryAmountFields` | Currency select (USD and ISO codes) beside "Amount (<currency>)". USD → the amount is `amountCash`; foreign → it is `foreignAmount`. For withdrawals the label is "Withdrawn (<currency>)". |
| `TipFields` | Expenses: tip amount + Included / Separate / Cash. On add, Separate/Cash send `tip`; Included sends `includedTip`. On edit: Included edits `includedTip`; an existing linked tip shows as a line ("↳ Tip SGD 3.00 · Dec 14") that opens it; otherwise an "Add tip" button opens the form for a new tip (`parentTransactionId`). |
| `StatementDetails` | Collapsible. Foreign rows: "Charged (USD)", "Rate" (computed ⇄ entered, any two of USD/foreign/rate as today), "FX fee (USD)" + refund select, "Bank fee (USD)" + refund select, other fees + label. USD rows: fees only. Collapsed by default on add; opens on edit when anything in it is set. Shows "⚠ USD amount not entered — will be marked Needs attention" when pending. For Cash-paid foreign rows with no entered rate, shows "Rate 0.7457 from your cash withdrawal (Dec 14)". |
| `WithdrawalFields` | ATM fee (<currency>) + refund select; cash-on-hand preview ("Cash on hand: SGD 42.50 → SGD 242.50"). For withdrawals, "Charged (USD)" is the total for withdrawn + ATM fee (§1.5). |

- Order on mobile: type toggle, vendor, date + category, currency + amount, payment method, tip, statement details, notes, needs-attention checkbox (edit only).
- Selecting a payment method on add, or changing it, sets each fee's refund select to its default (§1.7) unless the user has changed that select.
- Editing a tip row: title "Edit tip", vendor and category shown read-only as "Tip for <parent item> · <category>"; no tip fields and no type toggle.
- The withdrawal-mode radio is removed for new withdrawals; existing `spend` rows show "Counted as spending (older withdrawal)" text instead.
- Client validation no longer blocks a missing USD amount on manual rows; it still blocks: no vendor, no category (expenses), no amount, negative values, a rate without a currency.
- Booking mode keeps today's layout with `ForeignCurrencyFields`.

`utils/transactionDraft.ts` / `utils/moneyDraft.ts` gain the new fields; payload building follows §2.1. A new `utils/entryCurrency.ts` exports `entryCurrency(rows, trip)` (§Decisions) and replaces `defaultForeignCurrency` for manual rows; `cashWithdrawalRate` is removed with the auto-fill.

### 3.2 Expenses tab

- Toolbar adds: **⚠ Needs attention · N** chip (toggles a `needsAttention` filter in `ExpenseFilters`; hidden when N = 0), **Cash** chip ("Cash: SGD 212.40 · $40", opens `CashOnHandDrawer`), **Trip currency** select (saves `defaultCurrency` via `tripApi.updateTrip`).
- `ExpenseLedger`:
  - `AttentionIcon` after the label of rows with `needsAttention`.
  - USD-pending rows show `pendingForeign` (e.g. "SGD 18.40") in dimmed italic in place of the USD amount, and "USD not entered" in the meta line.
  - Tip rows render directly after their parent, indented with a left border, label "↳ Tip"; if the tip's date differs from the parent's it is shown in the meta line. Sorting and filtering apply to parents; a parent matches a filter when it or its tip matches, and a tip is always shown with its parent.
  - Withdrawal meta line: "+SGD 200 cash · ATM fee SGD 5 (refund expected)".
  - Footer: `Total (N)` (USD, pending rows contribute 0), then "+ N not yet in USD" with per-currency sums, then "Fees awaiting refund" with the USD sum and any foreign sums.
- `ExpenseSummary`: totals use `cost` as today; adds the "not yet in USD" and "fees awaiting refund" lines. Its client-computed "Cash on hand" block (withdrawn / spent / unaccounted) and `cashOnHand()` in `utils/expenseSummary.ts` are removed; the server-backed chip and drawer replace them.

### 3.3 `CashOnHandDrawer` (new)

Drawer (bottom sheet on mobile) with a chip per currency, the selected currency's history table and balance, and buttons **Set starting amount…** (amount, optional rate, date) and **Count cash…** (counted amount, date, category for a shortfall — default Other). After a count, the Expenses tab reloads.

### 3.4 Settings

`SettingsPaymentMethods`: per method, checkboxes "Refunds FX fees", "Refunds ATM fees", "Refunds bank fees" (hidden for Cash).

### 3.5 Docs

Update `docs/ServerAPIUsage.md` (new fields and endpoints), `client/src/APIUsage.md` (new API helpers: vendors, cash, trip default currency, payment method refund flags) and `client/src/components/ComponentUsage.md` (new components; `ForeignCurrencyFields` now booking-only).

## 4. Errors and testing

- Client: inline guidance for incomplete data rather than blocking; server 400s shown in the form's alert as today.
- Server (Jest, alongside `transactionRepository.test.ts` etc.):
  - USD pending: saving without rate/USD; `needsAttention` computed; clearing when USD entered; booking rows still require USD.
  - Withdrawal split: rate from (withdrawn + ATM fee); ATM fee USD; consistency check; mode fixed to `track`.
  - Cash rate lookup order (§1.3) including after-date and start-entry fallback.
  - Cost with each refund status; `feesAwaitingRefund`; refund defaults from payment method.
  - Tips: nested create, add later, one-tip limit, no tip-on-tip, inherit item/category on parent update, cascade delete.
  - Cash on hand: balance formula, start replace, count shortfall → expense, surplus → correction, USD balance.
  - Vendors: dedupe, ordering, excludes tips and "Unrecorded cash spending".
  - Migration up/down on a DB with existing transactions.
- Client (Vitest + Testing Library):
  - Form opens in the entry currency; vendor pick fills empty category/method; save without USD succeeds; tip modes build the right payload; refund defaults follow the payment method.
  - Ledger: attention icon, pending amount display, tip nesting, footer lines; needs-attention filter.
  - `CashOnHandDrawer`: balances, start, count.

## Out of scope

- Bulk marking of fee refunds or matching statement refund credits.
- Statement import / automatic reconciliation.
- Home currencies other than USD.
- Multiple tips per expense; tips on booking payments.
