import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Use jsdom so frontend component tests (testing-library) can render DOM.
    // Server-side tests still work under jsdom in this project; if any
    // node-specific test fails we can selectively configure per-suite.
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: [
      'client/src/__tests__/TransactionFormModal.test.tsx', // Add/edit transaction modal
      'client/src/__tests__/foreignDefaults.test.ts', // Default currency and cash rate
      'client/src/__tests__/ExpenseLedger.test.tsx', // Expenses ledger table and mobile cards
      'client/src/__tests__/ExpenseSummary.test.tsx', // Expenses summary blocks
      'client/src/__tests__/ExpensesTab.test.tsx', // Expenses tab filters, sort and editing
      'client/src/__tests__/ResponsiveSelect.test.tsx', // Native picker on mobile
      'client/src/__tests__/ExpenseCategorySelect.test.tsx', // Category picker
      'client/src/__tests__/SplitRailLayout.settings.test.tsx', // Settings nav per role
      'client/src/__tests__/AddDestinationDialog.test.tsx', // Destination create/edit with member moves
      'client/src/__tests__/TripPackingSection.test.tsx', // Trip page packing cards
      'client/src/__tests__/ManageDestinationsDrawer.test.tsx', // Destinations drawer
      'client/src/__tests__/GlobalListEditDrawer.test.tsx', // Targeted client regression coverage
      'client/src/__tests__/GlobalListEditDrawer.destination.test.tsx', // Destination member conflicts in the edit drawer
      'client/src/__tests__/GlobalListEditDrawer.tabs.test.tsx', // Destination tabs in the edit drawer
      'client/src/__tests__/Dashboard.test.tsx', // Dashboard edit-list regression coverage
      'client/src/__tests__/ActivePackingListContext.test.tsx', // Active packing list context coverage
      'client/src/__tests__/listOptions.test.ts', // Selector grouping of trip destination lists
      'client/src/__tests__/destinationLabel.test.ts', // Destination list label helper
      'client/src/__tests__/ManagePackingLists.test.tsx', // Manage packing lists active-list coverage
      'client/src/__tests__/TripsPage.test.tsx', // Trips page create action coverage
      'client/src/__tests__/TripNotesTab.test.tsx', // Trip Notes tab and attention icon
      'client/src/__tests__/TripDetailPage.test.tsx', // Trip detail add actions coverage
      'client/src/__tests__/TripParticipantsPanel.test.tsx', // Trip traveler management coverage
      'client/src/__tests__/BookingTransactionList.test.tsx', // Booking transaction ledger coverage
      'client/src/__tests__/FlightSeatGrid.test.tsx', // Per-leg seat assignment coverage
      'client/src/__tests__/BookingCard.test.tsx', // Booking creation/display coverage
      'client/src/__tests__/bookingSummary.test.ts', // Booking money line helper
      'client/src/__tests__/tripFormat.test.ts', // Money/leg formatting helpers
      'client/src/__tests__/FlightLegsEditor.test.tsx', // Multi-leg editor coverage
      'client/src/__tests__/tripDates.test.ts', // Trip date range formatting
      'client/src/__tests__/flightRows.test.ts', // Flight row model
      'client/src/__tests__/swipe.test.ts', // Swipe helpers
      'client/src/__tests__/FlightsSection.test.tsx', // Flights table/cards
      'client/src/__tests__/ElementDialog.test.tsx', // Dialog tabs and swipe
      'client/src/__tests__/tripApi.test.ts', // API error surfacing
      'client/src/__tests__/destinationErrors.test.ts', // destination error text
      'client/src/__tests__/flightLegs.test.ts', // Leg draft model
      'client/src/__tests__/FlightLegForm.test.tsx', // Single-leg form
      'client/src/__tests__/FlightLegList.test.tsx', // Inline leg editing
      'client/src/__tests__/bookingCoverage.test.ts', // Booking coverage helpers
      'client/src/__tests__/dashboardGroups.test.ts', // Destination group builder and Person view helpers
      'client/src/__tests__/DestinationColumns.test.tsx', // Columns view destination bands
      'client/src/__tests__/useOnline.test.tsx', // Live online/offline hook
      'client/src/__tests__/PersonView.test.tsx', // Person-first dashboard view
      'client/src/__tests__/AddItemsDrawer.test.tsx', // Add-items drawer empty-state create flow
      'client/src/__tests__/DashboardViewToggle.test.tsx',
      'client/src/__tests__/ShowPackedToggle.test.tsx', // Show packed switch persistence // Person/Columns toggle persistence
      'client/src/__tests__/PackingListsSideBySide.fillViewport.test.tsx', // fillViewport=false leaves column height natural
      'client/src/__tests__/lodging.test.ts', // Lodging labels, per-night and cancel deadline helpers
      'client/src/__tests__/lodgingDrafts.test.ts', // Stay and room form drafts
      'client/src/__tests__/lodgingRows.test.ts', // Lodging row model and totals
      'client/src/__tests__/bookingRows.test.ts', // Price label, booking lookup and totals shared by stays and cars
      'client/src/__tests__/activityRows.test.ts', // Activity row model, labels and totals
      'client/src/__tests__/activityDraft.test.ts', // Activity form draft and payload
      'client/src/__tests__/AddActivityDialog.test.tsx', // Add activity dialog payloads
      'client/src/__tests__/AddMenu.test.tsx', // Add menu (Flight / Lodging / Car rental / Activity)
      'client/src/__tests__/AddLodgingDialog.test.tsx', // Add lodging dialog
      'client/src/__tests__/LodgingStayForm.test.tsx', // Stay form, booked vs planned
      'client/src/__tests__/StayBookingFields.test.tsx', // Stay price section: quote + what you'll pay
      'client/src/__tests__/BookingFields.test.tsx', // Shared booking/price/cancellation sections, stay and car wording
      'client/src/__tests__/ElementActions.test.tsx', // Lifecycle buttons, delete confirm and booking modals (stays and cars)
      'client/src/__tests__/LodgingDetailsTab.test.tsx', // Stay details tab
      'client/src/__tests__/RoomForm.test.tsx', // Room form (beds, amenities, coupons)
      'client/src/__tests__/LodgingRoomsTab.test.tsx', // Rooms tab and room blocks
      'client/src/__tests__/BookingPaymentsTab.test.tsx', // Payments tab summary (stays and cars)
      'client/src/__tests__/LodgingSection.test.tsx', // Lodging section rows
      'client/src/__tests__/ActivitiesSection.test.tsx', // Activities section rows
      'client/src/__tests__/HourPicker.test.tsx', // Hour chips + other select
      'client/src/__tests__/priceEntry.test.ts', // Due at booking / at check-in + first payment helpers
      'client/src/__tests__/PaymentMethodSelect.test.tsx', // Payment method picker with inline add
      'client/src/__tests__/SettingsPaymentMethods.test.tsx', // Settings page for payment methods
      'client/src/__tests__/SettingsLoyaltyPrograms.test.tsx', // Loyalty programs settings page
      'client/src/__tests__/SettingsExpenseCategories.test.tsx', // Expense categories settings page
      'client/src/__tests__/PriceEntry.test.tsx', // "What you'll pay" fields
      'client/src/__tests__/FirstPaymentFields.test.tsx', // "Also record payment" on create
      'client/src/__tests__/JourneyPriceGrid.test.tsx', // Per-person flight price entry
      'client/src/__tests__/FlightBookingFields.test.tsx', // Flight booking site/references, advertised price, add-ons editor
      'client/src/__tests__/CancelBookingModal.test.tsx', // Cancel with refund
      'client/src/__tests__/elementStatus.test.ts', // Planned/booked/cancelled/dismissed element status
      'client/src/__tests__/bookingChain.test.ts', // Rebook chain and savings
      'client/src/__tests__/journeyPrices.test.ts', // Per-person journey price grid model
      'client/src/__tests__/cancelDraft.test.ts', // Cancel booking form model
      'client/src/__tests__/RebookModal.test.tsx', // Cancel + new booking in one step
      'client/src/__tests__/MarkBookedModal.test.tsx', // Planned -> booked
      'client/src/__tests__/bookingLabels.test.ts', // Stay vs car booking wording
      'client/src/__tests__/bookingDraft.test.ts', // Booking half of the stay and car forms
      'client/src/__tests__/bookingAddons.test.ts', // Flight booking add-on drafts and dues
      'client/src/__tests__/flightBookingInfo.test.ts', // Flight booking site, references and advertised price
      'client/src/__tests__/carRental.test.ts', // Car class/location options, rental days and labels
      'client/src/__tests__/carDraft.test.ts', // Car form draft, validation and payload
      'client/src/__tests__/carRows.test.ts', // Trip page car rows and totals
      'client/src/__tests__/CarRentalForm.test.tsx', // Car form: class, drivers, locations, one-way, planned
      'client/src/__tests__/AddCarRentalDialog.test.tsx', // Add car rental: booked/planned, payload, discard guard
      'client/src/__tests__/CarDetailsTab.test.tsx', // Car details read view, edit, delete and lifecycle actions
      'client/src/__tests__/CarRentalSection.test.tsx', // Trip page Cars section
      'client/src/__tests__/NewBookingFields.car.test.tsx', // Mark booked / rebook a car: car wording and payload
      'client/src/__tests__/ActivityForm.test.tsx', // Activity form by kind, travelers and pricing
      'client/src/__tests__/ActivityDetailsTab.test.tsx', // Activity details tab and actions
      'client/src/__tests__/pointsToggle.test.tsx', // "Use points" hook and checkbox
      'client/src/__tests__/newBookingDraft.test.ts', // Rebook / mark-booked draft points helpers
      'client/src/__tests__/pickerValue.test.ts', // Picker value helpers
      'client/src/__tests__/CreatableAutocomplete.test.tsx', // Type-to-create picker
      'client/src/__tests__/LoyaltyProgramSelect.test.tsx', // Loyalty program picker
      'client/src/__tests__/transactionMath.test.ts', // Foreign amount / rate / USD calculation
      'client/src/__tests__/expenseFormat.test.ts', // Ledger formatting
      'client/src/__tests__/transactionDraft.test.ts', // Transaction form draft, validation and payload
      'client/src/__tests__/expenseSummary.test.ts', // Expenses tab totals, points, cash on hand, filters
      'client/src/__tests__/currencies.test.ts', // Currency picker options
      'client/src/__tests__/ForeignCurrencyFields.test.tsx', // Foreign currency & fees panel
      'client/src/__tests__/entryCurrency.test.ts', // Manual entry currency and cash rate hint
      'client/src/__tests__/entryDraft.test.ts', // Receipt-first form draft, validation and payload
      'client/src/__tests__/ManualTransactionModal.test.tsx', // Receipt-first expense / tip / withdrawal form
      'client/src/__tests__/CashOnHandDrawer.test.tsx', // Cash on hand drawer: balances, start, count
      'src/**/*.test.{ts,tsx}',           // Frontend unit tests
      'server/**/*.test.ts',              // Backend unit tests
      'tests/integration/**/*.test.ts',   // Integration tests
      'tests/e2e/**/*.test.ts'           // End-to-end tests
    ],
    exclude: ['node_modules', 'dist', 'build'],
    // Cap parallel workers; an uncapped run (one per CPU) exhausts system memory.
    // Vitest 2 defaults to the forks pool, so the cap is set there (and on threads in case the pool is switched).
    maxWorkers: 2,
    minWorkers: 1,
    poolOptions: {
      forks: {
        maxForks: 2,
        minForks: 1
      },
      threads: {
        singleThread: true,
        maxThreads: 2,
        minThreads: 1
      }
    }
  },
  resolve: {
    alias: {
      '@': '/src',
      '@server': '/server'
    }
  }
});