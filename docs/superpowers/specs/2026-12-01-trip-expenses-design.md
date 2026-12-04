# Trip Expenses — Design

Date: 2026-12-01
Builds on: `2026-11-27-price-entry-and-payment-methods-design.md`, `2026-11-27-transaction-modal-design.md`

## Goal

One view of everything spent on a trip:

- Booking payments and refunds (flights, lodging, car rentals, activities) that already exist.
- Manual in-trip transactions: food, transit, parking, gifts, entertainment, ATM withdrawals and other purchases.
- Totals by category in USD. Points are totaled **per loyalty program**, never across programs.
- Optional foreign currency details on any transaction: foreign amount, currency, exchange rate, foreign transaction fee, other fees (e.g. ATM fee). Enter any two of foreign amount, rate and USD amount; the third is calculated.

Most transactions are USD, so foreign currency entry stays hidden unless the user asks for it.

Spending tracking only — no reimbursement (submitted/verified) tracking.

## Prerequisite: merge car rentals and activities

Car rentals (`build-rental-car-trip`, spec `2026-11-30-car-rentals-design.md`) and activities — tickets, reservations, tours (`add-tickets-reservations-activities`, spec `2026-12-01-activities-tickets-reservations-design.md`) are being built in other sessions. Both must be merged into this branch **before the implementation plan is written**, because this design depends on them:

- Element types `car_rental` and `activity` (kind `ticket` | `reservation` | `tour`), and `bookingKind` returning `'flight' | 'hotel' | 'car_rental' | 'activity'` (one booking covers flights only, one stay, one car or one activity).
- `stayService` becoming `singleBookingElementService` (car branch) — the transaction touchpoints listed in §2 follow whatever names exist after the merge.
- Migration ordering: this feature's migration is named `20261201_02_trip_transactions.cjs` so it runs after `20261130_01_car_rentals.cjs` and `20261201_01_activity_details.cjs`.

After merging, re-check §2.1 (booking category by kind) and §3.7 (activity form category picker) against the merged code and adjust names only; the behaviour in this spec stays.

## Decisions

| Topic | Decision |
|---|---|
| Categories | Family-managed list seeded with defaults; add, rename, archive, reorder in Settings. Built-in (locked) categories: **Flight**, **Lodging**, **Transit**, **Cash withdrawal**. Flight bookings → Flight, lodging → Lodging, car rentals → Transit, automatically. Activity bookings (tickets, reservations, tours) and manual expenses have a selectable category. |
| ATM withdrawals | Each withdrawal chooses: **Track cash purchases** (only fees count; cash purchases recorded separately with payment method "Cash") or **Count as spending** (withdrawal + fees count). |
| Points | Family-managed loyalty programs. Booking loyalty program text is migrated to program ids. |
| Pickers | Payment method and loyalty program pickers are type-to-create: typing an unknown name shows "will be created on save"; the server creates it when the parent form is saved. Replaces today's two-step "+ New payment method…" flow. |
| Fees | Foreign transaction fee and other fees are entered as USD amounts (as on the card statement). |
| Foreign fields | Available on booking payments and manual transactions alike (one shared form). |
| Data model | One `transactions` table replacing `booking_transactions`. |
| Placement | Trip page gets tabs: **Itinerary · Expenses · Packing**. |
| Home currency | USD, fixed for now. |

## 1. Data model

Migration `server/migrations/migrations/20261201_02_trip_transactions.cjs` (`.cjs`, the repo is ESM) plus the fresh schema in `server/db.ts`.

### 1.1 `transactions` (replaces `booking_transactions`)

```sql
CREATE TABLE transactions (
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
CREATE INDEX idx_transactions_trip ON transactions(trip_id);
CREATE INDEX idx_transactions_booking ON transactions(booking_id);
```

Rules (enforced in the repository):

- `booking_id` set ⇔ `kind IN ('payment','refund')`. Booking rows have `item` and `category_id` null; their label and category come from the booking (§2.1).
- Manual rows (`expense`, `withdrawal`): `booking_id` null, `item` required (1–120 chars, trimmed), `category_id` required.
- `expense`: any active category of the family except `cash_withdrawal` (built-ins Flight, Lodging and Transit are allowed, e.g. an Uber is Transit, a bag fee paid at the airport is Flight).
- `withdrawal`: `withdrawal_mode` required, `amount_points = 0`, `category_id` = the family's `cash_withdrawal` category. Other kinds: `withdrawal_mode` null.
- Refunds keep today's convention: stored negative, shown positive. Fees are always ≥ 0 and always add to cost, regardless of kind.
- Foreign triple: `foreign_currency`, `foreign_amount`, `exchange_rate` are all null or all set. Currency is a 3-letter uppercase ISO code; amount > 0; rate > 0, stored to 6 decimals, meaning **USD per 1 unit of foreign currency**. `|abs(amount_cash) − foreign_amount × exchange_rate| ≤ 0.01 + foreign_amount × 0.000001 + 0.005 × exchange_rate` (foreign amounts are recorded to cents; else 400).
- `amount_points ≠ 0` on a manual row requires `loyalty_program_id`. A booking row without one uses the booking's program, and stays null when the booking has none (shown as "Unknown program").

Migration steps:

1. Create `loyalty_programs`, `expense_categories` (below), add `payment_methods.is_cash INTEGER NOT NULL DEFAULT 0` and `bookings.category_id TEXT REFERENCES expense_categories(id)` (used by activity bookings only, §2.1). Seed categories (§1.2) for every existing family, and set `bookings.category_id` on existing activity bookings from their element's kind (§2.1 defaults).
2. For each distinct trimmed, non-empty `bookings.loyalty_program` per family (via `bookings.trip_id → trips.family_id`), create a loyalty program, matching case-insensitively (first-seen spelling wins). Add `bookings.loyalty_program_id TEXT REFERENCES loyalty_programs(id)`, populate it, then drop `bookings.loyalty_program` (`ALTER TABLE … DROP COLUMN`, or a table rebuild with foreign keys off if the SQLite version lacks it).
3. Create `transactions`; copy every `booking_transactions` row with `trip_id` from its booking, same `kind`, `loyalty_program_id` from the booking when `amount_points ≠ 0`. Drop `booking_transactions`.
4. Down migration reverses: rebuild `booking_transactions` from booking rows only (manual rows are lost), restore `bookings.loyalty_program` text from program names, drop `bookings.category_id`, `payment_methods.is_cash` and the new tables. SQLite cannot drop a referenced column without rebuilding `bookings`, so down clears `bookings.loyalty_program_id` and `bookings.category_id` and keeps the `loyalty_programs` and `expense_categories` tables.

`trip_elements.loyalty_program` and `flight_legs.loyalty_program` are legacy and untouched.

Legacy rows with points but no program (booking had none) are allowed to remain; they are grouped as "Unknown program" in summaries and must get a program when next edited.

### 1.2 `expense_categories`

```sql
CREATE TABLE expense_categories (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  system_key TEXT CHECK (system_key IN ('flight','lodging','transit','cash_withdrawal')),
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_expense_categories_family ON expense_categories(family_id);
CREATE UNIQUE INDEX idx_expense_categories_system ON expense_categories(family_id, system_key) WHERE system_key IS NOT NULL;
```

- Defaults, in order (built-ins marked with their `system_key`): Flight (`flight`), Lodging (`lodging`), Transit (`transit`), Food, Parking, Gas, Activities / Entertainment, Tickets, Gifts / Shopping, Fees, Cash withdrawal (`cash_withdrawal`), Other.
- Seeding is idempotent, in one DB transaction, and runs in the migration for existing families and lazily for any family whose categories are read or used before it has any: if the family has no rows, insert all defaults; in any case, insert any missing built-in.
- Built-in categories cannot be renamed, archived or deleted (400 "Built-in categories can't be changed"). They can be reordered.
- Other categories: name trimmed, 1–40 chars, unique per family among non-archived, case-insensitive (409; this also blocks reusing a built-in's name). Rename, archive/unarchive, reorder; delete only when unused by transactions and bookings (409 "Category is used by N transactions. Archive it instead.").

### 1.3 `loyalty_programs`

```sql
CREATE TABLE loyalty_programs (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_loyalty_programs_family ON loyalty_programs(family_id);
```

Same name and archive/delete rules as payment methods (1–60 chars; delete guard counts bookings and transactions).

### 1.4 Cash payment method

- `payment_methods.is_cash = 1` marks the family's "Cash" method. Ensured lazily (created if missing) when a family's payment methods are listed. It cannot be archived, renamed or deleted (400).
- If the family already has an active method named "Cash" (case-insensitive), that one is flagged instead of creating another.

### 1.5 Cost

- `cost = amount_cash + fx_fee_cash + other_fees_cash` (refund `amount_cash` is negative).
- A `withdrawal` with mode `track` costs `fx_fee_cash + other_fees_cash` only.
- Points are never converted to cash.

## 2. Server

New `server/repositories/transactionRepository.ts` replaces `bookingTransactionRepository.ts` (callers updated: `bookingService`, `singleBookingElementService` (formerly `stayService`), `bookingLifecycleService`, `firstTransaction`, routes). New `expenseCategoryRepository.ts` and `loyaltyProgramRepository.ts`.

### 2.1 Trip transactions API

All under `tripAccessMiddleware`.

| Method & path | Behaviour |
|---|---|
| `GET /api/trips/:tripId/transactions` | All transactions on the trip, sorted by `transaction_date`, then `created_at`. |
| `POST /api/trips/:tripId/transactions` | Create a manual `expense` or `withdrawal` (201). `kind` must be one of those two. |
| `PATCH /api/trips/:tripId/transactions/:id` | Update any transaction on the trip. `kind` cannot change. On booking rows, `item` and `categoryId` are rejected (400 "Booking transactions take their name and category from the booking"). |
| `DELETE /api/trips/:tripId/transactions/:id` | 204. 404 if not on the trip. |

Existing `/api/trips/:tripId/bookings/:bookingId/transactions` routes stay and accept the same new money fields (foreign, fees, loyalty program).

Response shape (`TripTransaction`):

```ts
{
  id, tripId, bookingId: string | null,
  kind: 'payment' | 'refund' | 'expense' | 'withdrawal',
  label: string,                 // item, or booking label
  categoryId: string | null,     // resolved category (booking rows included); null only for an uncategorized activity booking
  categoryName: string,          // family category name, or 'Uncategorized'
  categorySource: 'booking' | 'custom',   // 'booking' = fixed by booking kind or set on the activity booking
  elementId: string | null,      // first live linked element, for "Open booking"
  amountCash: number, amountPoints: number,          // refunds positive, as today
  loyaltyProgramId: string | null, loyaltyProgramName: string | null,
  transactionDate: string, notes: string | null,
  paymentMethodId: string | null, paymentMethodNickname: string | null, paymentMethodIsCash: boolean,
  foreignCurrency: string | null, foreignAmount: number | null, exchangeRate: number | null,
  fxFeeCash: number, otherFeesCash: number, otherFeesLabel: string | null,
  withdrawalMode: 'track' | 'spend' | null,
  cost: number,                  // §1.5, sign applied
  createdAt: string, updatedAt: string
}
```

Booking category, by `bookingKind`:

| Booking kind | Category |
|---|---|
| `flight` | built-in **Flight** |
| `hotel` | built-in **Lodging** |
| `car_rental` | built-in **Transit** |
| `activity` | `bookings.category_id`, chosen in the activity form (§3.7) |

- Activity bookings get a default category on create when none is given: kind `ticket` → Tickets, `tour` → Activities / Entertainment, `reservation` → Food. A default is matched by name among the family's active categories; if it was renamed or archived, `category_id` stays null.
- Activity create/update accept `categoryId` (so does `POST /bookings` for an activity booking; a rebook keeps the replaced booking's category): an active family category other than `cash_withdrawal`, else 400 "Unknown category". `categoryId` on any other booking kind → 400 "Category is set automatically for this booking".
- A null activity category shows as **Uncategorized** and groups under that label in the summary.

Booking label: the linked element names joined with " + "; if none, `Booking <confirmation number>`; if no confirmation number, `Booking`.

Soft-deleted elements still count for the category and, when no live element remains, the label (the money was spent); `elementId` ignores them, so it is null when every linked element is deleted.

The booking transaction endpoints return the same shape.

### 2.2 Create-on-save names

Every transaction write (both route families) and every booking write that takes a loyalty program accepts, per reference, either an id or a name:

- `paymentMethodId` **or** `paymentMethodName`
- `loyaltyProgramId` **or** `loyaltyProgramName`

Both given → 400. A name is trimmed and matched case-insensitively against the family's active entries; on no match a new entry is created. Creation happens inside the same DB transaction as the write; any failure rolls everything back. Ids must belong to the trip's family (400 "Unknown payment method" / "Unknown loyalty program"); archived ids are allowed only when unchanged from the stored value (as today).

Booking create/update (`POST/PATCH /bookings` and the `booking` body of single-booking element create/update — hotel, car rental, activity — plus `firstTransaction`) replace `loyaltyProgram` text with `loyaltyProgramId` / `loyaltyProgramName`. Bookings return `loyaltyProgramId` and `loyaltyProgramName`. `firstTransaction` gets `loyaltyProgramId` from the booking when points are due.

### 2.3 Settings APIs

Family from `req.user.familyId`.

| Path | Methods |
|---|---|
| `/api/expense-categories` | `GET ?includeArchived=1` (sorted by position, each with `transactionCount`, `systemKey`), `POST {name}` (appended at the end), `PATCH /:id {name?, archived?, position?}`, `DELETE /:id` |
| `/api/loyalty-programs` | `GET ?includeArchived=1` (sorted by name, with `usageCount`), `POST {name}`, `PATCH /:id {name?, archived?}`, `DELETE /:id` |

`GET /api/payment-methods` additionally returns `isCash`.

## 3. Client

### 3.1 Types and API

- `TripTransaction` (§2.1) in `client/src/types/trip.ts`; `BookingTransaction` becomes an alias of it. Payloads gain the new fields and the id-or-name pairs.
- `tripApi`: `listTripTransactions`, `createTripTransaction`, `updateTripTransaction`, `deleteTripTransaction`.
- New `client/src/api/expenseCategoryApi.ts`, `client/src/api/loyaltyProgramApi.ts`.
- `Booking.loyaltyProgram` → `loyaltyProgramId`, `loyaltyProgramName`.
- Update `client/src/APIUsage.md`, `client/src/components/ComponentUsage.md`, `docs/ServerAPIUsage.md`.

### 3.2 Pure utils

`client/src/utils/transactionMath.ts`:

```ts
type TriadField = 'foreign' | 'rate' | 'usd';
interface Triad { foreign: string; rate: string; usd: string; sources: TriadField[] } // last two edited
editTriad(t: Triad, field: TriadField, value: string): Triad  // sets value, updates sources, recomputes the third
transactionCost(t): number                                    // §1.5
```

- `editTriad` records the edited field as most recent (keeping the two most recent). When both sources are valid positive numbers, the remaining field is computed: `usd = round2(foreign × rate)`, `rate = round6(usd / foreign)`, `foreign = round2(usd / rate)`. Otherwise the remaining field is left as is.
- When the foreign panel opens with a USD amount already typed, `sources` starts as `['usd']`, so typing a foreign amount computes the rate, and typing a rate computes the foreign amount.
- The computed field is shaded and still editable; editing it makes it a source.

`client/src/utils/expenseSummary.ts`:

- `byCategory(rows)`: family categories in position order (built-ins Flight, Lodging, Transit are seeded first), then Uncategorized; sums `cost`; zero-total categories omitted; grand total.
- `pointsByProgram(rows)`: sums `amountPoints` (refunds negative) per `loyaltyProgramId` (null → "Unknown program"); zero totals omitted.
- `cashOnHand(rows)`: per currency (`foreignCurrency ?? 'USD'`), withdrawn = sum of tracked withdrawals' amount (foreign amount, or USD), spent = sum of `expense` and `payment` rows paid with the cash method (foreign amount, or USD), minus `refund` rows paid with it. Unaccounted = withdrawn − spent. Only currencies with a tracked withdrawal appear.

### 3.3 Trip page tabs

- `TripDetailPage`: `TripHeader` and `TripTravelersStrip` stay above Mantine `Tabs` **Itinerary · Expenses · Packing**, synced to `?tab=expenses|packing` (history replaced; the default Itinerary tab keeps the URL clean, and an unknown value falls back to it). Flights, Lodging and the empty-state buttons go in Itinerary; `TripPackingSection` goes in Packing.
- The Expenses tab label shows the USD total (e.g. "Expenses $905.39") once loaded.
- Element dialogs still open over any tab.

### 3.4 `ExpensesTab`

- Loads `listTripTransactions` and the family's categories/payment methods; reloads when bookings change (`bookingsVersion`) and after any save.
- Toolbar: Category filter (multi-select), Payment method filter, Sort (Date ↑ / Date ↓ / Amount ↓), **+ Add expense**.
- Filters apply to both ledger and summary.
- Desktop (≥ `md`): `ExpenseLedger` (columns Date, Item, Category, Amount, Payment method, Notes; footer total) beside `ExpenseSummary`.
- Mobile: summary card collapsed by default showing the total and points chips; ledger as cards grouped by day ("Mon, Sep 29").
- Row details:
  - Booking rows show a 🔗 marker and an **Open booking** action (switches to Itinerary and opens the element dialog).
  - Foreign rows show a dimmed line: `€12.50 @ 1.0824 = $13.53 + $0.41 FX fee + $5.00 ATM fee` (parts omitted when zero; other fee uses its label or "other fees").
  - Points show as a chip `25,000 World of Hyatt` next to any cash.
  - Tracked withdrawals show cost (fees) with the withdrawn amount struck through below and "tracking cash".
  - Refunds show as negative amounts.
- Clicking a row opens `TransactionFormModal` for that transaction.
- Empty state: "No expenses yet" + **Add expense**.

`ExpenseSummary`: three blocks — category totals, **Points** by program, **Cash on hand** per currency (only when there is a tracked withdrawal).

### 3.5 `CreatableAutocomplete`

Shared Mantine `Autocomplete`-based picker:

- Props: `{ label, options: {id, name, archived?}[], value: PickerValue, onChange, placeholder?, newLabel: (name) => string }` with `PickerValue = { id: string } | { name: string } | null`.
- Typing filters options. Selecting an option sets `{id}`. Leaving the field with text that matches no active option (case-insensitive) sets `{name}` and shows a hint below: `✚ New payment method "Visa 2003" will be created on save`. Matching text resolves to that option's id. Clearing sets null.
- A currently selected archived option is shown with "(archived)".
- `PaymentMethodSelect` and new `LoyaltyProgramSelect` wrap it (each loads its list once per mount). The old "+ New payment method…" two-step flow is removed.
- Callers send `{id}` as `…Id` and `{name}` as `…Name`.

### 3.6 `TransactionFormModal`

Props gain `mode: 'booking' | 'trip'`, `tripId`, optional `bookingId`, and `transaction: TripTransaction | null`.

- **Trip mode (manual):** segmented **Expense | Cash withdrawal** (add only; fixed on edit). Fields: Date (default today, local), Category (Expense only; active categories except Cash withdrawal, including Flight, Lodging and Transit), Item / merchant, Amount (USD), Points, Loyalty program (shown when points ≠ 0), Payment method, Notes. Title **Add expense** / **Edit expense** (withdrawal: **Add cash withdrawal** / **Edit cash withdrawal**). Edit mode has a **Delete** button with inline confirm.
- **Cash withdrawal:** Item defaults to "ATM withdrawal"; Points hidden; radio **Track cash purchases** (default) / **Count as spending**, with help text for "Count as spending": "Don't also record purchases made with this cash."
- **Booking mode:** as today (Payment/Refund, amounts, date, payment method, notes) plus Loyalty program (defaults to the booking's) and the foreign panel. Item and category are shown read-only in the subtitle ("Coast Hotel · Lodging"); an activity's category is changed in the activity form, not here.
- **Foreign currency & fees** (`ForeignCurrencyFields`): collapsed toggle under Notes. Opens automatically when editing a transaction with foreign data or fees. Fields: Currency (searchable select of common ISO codes; default = most recent foreign currency on this trip), Foreign amount, Rate (USD per unit; hint `1 USD = 0.9239 EUR`), plus FX fee (USD), Other fees (USD), Other fee label. Uses `editTriad`; the computed field is shaded with a `= €12.50 × 1.0824` hint under the USD amount.
  - Cash rate default: when the payment method is Cash and the currency matches a tracked withdrawal on this trip, the most recent such withdrawal's rate is shown as the Rate placeholder and description ("Rate 1.081 from your cash withdrawal"). It is filled in only once a foreign amount is typed (with Rate blank and USD not typed), once per currency and payment method; clearing the rate afterwards does not refill it. It never creates foreign data on its own.
  - Opening the panel fills the default currency; collapsing it clears a currency left alone (foreign amount and rate blank) so it cannot block saving a USD-only transaction.
  - Collapsing the panel with data entered keeps the data; a **Clear foreign details** link removes it.
- A **Total cost** line appears when any fee is non-zero: `Total cost $13.94 = $13.53 + $0.41 FX fee`.
- Validation (inline): Expense needs item, category and a non-zero cash or points amount; Withdrawal needs item and cash > 0; points need a loyalty program; foreign panel, if the foreign amount or rate is set, needs currency, amount and rate and consistency (§1.1) — a currency on its own is ignored; fees ≥ 0.
- API errors inline (`Alert color="red"`), modal stays open (unchanged behaviour). Dirty-state reporting unchanged.

### 3.7 Other changes

- `BookingTransactionList`: rows show the foreign line and points program; passes `mode="booking"`.
- Booking forms for every kind (flight `BookingForm`, stay, car rental and activity forms, and their draft utils): loyalty program text input → `LoyaltyProgramSelect`.
- Activity form: a **Category** `Select` (active categories except Cash withdrawal) in the price section, defaulting by kind (§2.1) on create; sent as `categoryId`. Flight, stay and car rental forms show no category picker.
- Settings: new **Expense categories** (`/settings/expense-categories`; list with counts, rename inline, archive/unarchive, delete when unused, move up/down to reorder, add at top; built-ins show a lock and only reorder) and **Loyalty programs** (`/settings/loyalty-programs`; same as Payment methods page) pages, added to the settings nav in `SplitRailLayout` next to Payment methods. Payment methods page shows the Cash method locked.

## 4. Error handling

All errors are inline; forms stay open; 400/404/409 messages shown verbatim. A failed save leaves nothing behind, including entries created from typed names.

## 5. Testing

- **Server:** migration up/down (rows copied with `trip_id`, kinds preserved, loyalty text → ids case-insensitively, legacy points without program); transaction repository (kind rules, locked booking fields, triple all-or-none and tolerance, withdrawal rules, cost, sign handling); create-on-save for payment methods and loyalty programs incl. rollback; family scoping on every route; category seeding idempotency (migration and lazy, missing built-ins added), built-in guards, booking category by kind (flight/hotel/car rental fixed, activity default by kind, `categoryId` rejected on fixed kinds, Uncategorized); cash method ensure/flagging; booking routes with `loyaltyProgramId`/`Name`.
- **Client units:** `editTriad` for every edit order (foreign→rate, foreign→usd, usd→foreign, rate→usd, re-editing a computed field), rounding; `transactionCost`; `byCategory`, `pointsByProgram` (programs never merged, refunds subtract), `cashOnHand` (track vs spend, mixed currencies, USD cash).
- **Components:** `CreatableAutocomplete` (select, new-name hint, case-insensitive resolve, clear); `ForeignCurrencyFields`; `TransactionFormModal` (expense, withdrawal, booking modes; validation; auto-open on edit; cash rate default filled once a foreign amount is typed, not refilled after clearing); `ExpensesTab` (filters drive ledger and summary, booking row actions, mobile cards); Settings pages; trip page tabs and `?tab=`.
- **Browser smoke (1440×900, 390×844):** add a USD expense with a new payment method typed inline; add a EUR lunch via amount + rate and check USD; edit it by entering USD to recompute the rate; add a tracked EUR withdrawal with ATM fee and a cash purchase, check Cash on hand; points on a stay show under the right program; no overflow.

## 6. Phases

Each phase is independently shippable and testable.

0. Merge `build-rental-car-trip` and `add-tickets-reservations-activities` into this branch (see Prerequisite) and reconcile names in this spec.
1. Schema, migration and `transactionRepository` (booking routes and UI unchanged in behaviour).
2. Loyalty programs (API, Settings, booking forms) and `CreatableAutocomplete` (payment methods and loyalty programs).
3. Expense categories (API, Settings, activity form category picker) and the trip transactions API.
4. Trip page tabs and the Expenses tab (ledger, summary with cash on hand, manual expense and cash withdrawal add/edit in USD).
5. Foreign currency and fees (form panel, ledger line, cash rate default).

## 7. Out of scope

- Home currencies other than USD; automatic exchange-rate lookup.
- Reimbursement tracking (submitted/verified).
- Per-traveler splits.
- Refunds on manual expenses (edit or delete the expense instead).
- CSV export and cross-trip reports.
