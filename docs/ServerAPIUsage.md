# Server API Usage Map

Generated on 2025-12-30

This document maps server routes implemented in `server/routes.ts` to their purpose and the corresponding client helper (if any) exported from `client/src/api.ts`. Routes that are not used by the client are flagged as **UNUSED**.

---

## Templates

- POST /templates
  - Purpose: Create a new template for a family.
  - Client helper: `createTemplate`

- GET /templates/:familyId
  - Purpose: List templates for a family.
  - Client helper: `getTemplates`

- GET /template/:id
  - Purpose: Get a single template by id.
  - Client helper: `getTemplate`

- PUT /template/:id
  - Purpose: Update a template and enqueue propagation to assigned packing lists.
  - Client helper: `updateTemplate`

- DELETE /template/:id
  - Purpose: Soft-delete a template.
  - Client helper: `deleteTemplate`

- POST /template/:id/categories/:categoryId
  - Purpose: Assign a category to a template.
  - Client helper: `assignCategoryToTemplate`

- DELETE /template/:id/categories/:categoryId
  - Purpose: Remove a category from a template.
  - Client helper: `removeCategoryFromTemplate`

- POST /template/:id/items/:itemId
  - Purpose: Assign an item to a template (synchronously propagates to lists).
  - Client helper: `assignItemToTemplate`

- DELETE /template/:id/items/:itemId
  - Purpose: Remove an item from a template.
  - Client helper: `removeItemFromTemplate`

- POST /template/:id/sync-items
  - Purpose: Replace template item set with provided `itemIds` list.
  - Client helper: `syncTemplateItems`

- GET /template/:id/categories
  - Purpose: List categories assigned to a template.
  - Client helper: `getCategoriesForTemplate`

- GET /template/:id/items
  - Purpose: List items assigned to a template.
  - Client helper: `getItemsForTemplate`

- GET /template/:id/expanded-items
  - Purpose: Get categories + items (expanded view) for a template.
  - Client helper: `getExpandedItemsForTemplate`

---

## Items

- POST /items
  - Purpose: Create a master item for a family.
  - Client helper: `createItem`

- GET /items/:familyId
  - Purpose: List master items for a family.
  - Client helper: `getItems`

- PUT /items/:id
  - Purpose: Update an item (name, isOneOff).
  - Client helper: `updateItem`

- DELETE /items/:id
  - Purpose: Soft-delete an item and remove related packing-list rows.
  - Client helper: `deleteItem`

- GET /items/:itemId/categories
  - Purpose: List categories an item belongs to.
  - Client helper: `getCategoriesForItem`

- GET /categories/:categoryId/items
  - Purpose: List items in a category.
  - Client helper: `getItemsForCategory`

- GET /items/:itemId/members
  - Purpose: List members assigned to an item.
  - Client helper: `getMembersForItem`

- GET /items/:itemId/edit-data
  - Purpose: Return aggregated edit-data used by the item editor (categories, members, whole-family state).
  - Client helper: `getItemEditData`

- GET /items/:itemId/whole-family
  - Purpose: Return whole-family assignment (404 if none).
  - Client helper: `isAssignedToWholeFamily`

- POST /items/:itemId/members/:memberId
  - Purpose: Assign an item to a member and broadcast updates.
  - Client helper: `assignToMember`

- DELETE /items/:itemId/members/:memberId
  - Purpose: Remove an item assignment from a member and broadcast updates.
  - Client helper: `removeFromMember`

- POST /items/:itemId/whole-family/:familyId
  - Purpose: Assign item to whole family.
  - Client helper: `assignToWholeFamily`

- DELETE /items/:itemId/whole-family
  - Purpose: Remove whole-family assignment.
  - Client helper: `removeFromWholeFamily`

- PUT /items/:id/checked
  - Purpose: Legacy endpoint to set a single `checked` flag on an item.
  - Client helper: `setChecked`

- POST /items/:itemId/categories/:categoryId
  - Purpose: Assign item -> category.
  - Client helper: `assignItemToCategory`

- DELETE /items/:itemId/categories/:categoryId
  - Purpose: Remove item -> category.
  - Client helper: `removeItemFromCategory`

---

## Categories

- POST /categories
  - Purpose: Create a category for a family.
  - Client helper: `createCategory`

- GET /categories/:familyId
  - Purpose: List categories for a family.
  - Client helper: `getCategories`

- PUT /categories/:id
  - Purpose: Update a category name.
  - Client helper: `updateCategory`

- DELETE /categories/:id
  - Purpose: Soft-delete a category.
  - Client helper: `deleteCategory`

- PUT /categories/:familyId/order
  - Purpose: Update category ordering for a family.
  - Client helper: `updateCategoryOrder`

---

## Packing Lists

- GET /families/:familyId/packing-lists
  - Purpose: List packing lists for family (with member ids and `trip_destination` summary attached).
  - Client helper: `getFamilyPackingLists`

- POST /families/:familyId/packing-lists
  - Purpose: Create a packing list for a family (optionally populate from template). The list gets its own dateless trip with one destination named after the list.
  - Client helper: `createPackingList`

- GET /packing-lists/:id
  - Purpose: Fetch detailed packing list with items, checks, not_needed rows, template ids and `trip_destination` (trip context with all destinations, or null).
  - Client helper: `getPackingList`

- POST /packing-lists/:id/populate-from-template
  - Purpose: Populate an existing list from a template and reconcile items.
  - Client helper: `populatePackingListFromTemplate`

- PUT /packing-lists/:id
  - Purpose: Update packing list metadata (name, template assignments, memberIds, etc.). With `memberIds` on a destination list, enforces the one-destination-per-person rule (409 `member_in_other_destination`). A `name` on a destination list renames the destination; the stored list name becomes its label ("<trip> · <destination>", or the trip name when they match).
  - Client helper: `updatePackingList`

- DELETE /packing-lists/:id
  - Purpose: Delete a packing list. If it is its trip's only destination, the whole trip is deleted (as `DELETE /trips/:tripId`). Otherwise its destination is deleted with the list (`deleteList`).
  - Client helper: `deletePackingList`

- POST /packing-lists/:id/items
  - Purpose: Add an item to the packing list (master item or one-off creation).
  - Client helper: `addItemToPackingList`

- DELETE /packing-lists/:listId/items/:itemId
  - Purpose: Remove a packing-list item (accepts packing_list_item id or master item id).
  - Client helper: `deletePackingListItem`

- PATCH /packing-lists/:listId/items/:itemId/check
  - Purpose: Toggle/set per-user checked state for a packing-list item.
  - Client helper: `togglePackingListItemCheck`

- PATCH /packing-lists/:listId/items/:itemId/not-needed
  - Purpose: Set not-needed flag per-member or legacy whole-item flag.
  - Client helpers: `setPackingListItemNotNeeded`, `setPackingListItemNotNeededForMember`

- POST /packing-lists/:listId/items/:packingListItemId/promote
  - Purpose: Promote a one-off to a master item and (optionally) create a template.
  - Client helper: `promotePackingListOneOff`

- POST /packing-lists/:listId/items/:pliId/move
  - Purpose: Move a shared (whole-family) item to another destination list of the same trip; merges with an existing row for the same master item. 400 for personal items or lists from different trips.
  - Client helper: `movePackingListItem`

---

## Trips

- GET /trips
  - Purpose: The family's trips, including dateless ones.
  - Client helper: `tripApi.listTrips`

- POST /trips
  - Purpose: Create a trip. Only `name` is required; dates are optional. The trip starts with one destination named after it, with `memberIds` (default: every family member).
  - Client helper: `tripApi.createTrip`

- PUT /trips/:tripId
  - Purpose: Update a trip. A rename also renames any destination that had the trip's old name, then renames the destination lists to their new labels.
  - Also accepts `defaultCurrency` (3-letter code, uppercased, or null; 400 "defaultCurrency must be a 3-letter currency code"). Trip responses include it. New manual expenses open in it until the trip has a manual row.
  - Client helper: `tripApi.updateTrip`

- DELETE /trips/:tripId
  - Purpose: Delete a trip with its destinations and their lists.
  - Client helper: `tripApi.deleteTrip`

- POST /trips/:tripId/copy
  - Purpose: Body `{ name, includeOneOffs }`. Creates a dateless trip with a copy of every destination and its list (members, item groups, unchecked items; one-off items only with `includeOneOffs`). Returns 201 `{ trip, destinations }`.
  - Client helper: `tripApi.copyTrip`

- POST /trips/:tripId/elements, PUT /trips/:tripId/elements/:elementId
  - Purpose: Create/update a trip element. For `elementType: 'hotel'`, `typeSpecificData` carries `address`, `phone`, `website`, `checkInDate`, `checkInTime`, `checkOutDate`, `checkOutTime`, `destinationId` (must belong to the trip, else 404), `amenities` (property amenities: `breakfast`, `pool`, `hot_tub`, `parking`, `wifi`, `laundry`, `airport_shuttle`, `gym`) and `otherAmenities`. Check-in and check-out dates are required on create; check-out must be after check-in. A hotel body may include `booking` (`confirmationNumber`, `loyaltyProgramId`/`loyaltyProgramName`, `bookingSite`, `siteItineraryNumber`, `advertisedRateCash/Points`, `advertisedPriceCash/Points`, `rateNotes`, `advertisedIncludesTaxes`, `dueAtBookingCash/Points`, `dueLaterCash`, `dueLaterNotes`, `payAt`, `refundability`, `cancelBy`, `cancellationPolicy`, `coupons`); it creates or updates the stay's single booking in the same transaction. `rateNotes` (the rate options picked on the site, e.g. "Breakfast buffet +$18/nt · Pay now") is a string or null, trimmed, blank → null (400 "Rate options must be text" otherwise). `payAt` (`'booking' | 'checkin'`, default `'booking'`, else 400) and `advertisedIncludesTaxes` are still accepted and returned for compatibility; the client no longer sends or shows them. On create only, a hotel body may also include `firstTransaction` (see **First payment** below), written atomically with the stay. Elements return the stay as `hotelDetails` (plus `destinationName`), `rooms` and `bookingId` (the active booking when the stay has several), plus `dismissedAt`. On create, `booking.status` may be `'planned'` (default `'booked'`; `firstTransaction` is then rejected with 400). On update, `booking` is rejected with 400 when the stay's booking is cancelled.
  - Car rentals (`elementType: 'car_rental'`) work like stays: one booking per car, created/updated in the same transaction (same `booking` and, on create, `firstTransaction`); `name` is the rental company. `typeSpecificData` carries `carClass` (`economy`, `compact`, `midsize`, `standard`, `fullsize`, `premium`, `luxury`, `suv_compact`, `suv_midsize`, `suv_standard`, `suv_fullsize`, `minivan`, `pickup`, `convertible`, `mystery` = agent's choice, `other`), `exampleModel`, `pickupDate` / `returnDate` (required on create, `YYYY-MM-DD`), `pickupTime` / `returnTime` (`HH:mm`), `pickupLocationType` / `returnLocationType` (`on_airport`, `shuttle`, `non_airport`), `pickupAirportCode` / `returnAirportCode` (3–4 letters, stored uppercase), `pickupAddress`, `pickupPhone`, `returnSameAsPickup` (boolean, default true; while true the return location fields are cleared), `returnAddress`, `returnPhone`, `actualMakeModel`, `actualColor`, `actualPlate`, `destinationId` (must belong to the trip, else 404) and `drivers` (`[{ participantId, isPrimary }]`, optional, at most one primary, trip travelers only (404 "Traveler not found"); when sent it replaces the list). The return must be after the pickup (400 "Return must be after pickup"); updates are checked against the stored dates. Elements return the car as `carRentalDetails` (plus `destinationName`) and `bookingId`. Deleting a traveler removes them from the drivers; deleting a destination clears `destinationId`.
  - For `elementType: 'activity'`, `name` is required (400 "Name is required") and `typeSpecificData` carries `kind` (`ticket | reservation | tour`, default `ticket`), `locationName`, `address`, `startDate` (required, `YYYY-MM-DD`), `startTime` (`HH:MM`), `endDate` (not before `startDate`), `endTime` (not before `startTime` on the same day), `durationValue` (> 0; whole number for days) and `durationUnit` (`hours | days`), `quantity` (whole number ≥ 1), `sourceType` (`direct | website | app | phone | other`) and `website`. Every activity has exactly one booking, created with the element in the same transaction from `booking` (the stay booking fields plus `status` `planned | booked`, `travelerIds` and `journeyPrices`). `journeyPrices` uses `"__self__"` as the `elementId` on create (the real id is also accepted on update); when present, the due at booking is computed from it and `dueLaterCash` / `dueLaterNotes` are kept; an empty array means "use the dues in the body". `firstTransaction` is accepted on create for booked activities. On update, `booking.status` is rejected (400 "Use the booking actions to change status") and `booking` is rejected on a cancelled booking. Elements return `activityDetails` and `bookingId`.
  - Client helper: `tripApi.createElement`, `tripApi.updateElement`

- POST /trips/:tripId/bookings, PATCH /trips/:tripId/bookings/:id
  - Purpose: Bookings for flights, a hotel stay, a car rental or an activity. A booking links either flights, exactly one hotel, exactly one car rental or exactly one activity (400 otherwise). A stay, car rental or activity has at most one active booking (400 "This stay already has a booking" / "This car rental already has a booking" / "This activity already has a booking"). Stay and car bookings carry no travelers: stay travelers belong to rooms (400 "Stay travelers are set on rooms") and car drivers to the car (400 "Car drivers are set on the car rental"). All bookings accept the money fields listed above (including `rateNotes` and `payAt`); `coupons` is a full replacement. `POST` also accepts `firstTransaction` (create only; see **First payment** below; written atomically with the booking). Activity bookings may carry travelers (optional) and `journeyPrices` for the activity itself. Only flight bookings require travelers; 409 when a traveler is already in another active booking for the same element (cancelled bookings are ignored).
  - Loyalty: bookings take `loyaltyProgramId` **or** `loyaltyProgramName` (create-on-save, as for transactions) and return `loyaltyProgramId` and `loyaltyProgramName`. The old `loyaltyProgram` text field is gone. Duplicating a stay or car rental, and rebooking, keep the original's program even when it has since been archived.
  - Category: flight, stay and car-rental bookings are categorised Flight, Lodging and Transit automatically and reject `categoryId` (400 "Category is set automatically for this booking"). Activity bookings (here and in the activity element's `booking` body) accept `categoryId` (an active family category other than Cash withdrawal, else 400 "Unknown category"; `null` = Uncategorized); without one, a new activity booking gets its kind's default (ticket → Tickets, tour → Activities / Entertainment, reservation → Food) and a rebook keeps the replaced booking's category. Linking an activity booking to a non-activity element clears its stored category. Bookings return `categoryId`.
  - `POST` also accepts `status` (`'planned' | 'booked'`, default `booked`; `firstTransaction` is rejected for `planned`) and `journeyPrices` (flights only): `[{ elementId, priceCash, pricePoints, travelerPrices?: [{ participantId, priceCash, pricePoints }] }]`. When `journeyPrices` is sent, the dues are recomputed from it (Σ journeys × travelers of override ?? default; `dueLaterCash` cleared; `payAt = 'booking'`).
  - `PATCH` accepts `journeyPrices`; sending it recomputes the dues. Changing `elementIds` / `travelerIds` (or linking/unlinking an element or adding/removing a traveler) on a priced flight prunes the prices of removed flights/travelers and recomputes the dues. It rejects `status` (use the actions below). Cancelled bookings accept only `notes`. Link/unlink element and add/remove traveler return 400 on cancelled bookings.
  - Bookings are returned with `status` (`planned | booked | cancelled`), `replacesBookingId`, `cancelledAt`, `journeyPrices`, `refundedCash`, `refundedPoints`. `actualTotalCash` / `actualTotalPoints` are net (payments − refunds). `currentConfirmationNumber` was removed.
  - Client helper: `tripApi.createBooking`, `tripApi.updateBooking`

- First payment (`firstTransaction`)
  - Accepted on stay and car rental create (`POST /trips/:tripId/elements`), `POST /trips/:tripId/bookings`, `POST …/bookings/:id/book` and `POST …/bookings/:id/rebook` (inside `booking`). Rejected with 400 for planned bookings.
  - Body `{ transactionDate: 'YYYY-MM-DD', paymentMethodId? | paymentMethodName?, amountCash?, amountPoints? }`.
  - Without amounts, the payment is the booking's due at booking (400 "Nothing is due at booking" when that is 0).
  - When `amountCash` or `amountPoints` is present (null counts as present), those amounts are recorded instead; a missing or null part counts as 0, and the total may be more or less than the due at booking. 400 "Payment amount must be 0 or more" (cash not a finite number ≥ 0), "Payment points must be a whole number, 0 or more", or "Enter a payment amount" (both 0).

- POST /trips/:tripId/bookings/:id/cancel
  - Purpose: Body `{ cancelledAt, refund?: { amountCash, amountPoints, transactionDate?, paymentMethodId? | paymentMethodName?, notes? } }`. Booked bookings only (else 400); refund ≤ net paid (400 "Refund is more than was paid"). Returns the booking.

- POST /trips/:tripId/bookings/:id/uncancel
  - Purpose: Back to booked. 400 when the booking is not cancelled; 409 when it was rebooked, when the stay, car rental or activity has another active booking, or on a traveler conflict.

- POST /trips/:tripId/bookings/:id/rebook
  - Purpose: Body `{ cancel: <as cancel>, booking: { …booking fields, travelerIds? (flights), journeyPrices?, firstTransaction? } }`. Cancels the booking and creates its replacement (same flights/stay/car rental, `replacesBookingId`) in one transaction. 201 with the new booking; 409 if already rebooked. `status` and `elementIds` are rejected; `travelerIds` must be unique strings (400 otherwise). The new booking starts empty, so its dues come from the body (or from `journeyPrices`). The first payment is the new booking's due at booking unless `firstTransaction` carries amounts.

- POST /trips/:tripId/bookings/:id/book
  - Purpose: Planned → booked (400 otherwise). Body is booking fields plus optional `travelerIds` (flights), `journeyPrices` and `firstTransaction`. Fields are merged over the booking's current values, and (unless `firstTransaction` carries amounts) the first payment is the due at booking after the update: `dueAtBookingCash` / `dueAtBookingPoints` sent in the body replace the current ones field by field; when `travelerIds` changes on a flight with per-person prices, dues are re-derived from those prices. Duplicate or non-string `travelerIds` → 400. Returns the booking.
  - Whenever a booking becomes booked (created as booked, uncancel, `book`, a rebook's new booking) the linked elements' `dismissedAt` is cleared; so is it when flights are added to a booked booking (`PATCH` `elementIds`, link element).

- DELETE /trips/:tripId/elements/:elementId
  - Purpose: Soft-deletes the element; in the same transaction the dues of non-cancelled priced bookings linked to it are recomputed from the remaining flights (bookings without price rows keep their stored dues). 204.

- POST /trips/:tripId/elements/:elementId/dismiss, POST …/restore
  - Purpose: Set/clear `dismissedAt` ("Not booking this"). Dismiss is 409 when a linked booking is booked. Return the element.

- POST /trips/:tripId/elements/:elementId/duplicate
  - Purpose: Stays and car rentals only (400 otherwise). Copies the name, notes, hotel details and rooms (including each room's `travelerIds`) or the car details and drivers (not the actual car: `actualMakeModel`, `actualColor`, `actualPlate`), plus the price fields, into a new element with a planned booking. Confirmation/itinerary numbers, booking notes, coupons and payments are not copied. 201.

- GET /trips/:tripId/transactions, POST …/transactions, PATCH …/transactions/:id, DELETE …/transactions/:id
  - Purpose: The trip ledger. GET returns every transaction on the trip (booking payments/refunds and manual rows) sorted by date, then creation, as `TripTransaction`: `{ id, tripId, bookingId, elementId, kind, item, label, categoryId, categoryName, categorySource, categoryEditable, amountCash, amountPoints, loyaltyProgramId, loyaltyProgramName, transactionDate, notes, paymentMethodId, paymentMethodNickname, paymentMethodIsCash, foreignCurrency, foreignAmount, exchangeRate, fxFeeCash, otherFeesCash, otherFeesLabel, withdrawalMode, cost, createdAt, updatedAt }`. `label` is the item, or the booking's element names joined with " + " (else `Booking <confirmation>` / `Booking`); `elementId` is the booking's first live element (for "Open booking"; null when every linked element was deleted — payments of deleted elements stay in the ledger and keep their category and, absent live elements, the deleted elements' names); `categorySource` is `'booking'` or `'custom'`; `categoryEditable` is true for manual expenses and for payments/refunds of activity bookings (every linked element is an activity), false for withdrawals and flight, stay and car-rental bookings; `categoryName` is 'Uncategorized' for an activity booking without a category; `cost` is amount + fees with the sign applied (a tracked withdrawal costs only its fees; refunds are negative).
  - POST creates a manual row: `kind` `'expense' | 'withdrawal'` (else 400 "kind must be 'expense' or 'withdrawal'"), `item` (1–120 chars), `categoryId` for expenses (an active family category other than Cash withdrawal, else 400 "Unknown category"; withdrawals always get Cash withdrawal), `withdrawalMode` for withdrawals (new ones are always `'track'`; `'spend'` is rejected with 400 "New withdrawals always track cash"; a withdrawal needs a positive USD amount, or a pending foreign amount, and has no points), plus the money fields below. Points on a manual row need a loyalty program (400 "Choose a loyalty program for the points"). `transactionDate` defaults to today.
  - PATCH updates any row on the trip, merged over its stored values; `kind` cannot change. Booking rows reject `item` (400 "Booking transactions take their name and category from the booking"). `categoryId` on a booking row sets the **booking's** category (so every payment/refund of that booking moves) in the same DB transaction: allowed only when `categoryEditable` (else 400 "Category is set automatically for this booking"); `null` = Uncategorized; otherwise an active family category other than Cash withdrawal, or the booking's current (possibly archived) one (else 400 "Unknown category"). DELETE returns 204. 404 "Transaction not found" when the row is not on the trip.
  - Money fields (both route families): `amountCash`, `amountPoints`, `transactionDate`, `notes`, `paymentMethodId` **or** `paymentMethodName`, `loyaltyProgramId` **or** `loyaltyProgramName` (a name matching no active entry case-insensitively creates one in the same DB transaction; both id and name → 400), `foreignCurrency` (3-letter ISO, stored uppercase), `foreignAmount` (> 0) and `exchangeRate` (USD per 1 unit, > 0, rounded to 6 decimals) — all three or none (a manual row may leave out the rate and USD amount while USD pending, see above), and `|amountCash| ≈ foreignAmount × exchangeRate` within `0.01 + foreignAmount × 1e-6 + 0.005 × exchangeRate` (400 otherwise; foreign amounts are recorded to cents, so the product can drift by half a cent of foreign currency) — `fxFeeCash`, `otherFeesCash` (≥ 0) and `otherFeesLabel` (≤ 60 chars).
  - Receipt-first fields (manual rows): `needsAttention` (manual flag), `includedTip` (expenses, ≥ 0, in the row's currency, informational), `atmFeeForeign` (withdrawals, in the row's currency), `bankFeeCash` (USD), `fxFeeRefund` / `atmFeeRefund` / `bankFeeRefund` (`'none' | 'expected' | 'refunded'`; when omitted they default from the payment method's refund flags, for a fee above 0). POST also takes `parentTransactionId` (add a tip to that expense) or `tip: { amount, paidWith: 'separate' | 'cash' }` (create the expense and its tip together). Tips reject `item` and `categoryId` (they copy the parent's); one tip per expense; no tip on a tip. Deleting an expense deletes its tip.
  - USD pending: a manual row may have `foreignCurrency` + `foreignAmount` with `exchangeRate` null and `amountCash` 0. A Cash-paid foreign expense with no rate is priced at read time from the trip's tracked withdrawals in that currency (latest on or before its date, else the earliest after, else the starting cash rate); `rateSource` is `'cash'`. New withdrawals are always `track`; the mode can't change.
  - Response adds `usdPending`, `pendingForeign`, `rateSource`, `needsAttention` (manual flag or USD pending), `needsAttentionManual`, `parentTransactionId`, `tipTransactionId`, `includedTip`, `atmFeeForeign`, `atmFeeCash`, `bankFeeCash`, the three refund statuses and `feesAwaitingRefund: { usd, foreign }`, `estimatedUsd`, `estimatedRate` and `estimatedRateSource` (`'nearby'` | `'trip'`) while USD is pending. `cost` includes the estimate; `usdPending` and `needsAttention` are unchanged. `cost` leaves out fees whose refund is expected or done.
  - Client helper: `tripApi.listTripTransactions`, `tripApi.createTripTransaction`, `tripApi.updateTripTransaction`, `tripApi.deleteTripTransaction`

- GET /trips/:tripId/bookings/:bookingId/transactions, POST …/transactions, PATCH …/transactions/:id, DELETE …/transactions/:id
  - Purpose: A booking's payments and refunds, in the `TripTransaction` shape above. POST/PATCH accept the money fields above, and `categoryId` with the booking-row rule above. POST also accepts `kind` (`'payment' | 'refund'`, default payment; else 400); `kind` cannot change on PATCH; refund amounts are sent and returned positive (stored negative). Points without a loyalty program use the booking's program (null when the booking has none — shown as "Unknown program"). `confirmationNumber` was removed from transactions.
  - Client helper: `tripApi.listBookingTransactions`, `tripApi.addBookingTransaction`, `tripApi.updateBookingTransaction`, `tripApi.deleteBookingTransaction`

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

- GET /trips/:tripId/estimated-rates, PUT /trips/:tripId/estimated-rates/:currency, DELETE /trips/:tripId/estimated-rates/:currency
  - Purpose: Trip fallback rates (USD per 1 unit, `{ currency, rate }`) used to estimate rows with no USD value when no same-currency transaction has an entered rate. PUT takes `{ rate }` (> 0) and returns the list; DELETE returns 204.
  - Client helpers: `tripApi.listEstimatedRates`, `setEstimatedRate`, `deleteEstimatedRate`

- POST /trips/:tripId/elements/:elementId/rooms, PUT /trips/:tripId/rooms/:roomId, DELETE /trips/:tripId/rooms/:roomId
  - Purpose: Rooms of a hotel stay: `roomType`, `beds`, `description`, `amenities` (room amenities: `fridge`, `microwave`, `kitchenette`, `jetted_tub`, `balcony`), `otherAmenities`, `travelerIds`. 400 when the element is not a hotel or a field is invalid; 409 when a traveler is already in another room of the stay. Create returns 201, delete 204.
  - Client helper: `tripApi.createRoom`, `tripApi.updateRoom`, `tripApi.deleteRoom`

---

## Payment Methods

Family-scoped nicknames (e.g. "Southwest CC - 1234"); any signed-in family member may manage them.

- GET /payment-methods?includeArchived=1
  - Purpose: The family's methods sorted by nickname (active first) as `{ id, nickname, archived, isCash, refundsFxFees, refundsAtmFees, refundsBankFees, transactionCount, createdAt, updatedAt }`; archived omitted unless `includeArchived=1`. Each family has one built-in Cash method (`isCash`), created on first use; it cannot be renamed, archived or deleted (400 "The Cash payment method can't be changed").
  - Client helper: `paymentMethodApi.list`

- POST /payment-methods
  - Purpose: Body `{ nickname }` (trimmed, 1–60 chars). 201 with the method; 400 invalid nickname; 409 duplicate active nickname (case-insensitive).
  - Client helper: `paymentMethodApi.create`

- PATCH /payment-methods/:id
  - Purpose: Body `{ nickname?, archived?, refundsFxFees?, refundsAtmFees?, refundsBankFees? }`. Rename and/or archive/unarchive, or set which fees the method refunds (new rows default those fees to "refund expected"; the Cash method can't set them, 400); 409 when the result duplicates an active nickname; 404 outside the family.
  - Client helper: `paymentMethodApi.update`

- DELETE /payment-methods/:id
  - Purpose: 204 when unused; 409 "Payment method is used by N transactions. Archive it instead." otherwise.
  - Client helper: `paymentMethodApi.remove`

---

## Expense Vendors

- GET /expense-vendors
  - Purpose: Previous manual expense names across the family's trips, for the vendor type-ahead: `[{ name, categoryId, paymentMethodId, count, lastUsedAt }]`, most recently used first; case-insensitive duplicates are merged (latest spelling wins); tips and "Unrecorded cash spending" are left out; archived category or method come back as null.
  - Client helper: `expenseVendorApi.list`

---

## Loyalty Programs

Family-scoped programs (e.g. "World of Hyatt"); any signed-in family member may manage them.

- GET /loyalty-programs?includeArchived=1
  - Purpose: Sorted by name (active first) as `{ id, name, archived, usageCount, createdAt, updatedAt }` (`usageCount` = bookings + transactions using it); archived omitted unless `includeArchived=1`.
  - Client helper: `loyaltyProgramApi.list`
- POST /loyalty-programs — body `{ name }` (1–60 chars); 409 "A loyalty program with that name already exists". Client helper: `loyaltyProgramApi.create`
- PATCH /loyalty-programs/:id — body `{ name?, archived? }`; same 409. Client helper: `loyaltyProgramApi.update`
- DELETE /loyalty-programs/:id — 204 when unused; 409 "Loyalty program is used N times. Archive it instead." Client helper: `loyaltyProgramApi.remove`

---

## Expense Categories

Family-scoped, ordered categories. Seeded per family on first use: Flight, Lodging, Transit, Food, Parking, Gas, Activities / Entertainment, Tickets, Gifts / Shopping, Fees, Cash withdrawal, Other. Flight, Lodging, Transit and Cash withdrawal are built-in (`systemKey`): they can be reordered but not renamed, archived or deleted (400 "Built-in categories can't be changed").

- GET /expense-categories?includeArchived=1
  - Purpose: Sorted by position as `{ id, name, position, systemKey, archived, transactionCount, createdAt, updatedAt }` (`transactionCount` = transactions + bookings using it); archived omitted unless `includeArchived=1`.
  - Client helper: `expenseCategoryApi.list`
- POST /expense-categories — body `{ name }` (1–40 chars), appended at the end; 409 "A category with that name already exists". Client helper: `expenseCategoryApi.create`
- PATCH /expense-categories/:id — body `{ name?, archived?, position? }` (`position` is the 0-based index in the full list; it moves the category, shifting the others). Client helper: `expenseCategoryApi.update`
- DELETE /expense-categories/:id — 204 when unused; 409 "Category is used by N transactions. Archive it instead." Client helper: `expenseCategoryApi.remove`

---

## Trip Destinations

- GET /trips/:tripId/destinations
  - Purpose: Destinations of a trip ordered by position, each `{ id, tripId, name, color, position, packingListId, memberIds }`.
  - Client helper: `tripApi.listDestinations`

- POST /trips/:tripId/destinations
  - Purpose: Create a destination with a new list (or adopt `packingListId`, which must have no trip or be the only destination of a dateless "shell" trip — no dates, elements, bookings, locations, guests or other lists; otherwise 400 `list_in_other_trip`), set members, add item groups. 409 `member_in_other_destination` when a person is already in another destination, unless `moveFrom: true`, which moves them with their items. `sharedItemsTo: 'existing' | 'new'` (only used when the trip had one destination) decides where whole-family items go.
  - Client helper: `tripApi.createDestination`

- PUT /trips/:tripId/destinations/:destinationId
  - Purpose: Rename, recolor, reorder or change members (same 409 rule; `moveFrom: true` moves people with their items; 400 `would_empty_destination` if that would leave another destination with nobody). Renaming updates the list name to the label.
  - Client helper: `tripApi.updateDestination`

- DELETE /trips/:tripId/destinations/:destinationId
  - Purpose: Remove a destination atomically. Body `{ moveSharedItemsTo?, deleteList? }`; 409 `last_destination` when it is the trip's only destination; 409 `destination_has_items` when the list has items and neither is given. A kept list moves into its own new trip. Stays that pointed at the destination keep their data and have `destinationId` cleared.
  - Client helper: `tripApi.deleteDestination`

- POST /trips/:tripId/split
  - Purpose: Kept for old clients. Split a list into destinations in one transaction on the shared move logic (personal items follow their people with their checks; shared items go to the chosen destination). Returns `{ destinations, skippedCount }`.
  - Client helper: `tripApi.splitList`

---

## Families & Members

- GET /families
  - Purpose: List all families (SystemAdmin only).
  - Client helper: `getFamilies`

- GET /families/:id
  - Purpose: Get family + members.
  - Client helper: `getFamily`

- POST /families
  - Purpose: Create a family (SystemAdmin only); seeds templates for the new family.
  - Client helper: `createFamily`

- DELETE /families/:id
  - Purpose: Soft-delete a family (SystemAdmin only).
  - Client helper: `deleteFamily`

- POST /families/:familyId/members
  - Purpose: Create a family member (optionally with login credentials).
  - Client helper: `createFamilyMember`

- PUT /families/:familyId/members/:memberId
  - Purpose: Update family member metadata.
  - Client helper: `editFamilyMember`

- POST /families/:familyId/members/:memberId/reset-password
  - Purpose: Reset a member's password (SystemAdmin or FamilyAdmin).
  - Client helper: `resetFamilyMemberPassword`

- PUT /families/:familyId/members/order
  - Purpose: Update ordering/positions of family members.
  - Client helper: `updateFamilyMemberOrder`

- PATCH /families/:familyId/active-packing-list
  - Purpose: Set the active packing list for the family.
  - Client helper: `setActivePackingList`

---

## Users & Auth

- POST /login
  - Purpose: Authenticate and return a JWT token + role.
  - Client helper: `login`

- POST /logout
  - Purpose: Server-side logout endpoint (no-op). **UNUSED** by client — client clears token locally.

- POST /change-password
  - Purpose: Change password for a user (self).
  - Client helper: `changePassword`

- POST /reset-password
  - Purpose: Admin password reset endpoint (admin or family admin flows). **UNUSED** by client — client does not call this route.

- GET /users
  - Purpose: List all users (SystemAdmin only).
  - Client helper: `getUsers`

- GET /users/me
  - Purpose: Get current user profile and family + members.
  - Client helper: `getCurrentUserProfile`

- POST /users
  - Purpose: Create a user (SystemAdmin only).
  - Client helper: `createUser`

- DELETE /users/:id
  - Purpose: Delete a user (SystemAdmin only).
  - Client helper: `deleteUser`

---

## SSE / Events / Debug / Build-info

- GET /events
  - Purpose: SSE endpoint for real-time updates. Client connects directly via `fetch`/EventSource in `client/src/App.tsx` and service worker files; not proxied through `client/src/api.ts`.

- GET /debug/sse-clients
  - Purpose: Debug endpoint that lists SSE clients. **UNUSED** by client.

- GET /build-info
  - Purpose: Return build-time info (version, vcs_ref, build_date) if present.
  - Client helper: `getBuildInfo` (implemented as a direct `fetch` inside `client/src/api.ts`)

---

## Summary of Unused Routes

The following server routes are implemented but not referenced by `client/src/api.ts` or other client code (based on a scan of `client/src`):

- POST /logout — the client clears tokens locally instead of calling this endpoint.
- POST /reset-password — admin-level reset; no UI calls found.
- GET /debug/sse-clients — debug endpoint for server operators.

If you want any of these exposed to the client (for admin UI or user flows), I can add corresponding helpers to `client/src/api.ts` and update `client/src/APIUsage.md`.

---

If you'd like, I can also:
- Commit this file (done).
- Add missing client helpers for any UNUSED routes you want exposed.
- Add a CI check that warns when new API functions or routes are added without updating these docs.

What should I do next?