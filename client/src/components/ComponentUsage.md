## Component Usage Map

_Generated on 2025-12-30_

This document lists all components in `src/components`, where they are used, and marks unused components for follow up.
## Component Usage Map

_Generated on 2025-12-30 (updated)_

This document lists current supporting components in `src/components` and where they are used. Page components have been moved to `src/pages` and are listed first.

---

## Pages (moved to src/pages)
- CategoryManagementPage — used by `AppRoutes` at `/categories`
- FamilyAdminPage — used by `AppRoutes` at `/admin/family` and `/settings/family`
- PackingListPage — used by `AppRoutes` at `/packing-lists`
- SystemAdminPage — used by `AppRoutes` at `/admin/system`

---

## Components (supporting)

### FamilyMembersTable
**Used in:**
  - `src/pages/FamilyAdminPage`
  - `src/pages/SystemAdminPage`

### CategoryManagementPage (supporting parts)
Uses a searchable Mantine `Select` to choose the active category while preserving custom drag-sort order before showing that category's detail card.
**Used in:**
  - `src/pages/CategoryManagementPage`

### SettingsSecurity
**Used in:**
  - AppRoutes (settings/security)

### InstallPrompt
**Used in:**
  - `SplitRailLayout` (mobile drawer footer and desktop rail)

### ServiceWorkerStatus
**Used in:**
  - `SplitRailLayout`

### SettingsProfile
**Used in:**
  - AppRoutes (settings/profile)

### PasswordRequirements
**Used in:**
  - `FamilyMembersTable`
  - `PasswordChangePage`

### TemplateManager
Searchable item-group manager using a Mantine `Select` picker, an item-only list, an `Add Item` action via `AddItemsDrawer`, and an `Add from categories` snapshot modal.
**Used in:**
  - Route `/templates`
  - `__tests__/TemplateManager.test.tsx`

### AddItemsDrawer
**Used in:**
  - `GlobalListEditDrawer`
  - `src/pages/CategoryManagementPage`
  - `TemplateManager`
  - `ManagePackingLists`
  - `Dashboard`

### VersionText
**Used in:**
  - `SplitRailLayout`
  - `Layout`

### ConfirmDelete
**Used in:**
  - `src/pages/CategoryManagementPage`
  - `BulkEditDrawer`

### ActivitiesSection
**Used in:**
  - `pages/TripDetailPage.tsx`

Activity rows on the trip page (tickets, reservations, tours), sorted by start date and time, with `Total …` and `Paid …` in the header. Each row shows the title, when (`activityWhenLabel`), price (`activityPriceLabel`), confirmation, a kind badge and a status badge when not booked; the second line shows location · who · cancel deadline · Paid · Remaining ("$60.00 on tour"). Cancelled and dismissed activities sit under a collapsed "Archived (n)" toggle. Reuses `LodgingSection.module.css`.

### ActivityDetailsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (activity dialog, Details tab)

Read view of an activity (kind, when, location, who, booking refs and source, price, what you'll pay, cancellation, notes) with Edit, Mark as booked (saves fields, then `markBooked` with an optional first payment via `FirstPaymentFields`), Cancel booking (`CancelBookingModal`), Not booking this / Undo cancel / Restore and Delete. Reports `onEditingChange` / `onDirtyChange` to the page.

### ActivityForm
**Used in:**
  - `AddActivityDialog`
  - `ActivityDetailsTab`

Activity fields shared by add and edit: kind (Ticket / Reservation / Tour), title, schedule (start, optional end date/time or duration in hours/days), location, travelers and quantity (label by kind), booking source and references, quote, price (single total, or per person via `JourneyPriceGrid`), cancellation and notes. Reservations hide the price until "Add a price". With `planned` only the quote is shown. Takes an optional `pointsToggle` so a parent that also shows a first payment shares one "Use points" checkbox; its own box shows when a price or a payment is shown (`paymentShown`). Drafts live in `utils/activityDraft.ts`.

### AddActivityDialog
**Used in:**
  - `pages/TripDetailPage.tsx`

"Add activity" modal: Planned / Booked switch, `ActivityForm` and (booked) `FirstPaymentFields`. Creates the activity and its booking with one `createElement` call; asks before discarding changes (`DiscardChangesModal`).

### ActivePackingListSelector
**Used in:**
  - `Dashboard`

One entry per trip, labelled "<trip>" or "<trip> · N destinations" (`utils/listOptions.ts`). Upcoming trips come first by start date, then past trips (most recent first), then dateless trips by name. Choosing a trip activates its first destination's list.

### SplitRailLayout
**Used in:**
  - Top-level layout in `AppRoutes`

### UpdateBanner
**Used in:**
  - `App.tsx`

### ItemEditDrawer
**Used in:**
  - `GlobalListEditDrawer`
  - `PackingListsSideBySide`
  - `AddItemsDrawer`
  - `ManagePackingLists`
  - `TemplateManager`
  - `src/pages/CategoryManagementPage`
  - `Dashboard`

### BulkEditDrawer
**Used in:**
  - `src/pages/CategoryManagementPage`

### Layout
**Used in:**
  - `VersionText` and other layout contexts

### GlobalListEditDrawer
**Used in:**
  - `SplitRailLayout`
  - `ManagePackingLists`

The title is the list's label. On a destination list the pencil renames the destination, "Destinations" opens `ManageDestinationsDrawer`, and Move in the member-conflict alert moves the person with their items (`moveFrom`). When the trip has two or more destinations, a scrollable row of pill tabs (color dot + destination name) switches between destination lists via `openForList`; tabs are disabled while loading, moving or renaming. The dashboard's "Edit list" opens the selected person's destination in Person view.

### ManagePackingLists
**Used in:**
  - `src/pages/PackingListPage`

One card per trip with Set as active, Edit (one-destination trips), Destinations (`ManageDestinationsDrawer`), Copy (`tripApi.copyTrip`) and Delete (`tripApi.deleteTrip`). Trips with several destinations list each destination with its color, people and an Edit button. Trip actions are disabled offline.

### PackingListsSideBySide
**Used in:**
  - `Dashboard`
  - `ItemEditDrawer`

### Dashboard
**Used in:**
  - AppRoutes (route `/`)

### PackingListAuditPanel
**Used in:**
  - `Dashboard`

### PackingListItemAuditModal
**Used in:**
  - `Dashboard`

### FlightsSection
**Used in:**
  - `pages/TripDetailPage.tsx`

Compact flights table (CSS grid) that reflows to cards on mobile; shows legs, layovers and per-person price. The header shows `Total …` (booked bookings) and `Paid …` (`paidLabel`: net paid over every linked booking, any status); flight rows show no Paid.

### ElementDialog
**Used in:**
  - `pages/TripDetailPage.tsx` (hosts the flight tabs, the lodging Details/Rooms/Payments tabs and the car Details/Payments tabs)

Generic modal with swipeable tabs (Details/Bookings/Seats for flights, Details/Rooms/Payments for stays, Details/Payments for cars); `initialTab` picks the starting tab; full-screen on mobile. `keepMounted` keeps inactive tabs mounted (stays and cars) and `dirty` shows `DiscardChangesModal` before closing.

### FlightDetailsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (passed into `ElementDialog`)

Flight legs via `FlightLegList` (inline per-leg edit/add/delete), click-to-edit notes, and delete flight. Reports editing state so tab swipe is disabled while a form is open. Takes `status` from the page: a Planned / Cancelled / Not booking badge, with Not booking this (planned) and Restore (dismissed).

### FlightSeatsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (passed into `ElementDialog`)

Per-leg seat grids via `FlightSeatGrid`.

### AddElementDialog
**Used in:**
  - `pages/TripDetailPage.tsx`

Create-flight modal: `FlightLegsEditor` + notes. No name field — the server titles flights `FIRST → LAST`.

### TripHeader
**Used in:**
  - `pages/TripDetailPage.tsx`

Trip title, badge, dates and the `AddMenu` (floating on mobile). On the Expenses tab (`onAddExpense`) it shows a single "Add expense" button that opens the new-expense form instead.

### AddMenu
**Used in:**
  - `TripHeader`

Header "+ Add" menu with Flight, Lodging, Car rental and Activity items.

### LodgingSection
**Used in:**
  - `pages/TripDetailPage.tsx`

Lodging rows on the trip page, with `Total …` and `Paid …` (`paidLabel`) in the header. The price column comes from `stayPriceLabel`: "$846.58 total · $746.58 at booking · $100.00 at check-in ($141.10/nt)" from the dues, else "Quote $747 ($111/nt)", else "Paid $X". The second line shows destination · cancel deadline · Paid · Remaining. Planned stays show a Planned badge and a dimmed price; cancelled and dismissed stays sit under a collapsed "Archived (n)" toggle.

### CarRentalSection
**Used in:**
  - `pages/TripDetailPage.tsx`

Car rows on the trip page (styles shared with `LodgingSection.module.css`), with `Total …` and `Paid …` in the header from `carTotals`. Name "Hertz · Midsize"; dates "Mar 1 → Mar 5 · 4 days"; price from `bookingPriceLabel` with `CAR_LABELS` ("$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)" or "Quote $380 ($95/day)"). The second line shows location ("MCO · On airport", one-way "MCO → TPA · Shuttle") · destination · cancel deadline · Paid · Remaining. Planned cars show a Planned badge and a dimmed price; cancelled and dismissed cars sit under "Archived (n)".

### LodgingStayForm
**Used in:**
  - `AddLodgingDialog`
  - `LodgingDetailsTab`

Stay fields shared by add and edit: hotel, check-in/out hours (`HourPicker`), booking references, the quote (total, nightly, rate options, coupons), `PriceEntry` (what you'll pay), cancellation, property amenities and notes. With `planned` the booking and cancellation sections and "What you'll pay" are hidden, so only the quote is shown. The booking, price and cancellation sections come from `BookingFields`. Takes an optional `pointsToggle` so a parent that also shows a first payment (`AddLodgingDialog`) shares one "Use points" checkbox. Drafts are validated with `validateStayDraft(draft, status?)` in `utils/stayDraft.ts`.

### CarRentalForm
**Used in:**
  - `AddCarRentalDialog`
  - `CarDetailsTab`

Car rental fields shared by add and edit: company, car class chips (including "Agent's choice"), example model, drivers (checkboxes with a primary driver radio and "+ New traveler"), destination, pickup and return date/time and location (on airport / shuttle / not airport, airport code, address, phone, "Return to the same location"), then the booking, price and cancellation sections from `BookingFields` with the car wording (`CAR_LABELS`), the actual car (`showActualCar`) and notes. With `planned` the booking and cancellation sections and "What you'll pay" are hidden. Takes an optional `pointsToggle` so a parent that also shows a first payment (`AddCarRentalDialog`) shares one "Use points" checkbox. Drafts are validated with `validateCarDraft` in `utils/carDraft.ts`.

### PriceEntry
**Used in:**
  - `BookingFields` (`PriceSection`, booked stays and cars only)

"What you'll pay": due at booking (cash/points), due at check-in or pickup (cash) and a note, with a preview line ("Total … · At booking … · At check-in … (note)"); the wording follows `labels` (`STAY_LABELS` by default, `CAR_LABELS` for cars). Nothing is derived from another field. Values convert to/from the stored dues with `utils/priceEntry.ts`. Takes `showPoints` (default true); when false the due-at-booking points input is hidden.

### PaymentMethodSelect
**Used in:**
  - `BookingTransactionModal`, `ManualTransactionModal`
  - `FirstPaymentFields`
  - `CancelFields` ("Refund to")

Family payment-method picker built on `CreatableAutocomplete`; a typed nickname that matches none is created when the form is saved ("will be created on save — a nickname only, never a full card number"). Loads archived methods too and reports them through `onLoaded` (the form uses it to find the Cash method).

### ExpenseCategorySelect
**Used in:**
  - `BookingTransactionModal` (activity booking category), `ManualTransactionModal` (expenses), `CashOnHandDrawer` (shortfall category)
  - `ActivityForm` (activity booking category)

Family expense-category picker built on `ResponsiveSelect`; hides Cash withdrawal and archived categories (unless currently selected). Optional `clearable` for "Uncategorized".

### LoyaltyProgramSelect
**Used in:**
  - `BookingTransactionModal`, `ManualTransactionModal`
  - `BookingForm`
  - `BookingSection` (in `BookingFields`)
  - `NewBookingFields` (flight rebook / mark as booked)
  - `ActivityForm`

Family loyalty-program picker built on `CreatableAutocomplete`; a typed name that matches none is created when the form is saved. Loads archived programs too.

### PointsToggle
**Used in:**
  - `BookingForm`
  - `NewBookingFields`
  - `BookingFields` (`PriceSection`)
  - `ActivityForm`
  - `CancelFields` (labelled "Refund includes points")
  - `BookingTransactionModal`
  - `ManualTransactionModal` (expenses; not tips or cash withdrawals)

The "Use points" checkbox driven by a `PointsControl` from `usePointsToggle` in `utils/pointsToggle.ts`. Every points input in a form sits behind `control.show`; the box starts ticked only when the form already holds non-zero points, and unticking clears the form's points.

### FirstPaymentFields
**Used in:**
  - `AddLodgingDialog` (booked stays)
  - `AddActivityDialog` (booked activities)
  - `ActivityDetailsTab` (Mark as booked)
  - `AddCarRentalDialog` (booked cars)
  - `BookingForm` (create, booked only)
  - `NewBookingFields` (rebook and mark as booked)

"Also record payment" checkbox with amount (cash/points), payment date and method; shown for every booked create. The amounts follow the due at booking (`dues` prop) until the user types one, then keep the typed value. Typed amounts are checked inline. Sent as `firstTransaction` via `firstTransactionFor`, with amounts only when typed. Takes `showPoints` (default true); when false the points amount is hidden.

### FlightBookingFields
**Used in:**
  - `BookingForm`
  - `NewBookingFields` (flights)

Three pieces: `FlightBookingSection` (booking site with suggestions, site itinerary #, airline confirmation #, loyalty program; `planned` hides the two numbers), `AdvertisedPriceFields` (advertised price per person with a "Fare … vs advertised …" hint; takes `showPoints`, default true, and hides its points input when false) and `BookingAddonsEditor` (named per-person add-ons such as trip protection, counted for every traveler). Drafts live in `utils/flightBookingInfo.ts` and `utils/bookingAddons.ts`.

### SettingsPaymentMethods
**Used in:**
  - `AppRoutes` (`/settings/payment-methods`)

Settings page to add, rename, archive/unarchive and delete (when unused) payment methods, and to tick which fees each card refunds (FX, ATM, bank; not for Cash).

### SettingsExpenseCategories
**Used in:**
  - `AppRoutes` (`/settings/expense-categories`)

Settings page to add, rename, reorder, archive/unarchive and delete (when unused) expense categories; built-in categories are locked except for reordering.

### AddLodgingDialog
**Used in:**
  - `pages/TripDetailPage.tsx`

Creates a stay with its booking: a Planned | Booked toggle (Planned hides booking-only fields and the first payment), optionally its first payment, and asks before discarding typed values. The page then opens it on the Rooms tab.

### AddCarRentalDialog
**Used in:**
  - `pages/TripDetailPage.tsx`

Creates a car rental with its booking: a Planned | Booked toggle (Planned hides booking-only fields and the first payment), optionally its first payment, and asks before discarding typed values. Uses `CarRentalForm`.

### LodgingDetailsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (passed into `ElementDialog`)

Stay read view (maps, phone, website, booking references, quote line "Quote $747 total · $111/nt · <rate options>", payment schedule titled "What you'll pay" (hidden for planned stays), cancellation, amenities, coupons) with edit and delete; reports dirty state. Shows the stay's status and its actions through `ElementActions`: Mark as booked / Not booking this (planned), Rebook / Cancel stay (booked), Undo cancel (cancelled), Restore (dismissed), and Duplicate. Edit is hidden for archived stays.

### CarDetailsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (passed into `ElementDialog`)

Car rental read view (dates and days, class and example model, drivers, destination, pickup and return with maps and phone links, "Same location", actual car, booking references, quote line "Quote $380 total · $95/day · <rate options>", payment schedule "What you'll pay" (hidden for planned cars), cancellation, coupons, notes) with edit (`CarRentalForm`, `showActualCar`) and delete; reports editing and dirty state. Shows the car's status and its actions through `ElementActions`: Mark as booked / Not booking this (planned), Rebook / Cancel rental (booked), Undo cancel (cancelled), Restore (dismissed), and Duplicate. Edit is hidden for archived cars.

### ElementActions
**Used in:**
  - `LodgingDetailsTab`
  - `CarDetailsTab`

Status badge, lifecycle buttons (Mark as booked / Not booking this, Rebook / cancel, Undo cancel, Restore, Duplicate), the inline delete confirmation and the cancel, rebook and mark-booked dialogs of a single-booking element. Takes `noun` ("stay", "car rental") and `cancelLabel` for the wording; the parent shows errors and owns the delete confirmation. Reports an open dialog through `onDialogChange`.

### LodgingRoomsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (passed into `ElementDialog`)

Rooms list, "+ Room" button and a "Not in a room" hint.

### RoomBlock
**Used in:**
  - `LodgingRoomsTab`

Room summary (type, beds, travelers, description, room amenities) with edit and delete.

### RoomForm
**Used in:**
  - `LodgingRoomsTab` (create)
  - `RoomBlock` (edit)

Room form: type, beds, description, room amenities and travelers.

### BookingPaymentsTab
**Used in:**
  - `pages/TripDetailPage.tsx` (passed into `ElementDialog` for stays, cars and activities; activities pass `emptyText` and `activityBookingLabels`)

Due / paid / remaining summary for a booked stay, car or activity (paid / refunded / cancelled line for a cancelled one), `BookingHistory`, and `BookingTransactionList` (refunds by default once cancelled). `labels` (default `STAY_LABELS`) and `noun` set the "at check-in" / "at pickup" / "at the venue" wording; `emptyText` overrides the no-booking text.

### HourPicker
**Used in:**
  - `LodgingStayForm` (check-in, check-out and cancel-by times)

Hour-only time picker: quick chips plus an "Other" hour select.

### DiscardChangesModal
**Used in:**
  - `ElementDialog`
  - `AddLodgingDialog`
  - `AddActivityDialog`

"Discard unsaved changes?" confirmation with Discard / Keep editing.

### BedsEditor
**Used in:**
  - `RoomForm`

Bed type and count row editor.

### CouponsEditor
**Used in:**
  - `BookingFields` (`PriceSection`)

Coupon row editor. Takes `showPoints` (default true); when false the savings points input is hidden.

### TripTravelersStrip
**Used in:**
  - `pages/TripDetailPage.tsx`

Traveler chips plus Manage modal wrapping `TripParticipantsPanel`.

### TripParticipantsPanel
**Used in:**
  - `TripTravelersStrip` (Manage modal)

Lists/add/removes trip travelers (family members and outside guests).

### BookingCard
**Used in:**
  - `pages/TripDetailPage.tsx` (Bookings tab of the flight dialog)

Thin container for one flight's bookings. Receives the trip-wide `bookings` list, shows a "Not booked: …" hint, a "+ Booking" button that opens `BookingForm`, and one `BookingBlock` per current booking (bookings replaced by a rebook appear in that block's history), booked first, then planned, then cancelled. Reports editing state (any form open) so tab swipe is disabled.

### BookingForm
**Used in:**
  - `BookingCard` (create)
  - `BookingBlock` (edit)

Create/edit form: Planned | Booked (create only; Planned hides the confirmation number and first payment), booking site, site itinerary #, airline confirmation # and loyalty program (`FlightBookingFields`), advertised price per person, flight checkboxes (whole flights, date-sorted), traveler checkboxes with conflict hints "(on ABC123)" and inline "+ New traveler", per-person prices per flight (`JourneyPriceGrid`) plus per-person add-ons (included in the total and first payment), optional first payment (create only) and notes. Server errors (e.g. 409 conflicts) show inline.

### BookingBlock
**Used in:**
  - `BookingCard` (one per booking)

Read-mode booking: booking site, confirmation, status badge (when not booked), traveler chips, per-person flight prices (`journeyPriceLines`), add-on lines (`addonLines`), money line (or the paid / refunded / cancelled line), `BookingHistory`, "Covers:" flights and every covered leg. Actions: Rebook / Cancel booking (booked), Mark as booked (planned), Undo cancel (cancelled); edit (swaps to `BookingForm`, or a notes-only box when cancelled) and delete with a confirm naming the transaction count. Renders `BookingTransactionList` and disables its own actions via `actionsDisabled` while a sibling booking's form is open.

### BookingHistory
**Used in:**
  - `BookingBlock`
  - `BookingPaymentsTab`

Savings line for a rebooked booking ("Rebooked 1× · Saved $40.00 (fees $20.00)") and a collapsed "Previous bookings (n)" list, each with its prices, paid / refunded / cancelled line and transactions.

### BookingTransactionList
**Used in:**
  - `BookingBlock`
  - `BookingHistory` (previous bookings)
  - `BookingPaymentsTab`

Lists/removes a booking's transactions (date, foreign/fees line, amount, points with their program, payment method; refunds get a Refund badge and show negative); "+ Transaction" or "+ Refund" (`addKind`) and edit open `TransactionFormModal` in booking mode. Reports its transaction count via `onCountChange` and whether the modal is open via `onEditingChange`.

### TransactionFormModal
**Used in:**
  - `BookingTransactionList` (`mode="booking"`)
  - `ExpensesTab` (`mode="trip"`; booking rows open in booking mode)

Dispatcher with the same props for both callers. Manual trip rows go to `ManualTransactionModal`; booking payments and refunds go to `BookingTransactionModal`. Re-exports `transactionSummary`.

### BookingTransactionModal
**Used in:**
  - `TransactionFormModal`

A booking's payment or refund (full screen on mobile): amounts, "Use points" (`PointsToggle`) and loyalty program (empty = the booking's), payment method ("Refund to"), notes, `ForeignCurrencyFields` and a "Total cost" line when there are fees; an activity booking's category when `editBookingCategory`. When paying with Cash in a currency withdrawn on the trip, the withdrawal's rate is suggested and filled once a foreign amount is typed. Reports itself open through `NestedModalContext`.

### ManualTransactionModal
**Used in:**
  - `TransactionFormModal` (trip mode)

Receipt-first form for expenses, tips and cash withdrawals (full screen on mobile). Order: Expense | Cash withdrawal (add only), `VendorAutocomplete` (or Description), Date + Category, `EntryAmountFields`, points, payment method ("Withdrawn from"), `TipFields` or `WithdrawalFields`, `StatementDetails` ("Charged (USD)" stays outside the collapsible panel; rate, fees and refunds are inside; warns, non-blocking, when the rate differs more than 20% from the trip's usual rate for the currency; also in `ForeignCurrencyFields` on booking payments), notes, and "Reconciled" and "Needs attention" checkboxes (edit only). Saves without a USD amount (the row is then flagged). A tip shows "Tip for <vendor> · <category>" and has no vendor, category or tip fields. Changing the payment method resets untouched fee refund selects to the method's defaults; on an existing row only fees that were 0 and unset follow the new method, so stored refund statuses are kept. Delete confirms ("… and its tip?" when there is one). Reports itself open through `NestedModalContext`.

### VendorAutocomplete, EntryAmountFields, TipFields, StatementDetails, WithdrawalFields, RefundStatusSelect
**Used in:**
  - `ManualTransactionModal` (`RefundStatusSelect` inside `StatementDetails` and `WithdrawalFields`)

Field groups of the receipt-first form: vendor type-ahead; currency (USD first) + "Amount (CUR)"; tip amount with Included / Separate charge / Cash (edit: included tip plus the linked tip line or "Add tip"); collapsible statement side (Charged (USD) ⇄ Rate, FX / bank / other fees with refund status, pending warning or cash rate hint); ATM fee + refund and the cash-on-hand preview; No refund / Refund expected / Refunded.

### CashOnHandDrawer
**Used in:**
  - `ExpensesTab` (Cash chip)

Bottom sheet on mobile, right drawer on desktop: currency switch, balance, history (starting and correction entries can be removed), "Set starting amount…" (amount, optional rate, date) and "Count cash…" (counted, date, shortfall category). The result message follows what the server recorded: a shortfall becomes "Unrecorded cash spending", a surplus a correction, an equal count "The count matches".

### ForeignCurrencyFields
**Used in:**
  - `BookingTransactionModal` (booking payments and refunds only)

Collapsible "Foreign currency & fees" panel: Currency, Foreign amount, Rate (USD per unit), FX fee, Other fees and label, "Clear foreign details". Any two of foreign amount, rate and USD compute the third (`editTriad`); the computed one is shaded. Opening fills the trip's most recent foreign currency (`defaultCurrency`); collapsing clears a lone currency when the foreign amount and rate are blank. A `suggestedRate` (the latest tracked cash withdrawal's rate for that currency) shows as the Rate placeholder, "Rate 1.081 from your cash withdrawal".

### CreatableAutocomplete
**Used in:**
  - `PaymentMethodSelect`
  - `LoyaltyProgramSelect`

Type to pick an entry; text matching none shows "New … will be created on save" and is sent as a name (`pickerValue.ts`).

### EstimatedRatesModal
- Used in:
  - `ExpensesTab` ("Estimated rates" button)

Per-currency trip fallback rates (USD per 1 unit) used to estimate the USD value of foreign expenses with no entered USD value and no nearby rated transaction. Estimated rows are included in totals but stay flagged as needing attention.

### ExpensesTab
**Used in:**
  - `src/pages/TripDetailPage` (Expenses tab)

Loads the trip ledger, trip default currency, cash balances, categories and payment methods. Toolbar: Trip currency, "⚠ Needs attention · N" and "Unreconciled · N" filters (shown while any row matches or the filter is on), Cash chip (opens `CashOnHandDrawer`) and "Add expense"; Category / Payment method / Sort filters. Feeds `ledgerRows` (tips after their expense) to `ExpenseLedger` and the filtered rows to `ExpenseSummary`; toggles a row's reconciled flag optimistically (rolls back on failure); opens `TransactionFormModal`, with new manual rows in the entry currency. Changing Trip currency also sets the currency of the next new entry; that override is cleared only after a new top-level entry is saved (not after edits or added tips).

### ExpenseLedger
**Used in:**
  - `ExpensesTab`

Table (Date, Item, Category, Amount, Payment method, Notes, total footer) or, on small screens, cards, grouped under collapsible day headings (count and day total; today badged). A toolbar offers Show all / Hide all / Today only and a "Pin today" switch; collapsed days and the pin are remembered per trip in `localStorage`. Grouping is off for the Amount sort (`groupDays`). Estimated USD-pending rows also show "₱680.00 @ ≈0.017 = ≈$11.56". Booking rows show 🔗 and "Open booking"; rows needing attention show `AttentionIcon`; USD-pending rows show the receipt amount in italics and "USD not entered"; tips follow their expense as "↳ Tip"; withdrawals show "+SGD 200.00 cash · ATM fee …". The footer adds "not yet in USD" and "Fees awaiting refund" lines; it counts only `totalRows` (the rows matching the filters), not parents shown just for context.

### ExpenseSummary
**Used in:**
  - `ExpensesTab`

Totals by category, points per program, and the "not yet in USD" and "Fees awaiting refund" lines; collapsed to the total and points chips on small screens.

### SettingsLoyaltyPrograms
**Used in:**
  - `AppRoutes` at `/settings/loyalty-programs` (nav in `SplitRailLayout`)

Settings page to add, rename, archive/unarchive and delete (when unused) loyalty programs.

### FlightLegsEditor
**Used in:**
  - `AddElementDialog`

Stack of `FlightLegForm`s ("Leg N") with remove, layover lines between legs, and "+ Leg" (prefilled from the previous leg).

### FlightLegForm
**Used in:**
  - `FlightLegsEditor`
  - `FlightLegList`

Controlled single-leg form: one "Flight #" field (e.g. WN1234), one date, time-only Departs/Arrives, arrival-day chip (Same day / +1 / +2, auto +1 for overnight), airports, price-check link, and FlightStats "Look up".

### FlightLegList
**Used in:**
  - `FlightDetailsTab`

Compact leg rows (`WN1234 · DEN 8:00a → DAL 10:00a`) with ✏️/🗑 per leg, inline `FlightLegForm`, "+ Leg", and delete confirm (hidden for the last leg). Saves via `syncLegs`.

### FlightSeatGrid
**Used in:**
  - `FlightSeatsTab` (once per flight leg)

Inline-editable seat number per trip traveler.
### PersonView
**Used in:**
  - `Dashboard` (Person view; receives `categories` from `Dashboard`'s `getCategories` call)

Person-first packing: a sticky chip row (one per traveler, colored by destination, showing items left), the selected person's items and their destination's shared items, a collapsed "N packed · M not needed" row, swipe to the next or previous person, and a ⋯ menu (Not needed / Move to <destination> / History). Move and not-needed actions are disabled offline (`useOnline`). Section titles are "<person> · <destination>" and "<destination> shared" (no trip name). When the person is the only traveler at their destination, both are combined into one category-grouped section with a "shared" badge on shared rows. `showPacked` keeps packed and not-needed items inline in their category instead of behind the fold-out.

### ShowPackedToggle
**Used in:**
  - `Dashboard` (Person view only)

"Show packed" `Switch`. `useShowPacked` stores the choice in `localStorage.personViewShowPacked` (default off).

### DestinationColumns
**Used in:**
  - `Dashboard` (Columns view)

One `PackingListsSideBySide` per destination (passing `wholeTitle` and `fillViewport`), under a colored "<destination> · <members>" band. The shared column is titled "Shared" for trips.

### DashboardViewToggle
**Used in:**
  - `Dashboard`

Person / Columns `SegmentedControl`. `useDashboardViewMode` stores the choice in `localStorage.dashboardView` (defaults: Person on phones, Columns otherwise).

### NotesDestinationPicker
**Used in:**
  - `Dashboard` (Columns view, trips only)

Chooses which destination's notes and history are shown.

### ManageDestinationsDrawer
**Used in:**
  - `Dashboard` ("Destinations")
  - `GlobalListEditDrawer` ("Destinations")
  - `ManagePackingLists` ("Destinations" on a trip card)

Bottom drawer (full height on phones) that hosts `TripPackingSection` for one trip, so destinations can be added, renamed, re-peopled or deleted without leaving the page. Opening a destination list closes it.

### TripPackingSection
**Used in:**
  - `TripDetailPage`
  - `ManageDestinationsDrawer`

Destination cards with travelers and progress. Tapping a card opens the dashboard; the menu renames, changes travelers or deletes. Delete is hidden on a trip's last destination. Calls `onChanged` after a destination is saved or deleted so the page reloads; write actions are disabled offline.

### TripNotesTab
**Used in:**
  - `TripDetailPage` (Trip Notes tab)

General trip notes (saved on blur to `trips.notes`) plus every element that has a note or is flagged, flagged ones first. Each element's note saves on blur and has a `NeedsAttentionCheckbox`; the element name opens its dialog.

### NeedsAttentionCheckbox
**Used in:**
  - `TripNotesTab`
  - `FlightDetailsTab`
  - `LodgingDetailsTab`
  - `CarDetailsTab`
  - `ActivityDetailsTab`

Saves the element's `needsAttention` flag immediately.

### AttentionIcon
**Used in:**
  - `FlightsSection`, `LodgingSection`, `CarRentalSection`, `ActivitiesSection` (next to the element name)
  - `TripDetailPage` (element dialog title)
  - `ExpenseLedger` (transactions that need attention)

Alert icon whose tooltip shows the element's note.

### AddDestinationDialog
**Used in:**
  - `TripPackingSection`

Create or edit a destination: name, travelers (moving someone from another destination asks first, then sends `moveFrom` so their items follow; `MemberConflictAlert` covers server conflicts), optional item groups, or an existing list (one with no trip, or the only destination of another dateless "shell" trip; dated trips' lists are filtered out). When the trip has one destination, asks whether shared items stay or move to the new one. Calls `onChanged` after saving.

### MemberConflictAlert
**Used in:**
  - `AddDestinationDialog`
  - `GlobalListEditDrawer`

Inline alert shown when a person is already in another destination, with a "Move" action (and a warning when they are that destination's only member). Move is disabled offline.

### JourneyPriceGrid
**Used in:**
  - `BookingForm`
  - `NewBookingFields` (flights)
  - `ActivityForm` (per-person activity price)

Takes `showPoints` (default true); when false its points inputs are hidden. Per-person price (points + cash) for each ticked flight, "Adjust per traveler" overrides (grids are kept in step with the ticked flights and travelers by `mergeGrid` in `utils/journeyPrices.ts`), a "Was …/person" hint when rebooking, and a live "Total (n travelers)" line. Optional `addonsPerPerson` is added to the total and `extras` renders above it.

### BookingFields
**Used in:**
  - `LodgingStayForm`
  - `CarRentalForm`
  - `NewBookingFields` (stays and cars)

Exports `FormSection`, `BookingSection` (site, itinerary, confirmation, loyalty), `PriceSection` (the "Use points" checkbox, then Quote: total and per-night/per-day cash/points, rate options, coupons; then `PriceEntry` unless `planned`; takes an optional `pointsToggle` so a parent that also shows a first payment shares one checkbox) and `CancellationSection`. Generic over `BookingDraft`; `labels` (default `STAY_LABELS`) sets the wording, e.g. "Rental confirmation #", "Daily (cash)", "Due at pickup (cash)".

### CancelFields
**Used in:**
  - `CancelBookingModal`
  - `RebookModal`

Cancellation date, "No refund yet", refund cash/points, refund date, refund-to payment method, notes and the cancellation-fee line.

### CancelBookingModal
**Used in:**
  - `BookingBlock`
  - `ElementActions`
  - `ActivityDetailsTab`

"Cancel booking X": `CancelFields` and a red "Cancel booking" button (`cancelBooking`).

### NewBookingFields
**Used in:**
  - `RebookModal`
  - `MarkBookedModal`

New-booking inputs: confirmation number plus `FlightBookingFields` and `JourneyPriceGrid` (with per-person add-ons) for flights, or the booking sections for stays and cars (`CAR_LABELS` for cars), plus "Also record payment" (always shown; its amounts follow `newBookingDues`). Takes a `previousTotal` prop (the "Was …" hint when rebooking) and falls back to `legacyTotalLabel` for bookings with only a legacy total. Drafts are built and validated by `utils/newBookingDraft.ts` (`validateNewBooking(..., { requirePrice })`; a flight price is required when rebooking, optional when marking booked).

### RebookModal
**Used in:**
  - `BookingBlock`
  - `ElementActions`

"Rebook X": cancel the current booking (`CancelFields`) and enter the new one (`NewBookingFields`, prices pre-filled), sent as one `rebookBooking` request.

### MarkBookedModal
**Used in:**
  - `BookingBlock`
  - `ElementActions`

Turns a planned booking into a booked one, pre-filled from the estimate, with optional first payment (`markBooked`).

---
**Note:** This file lists current supporting components only; deleted components were removed from the project and are not included here.
### ResponsiveSelect
**Used in:**
  - `ActivityForm` (Source, Refundability)
  - `CarRentalForm`, `LodgingStayForm` (Destination)
  - `RoomForm` (Room type)
  - `ExpenseCategorySelect`
  - `ForeignCurrencyFields` (Currency)
  - `EntryAmountFields`, `CashOnHandDrawer` (Currency)
  - `ExpensesTab` (Trip currency)

A select that renders Mantine's `Select` on desktop and the native `<select>` picker below 48em. Mantine's dropdown scrolls the page to the selected option when it opens, which jumps the form on phones, and a searchable one opens the keyboard over its own list; the native picker opens as an OS sheet over the page. On mobile a blank option (the placeholder) replaces the clear button.
