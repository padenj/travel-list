# Flight bookings: booking site, advertised price, and add-ons

## Problem

A family books four seats on Philippine Airlines through Expedia:

- Expedia advertises **$725/person** ("$2,899.96 one way for 4 travelers").
- The receipt charges **$724.99/person** plus **Trip Protection Plus $273.76** ($68.44/person).
- Total charged: **$3,173.72**.
- Expedia gives an **itinerary number**; the airline gives a separate **confirmation code**.

The flight booking form (`BookingForm`) only has confirmation number, loyalty program, notes, and the per-person
price grid. It can't record the booking site, the site itinerary number, the advertised price, or the protection plan,
so the booking total is $273.76 short of what was paid.

## Decisions

- Add-ons are a **named list**, each with a **per-person cash price**, charged for every traveler on the booking.
- The advertised price is **one per-person price for the whole booking** (cash and/or points), stored in the existing
  `advertised_price_cash` / `advertised_price_points` columns. `bookingMoneyLine` already renders it as
  "Advertised $X/person".
- Booking site and site itinerary number reuse the existing `booking_site` / `site_itinerary_number` columns.

## 1. Data and API

### Migration

`server/migrations/migrations/20261203_01_booking_addons.cjs` creates:

```sql
CREATE TABLE booking_addons (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  price_cash REAL NOT NULL,      -- per person
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_booking_addons_booking ON booking_addons(booking_id);
```

`down` drops the table. `server/db.ts` (test schema) gets the same table.

### Shape

```ts
interface BookingAddon { label: string; priceCash: number }   // per person
Booking.addons: BookingAddon[]                                 // always present, [] when none, in sort order
```

`addons` is accepted by `POST /bookings`, `PUT /bookings/:id`, rebook (`booking.addons`), and mark-as-booked.
When present it **replaces** the whole list (same as `journeyPrices`); when absent the list is unchanged.

### Validation (`server/utils/bookingAddons.ts`)

- `addons` must be an array of objects.
- `label`: string, trimmed, 1–100 characters → "Each add-on needs a name".
- `priceCash`: finite number ≥ 0 → "Add-on amounts must be 0 or more".
- At most 20 add-ons.
- Only allowed when the booking's kind is `flight` → "Add-ons are only for flight bookings".

### Dues

A flight booking's dues become:

```
dueAtBookingCash = journeyDues(prices, travelers).cash + Σ addon.priceCash × travelers.length
```

rounded to cents, `null` only when there are no cash prices and no add-ons. Points are unchanged.

This applies in `BookingRepository.recomputeDues` (stored dues) **and** in the route helpers that pre-compute dues
to validate the first payment (`checkJourneyPrices` result / `duesAfterUpdate`), so a first payment of $3,173.72
is accepted. A shared `addonDues(addons, travelerCount)` helper keeps the math in one place.

Changing travelers re-derives dues with the new traveler count (existing behaviour extends naturally).

## 2. Flight booking form (`BookingForm`)

### Booking section

| Field | Notes |
|---|---|
| Booking site | `Autocomplete` with `FLIGHT_BOOKING_SITES` (Expedia, Direct, Google Flights, Priceline, Kayak, Chase Travel, Amex Travel, Capital One Travel) in `bookingLabels.ts` |
| Site itinerary # | Hidden for a new planned booking (like confirmation) |
| Airline confirmation # | Renamed from "Confirmation number" |
| Loyalty program | Unchanged |

### Price section

1. **Advertised per person** — cash and points inputs.
2. The existing **Price per person** grid (`JourneyPriceGrid`).
3. **Add-ons per person** (`BookingAddonsEditor`): each row is Name + Cash/person + remove button; "+ Add-on" appends
   an empty row. Blank rows (no name and no amount) are dropped on save; a row with only one of the two is an error.
4. Total line includes add-ons: `Total (4 travelers): $3,173.72`.
5. Comparison hint, shown when an advertised cash price and a fare are both present:
   `Fare $724.99/person vs advertised $725.00 (−$0.01)`. Fare/person = sum of the journey default cash prices.

The first-payment default (`FirstPaymentFields`) uses the dues including add-ons.

Pure helpers in `client/src/utils/bookingAddons.ts`: `addonDraftsFrom(booking)`, `validateAddonDrafts`,
`addonPayload`, `addonTotal(addons, travelerCount)`, `fareComparison(...)`.

### Rebook and mark as booked

`RebookModal` and `MarkBookedModal` render the flight branch of `NewBookingFields`, which today repeats the
confirmation/loyalty inputs and the grid. A shared `FlightBookingFields` component (booking section, advertised price,
`JourneyPriceGrid`, add-ons editor, total and comparison) is used by both `BookingForm` and `NewBookingFields`, so all
three flows offer the same fields. `FlightBookingDraft` (`newBookingDraft.ts`) gains `bookingSite`,
`siteItineraryNumber`, `advertisedCash`, `advertisedPoints`, and `addons`; `newBookingDraft` pre-fills them from the
booking (rebook clears the itinerary # like it clears the confirmation), `newBookingDues` includes add-ons, and the
lifecycle payload sends them.

## 3. Display

- `BookingBlock`: under the money line, one line per add-on: `Trip Protection Plus $68.44/person`.
- `BookingBlock` header and the flight rows' `confirmation` show `siteItineraryNumber / confirmationNumber`
  (same format as stays and cars), with the booking site as a dimmed prefix in `BookingBlock`
  (e.g. "Expedia · 7212345 / PR ABC123").

## 4. Testing

- Server: add-on validation errors; create/update/rebook round-trip of `addons`; dues include add-ons × travelers
  (the $3,173.72 example); changing travelers re-derives; first payment equal to the add-on-inclusive total is accepted;
  add-ons rejected on a stay booking; migration up/down.
- Client: add-on helpers; `BookingForm` sends `bookingSite`, `siteItineraryNumber`, `advertisedPriceCash`, `addons`;
  total line and fare comparison; `BookingBlock` add-on and itinerary display; rebook/mark-as-booked drafts pre-fill
  and send add-ons (itinerary # cleared on rebook only).
- Docs: `client/src/APIUsage.md` and `client/src/components/ComponentUsage.md` list the new helpers/components.

## Out of scope

- Points-priced add-ons and per-traveler add-on overrides.
- Add-ons on stays, cars, and activities.
- Price-drop tracking against the advertised price.
