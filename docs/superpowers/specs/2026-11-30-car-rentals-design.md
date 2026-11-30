# Car rentals — design

Date: 2026-11-30
Branch: `build-rental-car-trip`
Builds on: `2026-11-26-lodging-booking-rework-design.md`, `2026-11-27-cancel-rebook-and-planned-elements-design.md`, `2026-11-29-stay-pricing-and-paid-totals-design.md`

## 1. Goal

Track rental cars on a trip the same way stays are tracked: one booking per car, a quote, what is due at booking and at pickup, payments, cancellation, planned alternatives, rebooking and cancelling.

Cars are booked through a site (usually Expedia) or directly with the rental company. The user needs:

- The **car class** (compact, midsize, full size, SUV, …, or a "mystery" / agent's-choice car), an example model, and the actual car received.
- Whether pickup (and return) is **on airport** (terminal counter or consolidated rental car center), **off airport by shuttle** (the brand's own lot), or **not at an airport**.
- Optional **drivers** from the trip's travelers, one of them primary.
- One-way rentals (return elsewhere).

### Decisions

| Topic | Decision |
|---|---|
| Return location | Same as pickup by default; "Return to the same location" unchecked shows separate return fields. Each end has its own location type. |
| Location detail | Type `on_airport` / `shuttle` / `non_airport`, optional airport code, address, phone. |
| Car | Class (enum), example model, actual make/model, color, plate. |
| People | Optional drivers (trip travelers), at most one primary. Stored on the car, not on the booking, so they survive a rebook. |
| Extras | Not tracked (use notes). |
| Money | No new booking columns. `due_later_*` is labelled "Due at pickup"; the quote rate is "per day". |
| Approach | Generalize the stay code into "single-booking elements" (hotels and cars) on the server and in shared client pieces; car-only code for the form, details, rows and section. |

## 2. Data model

Migration `server/migrations/migrations/20261130_01_car_rentals.cjs` (`.cjs`; the repo is ESM). The same end state goes into the fresh schema in `server/db.ts`. The migration manages its own transaction, like `20261124_01_lodging.cjs`, and is idempotent.

### 2.1 `car_rental_element_details` (rebuilt)

The existing table (`rental_company, car_size, pickup_location, pickup_datetime, dropoff_location, dropoff_datetime, prepaid_price, at_counter_price`) has no UI and holds no rows in the user's database. It is rebuilt into:

| column | type | notes |
|---|---|---|
| element_id | TEXT PK | FK `trip_elements(id)` ON DELETE CASCADE |
| car_class | TEXT | enum below, or NULL |
| example_model | TEXT | "Toyota Corolla or similar" |
| pickup_date | TEXT | `YYYY-MM-DD` |
| pickup_time | TEXT | `HH:mm` |
| pickup_location_type | TEXT | `on_airport`, `shuttle`, `non_airport` or NULL |
| pickup_airport_code | TEXT | uppercase, 3–4 letters |
| pickup_address | TEXT | |
| pickup_phone | TEXT | |
| return_same_as_pickup | INTEGER NOT NULL DEFAULT 1 | |
| return_date | TEXT | `YYYY-MM-DD` |
| return_time | TEXT | `HH:mm` |
| return_location_type | TEXT | as pickup; NULL when same as pickup |
| return_airport_code | TEXT | NULL when same as pickup |
| return_address | TEXT | NULL when same as pickup |
| return_phone | TEXT | NULL when same as pickup |
| actual_make_model | TEXT | |
| actual_color | TEXT | |
| actual_plate | TEXT | |
| destination_id | TEXT | FK `trip_destinations(id)` ON DELETE SET NULL |
| created_at, updated_at | TEXT | |

Car classes: `economy, compact, midsize, standard, fullsize, premium, luxury, suv_compact, suv_midsize, suv_standard, suv_fullsize, minivan, pickup, convertible, mystery, other`.

Labels: Economy, Compact, Midsize, Standard, Full size, Premium, Luxury, Compact SUV, Midsize SUV, Standard SUV, Full-size SUV, Minivan, Pickup, Convertible, Agent's choice, Other.

**Legacy rows** (any database that has them), best effort:
- `car_size` → `car_class` when it matches an enum value or label (case-insensitive), else `other` with the text in `example_model`.
- `pickup_location` → `pickup_address`; `dropoff_location` → `return_address` (`return_same_as_pickup = 0` when it differs from pickup).
- `pickup_datetime` / `dropoff_datetime` → date and time parts.
- An element without a booking gets one: `due_at_booking_cash` = `prepaid_price`, `due_later_cash` = `at_counter_price`, `booking_site` = NULL.
- `rental_company` is dropped: the element name already holds the company.

`down` restores the legacy table shape (address and date/time fields mapped back), and drops `car_rental_drivers`. Bookings created by the backfill are left in place.

### 2.2 `car_rental_drivers` (new)

| column | type | notes |
|---|---|---|
| element_id | TEXT NOT NULL | FK `trip_elements(id)` ON DELETE CASCADE |
| participant_id | TEXT NOT NULL | FK `trip_participants(id)` ON DELETE CASCADE |
| is_primary | INTEGER NOT NULL DEFAULT 0 | |
| position | INTEGER NOT NULL DEFAULT 0 | |

PK `(element_id, participant_id)`. No index is added on new columns (see the note in the cancel/rebook spec about `db.ts` running its index list before migrations).

### 2.3 Bookings

No new columns. For a car booking:

| Concept | Column |
|---|---|
| Quote total / per day | `advertised_price_*` / `advertised_rate_*` |
| Rate options | `rate_notes` |
| Due at booking | `due_at_booking_*` |
| Due at pickup | `due_later_cash`, `due_later_notes` |
| Rental confirmation # | `confirmation_number` |
| Site itinerary # | `site_itinerary_number` |

- A car owns **exactly one** booking (the same rule as stays). A second booking on a car returns 400 `"This car rental already has a booking"`.
- A booking that links a car links only that car. `BOOKING_KIND_ERROR` becomes `"A booking covers flights only, exactly one stay or exactly one car rental"`.
- Car bookings carry no travelers. Setting travelers on a car booking returns 400 `"Car drivers are set on the car rental"`.

## 3. Server

### 3.1 Single-booking element service

`server/services/stayService.ts` becomes `server/services/singleBookingElementService.ts` (`SingleBookingElementService`), used for `hotel` and `car_rental`:

- `create(tripId, elementType, input)`: element + its booking (+ first transaction) in one transaction.
- `update(tripId, elementId, input)`: element fields and booking fields in one transaction; upserts the booking when missing.
- `duplicate(tripId, elementId)`: a planned copy. Hotels copy details and rooms (unchanged). Cars copy details **except** the actual car fields, plus drivers. Both copy the same booking fields as today (`DUPLICATED_BOOKING_FIELDS`).

### 3.2 Repository

`TripElementRepository`:
- Creates/updates/reads the new `car_rental_element_details` columns. Hydrated cars return `carRentalDetails` (camelCase of §2.1) with `drivers: [{ participantId, isPrimary }]` ordered by position, plus `bookingId`.
- `typeSpecificData.drivers`, when present, fully replaces the driver list (array order is the position).
- When `returnSameAsPickup` is true, the return location fields are stored as NULL.

### 3.3 Routes (`server/routes/tripRoutes.ts`)

- The `elementType === 'hotel'` branches in element create, update, delete, duplicate and in the booking create/update/book/rebook/cancel paths become checks for a **single-booking element** (`hotel` or `car_rental`), with a validator per type.
- `bookingKind` returns `'flight' | 'hotel' | 'car_rental' | 'invalid'`.
- `POST /trips/:tripId/elements/:elementId/duplicate` accepts cars.
- Drivers must be trip participants, else 404 `"Traveler not found"`.

Create body:

```jsonc
{
  "elementType": "car_rental",
  "name": "Hertz",
  "notes": null,
  "typeSpecificData": {
    "carClass": "midsize", "exampleModel": "Toyota Corolla or similar",
    "pickupDate": "2027-03-01", "pickupTime": "10:30",
    "pickupLocationType": "on_airport", "pickupAirportCode": "MCO", "pickupAddress": null, "pickupPhone": null,
    "returnSameAsPickup": true,
    "returnDate": "2027-03-05", "returnTime": "09:00",
    "actualMakeModel": null, "actualColor": null, "actualPlate": null,
    "destinationId": null,
    "drivers": [{ "participantId": "p1", "isPrimary": true }, { "participantId": "p2", "isPrimary": false }]
  },
  "booking": { /* same shape as a stay's booking */ },
  "firstTransaction": { /* optional, as for stays */ }
}
```

### 3.4 Validation (`server/utils/carRentalValidation.ts`)

- Name (rental company) required.
- `pickupDate` and `returnDate` `YYYY-MM-DD`, required on create; return date ≥ pickup date. On the same day, return time (when both times are set) must be after pickup time: `"Return must be after pickup"`.
- Times `HH:mm` (any minute).
- `carClass` and location types from their enums.
- Airport codes: 3–4 letters, stored uppercase.
- Drivers: array of `{participantId, isPrimary}`, no duplicates, at most one primary (`"Only one primary driver"`).
- Partial updates validate against the existing dates, like stays.
- Booking money fields use the existing `validateBookingFields`.

## 4. Client

### 4.1 Types and API

- `types/trip.ts`: `CarRentalDetails` replaced by the §2.1/§3.2 shape; `CarClass`, `CarLocationType`, `CarDriver` types.
- `tripApi`: `createElement` / `updateElement` / `duplicateElement` already take the element payload; no new helpers.

### 4.2 Shared booking draft (`utils/bookingDraft.ts`)

Moved out of `stayDraft.ts`:

- `BookingDraft`: `bookingSite, siteItineraryNumber, confirmationNumber, loyaltyProgram, rateCash, ratePoints, priceCash, pricePoints, rateNotes, price, refundability, cancelDate, cancelTime, cancellationPolicy, coupons`.
- `emptyBookingDraft()`, `bookingDraftFrom(booking)`, `validateBookingDraft(draft, status)` and `bookingPayload(draft, status)`. Behaviour is unchanged: a planned element drops the booking, cancellation and dues fields.
- `StayDraft extends BookingDraft`; `stayPayload` / `stayDraftFromElement` / `validateStayDraft` call the shared helpers.

### 4.3 Labels

```ts
interface BookingLabels {
  confirmation: string;  // "Hotel confirmation #" | "Rental confirmation #"
  rateUnit: string;      // "Nightly" | "Daily"
  rateSuffix: string;    // "/nt" | "/day"
  later: string;         // "check-in" | "pickup"
}
export const STAY_LABELS: BookingLabels;
export const CAR_LABELS: BookingLabels;
```

Shared code that takes labels (stays pass `STAY_LABELS`, so their text is unchanged):

- `StayBookingFields.tsx` → `BookingFields.tsx` with `BookingSection`, `PriceSection`, `CancellationSection`, generic over `D extends BookingDraft`.
- `PriceEntry` ("Due at pickup (cash)", "Pickup note"), `duesLine` ("At pickup …"), `paymentSummary` ("Remaining $X at pickup").
- `LodgingPaymentsTab` → `BookingPaymentsTab`.
- `stayPriceLabel(b, nights)` → `bookingPriceLabel(b, units, labels)` in `utils/bookingRows.ts`; `nightlyPrice` → `unitPrice(b, units)`.
- `newBookingDraft.ts` gains `kind: 'car'` so Mark booked and Rebook show the car's Booking/Price/Cancellation sections.

### 4.4 Car helpers (`utils/carRental.ts`, `utils/carDraft.ts`, `utils/carRows.ts`)

- `CAR_CLASS_OPTIONS`, `CAR_LOCATION_TYPE_OPTIONS` (On airport / Shuttle / Not airport).
- `RENTAL_COMPANIES`: Alamo, Avis, Budget, Dollar, Enterprise, Hertz, National, Sixt, Thrifty, Fox, Payless, Turo.
- `CAR_BOOKING_SITES`: Expedia, Direct, Costco Travel, Priceline, Kayak, AutoSlash, Chase Travel, Amex Travel, Capital One Travel.
- `rentalDays(details)`: with both times, ceil of the hours ÷ 24; otherwise the date difference; minimum 1; null without dates.
- `locationLabel(type, code)`: "MCO · On airport", "MCO · Shuttle", "Not airport" (address first line when no code).
- `CarDraft extends BookingDraft` with the car fields and `drivers: { participantId, isPrimary }[]`; `emptyCarDraft`, `carDraftFromElement`, `validateCarDraft` (mirrors §3.4), `carPayload(draft, status)`. Unchecking "Return to the same location" starts the return fields empty.
- `buildCarRows(elements, bookings, destinations, now)` and `carTotals(elements, bookings)`, mirroring `buildLodgingRows` / `lodgingTotals`.

### 4.5 Add menu and add dialog

- `AddMenu` gains **Car rental** (`IconCar`); `TripHeader` and `TripDetailPage` wire `onAddCarRental`.
- `AddCarRentalDialog`: title "Add car rental", Planned / Booked as in Add lodging, the first payment fields when booked, Save "Save car rental". The unsaved-changes close guard applies.

### 4.6 Car form (`CarRentalForm`)

Shared by the add dialog and the Details edit view; two columns on desktop, one on mobile.

- **Car:**
  - Rental company (Autocomplete, free text).
  - Car class chips.
  - Example model.
  - Drivers: a checkbox per trip traveler, a "Primary" radio among the checked ones, and "+ New traveler". Checking the first driver makes them primary.
  - Destination (only when the trip has destinations).
- **Pickup:** date, time (`type="time"`), location type (SegmentedControl with Unset), airport code (shown for On airport and Shuttle), address (textarea), phone.
- **Return:** date (defaults to pickup + 1 day when empty), time, "Return to the same location" checkbox; unchecked shows the same location fields as pickup.
- **Booking**, **Price**, **Cancellation:** the shared sections with `CAR_LABELS` and `CAR_BOOKING_SITES`. A planned car shows only the quote, and no Booking or Cancellation section.
- **Actual car:** make/model, color, plate. Shown when editing, not on Add.
- **Notes.**

### 4.7 Car dialog

`ElementDialog` for cars has tabs **Details** and **Payments (n)**, `keepMounted`, with dirty tracking and the "Discard unsaved changes?" guard as for stays.

**Details (`CarDetailsTab`)** read view:
- Car: "Midsize · Toyota Corolla or similar"; "Drivers: Jen (primary), Mike".
- Pickup: "Sat, Mar 1 · 10:30 AM", "MCO · On airport", address with "Open in Maps", `tel:` phone.
- Return: date/time, then "Same location" or the return location like pickup.
- Actual car: "Silver Toyota Camry · ABC 1234" (hidden when empty).
- Booking, Price (quote "… /day"), Payment schedule ("Due at pickup …"), Cancellation, Coupons, Notes: the same lines as the stay details, with `CAR_LABELS`.
- Actions as for stays: edit (✏️ → `CarRentalForm`), delete with inline confirm "Delete this car rental?", duplicate as planned, mark booked, rebook, cancel, dismiss/restore.

**Payments:** `BookingPaymentsTab` with `CAR_LABELS`.

### 4.8 Trip page — Cars section (`CarRentalSection`)

Shown after Lodging when the trip has cars (and an "Add car rental" button in the empty state next to "Add lodging").

- **Row:**
  - Name line: "Hertz · Midsize".
  - Dates: "Mar 1 → Mar 5 · 4 days".
  - Location: "MCO · On airport"; one-way "MCO → TPA"; "Shuttle" when the pickup type is shuttle.
  - Price: `bookingPriceLabel` with days, e.g. "$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)"; quote "Quote $380 ($95/day)".
  - Confirmation: "itinerary / confirmation".
  - Second line: destination · cancel deadline · Paid · Remaining.
- Sorted by pickup date, then name. Planned rows dimmed, as for lodging.
- Header: total and Paid via `carTotals` (same rules as `lodgingTotals`).
- `hiddenCount` on the trip page no longer counts cars.

## 5. Error handling

- Errors show inline (`Alert color="red"`); forms stay open; server 400/404/409 messages are shown verbatim.
- A car with no booking (legacy) shows empty booking sections; the first save creates the booking.
- A driver who is removed from the trip disappears from the car (FK cascade).

## 6. Docs

Update `docs/ServerAPIUsage.md` (car element payload, drivers, single-booking rules), `client/src/APIUsage.md`, and `client/src/components/ComponentUsage.md` (new car components; renamed `BookingFields`, `BookingPaymentsTab`).

## 7. Testing

- **Server:**
  - Migration: up on a DB with a legacy car row (mapped, booking backfilled); up on an empty table; down restores the old shape.
  - Car create/update with booking and first transaction in one transaction; rollback on invalid booking.
  - Validation (§3.4), drivers (replace, one primary, foreign traveler 404).
  - Second booking on a car → 400; travelers on a car booking → 400.
  - Duplicate (no actual car fields; drivers and prices copied; planned).
  - Mark booked, rebook and cancel a car booking.
  - Stays and flights unchanged.
- **Client unit:** `bookingDraft` round trip; `rentalDays`; `locationLabel`; car draft round trip, validation and planned payload; `buildCarRows` labels (dues, quote, one-way, shuttle, remaining at pickup, paid); `carTotals`; `paymentSummary` with pickup labels.
- **Components:** `CarRentalForm` (drivers + primary, same-location toggle, airport code visibility, planned), `AddCarRentalDialog`, `CarDetailsTab`, `CarRentalSection`, `AddMenu`. Existing lodging tests updated for renames and stay text unchanged. New test files added to the `vitest.config.ts` include list.
- **Playwright smoke** at 1440×900 and 390×844 on a DB copy: add a booked Expedia car (on airport, mystery class, pay at pickup), record a payment, the row shows remaining at pickup; add a planned one-way shuttle car and mark it booked; no horizontal overflow.

## 8. Out of scope

- Extras (car seats, toll pass, insurance) — use notes.
- Passengers, mileage, fuel, damage photos.
- Linking pickup to a specific flight.
