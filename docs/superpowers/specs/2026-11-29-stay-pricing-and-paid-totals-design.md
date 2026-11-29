# Stay pricing entry, payment override and paid totals — design

Date: 2026-11-29
Branch: `simplify-trip-element-cancel-rebook` (builds on the cancel/rebook and planned elements work)

## 1. Problem

The stay price form asks for a **total** plus a **Pay at (Booking / Check-in)** toggle and an "other" amount, then subtracts. Entering an Expedia "pay now" booking of $900 with a $100 hotel fee at check-in (Total 900, check-in 100) stores **$800 at booking**, and the "Also record payment" transaction records $800. The user wants to enter what each party collects directly:

- **Due at booking** (what the booking site charges now) and **due at check-in** (what the hotel collects), with the **total = their sum**.
- A **quote** (what the site advertised: total, nightly, selected rate options such as breakfast or refundable) kept separately for comparing prices later.
- The "Also record payment" amount defaults to due at booking but can be changed.
- The trip page shows due at booking, due at check-in and the total on each lodging row, and how much has actually been **paid** (rows and section headers).

The "Includes taxes & fees" checkbox only adds "incl. taxes" to a details line; it affects no calculation and is removed from the UI.

## 2. Worked examples (Expedia, 6 nights)

| Case | Quote | Due at booking | Due at check-in | Total |
|---|---|---|---|---|
| Pay now | $747 total, $111/nt, "Breakfast buffet +$18/nt · Fully refundable before Dec 3 · Pay now" | $746.58 | $100 "Resort fee $10/nt" | $846.58 |
| Pay at property | $820 total | (blank) | $820.49 "PHP 52,275.00" | $820.49 |
| Points | 40,000 pts total | 40,000 pts + $79.96 | — | 40,000 pts + $79.96 |
| Planned (quote only) | $747 total | — | — | estimate: quote $747 |

## 3. Data and API

### 3.1 Storage

Reuse the existing booking columns. No data conversion is needed: stays saved with `pay_at = 'checkin'` already store the deposit in `due_at_booking_cash` and the rest in `due_later_cash`.

| Concept | Column / API field |
|---|---|
| Quote total | `advertised_price_cash` / `advertisedPriceCash`, `advertised_price_points` / `advertisedPricePoints` |
| Quote nightly | `advertised_rate_cash` / `advertisedRateCash`, `advertised_rate_points` / `advertisedRatePoints` |
| Rate options (new) | `rate_notes` / `rateNotes` (TEXT, nullable) |
| Due at booking | `due_at_booking_cash` / `dueAtBookingCash`, `due_at_booking_points` / `dueAtBookingPoints` |
| Due at check-in | `due_later_cash` / `dueLaterCash`, `due_later_notes` / `dueLaterNotes` |

- **Migration** `server/migrations/migrations/20261129_01_booking_rate_notes.cjs` (`.cjs`, repo is ESM): `up` adds `rate_notes TEXT`; `down` drops it. Also add the column to the schema in `server/db.ts`.
- `rateNotes` is a booking scalar like `cancellationPolicy`: string or null, trimmed, empty → null; accepted on booking create/update and the stay create/update booking payload; returned on every booking.
- `pay_at` and `advertised_includes_taxes` stay in the database and API for compatibility but the client no longer sends or shows them. `pay_at` keeps its default `'booking'`.

### 3.2 First payment amount override

`firstTransaction` gains optional amounts:

```ts
interface FirstTransactionPayload {
  transactionDate: string;           // YYYY-MM-DD
  paymentMethodId?: string | null;
  amountCash?: number | null;        // new
  amountPoints?: number | null;      // new
}
```

`parseFirstTransaction(body, dues)` (server/utils/firstTransaction.ts):

- If **either** `amountCash` or `amountPoints` is present (not `undefined`), the override is used: `null`/missing parts are 0. Cash must be a finite number ≥ 0, points a whole number ≥ 0, and at least one must be > 0 — errors: `Payment amount must be 0 or more`, `Payment points must be a whole number, 0 or more`, `Enter a payment amount`.
- Otherwise behaviour is unchanged: the amounts come from the booking's due at booking; nothing due → `Nothing is due at booking`.
- The override may be more or less than due at booking.
- Applies everywhere `firstTransaction` is accepted: stay create, flight booking create, `/book` (mark booked) and `/rebook`. Planned bookings still reject a first transaction.

## 4. Client

### 4.1 Price entry model (`client/src/utils/priceEntry.ts`)

Replace the total/pay-at model:

```ts
export interface PriceEntryValue {
  atBookingCash: string;
  atBookingPoints: string;
  atCheckInCash: string;
  checkInNotes: string;
}
```

- `emptyPriceEntry()`, `toDues(v)` → `{ dueAtBookingCash, dueAtBookingPoints, dueLaterCash, dueLaterNotes }` (blank → null; no subtraction), `fromDues(b)` (direct field copy).
- `validatePriceEntry(v)`: cash amounts finite ≥ 0 (`Amounts must be 0 or more`); points whole ≥ 0 (`Points must be a whole number, 0 or more`). No "enter the total first" or "can't exceed the total" rules.
- `duesLine(d, { withTotal })` keeps its format: `Total … · At booking … · At check-in … (note)`.
- `PayAt`, `OTHER_AMOUNT_LABEL` and the pay-at logic are removed from the client.

### 4.2 Stay form price section (`StayPriceSection` in `StayBookingFields.tsx`, `PriceEntry.tsx`)

Used by Add lodging, Edit stay, Rebook (stay) and Mark as booked (stay).

```
Price
  Quote
    Total (cash)        Total (points)
    Nightly (cash)      Nightly (points)      — optional; shown as total ÷ nights when blank
    Rate options        e.g. "Breakfast buffet +$18/nt · Fully refundable · Pay now"
    Coupons             (unchanged CouponsEditor)
  What you'll pay
    Due at booking (cash)    Due at booking (points)
    Due at check-in (cash)   Check-in note  e.g. "Resort fee $10/nt" or "PHP 52,275.00"
    preview: Total $846.58 · At booking $746.58 · At check-in $100.00 (Resort fee $10/nt)
```

- The "Includes taxes & fees" checkbox and the Pay at toggle are removed. `StayDraft` drops `includesTaxes`, gains `rateNotes`; `stayPayload` sends `rateNotes` and no `advertisedIncludesTaxes`/`payAt`.
- Nightly is never used to calculate the total (site nightly rates usually exclude taxes).
- **Planned stays** (`LodgingStayForm planned`, Add lodging with Planned selected) show only the Quote part. For a planned stay `stayPayload(draft, 'planned')` **omits** the due fields so stored values are left untouched. "What you'll pay" is filled in when the stay is marked booked.

### 4.3 Also record payment (`FirstPaymentFields`, `FirstPaymentDraft`)

```ts
export interface FirstPaymentDraft {
  enabled: boolean;
  transactionDate: string;
  paymentMethodId: string | null;
  amountCash: string;
  amountPoints: string;
  amountEdited: boolean;   // false → amounts follow due at booking
}
```

- Shown whenever a **booked** booking is being created (Add lodging as Booked, flight `BookingForm` as Booked, Rebook, Mark as booked) — not only when something is due at booking. Hidden for planned.
- Fields: **Amount (cash)**, **Amount (points)**, Payment date, Payment method. While `amountEdited` is false the amount fields display the current due at booking (re-following it as prices change); typing in either sets `amountEdited`.
- `enabled` defaults to true; a payload is only sent when enabled and the amount (edited or followed) has cash > 0 or points > 0. The payload always includes `amountCash`/`amountPoints` when `amountEdited`, otherwise omits them (server uses due at booking).
- Validation (client): same rules as the server (§3.2), message shown inline; blocks save.
- Replaces `firstTransactionPayload` / `firstTransactionForDues` with one helper `firstTransactionFor(first, dues)` returning the payload or undefined.

### 4.4 Trip page — Lodging rows (`lodgingRows.ts`, `LodgingSection.tsx`)

Price label (main line), from the booking's dues; per-night only for a cash-only total and known nights:

| Booking | Label |
|---|---|
| At booking and at check-in | `$846.58 total · $746.58 at booking · $100.00 at check-in ($141.10/nt)` |
| At booking only | `$746.58 total ($124.43/nt)` |
| At check-in only | `$820.49 total · at check-in ($136.75/nt)` |
| Points (± cash) | `40,000 pts + $79.96 total` |
| No dues, quote set | `Quote $747 ($111/nt)` — nightly from quote nightly, else quote total ÷ nights |
| No dues, no quote, payments recorded | `Paid $X` (existing fallback) |
| Nothing | `—` |

Planned rows keep the dimmed style. Second line: destination · cancel deadline · **`Paid $746.58`** (net `actualTotalCash`/`actualTotalPoints`, shown when either > 0) · remaining (existing `paymentSummary` label).

### 4.5 Section headers — Paid

- `lodgingTotals` / `flightTotals` gain `paidCash`, `paidPoints`, `paidLabel`.
- Paid = sum of net `actualTotalCash` / `actualTotalPoints` over **all** bookings (any status, each booking once) linked to at least one of the section's live elements. Cancelled bookings count until their refund is recorded.
- Header text: `Total $1,846.58 · Paid $1,246.58`; `Paid` part omitted when 0; total part unchanged (booked only).
- Flight rows do not show Paid.

### 4.6 Stay details tab (`LodgingDetailsTab.tsx`)

- Quote line: `Quote $747 total · $111/nt · Breakfast buffet +$18/nt` (rate notes appended); no "incl. taxes".
- Dues line: same `duesLine(..., { withTotal: true })` as today.

## 5. Docs

Update `docs/ServerAPIUsage.md` (rateNotes, firstTransaction amounts), `client/src/APIUsage.md` and `client/src/components/ComponentUsage.md` (StayPriceSection, PriceEntry, FirstPaymentFields, LodgingSection/FlightsSection headers).

## 6. Testing

- **Server:** migration up/down; `rateNotes` saved, returned, cleared; first transaction uses override when given, due at booking otherwise; override validation errors (400); override on stay create, booking create, `/book`, `/rebook`.
- **Client unit:** priceEntry (to/from dues, validation, preview); stayDraft (payload with rateNotes, planned omits dues); first payment (follows due at booking until edited, payload with/without amounts, validation); lodging row labels (all table rows in §4.4, Paid on second line); section paid totals (cancelled bookings counted, each booking once).
- **Components:** StayPriceSection (no toggle/checkbox, quote + what you'll pay), FirstPaymentFields override, Lodging/Flights headers with Paid.
- **Smoke:** the Expedia "Pay now" and "Pay at property" examples in the browser on a copy of the DB; screenshots desktop + mobile.

## 7. Out of scope

- Multiple quotes per stay or pricing scenarios.
- Currency conversion (local-currency amounts are notes).
- Per-flight Paid on flight rows.
