# Edit an Activity's Category from the Expense Dialog — Design

Date: 2026-12-07
Builds on: `2026-12-01-trip-expenses-design.md`, `2026-12-01-activities-tickets-reservations-design.md`

## Problem

In the Expenses tab, a manual expense's category can be changed in the edit dialog, but a payment or refund on an
**activity booking** only shows its category as text. The category lives on the booking (`bookings.category_id`) and can
only be changed from the activity's own form. When an activity was categorised wrongly (e.g. a dinner reservation that
should not be "Food"), there is no way to fix it from where the user notices it.

Flight, lodging and car-rental bookings stay fixed (Flight, Lodging, Transit). Cash withdrawals stay "Cash withdrawal".

## Decisions

- Changing the category on an activity payment/refund changes the **booking's** category. Every payment and refund on
  that booking moves together, and the activity form shows the same value. No per-transaction override.
- The change is saved by the transaction PATCH, in the same database transaction as the payment's other fields (one
  request, all-or-nothing).
- The picker appears only in the dialog opened from the **Expenses tab**. The activity form's Payments tab doesn't show it,
  because that form already has its own Category field, whose unsaved value would conflict.

## Server

### Read: `categoryEditable` on `TripTransaction`

`server/repositories/transactionRepository.ts`:

- `BookingContext` gains `categoryEditable: boolean`. In `bookingContexts`, it is `true` when the booking has at least one
  linked element and **every** linked element (soft-deleted included) is an `activity`. This mirrors
  `BookingRepository.resolveCategory`'s `isActivity` rule.
- `TripTransaction` gains `categoryEditable: boolean`:
  - manual `expense` rows: `true`
  - `withdrawal` rows: `false`
  - booking rows: the booking context's `categoryEditable` (`false` if the context is missing)

### Write: `categoryId` on booking transactions

In `TransactionRepository.save`, for booking rows:

- `item` is still rejected: 400 "Booking transactions take their name and category from the booking".
- `categoryId` present:
  - The booking is not category-editable (any flight, hotel or car-rental element, or no elements): 400 "Category is set
    automatically for this booking". This is the same message the booking endpoint uses.
  - `null` sets the booking to Uncategorized.
  - Any other non-string value: 400 "Unknown category".
  - A string is validated with `ExpenseCategoryRepository.usableId(familyId, value, bookingCurrentCategoryId)`, which
    allows an active category, or the booking's current category even if it is archived. Cash withdrawal and unknown ids are
    rejected with 400 "Unknown category".
  - Inside the existing `withTransaction`, run
    `UPDATE bookings SET category_id = ?, updated_at = datetime('now') WHERE id = ?`. The transaction row's own
    `category_id` stays `NULL`.
- This applies wherever `save` runs for a booking row: both PATCH routes (`/api/trips/:tripId/transactions/:id` and the
  booking transaction route), and POST on a booking. The UI only uses PATCH.

`ExpenseCategoryError` thrown by `usableId` must surface as a 400 through the transaction routes. Check the routes'
error mapping, and convert it to `TransactionError` in the repository if needed.

### Docs

Update `docs/ServerAPIUsage.md`:
- Add `categoryEditable` to the `TripTransaction` shape.
- Replace the PATCH note "Booking rows reject `item` and `categoryId`" with the new rule.

## Client

### Types

`client/src/types/trip.ts`:
- Add `categoryEditable: boolean` to `TripTransaction`.
- `TransactionPayload` already has `categoryId`; check that it allows `null`.

`client/src/test-utils/transactions.ts`:
- The fixtures default to `categoryEditable: true` for manual expenses and `false` for the lodging booking row.

### `TransactionFormModal`

- New prop `editBookingCategory?: boolean`, default `false`.
- `showBookingCategory = editBookingCategory && booking && transaction?.categoryEditable`.
- When `showBookingCategory` is set:
  - Render `<ExpenseCategorySelect clearable value={draft.categoryId} onChange={...} />`. It sits in the date row, where
    manual expenses show their category. Clearing shows the "Uncategorized" placeholder.
  - Below the select, show a dimmed hint: "Applies to every payment on this booking."
  - The header line above the form (`label · categoryName`) drops the category part, since the picker now shows it.
- On submit, if `showBookingCategory` is set and `draft.categoryId !== transaction.categoryId`, add `categoryId` to the
  payload. Otherwise booking payloads stay unchanged: `transactionPayload` keeps not sending `categoryId` for booking kinds.
- `draftFromTransaction` already copies `t.categoryId`, so the draft starts from the booking's category.

### `ExpensesTab`

- Pass `editBookingCategory` to `TransactionFormModal`.
- `saved()` already reloads the ledger and calls `onBookingsChanged()` for booking rows, so the activity's booking
  (and its form) picks up the new category.

`BookingPaymentsTab` and other booking-mode callers don't pass the prop, so nothing changes for them.

## Error handling

- Server validation errors appear in the dialog's existing error alert. Nothing is saved, because the booking update and
  the transaction update share one database transaction.
- A stale dialog for a booking that is no longer category-editable gets 400 "Category is set automatically for this booking".

## Testing

Server, `server/repositories/transactionRepository.test.ts`:
- `categoryEditable` is `true` for an activity booking row and a manual expense, and `false` for a lodging booking row and a
  withdrawal.
- PATCH with `categoryId` on an activity payment updates the booking's category, and every row of that booking reports
  the new category.
- `categoryId: null` makes the booking Uncategorized.
- `categoryId` on a lodging, flight or car booking row is rejected with "Category is set automatically for this booking".
- `item` on a booking row is still rejected.
- An unknown or Cash withdrawal category is rejected, and neither the booking nor the transaction changes. For example,
  an amount in the same PATCH is not saved.
- The booking's archived current category may be re-sent.

Server routes, `server/__tests__/tripTransactions.routes.test.ts`:
- PATCH with `categoryId` on an activity payment returns 200 with the new `categoryName`.
- PATCH with `categoryId` on a lodging payment returns 400 with the message above.

Client, `client/src/__tests__/TransactionFormModal.test.tsx`:
- With `editBookingCategory` and an editable booking row, the picker is shown. Changing it sends `categoryId` in
  `updateTripTransaction`.
- With `editBookingCategory` and the picker left unchanged, no `categoryId` is sent.
- With `editBookingCategory` and a non-editable booking row (lodging), there is no picker.
- Without `editBookingCategory`, an editable booking row has no picker.

Client, `client/src/__tests__/ExpensesTab.test.tsx`: opening an activity payment row shows the category picker.

## Out of scope

- Per-transaction category overrides on bookings.
- Changing the category of flight, lodging, car-rental or withdrawal rows.
- Changes to the activity form's own category field.
