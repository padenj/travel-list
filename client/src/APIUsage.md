## API Usage Map

Generated on 2025-12-30

This document maps functions exported from `client/src/api.ts` to the client-side files that import and use them.

---

### App-level auth helpers
- `setAuthToken`, `clearAuthToken`, `getAuthToken`:
  - client/src/AppRoutes.tsx
  - client/src/App.tsx (uses `getAuthToken`)

### Authentication
- `login`:
  - client/src/LoginPage.tsx
- `changePassword`:
  - client/src/PasswordChangePage.tsx

### User / Profile
- `getCurrentUserProfile`:
  - client/src/components/TemplateManager.tsx
  - client/src/components/ManagePackingLists.tsx
  - client/src/components/Dashboard.tsx
  - client/src/pages/FamilyAdminPage.tsx
  - client/src/pages/SystemAdminPage.tsx
  - client/src/contexts/ActivePackingListContext.tsx
- `getUsers`, `createUser`, `deleteUser`:
  - client/src/pages/SystemAdminPage.tsx

### Families
- `getFamilies`, `getFamily`, `createFamily`, `deleteFamily`:
  - client/src/pages/SystemAdminPage.tsx
  - client/src/components/BulkEditDrawer.tsx (uses `getFamily`)
  - client/src/components/TripPackingSection.tsx (uses `getFamily`)
  - client/src/components/Dashboard.tsx (uses `getFamily`)

### Family members
- `createFamilyMember`, `editFamilyMember`, `resetFamilyMemberPassword`, `updateFamilyMemberOrder`:
  - client/src/components/FamilyMembersTable.tsx
  - client/src/pages/FamilyAdminPage.tsx
  - client/src/pages/SystemAdminPage.tsx

### Categories & Items
- `getCategories`, `createCategory`, `updateCategory`, `deleteCategory`, `getItems`, `getItemsForCategory`, `getCategoriesForItem`, `getItemsForTemplate`:
  - client/src/pages/CategoryManagementPage.tsx
  - client/src/components/AddItemsDrawer.tsx
  - client/src/components/TemplateManager.tsx
  - client/src/components/BulkEditDrawer.tsx
  - client/src/components/ItemEditDrawer.tsx
  - client/src/components/PackingListsSideBySide.tsx

### Item assignments, checks, and packing lists
- `assignItemToCategory`, `removeItemFromCategory`, `assignToMember`, `removeFromMember`, `assignToWholeFamily`, `removeFromWholeFamily`, `setChecked`:
  - client/src/components/ItemEditDrawer.tsx
  - client/src/components/BulkEditDrawer.tsx

- `getFamilyPackingLists`, `getPackingList`, `getPackingListAudit`, `getPackingListItemAudit`, `createPackingList`, `addItemToPackingList`, `populatePackingListFromTemplate`, `deletePackingListItem`, `togglePackingListItemCheck`, `setPackingListItemNotNeeded`, `setPackingListItemNotNeededForMember`, `updatePackingList`, `deletePackingList`, `setActivePackingList`:
  - client/src/components/ManagePackingLists.tsx
  - client/src/components/GlobalListEditDrawer.tsx
  - client/src/components/Dashboard.tsx
  - client/src/components/PackingListAuditPanel.tsx
  - client/src/components/PackingListItemAuditModal.tsx
  - client/src/pages/PackingListPage.tsx
  - client/src/components/TripPackingSection.tsx (`getPackingList`, `getFamily`)
  - client/src/components/AddDestinationDialog.tsx (`getFamilyPackingLists`, `getItemGroups`)

- `movePackingListItem`:
  - client/src/components/Dashboard.tsx (Person view "Move to <destination>" for shared items)

### Templates
- `createTemplate`, `getTemplates`, `getTemplate`, `updateTemplate`, `deleteTemplate`, `assignItemToTemplate`, `removeItemFromTemplate`, `getItemsForTemplate`, `getExpandedItemsForTemplate`, `syncTemplateItems`:
  - client/src/components/TemplateManager.tsx

### Item Groups (aliases)
- `getItemGroups`, `getItemGroup`, `updateItemGroup`, `deleteItemGroup`, `addCategoryItemsToItemGroup`, `assignItemToItemGroup`, `removeItemFromItemGroup`, `getItemsForItemGroup`, `getExpandedItemsForItemGroup`, `syncItemGroupItems`:
  - client/src/components/ItemEditDrawer.tsx
  - client/src/components/TemplateManager.tsx
  - client/src/components/AddDestinationDialog.tsx (uses `getItemGroups`)

### Migration cleanup checklist
- **Server code to remove/rename after verification:**
  - Replace `templates` endpoints with `item-groups` and remove the `/templates` aliases in `server/routes.ts`.
  - Rename `TemplateRepository` to `ItemGroupRepository` in `server/repositories.ts` and update usages.
  - Rename types `Template` -> `ItemGroup` in `server/types.ts` and `server/server-types.ts`.
  - Update `db.ts` DDL to create `item_groups` tables and remove `templates` creation; drop old `templates*` tables in a follow-up migration.

- **Client code to remove/rename after verification:**
  - Replace usages of `getTemplates`/`createTemplate` etc. with `getItemGroups`/`createItemGroup` and remove alias helper functions in `client/src/api.ts`.
  - Rename UI components and variables that use "template" terminology (e.g., `TemplateManager` → `ItemGroupManager`) where desirable.
  - Update tests in `client/src/__tests__` to use new helper names and endpoints.

- **Data cleanup:**
  - After verifying migration, run migration step to drop `templates`, `template_items`, `template_categories`, `packing_list_item_templates` tables.
  - Remove any leftover rows or FKs referencing old table/column names.

Keep this checklist updated as you complete migration verification and removal steps.

### Misc / Utilities
- `getMembersForItem`:
  - client/src/components/TemplateManager.tsx
  - client/src/components/BulkEditDrawer.tsx
- `getCategoriesForItem`:
  - client/src/components/ItemEditDrawer.tsx

### Trip tracking (`client/src/api/tripApi.ts`)
- `getTrips`, `createTrip` (dates optional; the trip starts with one destination), `updateTrip` (a rename also renames its destination lists; `notes` holds the Trip Notes tab text), `deleteTrip` (also deletes the trip's destinations and lists):
  - client/src/pages/TripsPage.tsx
  - client/src/components/TripNotesTab.tsx (`updateTrip` with `notes`)
  - client/src/components/ManagePackingLists.tsx (`deleteTrip` from a trip card)
- `copyTrip`:
  - client/src/components/ManagePackingLists.tsx (Copy on a trip card; creates a dateless copy with every destination)
- `getTrip`, `listElements`, `listParticipants`:
  - client/src/pages/TripDetailPage.tsx
  - client/src/components/ManageDestinationsDrawer.tsx (`getTrip`)
- `createElement`:
  - client/src/components/AddElementDialog.tsx (flight `name` omitted; the server titles flights from their legs)
  - client/src/components/AddLodgingDialog.tsx (hotel stay with `typeSpecificData` and the stay's `booking`)
  - client/src/components/AddCarRentalDialog.tsx (car rental with `typeSpecificData` (incl. `drivers`) and the car's `booking`; `carPayload` in `utils/carDraft.ts`)
  - client/src/components/AddActivityDialog.tsx (activity with `typeSpecificData`, its `booking` (`status` planned/booked, `travelerIds`, `journeyPrices`) and optional `firstTransaction`)
- `updateElement` (flight notes, `null` clears; `needsAttention` flag; hotel stay and car rental fields plus `booking`):
  - client/src/components/FlightDetailsTab.tsx
  - client/src/components/NeedsAttentionCheckbox.tsx, client/src/components/TripNotesTab.tsx (`needsAttention`, element `notes`)
  - client/src/components/LodgingDetailsTab.tsx
  - client/src/components/CarDetailsTab.tsx
  - client/src/components/ActivityDetailsTab.tsx (activity fields plus `booking`; no `elementType`, no `booking.status`)
- `deleteElement`:
  - client/src/components/FlightDetailsTab.tsx
  - client/src/components/ActivityDetailsTab.tsx
  - client/src/components/ElementActions.tsx (shared delete / dismiss / restore / duplicate for stays and cars; used by `LodgingDetailsTab.tsx` and `CarDetailsTab.tsx`)
- `dismissElement`, `restoreElement` ("Not booking this" / Restore; dismiss is 409 when a booking is booked):
  - client/src/components/FlightDetailsTab.tsx
  - client/src/components/ElementActions.tsx
  - client/src/components/ActivityDetailsTab.tsx
- `duplicateElement` (copies a stay or car with a planned booking; a car copy drops the actual-car fields; the page opens the copy):
  - client/src/components/ElementActions.tsx
- `syncLegs`:
  - client/src/components/FlightLegList.tsx (inline add/edit/delete of a leg sends the full leg list)
- `lookupFlightAutofill`:
  - client/src/components/FlightLegForm.tsx
- `createParticipant`, `deleteParticipant`:
  - client/src/components/TripParticipantsPanel.tsx (rendered in the `TripTravelersStrip` Manage modal)
  - client/src/components/BookingForm.tsx (inline "+ New traveler" creation)
  - client/src/components/CarRentalForm.tsx ("+ New traveler" under Drivers)
  - client/src/components/RoomForm.tsx
- `updateParticipant`:
  - not used by the UI (kept for API completeness)
- `listBookings`:
  - client/src/pages/TripDetailPage.tsx (trip-wide list passed to `BookingCard`; the stay's or car's booking via `stayBooking` / `singleBooking` for the Details and Payments tabs)
- `createBooking` (optional `status: 'planned'`), `updateBooking` (scalars, `journeyPrices`, full `elementIds`/`travelerIds` replacement; 409 on traveler conflicts):
  - client/src/components/BookingForm.tsx
  - client/src/components/BookingBlock.tsx (`updateBooking` with `notes` only, for cancelled bookings)
- `deleteBooking`:
  - client/src/components/BookingBlock.tsx
- `cancelBooking` (cancellation date plus optional refund):
  - client/src/components/CancelBookingModal.tsx (opened from `BookingBlock.tsx` and `ElementActions.tsx` (stays and cars))
- `uncancelBooking` ("Undo cancel"; 409 once the booking was rebooked):
  - client/src/components/BookingBlock.tsx
  - client/src/components/ElementActions.tsx
  - client/src/components/ActivityDetailsTab.tsx (Undo cancel on a cancelled activity)
- `rebookBooking` (cancel + new linked booking in one request):
  - client/src/components/RebookModal.tsx (opened from `BookingBlock.tsx` and `ElementActions.tsx` (stays and cars))
- `markBooked` (planned → booked with the booking fields and optional `firstTransaction`):
  - client/src/components/MarkBookedModal.tsx (opened from `BookingBlock.tsx` and `ElementActions.tsx` (stays and cars))
  - client/src/components/ActivityDetailsTab.tsx (Mark as booked, after saving the fields with `updateElement`; it does not use `MarkBookedModal`)
- `createRoom`, `updateRoom`:
  - client/src/components/RoomForm.tsx
- `deleteRoom`:
  - client/src/components/RoomBlock.tsx
- `getBooking`, `linkBookingElement`, `unlinkBookingElement`, `addBookingTraveler`, `removeBookingTraveler`:
  - not used by the UI (kept for API completeness)
- `listTripTransactions`:
  - client/src/components/ExpensesTab.tsx (ledger, summary, entry currency, and the rows passed to `TransactionFormModal` for linked tips and the cash rate hint)
  - client/src/pages/TripDetailPage.tsx (USD total on the Expenses tab label)
- `createTripTransaction`, `updateTripTransaction`, `deleteTripTransaction`:
  - client/src/components/ManualTransactionModal.tsx (expenses, tips and cash withdrawals; payload from `entryPayload` in `utils/entryDraft.ts`; opened through `TransactionFormModal` in trip mode)
  - client/src/components/ExpensesTab.tsx (`updateTripTransaction` with `{ reconciled }` from the ledger checkbox)
- `listBookingTransactions`, `deleteBookingTransaction`:
  - client/src/components/BookingTransactionList.tsx (rendered inside `BookingBlock.tsx`, `BookingHistory.tsx` and `BookingPaymentsTab.tsx`)
- `addBookingTransaction`, `updateBookingTransaction`:
  - client/src/components/BookingTransactionModal.tsx (opened through `TransactionFormModal` from `BookingTransactionList.tsx` and from booking rows in `ExpensesTab.tsx`; `kind` `payment` or `refund` on add only)
- `getTrip`, `updateTrip` (`defaultCurrency`):
  - client/src/components/ExpensesTab.tsx (Trip currency select; `getTrip` is also used by `pages/TripDetailPage.tsx` and others for the trip itself)
- `getCash`:
  - client/src/components/ExpensesTab.tsx (Cash chip; the balances go to `CashOnHandDrawer` and, through `TransactionFormModal`, to `ManualTransactionModal` for the withdrawal preview and starting cash rate)
- `listEstimatedRates`, `setEstimatedRate`, `deleteEstimatedRate`:
  - client/src/components/EstimatedRatesModal.tsx
- `setCashStart`, `countCash`, `deleteCashEntry`:
  - client/src/components/CashOnHandDrawer.tsx
- `createElement`, `createBooking`, `rebookBooking` and `markBooked` also accept `firstTransaction`, built by `firstTransactionFor` in `utils/priceEntry.ts` (see `AddLodgingDialog.tsx`, `AddActivityDialog.tsx`, `ActivityDetailsTab.tsx`, `BookingForm.tsx`, `utils/newBookingDraft.ts`): `{ transactionDate, paymentMethodId }` or `{ transactionDate, paymentMethodName }` (from `paymentMethodPayload` in `utils/pickerValue.ts`), plus `amountCash` / `amountPoints` only when the user typed an amount under "Also record payment".
- Bookings carry `addons` (`{ label, priceCash }` per person, flights only) on create, update, rebook and mark-as-booked; dues include them for every traveler.
- Stay payloads (`stayPayload` in `utils/stayDraft.ts`) send `loyaltyProgramId` or `loyaltyProgramName` (from `loyaltyProgramPayload` in `utils/pickerValue.ts`), `rateNotes` and no longer send `payAt` or `advertisedIncludesTaxes`; a planned stay's payload leaves the dues out.
- Car payloads (`carPayload` in `utils/carDraft.ts`) send the car fields in `typeSpecificData` (airport codes only for on-airport/shuttle locations; return fields null when returning to the pickup location; `drivers` as `{ participantId, isPrimary }`) and the booking from `bookingPayload` in `utils/bookingDraft.ts` (`loyaltyProgramId` / `loyaltyProgramName`). A planned car's payload leaves the dues out.
- Activity payloads (`activityPayload` in `utils/activityDraft.ts`) send `loyaltyProgramId` / `loyaltyProgramName` and `categoryId` (only when the user changed it).
- Cancel and rebook refunds send `paymentMethodId` or `paymentMethodName` (`cancelPayload` in `utils/cancelDraft.ts`).

- `listSeatsForLeg`, `assignSeat`, `removeSeat`:
  - client/src/components/FlightSeatGrid.tsx (rendered in `components/FlightSeatsTab.tsx`, once per flight leg)
- `listDestinations`, `deleteDestination` (409 `destination_has_items` or `last_destination` → `ApiConflictError`):
  - client/src/components/TripPackingSection.tsx (`listDestinations` is also used by `pages/TripDetailPage.tsx` (destination chip and stay destination select), `AddDestinationDialog.tsx`, `GlobalListEditDrawer.tsx` and `utils/destinationErrors.ts`)
- `createDestination` (`moveFrom`, `sharedItemsTo`), `updateDestination` (`moveFrom`):
  - client/src/components/AddDestinationDialog.tsx (`updateDestination` is also used by `GlobalListEditDrawer.tsx` to rename the destination and to Move a person with their items)
- `splitList`:
  - not used by the UI (kept for old clients; Destinations replaced Split)

### Payment methods (`client/src/api/paymentMethodApi.ts`)
- `paymentMethodApi.list`:
  - client/src/components/PaymentMethodSelect.tsx
  - client/src/components/SettingsPaymentMethods.tsx
  - client/src/components/ExpensesTab.tsx (Payment method filter)
- `paymentMethodApi.create`, `paymentMethodApi.update`, `paymentMethodApi.remove`:
  - client/src/components/SettingsPaymentMethods.tsx (`update` also sets `refundsFxFees` / `refundsAtmFees` / `refundsBankFees`; forms create new methods by sending `paymentMethodName`; see `CreatableAutocomplete`)

### Loyalty programs (`client/src/api/loyaltyProgramApi.ts`)
- `loyaltyProgramApi.list`:
  - client/src/components/LoyaltyProgramSelect.tsx
  - client/src/components/SettingsLoyaltyPrograms.tsx
- `loyaltyProgramApi.create`, `loyaltyProgramApi.update`, `loyaltyProgramApi.remove`:
  - client/src/components/SettingsLoyaltyPrograms.tsx

### Expense categories (`client/src/api/expenseCategoryApi.ts`)
- `expenseCategoryApi.list`:
  - client/src/components/ExpenseCategorySelect.tsx
  - client/src/components/SettingsExpenseCategories.tsx
  - client/src/components/ExpensesTab.tsx (Category filter and summary order)
- `expenseCategoryApi.create`, `expenseCategoryApi.update`, `expenseCategoryApi.remove`:
  - client/src/components/SettingsExpenseCategories.tsx

### Expense vendors (`client/src/api/expenseVendorApi.ts`)
- `expenseVendorApi.list`:
  - client/src/components/ManualTransactionModal.tsx (suggestions for `VendorAutocomplete`; picking one fills an empty category and payment method)

---

Direct `fetch` uses (bypass `api.ts`):
- `client/src/App.tsx` — fetches `/api/events` for SSE setup.
-- `client/src/components/VersionText.tsx` — now uses `getBuildInfo()` from `api.ts`.
-- `client/src/components/Layout.tsx` — now uses `getBuildInfo()` from `api.ts`.
- Service worker files (`client/src/sw.ts`, `client/src/sw.js`, `client/src/sw-simple.js`) use `fetch` for network handling.

---
Generated automatically.
