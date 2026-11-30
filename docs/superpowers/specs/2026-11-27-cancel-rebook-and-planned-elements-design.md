# Cancel, Rebook and Planned Elements — Design

Date: 2026-11-27
Branch: `simplify-trip-element-cancel-rebook`
Builds on: `2026-11-27-price-entry-and-payment-methods-design.md`, `2026-11-27-transaction-modal-design.md`

## Goal

Make cancelling and rebooking trip elements simple, track what a rebook saved, and allow planned (not yet booked) elements.

### Use cases

1. **Southwest flight repricing.** The family is split across 2–3 reservations (companion pass and minors are separate reservations linked to a paying adult). When the fare drops, each reservation is cancelled and rebooked **one at a time** on the same flights with the same travelers and seats; every reservation gets a new confirmation number. The user tracks the original amount paid, the refund, the new price, and the savings. Prices are compared **per person, per journey** against the airline site. Travelers on the same reservation usually pay the same price; the companion pays taxes only (on its own reservation); rarely a traveler's price differs.
2. **Expedia lodging repricing.** A refundable stay is rebooked at a lower rate and the original cancelled. Less detail is needed, but the same mechanism applies.
3. **Planned elements and cancellations.** Add planned elements (e.g. a hotel being considered), keep several alternatives, dismiss the ones not chosen without losing them, and convert a planned element to a real booking. Record cancellations of any element with a refund that may be less than what was paid (fees).

### Terms

- **Journey**: one flight element (a one-way trip). Its **legs** are the connecting segments. Prices are per journey, never per leg segment.
- **Reservation / booking**: a `bookings` row. One booking links to one or more journeys (or one stay) and has its own travelers.

### Decisions

| Topic | Decision |
|---|---|
| Rebook unit | One booking at a time. |
| Status location | On the **booking** (`planned`, `booked`, `cancelled`). Element status is derived, plus a manual `dismissed_at` on the element. |
| Rebook model | The old booking is cancelled (with refund) and a new booking with `replaces_booking_id` is created on the same element(s). Seats and rooms live on the element and carry over. |
| Flight prices | Per person, per journey, per booking; optional per-traveler override. |
| Refunds | Negative transactions with `kind = 'refund'` on the cancelled booking. |
| Savings | Price drop (original total − current total) − fees (paid − refunded on cancelled bookings in the chain). |
| Totals | Planned, dismissed and cancelled items are excluded; transactions (payments − refunds) drive money paid. |
| Transaction "New confirmation number" | Removed. Confirmation number lives only on the booking. |
| Switching hotels | Not a rebook. Duplicate the stay (as planned), book it, cancel the old stay. No savings link. |

## 1. Data model

New migration `server/migrations/migrations/20261128_01_booking_status_and_rebook.cjs` (CommonJS `.cjs`; repo is ESM). The same end state is added to the fresh schema in `server/db.ts`.

### 1.1 `bookings` (new columns)

- `status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('planned','booked','cancelled'))` — existing rows become `booked`.
- `replaces_booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL` — rebook chain link. A booking is replaced at most once; the server enforces this (409). No index is added: `server/db.ts` runs its index list before migrations, so an index on a new column would break startup on existing databases.
- `cancelled_at TEXT` — `YYYY-MM-DD`, set when cancelled, cleared on undo.

### 1.2 `trip_elements` (new column)

- `dismissed_at TEXT` — set when the user decides not to book a planned element; cleared by Restore.

### 1.3 `booking_journey_prices` (new)

| column | notes |
|---|---|
| `booking_id` | TEXT NOT NULL |
| `element_id` | TEXT NOT NULL |
| `price_cash` | DECIMAL, per person, nullable |
| `price_points` | INTEGER, per person, nullable |
| `created_at`, `updated_at` | TEXT |

PK `(booking_id, element_id)`; FK `booking_id` → `bookings` ON DELETE CASCADE, FK `element_id` → `trip_elements` ON DELETE CASCADE. (Not an FK to `booking_links`: `updateBooking` rewrites all links, which would cascade-delete every price.) The repository deletes rows for journeys removed from the booking. Used for flight bookings only.

### 1.4 `booking_traveler_prices` (new)

| column | notes |
|---|---|
| `booking_id`, `element_id`, `participant_id` | PK |
| `price_cash`, `price_points` | per-traveler override for that journey |

FK `booking_id` → `bookings` ON DELETE CASCADE, FK `element_id` → `trip_elements` ON DELETE CASCADE, FK `participant_id` → `trip_participants` ON DELETE CASCADE. The repository deletes rows for journeys or travelers removed from the booking. A row exists only when the traveler's price differs from the journey default.

### 1.5 `booking_transactions`

- New `kind TEXT NOT NULL DEFAULT 'payment' CHECK (kind IN ('payment','refund'))`.
- Refunds store **negative** `amount_cash` / `amount_points`. The API accepts and returns refund amounts as positive numbers plus `kind: 'refund'`; the repository negates on write and read. Sums over `amount_*` therefore give net paid directly.
- `confirmation_number` is **dropped** (table rebuild). Before dropping, for each booking with transaction confirmation numbers:
  - Each one is appended to `bookings.notes` as a line `Confirmation changed to <number> on <transaction_date>` (in transaction date order).
  - The latest non-empty one is copied into `bookings.confirmation_number`.

### 1.6 Price backfill

For each existing booking linked to flight elements with non-null `advertised_price_cash` or `advertised_price_points`:

- One journey: that value becomes the journey's per-person price.
- N journeys: split evenly. Cash is split to cents with the leftover cents on the first journey (by first departure); points split as integers with the remainder on the first journey.

The `advertised_price_*` columns stay in the schema but are no longer read or written for flights (hotels keep using them as the advertised total).

A backfilled booking whose dues are all null gets `due_at_booking_cash/points` = advertised per person × traveler count, so flight totals don't disappear. Bookings that already have dues keep them until their next save.

### 1.7 Derived element status

Computed on the client (`utils/elementStatus.ts`) from the element and its bookings, and by the server where rules need it:

1. `dismissed_at` set → **dismissed**
2. any linked booking `booked` → **booked**
3. any linked booking `planned`, or no linked bookings → **planned**
4. otherwise (only cancelled bookings) → **cancelled**

### 1.8 Rule changes

- A stay owns **exactly one non-cancelled booking** (planned or booked) plus any number of cancelled ones. `stayService` and `getBookingIdForElement` use the non-cancelled booking.
- The "traveler already on another booking for this flight" check (server and `bookedTravelers` in `utils/bookingCoverage.ts`) ignores cancelled bookings.
- A cancelled booking's fields cannot be edited except `notes` (400 otherwise). Transactions can still be added to it (late refunds).

## 2. Flight pricing

### 2.1 Booking form (flights)

`BookingForm` replaces "Advertised price per person (cash/points)" and the `PriceEntry` block with a **Price per person** section, one row per ticked journey:

```
MCI → SAN · Mar 4    [ 12,000 ] pts  [ $5.60 ]
SAN → MCI · Mar 9    [ 10,500 ] pts  [ $5.60 ]
☐ Adjust per traveler
Total (3 travelers): 67,500 pts + $33.60
```

- Ticking/unticking a journey adds/removes its row.
- **Adjust per traveler** expands each journey into one row per selected traveler, pre-filled from the journey default. On save only values that differ from the default are sent as overrides. Unticking the box drops all overrides.
- Total = Σ over journeys and travelers of (override ?? default). Shown live.

### 2.2 Server

- `POST /api/trips/:tripId/bookings` and `PATCH .../bookings/:id` accept `journeyPrices: [{ elementId, priceCash, pricePoints, travelerPrices?: [{ participantId, priceCash, pricePoints }] }]`. `elementId` must be in the booking's `elementIds`; `participantId` in its `travelerIds`; numbers ≥ 0, points whole. Otherwise 400.
- When `journeyPrices` is present the server replaces the booking's journey and traveler price rows and recomputes: `due_at_booking_cash` / `due_at_booking_points` = total, `due_later_cash = null`, `pay_at = 'booking'`. "Also record payment" (`firstTransaction`) keeps working from these dues.
- Changing `elementIds` or `travelerIds` drops price rows for removed journeys/travelers and recomputes dues.
- Bookings are returned with `journeyPrices` (same shape, including `travelerPrices`).

### 2.3 Display

- **Flight row Price column** (`buildFlightRows`): the journey's default per-person price from each non-cancelled booking, e.g. `12,000 pts + $5.60 · $5.60`.
- **`BookingBlock`**: per-journey per-person price (with `(varies)` when overrides exist), total, Paid and Remaining.
- **`flightTotals`**: only Booked bookings, using the booking dues.

Hotels keep `PriceEntry` unchanged.

## 3. Cancel and Rebook

### 3.1 Cancel booking

`CancelBookingModal` (new; stacked above the stay/flight dialog like `TransactionFormModal`, full screen below `sm`):

- Title **Cancel booking ABC123** (or "Cancel booking" without a number).
- Fields: Cancellation date (default today, local), Refund cash, Refund points (pre-filled with net paid cash/points, i.e. Σ transactions), Refund date (default = cancellation date), Refund to (`PaymentMethodSelect`), Notes.
- **No refund yet** checkbox hides the refund fields and sends no refund.
- Live line: `Paid $480.00 · Refund $460.00 · Fee $20.00` (points shown the same way when present).
- Buttons: **Cancel booking** (primary, red) / **Back**.

API: `POST /api/trips/:tripId/bookings/:id/cancel`

```json
{ "cancelledAt": "2026-11-27",
  "refund": { "amountCash": 460, "amountPoints": 0, "transactionDate": "2026-11-27", "paymentMethodId": "pm1", "notes": "Fee $20" } }
```

- One DB transaction: `status = 'cancelled'`, `cancelled_at`, and (if `refund`) a `kind = 'refund'` transaction.
- 400: booking not `booked`; refund cash/points greater than net paid; refund with both amounts 0; invalid date or payment method.
- Returns the updated booking.

**Undo cancel**: `POST .../bookings/:id/uncancel` sets `status = 'booked'`, clears `cancelled_at`. 409 if another booking replaces it, or (stays) the stay already has a non-cancelled booking. Refund transactions are left for the user to remove.

**Late refunds**: on a cancelled booking the transaction list shows **+ Refund**, opening `TransactionFormModal` in refund mode (title "Add refund", amounts entered positive, `kind: 'refund'`). Transaction create/update accept `kind`.

### 3.2 Rebook

`RebookModal` (new), two parts in one modal:

1. **Cancel current booking** — the Cancel fields from 3.1.
2. **New booking** — pre-filled from the old booking:
   - Flights: same journeys and travelers, per-person prices (each journey row shows `Was 15,000 pts + $5.60/person` above the inputs), loyalty program, notes blank, confirmation number blank.
   - Stays: `PriceEntry`, booking site, refundability, cancel-by, cancellation policy, coupons copied; confirmation number and itinerary number blank.
   - **Also record payment** (`FirstPaymentFields`), checked by default when something is due at booking.
- Primary button **Rebook**.

API: `POST /api/trips/:tripId/bookings/:id/rebook`

```json
{ "cancel": { "cancelledAt": "...", "refund": { ... } },
  "booking": { "...create booking / stay booking fields...", "firstTransaction": { ... } } }
```

- One DB transaction: cancel as 3.1, create the new booking linked to the **same** element(s) (flights: the same `elementIds`, travelers from the payload; stays: the same element) with `status = 'booked'` and `replaces_booking_id = :id`, optional first transaction. Any failure rolls back everything.
- 400 as 3.1 and as booking create; 409 if the booking was already replaced.

### 3.3 Savings

`utils/bookingChain.ts`:

- `chainFor(booking, bookings)`: walk `replaces_booking_id` back to the original; returns `[original, …, current]`.
- `bookingTotal(b)`: cash = `due_at_booking_cash + due_later_cash` (nulls as 0); points = `due_at_booking_points`.
- `chainSavings(chain, transactionsByBooking)`:
  - `drop = total(original) − total(current)`
  - `fees = Σ over cancelled bookings in chain of (payments − refunds)` (cash and points separately; i.e. Σ of their net transactions)
  - `saved = drop − fees`

Bookings are returned with `refundedCash` / `refundedPoints` (positive sums of refunds) next to the existing `actualTotalCash` / `actualTotalPoints`, which become **net** (payments − refunds). Payments = net + refunded. Savings need no extra requests.

Display on the current booking (`BookingBlock`, stay Payments tab) when the chain length > 1:

- `Rebooked 2× · Saved 6,000 pts + $40.00 (fees $20.00)` — fees part omitted when zero; negative savings shown as `Cost 1,000 pts more`.
- **Previous bookings (n)** collapsed list: each with confirmation #, per-person prices (flights) or total (stays), paid, refunded, cancelled date; expandable to its transaction list.

### 3.4 Transactions

- `TransactionFormModal` and `BookingTransactionList`: "New confirmation number" removed (field, row label and payloads).
- Refund rows show a `Refund` badge and the amount as negative (`−$460.00`).
- `Booking.currentConfirmationNumber` is removed; callers use `confirmationNumber`.

## 4. Planned elements

### 4.1 Adding a planned stay

`AddLodgingDialog` gets a **Planned | Booked** `SegmentedControl` at the top (default Booked).

- Planned: hotel name and dates required (as for booked stays); price section titled **Estimated price** (`PriceEntry`); confirmation number, booking site, itinerary number, refundability/cancel-by and "Also record payment" hidden. The booking is created with `status = 'planned'`.
- Hotel `POST /api/trips/:tripId/elements` accepts `booking.status` (`'planned' | 'booked'`); `firstTransaction` with `planned` → 400.

### 4.2 Planned flights

- A flight with no booking is Planned (derived).
- `BookingForm` (create) gets the same **Planned | Booked** control. Planned hides confirmation number and "Also record payment". `POST .../bookings` accepts `status`.

### 4.3 Mark as booked

`MarkBookedModal` (new) on a planned stay or planned flight booking:

- Pre-filled from the planned booking. Stays: confirmation number, booking site, itinerary number, `PriceEntry`, refundability, cancel-by. Flights: confirmation number, per-person prices. Plus **Also record payment**.
- API `POST /api/trips/:tripId/bookings/:id/book` with booking fields and optional `firstTransaction`; one DB transaction sets `status = 'booked'` and applies the fields. 400 if not `planned`. Clears the element's `dismissed_at` if set.

### 4.4 Dismiss and Restore

- **Dismiss** ("Not booking this") on planned stays and flights. `POST /api/trips/:tripId/elements/:id/dismiss` sets `dismissed_at` (today). 409 if any linked booking is `booked`.
- **Restore** on dismissed elements: `POST .../elements/:id/restore` clears it.

### 4.5 Duplicate stay

**Duplicate** on any stay: `POST /api/trips/:tripId/elements/:id/duplicate` creates a new hotel element with the same hotel details, rooms and room travelers, and a **planned** booking with the same price fields (`PriceEntry` dues and advertised rates). Not copied: confirmation number, itinerary number, transactions, coupons. Opens the new stay's dialog.

### 4.6 Lists and totals

- `LodgingSection` / `FlightsSection` main list: elements whose derived status is `planned` or `booked`. Planned rows show a **Planned** badge and dimmed price.
- **Archived (n)**: collapsed toggle at the bottom of each section listing `dismissed` and `cancelled` elements with a status badge. Opening one shows the usual dialog with a status line: the stay's Edit is hidden, cancelled bookings are read-only except Notes and refunds, and dismissed elements show **Restore**.
- Band totals, Remaining and cancel-by deadline highlights use **Booked** bookings only.

## 5. Client types and API

- `BookingStatus = 'planned' | 'booked' | 'cancelled'`; `Booking` gains `status`, `replacesBookingId`, `cancelledAt`, `journeyPrices`, `refundedCash`, `refundedPoints`; loses `currentConfirmationNumber`. `actualTotalCash` / `actualTotalPoints` are net of refunds.
- `TripElement` gains `dismissedAt`.
- `BookingTransaction` gains `kind`; loses `confirmationNumber`. `AddBookingTransactionPayload` likewise.
- `tripApi`: `cancelBooking`, `uncancelBooking`, `rebookBooking`, `markBooked`, `dismissElement`, `restoreElement`, `duplicateElement`. Update `client/src/APIUsage.md` and `client/src/components/ComponentUsage.md` for the new helpers and components.

## 6. Error handling

All errors shown inline (`Alert color="red"`); modals stay open; 400/404/409 messages shown verbatim. Cancel, rebook, mark-as-booked and duplicate are single DB transactions — failure leaves nothing behind.

## 7. Testing

- **Server**
  - Migration up/down: new columns and defaults; price backfill (one journey, split across two with remainder); confirmation numbers folded into notes and latest copied to the booking; `confirmation_number` column gone; down restores the schema.
  - Routes: cancel (refund > paid → 400, not booked → 400, no refund), uncancel (409 when replaced), rebook (atomic rollback, links, same elements, 409 when already replaced), book (planned only), dismiss (409 with booked booking) / restore, duplicate (what is and isn't copied).
  - Stay rule: one non-cancelled booking; rebook of a stay works; uncancel blocked when another active booking exists.
  - Traveler check ignores cancelled bookings.
  - `journeyPrices` validation and dues recomputation; overrides dropped when travelers/journeys removed.
  - Refund transactions stored negative, returned positive with `kind`.
- **Client units**: `bookingChain` (chain walk, drop, fees, saved, negative savings); `elementStatus`; flight price totals with overrides; section totals exclude planned/cancelled.
- **Components**: `CancelBookingModal` (pre-fill, fee line, no-refund), `RebookModal` (pre-fill, "Was" line, payload), `MarkBookedModal`, flight price grid (adjust per traveler, overrides only when different), `AddLodgingDialog` Planned mode, Archived section and Restore, previous bookings and savings line, transaction list without confirmation number and with refund rows.
- **Browser smoke (1440×900, 390×844)**: Southwest scenario (three reservations; rebook the kid's points reservation; savings shown; seats unchanged); Expedia stay rebook with a $20 fee; planned hotel → Mark as booked with payment; two planned alternatives → dismiss one → Archived → Restore; no overflow.

## 8. Out of scope

- Reports and "what if" pricing scenarios over planned elements.
- Linking companion/minor reservations to their parent reservation.
- Cancel/rebook UI for car rentals and activities (the model is generic and can be reused).
- Savings comparison when switching to a different hotel.
