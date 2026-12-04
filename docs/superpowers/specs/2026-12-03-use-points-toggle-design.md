# "Use points" toggle: cash-only by default

## Problem

Every price and payment form shows Points and Cash inputs side by side. While entering a flight, a user typed
749.99 into the **Points** column by mistake. The first payment followed the dues, so it recorded 2,999.96
points and the add-on cash looked like it had not changed the payment. Most bookings are cash only; points inputs
should not be on screen unless the user asks for them.

## Decisions

- **Scope: everywhere.** Every form with a points input gets the toggle: flight booking (create, edit, rebook,
  mark-booked), lodging, car, activity, add/edit payment, and cancel/refund.
- **One "Use points" checkbox per form.** Ticking it reveals every points input in that form.
- **Derived, not stored.** The checkbox is UI state. It starts ticked only when the form's initial values already
  contain a non-zero points amount, so existing bookings with points still show them. No migration, no API change.
- **Unticking clears points.** All points values in the form's draft are reset to empty, so a hidden value can
  never be saved.
- **Cash-only default payment.** With the checkbox off the first payment has no points input. Its cash amount
  follows the cash due, and its points amount is 0 (the dues carry no points, because the grid points were cleared).
- **Server unchanged.** With no points typed, dues have no points, and `parseFirstTransaction` already records
  cash only.
- **Read-only displays unchanged.** Lists, summaries and history still show points wherever a record has them.

## Design

### Shared pieces

- `client/src/components/PointsToggle.tsx`: a `Checkbox` labelled "Use points" with props `{ checked, onChange }`.
- `client/src/utils/pointsToggle.ts`: pure helpers.
  - `hasPoints(...values: (string | number | null | undefined)[]): boolean`: true when any value parses to a
    non-zero number. Used for each form's initial state.
  - One `withoutPoints` function per draft type, each returning a copy with every points field emptied:
    - `JourneyGridValue` (defaults and per-traveler prices) in `journeyPrices.ts`
    - `FlightBookingInfo` (`advertisedPoints`) in `flightBookingInfo.ts`
    - `PriceEntryValue` (`atBookingPoints`) in `priceEntry.ts`
    - `FirstPaymentDraft` (`amountPoints`) in `priceEntry.ts`
    - `BookingDraft` (`ratePoints`, `pricePoints`, coupon `savingsPoints`) in `bookingDraft.ts`
    - `CancelDraft` (`refundPoints`) in `cancelDraft.ts`
    - activity draft (`pricePoints`, nested price and grid) in `activityDraft.ts`
- `usePointsToggle({ hasPoints, clear, resetKey? })` returns a `PointsControl` (`{ show, onChange }`). `show` stays
  true while points exist, so a hidden value can't be saved. `resetKey` forgets a tick for a new edit session or a
  reopened dialog. `PointsToggle` takes this control.
- Each component that renders a points input gets a `showPoints: boolean` prop (default `true`, so no caller
  changes behaviour until it opts in). It renders the points input only when `showPoints` is true. The
  grid's total line uses `formatPrice`, which already omits points when they are 0.

### Components that take `showPoints`

`JourneyPriceGrid` (including per-traveler rows), `AdvertisedPriceFields`, `FirstPaymentFields`, `PriceEntry`,
`BookingFields` (total and rate points), `CouponsEditor` (savings points), `ActivityForm`, `CancelFields`,
`TransactionFormModal`. With the points input hidden, the paired cash input fills the row width.

### Forms that own the checkbox

Each owner keeps `usePoints` state and renders `PointsToggle` at the top of its price section:

| Owner | Initial value from | Covers |
| --- | --- | --- |
| `BookingForm` (flight create/edit) | grid, `info.advertisedPoints`, stored booking dues | grid, advertised price, first payment |
| `NewBookingFields` (rebook, mark-booked) | draft grid, info, first payment | same |
| `BookingFields` (lodging, car) | `pricePoints`, `ratePoints`, `price.atBookingPoints`, coupon points | totals, rate, due at booking, coupons |
| `AddLodgingDialog`, `AddCarRentalDialog` | their draft | the above plus `FirstPaymentFields` |
| `ActivityForm`, `AddActivityDialog`, `ActivityDetailsTab` | activity draft | quote, due at booking, grid, first payment |
| `TransactionFormModal` (booking payments/refunds and trip expenses; not cash withdrawals) | the draft's `points` | the points amount (and with it the loyalty program picker) |
| `CancelFields` | refund points (defaults to points paid) | refund points; the checkbox reads "Refund includes points" so it differs from the new booking's "Use points" in the rebook modal |

Where a dialog wraps a form and a `FirstPaymentFields` (add lodging, car, activity), the dialog owns the state and
passes `showPoints` to both so one checkbox covers the whole dialog. `PriceSection`, `LodgingStayForm`,
`CarRentalForm` and `ActivityForm` take an optional `pointsToggle` for this; without it they own their checkbox.

The "Use points" box on an activity shows when a price or a payment is shown: `ActivityForm` takes a
`paymentShown` prop (true for a booked add or "Mark as booked"), so a reservation with no price but a first payment
can still reach points. `TransactionFormModal` re-derives its form during render when the open/transaction key
changes, so the checkbox never sees the previous transaction's values.

Ticking is local: it never changes values. Unticking calls the owner's `withoutPoints` on each draft it owns,
including the first payment, and sets `amountEdited` as before so the cash amount keeps following the dues.

### Data flow

1. Form opens. `usePoints = hasPoints(initial values)`.
2. Points inputs render only while `usePoints` is true.
3. Unticking clears points in every owned draft. Dues recompute, so the first payment shows the cash due only.
4. Save sends the drafts as today. Empty points are sent as null/0, exactly as for a cash-only booking now.

### Error handling

No new error paths. Validation of points (whole number, 0 or more) is unchanged and only applies to values the
user can see; hidden values are always empty.

## Testing

Test-first, one test group per owner:

- Points inputs are not rendered by default for a new booking.
- Ticking "Use points" renders them.
- Editing/rebooking a booking that already has points starts ticked and shows the values.
- Unticking empties the points values and removes them from the save payload.
- Flight regression from the bug report: add a cash add-on without ticking points, the first payment amount equals
  cash plus add-on with no points.
- `hasPoints` and each `withoutPoints` helper are unit-tested.
- Existing tests that type into points inputs tick "Use points" first.

## Docs

Update `client/src/components/ComponentUsage.md`; `APIUsage.md` is unaffected.

## Out of scope

- Hiding points in read-only lists, summaries, history, or settings.
- A persisted per-booking "uses points" flag or a global setting.
- Changing server defaults or validation.
