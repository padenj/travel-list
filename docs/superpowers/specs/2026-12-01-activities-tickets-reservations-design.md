# Activities: tickets, reservations and tours — design

Date: 2026-12-01
Builds on: lodging (`2026-11-24-lodging-tracking-design.md`), stay pricing and paid totals (`2026-11-29-stay-pricing-and-paid-totals-design.md`), cancel/rebook and planned elements (`2026-11-27-cancel-rebook-and-planned-elements-design.md`).

## 1. Problem

The trip page shows flights and lodging. The user also needs to record:

- **Tickets** bought for an event (concert, game, museum entry), from a ticketing site, an app, or directly at the venue.
- **Reservations** that often have no price when booked: a dinner reservation, or a timed museum entry paid on arrival.
- **Tours**: a few-hour city bus tour, or a multi-day package such as the Inca Trail to Machu Picchu.

For each one: what it is, when it starts, where, how many tickets or people, which travelers go, what it costs (if known), where it was bought, and optionally when it ends or how long it lasts.

The `activity` element type and an `activity_element_details` table already exist (venue, date, time, ticket count) but have no UI. Activity elements created through the API are counted in "N other elements hidden until their sections are built".

## 2. Decisions

| Topic | Decision |
|---|---|
| Element type | One `activity` element type with a required **kind**: `ticket`, `reservation` or `tour`. |
| Schedule | Required start date. Optional start time, end date, end time, and duration (value + `hours` or `days`). |
| Price | Reuse the **booking** model that stays use: one booking per activity with a quote, amounts due, payments, and planned/booked/cancelled status. No new money columns. |
| Travelers | Optional travelers on the activity's booking, with an optional per-person price and per-traveler overrides. This reuses the flight per-person prices (`journeyPrices`). |
| Source | Structured source type (`direct`, `website`, `app`, `phone`, `other`) on the activity. The seller's name and confirmation numbers go on the booking (`bookingSite`, `confirmationNumber`, `siteItineraryNumber`). |
| Trip page | New **Activities** section below Lodging, plus Add/Edit dialogs. |

**Change from the approved outline:** the outline said a required start date *and time*. A start time is optional here because multi-day tours and all-day passes often have only a date. The outline also proposed `actualPaid` fields on the activity. Those are replaced by the existing booking payments, so the "Paid" totals work the same way as lodging.

## 3. Data

### 3.1 `activity_element_details` (migration)

Migration `server/migrations/migrations/20261201_01_activity_details.cjs`. The repo is ESM, so the migration uses `.cjs`. Mirror the new columns in the `server/db.ts` schema.

Existing columns keep their meaning. Only the API names change:

| Column | API field (`activityDetails`) | Notes |
|---|---|---|
| `venue_name` (existing) | `locationName` | e.g. "Teatro Colón", "Cusco Plaza de Armas pickup" |
| `activity_date` (existing) | `startDate` | `YYYY-MM-DD`, required |
| `activity_time` (existing) | `startTime` | `HH:MM`, optional. `up` trims stored `HH:MM:SS` values to `HH:MM`. |
| `num_tickets` (existing) | `quantity` | Tickets bought or party size; whole number ≥ 1, optional |
| `ticket_type` (existing) | — | Unused; left in place |
| `kind` (new, TEXT NOT NULL DEFAULT `'ticket'`) | `kind` | `ticket` \| `reservation` \| `tour` |
| `address` (new) | `address` | optional |
| `end_date` (new) | `endDate` | optional |
| `end_time` (new) | `endTime` | optional |
| `duration_value` (new, REAL) | `durationValue` | optional |
| `duration_unit` (new) | `durationUnit` | `hours` \| `days`; required when `durationValue` is set |
| `source_type` (new) | `sourceType` | `direct` \| `website` \| `app` \| `phone` \| `other`, optional |
| `website` (new) | `website` | Event, venue or tour page; optional |

`down` drops the new columns.

The element's `name` is the activity title (required). `notes` stays on the element.

### 3.2 Booking

An activity owns at most one active booking, like a stay. The booking is created together with the activity, in the same transaction, by an `ActivityService` modeled on `StayService`.

| Concept | Booking field |
|---|---|
| Status | `status`: `planned` (considering it) or `booked` (have tickets or a reservation) |
| Seller name | `bookingSite` (e.g. "Ticketmaster", "Viator", "OpenTable", "Box office") |
| Confirmation | `confirmationNumber`, `siteItineraryNumber` |
| Quote | `advertisedPriceCash`, `advertisedPricePoints`, `rateNotes` (shown as "Price notes", e.g. "Section 104, row F") |
| Due when booking | `dueAtBookingCash`, `dueAtBookingPoints` |
| Due at the activity | `dueLaterCash`, `dueLaterNotes` (e.g. "Pay at restaurant", "Tips not included") |
| Cancellation | `refundability`, `cancelBy`, `cancellationPolicy` |
| Travelers | `travelerIds` (optional; may be empty) |
| Per-person price | `journeyPrices: [{ elementId: <activity id>, priceCash, pricePoints, travelerPrices }]` |
| Payments | Existing booking transactions; "Paid" is the booking's net `actualTotalCash` and `actualTotalPoints` |

A reservation with no known price is a **booked** booking with no amounts set. Nothing is due and no payment is required.

When a per-person price is given, due at booking is derived from it (Σ over travelers of override ?? default). This is the existing flight behavior; see `journeyDues`.

## 4. Server

### 4.1 Element routes (`server/routes/tripRoutes.ts`)

`POST /:tripId/elements` with `elementType: 'activity'`:

```jsonc
{
  "elementType": "activity",
  "name": "Inca Trail 4-day trek",
  "notes": "Bring passport",
  "typeSpecificData": {
    "kind": "tour", "startDate": "2027-05-10", "startTime": "05:00",
    "endDate": "2027-05-13", "durationValue": 4, "durationUnit": "days",
    "locationName": "Cusco hotel pickup", "address": null, "quantity": 2,
    "sourceType": "website", "website": "https://…"
  },
  "booking": {
    "status": "booked", "bookingSite": "Alpaca Expeditions", "confirmationNumber": "AE-1234",
    "travelerIds": ["p1", "p2"],
    "journeyPrices": [{ "elementId": "__self__", "priceCash": 750 }],
    "dueLaterCash": 100, "dueLaterNotes": "Porter tips"
  },
  "firstTransaction": { "transactionDate": "2026-12-01" }
}
```

- `journeyPrices[].elementId` is the placeholder `"__self__"` on create, because the activity ID does not exist yet. The service replaces it with the new ID. On update, either `"__self__"` or the real ID is accepted.
- Validation runs through a new `validateActivity(data, { partial, existing })` in `server/utils/activityValidation.ts`. On create, a missing name returns `Name is required`.
- The booking payload goes through the same `validateBookingFields`, `parseCreateStatus`, `parseFirstTransaction` and payment-method checks as stays. Per-person prices go through `journeyPricesError`.
- Travelers must belong to the trip (`foreignTravelerError`, 404 `Traveler not found`).

`PUT /:tripId/elements/:id` for an activity accepts `name`, `notes`, `typeSpecificData` (partial) and `booking` (partial). It follows the stay rules:

- A cancelled booking is read-only (400 `A cancelled booking cannot be edited`).
- Element fields can still be edited after cancellation.
- If the activity has no booking yet (rows created before this feature), the first `booking` update creates one.

`GET` returns `activityDetails` with the API fields in §3.1, and `bookingId` (the active booking), selected the same way as for stays.

Elements whose `kind` is missing are returned as `ticket`.

### 4.2 Validation (`validateActivity`)

| Rule | Error (400) |
|---|---|
| `kind` not one of the three values | `Kind must be ticket, reservation or tour` |
| `startDate` missing (create) or not `YYYY-MM-DD` | `Start date is required` / `Start date must be YYYY-MM-DD` |
| A time is not `HH:MM` (24h) | `Times must be HH:MM` |
| `endDate` before `startDate` | `End date can't be before the start date` |
| Same day and `endTime` before `startTime` | `End time can't be before the start time` |
| `endTime` set without `endDate` | Allowed; the end is on the start date |
| `durationValue` ≤ 0 or not a number | `Duration must be more than 0` |
| `durationUnit = days` with a non-whole value | `Days must be a whole number` |
| `durationValue` without `durationUnit`, or an invalid unit | `Duration unit must be hours or days` |
| `quantity` not a whole number ≥ 1 | `Quantity must be a whole number, 1 or more` |
| `sourceType` invalid | `Source must be direct, website, app, phone or other` |

On a partial update, the date and time rules compare against the stored values for fields that were not sent. Empty strings are stored as `null`.

### 4.3 Booking routes and lifecycle

- `bookingKind` adds `'activity'`: exactly one activity element and nothing else. `BOOKING_KIND_ERROR` becomes `A booking covers flights only, one stay, or one activity`.
- An activity booking may have zero travelers. The "at least one traveler" rule stays for flights only.
- `checkJourneyPrices` accepts the `flight` and `activity` kinds; its error becomes `Prices per person are only for flights and activities`. For an activity, an empty `journeyPrices` array (switching back to a single total) implies no dues, so the dues come from the request body instead.
- `BookingRepository.recomputeDues` (runs after per-person prices are written) keeps flight behavior. For a booking linked to an activity it (a) leaves `due_later_cash` alone, so "due on tour" survives, and (b) does nothing when the activity has no per-person prices, so typed totals are kept.
- The "one active booking per element" rule (`stayBookingError`, `STAY_HAS_BOOKING`, the `uncancel` check in `bookingLifecycleService`) applies to activities too. The message for activities is `This activity already has a booking`.
- `lifecycleBookingError` allows changing activity travelers, like flights. The hotel-only check stays hotel-only.
- Cancel, uncancel, mark booked, and dismiss/restore work unchanged.
- Rebook works on the server because the routes are generic, but the client does not offer it in this increment (§7).
- Deleting an activity soft-deletes the element and recomputes dues, as for any other element.

## 5. Client

### 5.1 Types and API

- `client/src/types/trip.ts`: replace `ActivityDetails` with the API fields in §3.1. Add `ActivityKind = 'ticket' | 'reservation' | 'tour'`, `ActivitySourceType`, and `DurationUnit`.
- `TripElementWritePayload` already carries `typeSpecificData`, `booking` and `firstTransaction`. `booking` widens to an `ActivityBookingPayload` that adds `travelerIds` and `journeyPrices`.
- No new `tripApi` helpers are needed.

### 5.2 Draft and payload (`client/src/utils/activityDraft.ts`)

- `ActivityDraft` holds strings for every field: kind, name, dates and times, duration, location, address, quantity, source type, seller (`bookingSite`), website, confirmation, travelers, quote, price notes, per-person grid value, due at booking, due at the activity and its note, cancellation fields, notes, and status.
- Functions: `emptyActivityDraft(kind)`, `draftFromActivity(element, booking)`, `validateActivityDraft(draft)` (same rules as §4.2, shown inline), and `activityPayload(draft, status)`.
- A planned activity's payload omits the due fields and the first payment, as for planned stays.

### 5.3 Form (`ActivityForm.tsx`)

Used by Add activity and Edit activity.

```
Kind        [ Ticket | Reservation | Tour ]        (segmented control)
Status      [ Booked | Planned ]
Title       "Hamilton", "Dinner at Tegui", "Inca Trail 4-day trek"
When        Start date   Start time (optional)
            End date (optional)   End time (optional)
            Duration (optional)   [hours|days]
Where       Location   Address (optional)
Who         Travelers (multi-select of the trip's existing travelers; new travelers are added in the travelers strip)
            Quantity — label by kind: "Tickets" / "Party size" / "People"
Bought      Source [Direct | Website | App | Phone | Other]   Seller   Website
            Confirmation #   Itinerary # (optional)
Price       Quote: Total (cash) Total (points) Price notes
            What you'll pay (booked only):
              Per person (JourneyPriceGrid with one row, the activity) — shown when travelers are selected
              or Due at booking (cash/points)
              Due at the activity (cash) + note   — label by kind: "Due at venue" / "Due on arrival" / "Due on tour"
            Cancellation: refundability, cancel by, policy (existing fields)
Notes
```

- Behavior by kind (labels and defaults only, no hidden data):
  - **reservation**: the price section starts collapsed with the hint "Leave blank if you'll pay on the day".
  - **tour**: the duration unit defaults to `days`.
  - **ticket**: quantity defaults to the number of selected travelers until the user edits it.
- When per-person prices are entered, the due-at-booking inputs are hidden and the preview shows the derived total, as on the flight booking form.
- `JourneyPriceGrid` gets an optional `rowLabel?: (elementId: string) => string` prop. Activities pass `() => 'Per person'`. Flights keep the default `flightOptionLabel`.
- **Mark as booked** does not use `MarkBookedModal`, which only knows flights and stays. It opens `ActivityForm` in the Details tab with the status set to booked, plus "Also record payment". Saving sends `PUT /elements/:id` (details and booking fields), then `POST /bookings/:id/book` with the optional first payment.
- **Cancel** reuses `CancelBookingModal` unchanged.
- `FirstPaymentFields` ("Also record payment") is shown when a booked activity is created. Hidden for planned activities.

### 5.4 Add and edit

- `AddActivityDialog.tsx`: a modal with `ActivityForm`. It saves through `tripApi.createElement`, then the page reloads and opens the new activity.
- Opening an activity shows `ElementDialog` with two tabs:
  - **Details** (`ActivityDetailsTab.tsx`): a read view with Edit, Delete, Mark booked (planned), Cancel booking / Undo cancel, and Not booking / Restore (dismiss). These reuse `CancelBookingModal` and the existing lifecycle API calls. Editing switches the tab to `ActivityForm` and supports the dirty-state discard prompt.
  - **Payments**: the existing `LodgingPaymentsTab` with a new optional `emptyText` prop. The default is the current stay text; activities pass "Save the activity to start recording payments."
- `TripHeader` gets an "Add activity" action. The empty-trip state adds an "Add an activity" button.
- `hiddenCount` on the trip page no longer counts activities.

### 5.5 Activities section (`ActivitiesSection.tsx`, `utils/activityRows.ts`)

Rows are sorted by start date, then by start time (rows without a time first), then by name.

| Part | Content |
|---|---|
| Line 1 | Kind icon/badge · **Title** · price label |
| Line 2 | When · location · who · confirmation · `Paid $X` · remaining · cancel deadline |
| Style | Planned rows dimmed; cancelled and dismissed rows follow the lodging styling (`elementStatus`) |

"When" label:

| Case | Label |
|---|---|
| Date only | `Sat, May 8` |
| Date + time | `Sat, May 8 · 7:30 PM` |
| + end time same day | `Sat, May 8 · 10:00 AM–12:00 PM` |
| + end date | `May 10 → May 13 · 4 days` (days inclusive) |
| + duration only | `Sat, May 8 · 9:00 AM · 3 hrs` / `Mon, May 10 · 4 days` |

"Who" label: traveler names when 1–3 travelers are set, `N travelers` otherwise, then ` · N tickets` (or `party of N`, `N people`) when a quantity is set.

Price label (`activityPriceLabel(booking)`):

| Booking | Label |
|---|---|
| Per-person prices (no overrides) | `$1,500.00 total ($750.00/person)`, plus ` · $100.00 on tour` when due later is set |
| Due at booking and due later | `$180.00 total · $120.00 at booking · $60.00 at venue` |
| Due at booking only | `$120.00 total` |
| Due later only | `$60.00 at venue` (`on arrival` for reservations, `on tour` for tours) |
| Planned, or no dues and a quote | `Quote $120` |
| Booked, nothing set (typical reservation) | `No prepayment` |
| No booking (old rows) | `—` |

Section header: `Activities` · `Total $X · Paid $Y`, using the same rules as `lodgingTotals` (shared through a new `elementTotals(elements, bookings, elementType)`): booked bookings only for Total, all linked bookings for Paid, and each booking counted once.

## 6. Docs

- `client/src/APIUsage.md`: note that `createElement`/`updateElement` are now also used by the activity components.
- `client/src/components/ComponentUsage.md`: add `ActivitiesSection`, `AddActivityDialog`, `ActivityForm` and `ActivityDetailsTab`, and note that `LodgingPaymentsTab` is also used for activities.
- `docs/ServerAPIUsage.md`: activity `typeSpecificData`, the booking payload, `"__self__"`, and the new booking kind.

## 7. Out of scope

- Rebooking an activity from the client (the server supports it).
- Duplicating an activity.
- Linking an activity to a destination, or showing activities in a day-by-day itinerary.
- Car rentals (still hidden).
- Seat numbers per ticket, and attachments or ticket PDFs.

## 8. Testing

- **Migration:** `up` adds the columns, trims `HH:MM:SS` start times, and leaves existing rows readable as `kind = ticket`; `down` removes the new columns.
- **Server routes:**
  - Create, get and update for each kind, covering start-only, start+end, start+end time on the same day, and start+duration.
  - A reservation with no price is booked, and its booking has null dues.
  - A ticket with per-person prices and an override derives due at booking.
  - A first payment on create; a planned activity rejects a first payment.
  - Every validation error in §4.2.
  - Foreign traveler → 404; a second booking for the same activity → 400; a cancelled booking is read-only.
  - The first booking update on an old activity creates its booking.
  - `bookingKind` mixing an activity with a flight → 400.
  - Activity travelers can be empty.
- **Repository:** hydrates `activityDetails` with the new names; partial update of details.
- **Client unit:** `activityDraft` (round-trip, validation, planned payload omits dues, `__self__` journey price); `activityRows` (every row in the When, Who and price tables, sorting, totals and paid).
- **Components:**
  - `ActivityForm`: kind labels and defaults; the per-person grid appears when travelers are selected.
  - `AddActivityDialog` sends the expected payload.
  - `ActivitiesSection` renders rows and the header.
  - `ActivityDetailsTab` actions.
  - `TripDetailPage` shows the section and no longer counts activities as hidden.
- **Smoke:** add a concert ticket, a dinner reservation without a price, and a 4-day tour in the browser on a copy of the DB. Take desktop and mobile screenshots.
