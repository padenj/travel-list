export interface Trip {
  id: string;
  familyId: string;
  name: string;
  description?: string;
  tripType?: string;
  startDate?: string | null;
  endDate?: string | null;
  status?: string;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  /** ISO code new manual expenses open in when the trip has none yet (null = USD). */
  defaultCurrency?: string | null;
}

export interface TripElement {
  id: string;
  tripId: string;
  elementType: 'flight' | 'hotel' | 'car_rental' | 'activity';
  name: string;
  bookingReference?: string;
  bookingUrl?: string;
  priceCash?: number;
  pricePoints?: number;
  loyaltyProgram?: string;
  totalCash?: number;
  totalPoints?: number;
  notes?: string;
  needsAttention?: boolean;
  sortPosition: number;
  createdAt: string;
  updatedAt: string;
  legs?: FlightLeg[];
  hotelDetails?: HotelDetails;
  rooms?: LodgingRoom[];
  bookingId?: string | null;
  dismissedAt?: string | null;
  carRentalDetails?: CarRentalDetails | null;
  activityDetails?: ActivityDetails | null;
}

export interface FlightLeg {
  id: string;
  elementId: string;
  legOrder: number;
  departureAirport: string;
  departureDatetime: string;
  arrivalAirport: string;
  arrivalDatetime: string;
  airline?: string;
  flightNumber?: string;
  seatNumbers?: string;
  priceCash?: number;
  pricePoints?: number;
  loyaltyProgram?: string;
  confirmationNumber?: string;
  checkPriceUrl?: string;
  layoverMinutesAfter?: number;
  createdAt: string;
  updatedAt: string;
}

export type PropertyAmenity = 'breakfast' | 'pool' | 'hot_tub' | 'parking' | 'wifi' | 'laundry' | 'airport_shuttle' | 'gym';
export type RoomAmenity = 'fridge' | 'microwave' | 'kitchenette' | 'jetted_tub' | 'balcony';

export interface HotelDetails {
  address: string | null;
  phone: string | null;
  website: string | null;
  checkInDate: string | null;
  checkInTime: string | null;
  checkOutDate: string | null;
  checkOutTime: string | null;
  destinationId: string | null;
  destinationName?: string | null;
  amenities?: PropertyAmenity[];
  otherAmenities?: string | null;
}
export type RoomType = 'standard' | 'suite' | 'studio' | '1br' | '2br' | '3br' | 'other';
export type BedType = 'king' | 'queen' | 'full' | 'twin' | 'sofa_bed' | 'bunk' | 'crib';
export type Refundability = 'free' | 'partial' | 'nonrefundable';

export interface BedCount { type: BedType; count: number }

export interface LodgingRoom {
  id: string;
  elementId: string;
  position: number;
  roomType: RoomType | null;
  beds: BedCount[];
  description: string | null;
  amenities: RoomAmenity[];
  otherAmenities: string | null;
  travelerIds: string[];
}

export type RoomPayload = Partial<Omit<LodgingRoom, 'id' | 'elementId' | 'position'>>;

export interface BookingCoupon {
  id?: string;
  code: string;
  savingsCash: number | null;
  savingsPoints: number | null;
  notes: string | null;
}

export type CarClass =
  | 'economy' | 'compact' | 'midsize' | 'standard' | 'fullsize' | 'premium' | 'luxury'
  | 'suv_compact' | 'suv_midsize' | 'suv_standard' | 'suv_fullsize' | 'minivan' | 'pickup' | 'convertible' | 'mystery' | 'other';

export type CarLocationType = 'on_airport' | 'shuttle' | 'non_airport';

export interface CarDriver {
  participantId: string;
  isPrimary: boolean;
}

export interface CarRentalDetails {
  carClass: CarClass | null;
  exampleModel: string | null;
  pickupDate: string | null;
  pickupTime: string | null;
  pickupLocationType: CarLocationType | null;
  pickupAirportCode: string | null;
  pickupAddress: string | null;
  pickupPhone: string | null;
  returnSameAsPickup: boolean;
  returnDate: string | null;
  returnTime: string | null;
  returnLocationType: CarLocationType | null;
  returnAirportCode: string | null;
  returnAddress: string | null;
  returnPhone: string | null;
  actualMakeModel: string | null;
  actualColor: string | null;
  actualPlate: string | null;
  destinationId: string | null;
  destinationName?: string | null;
  drivers: CarDriver[];
}

export type ActivityKind = 'ticket' | 'reservation' | 'tour';
export type ActivitySourceType = 'direct' | 'website' | 'app' | 'phone' | 'other';
export type DurationUnit = 'hours' | 'days';

export interface ActivityDetails {
  kind: ActivityKind;
  locationName: string | null;
  address: string | null;
  startDate: string | null;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  durationValue: number | null;
  durationUnit: DurationUnit | null;
  quantity: number | null;
  sourceType: ActivitySourceType | null;
  website: string | null;
}

export interface TripElementConfirmation {
  id: string;
  elementId: string;
  legId?: string;
  participantId?: string;
  confirmationNumber: string;
  label?: string;
  createdAt: string;
}

export interface TripLocation {
  id: string;
  tripId: string;
  name: string;
  orderPosition: number;
  createdAt: string;
}

export interface TripParticipant {
  id: string;
  tripId: string;
  userId?: string;
  displayName: string;
  createdAt: string;
}

export interface TripAttachment {
  id: string;
  elementId: string;
  filename: string;
  originalName: string;
  mimeType: string;
  filePath: string;
  fileSize: number;
  createdAt: string;
}

export interface FlightAutofillLookupInput {
  airlineCode: string;
  flightNumber: string;
  flightDate: string;
}

export interface FlightAutofillDetails {
  airlineCode: string;
  flightNumber: string;
  flightDate: string;
  departureAirport?: string;
  arrivalAirport?: string;
  departureDatetime?: string;
  arrivalDatetime?: string;
  statusText?: string;
  sourceUrl: string;
}

export interface BookingMoneyFields {
  bookingSite?: string | null;
  siteItineraryNumber?: string | null;
  advertisedRateCash?: number | null;
  advertisedRatePoints?: number | null;
  dueAtBookingCash?: number | null;
  dueAtBookingPoints?: number | null;
  dueLaterCash?: number | null;
  dueLaterNotes?: string | null;
  refundability?: Refundability | null;
  cancelBy?: string | null;
  cancellationPolicy?: string | null;
  /** Rate options chosen on the booking site, e.g. "Breakfast buffet +$18/nt · Pay now". */
  rateNotes?: string | null;
}

export type BookingStatus = 'planned' | 'booked' | 'cancelled';

export interface TravelerPrice {
  participantId: string;
  priceCash: number | null;
  pricePoints: number | null;
}

// Per-person price for one journey (flight element) on a booking; `travelerPrices` are overrides.
export interface JourneyPrice {
  elementId: string;
  priceCash: number | null;
  pricePoints: number | null;
  travelerPrices: TravelerPrice[];
}

/** Per-person extra on a flight booking, charged for every traveler (e.g. "Trip Protection Plus"). */
export interface BookingAddon {
  label: string;
  priceCash: number;
}

export interface Booking extends BookingMoneyFields {
  id: string;
  tripId: string;
  confirmationNumber: string | null;
  advertisedPriceCash: number | null;
  advertisedPricePoints: number | null;
  loyaltyProgramId: string | null;
  /** Optional so fixtures may omit it; the server always sends it. */
  loyaltyProgramName?: string | null;
  /** Activity bookings only. */
  categoryId?: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  elementIds: string[];
  travelerIds: string[];
  /** Net of refunds. */
  actualTotalCash: number;
  actualTotalPoints: number;
  coupons?: BookingCoupon[];
  /** Missing means 'booked' (older fixtures). */
  status?: BookingStatus;
  replacesBookingId?: string | null;
  cancelledAt?: string | null;
  journeyPrices?: JourneyPrice[];
  refundedCash?: number;
  refundedPoints?: number;
  addons?: BookingAddon[];
}

export interface JourneyPricePayload {
  elementId: string;
  priceCash: number | null;
  pricePoints: number | null;
  travelerPrices?: TravelerPrice[];
}

export interface CreateBookingPayload extends BookingMoneyFields {
  confirmationNumber?: string | null;
  advertisedPriceCash?: number | null;
  advertisedPricePoints?: number | null;
  loyaltyProgramId?: string | null;
  loyaltyProgramName?: string;
  categoryId?: string | null;
  notes?: string | null;
  elementIds: string[];
  travelerIds: string[];
  coupons?: Omit<BookingCoupon, 'id'>[];
  firstTransaction?: FirstTransactionPayload;
  status?: 'planned' | 'booked';
  journeyPrices?: JourneyPricePayload[];
  addons?: BookingAddon[];
}

export type StayBookingPayload = Omit<CreateBookingPayload, 'elementIds' | 'travelerIds' | 'firstTransaction' | 'journeyPrices'>;

// An activity's booking: the stay fields plus travelers and a per-person price (elementId "__self__" before it exists).
export type ActivityBookingPayload = StayBookingPayload & {
  travelerIds?: string[];
  journeyPrices?: JourneyPricePayload[];
};

export type TransactionKind = 'payment' | 'refund' | 'expense' | 'withdrawal';
export type WithdrawalMode = 'track' | 'spend';

export type RefundStatus = 'none' | 'expected' | 'refunded';

export interface ForeignAmount {
  currency: string;
  amount: number;
}

// One row of the trip ledger (server `TripTransaction`). Refund amounts are positive; `cost` has the sign applied.
export interface EstimatedRate {
  currency: string;
  /** USD per 1 unit of `currency`. */
  rate: number;
}

export interface TripTransaction {
  id: string;
  tripId: string;
  bookingId: string | null;
  /** First element of the booking, for "Open booking". */
  elementId: string | null;
  kind: TransactionKind;
  item: string | null;
  /** Item, or the booking's label. */
  label: string;
  categoryId: string | null;
  /** Category name, or 'Uncategorized'. */
  categoryName: string;
  categorySource: 'booking' | 'custom';
  /** Manual expenses and activity bookings (changing it on a booking row changes the booking's category). */
  categoryEditable: boolean;
  amountCash: number;
  amountPoints: number;
  loyaltyProgramId: string | null;
  loyaltyProgramName: string | null;
  transactionDate: string;
  notes: string | null;
  paymentMethodId: string | null;
  paymentMethodNickname: string | null;
  paymentMethodIsCash: boolean;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
  withdrawalMode: WithdrawalMode | null;
  /** USD cost: amount + fees (fees only for a tracked withdrawal). */
  cost: number;
  createdAt: string;
  updatedAt: string;
  /** Manual row with a foreign amount and no rate yet: amountCash is 0 and not real. */
  usdPending: boolean;
  /** While USD is pending: what was paid (a withdrawal's includes its ATM fee). */
  pendingForeign: ForeignAmount | null;
  /** 'cash': priced at a cash withdrawal's rate, which is not stored on the row. */
  rateSource: 'entered' | 'cash' | null;
  /** While USD is pending and a rate is known: the estimate `cost` includes (amountCash stays 0). */
  estimatedUsd: number | null;
  estimatedRate: number | null;
  /** 'nearby': an entered rate on a close transaction; 'trip': the trip's estimated rate. */
  estimatedRateSource: 'nearby' | 'trip' | null;
  needsAttention: boolean;
  /** The user's own flag; needsAttention is this or usdPending. */
  needsAttentionManual: boolean;
  /** Matched against a card statement. */
  reconciled: boolean;
  /** Set on a tip row: the expense it belongs to. */
  parentTransactionId: string | null;
  /** Set on an expense that has a linked tip row. */
  tipTransactionId: string | null;
  /** Tip already inside the amount, for reference (foreign currency when the row is foreign). */
  includedTip: number | null;
  /** Withdrawals: ATM fee in the withdrawal's currency, and its USD share once the rate is known. */
  atmFeeForeign: number | null;
  atmFeeCash: number | null;
  bankFeeCash: number;
  fxFeeRefund: RefundStatus;
  atmFeeRefund: RefundStatus;
  bankFeeRefund: RefundStatus;
  feesAwaitingRefund: { usd: number; foreign: ForeignAmount | null };
}

export type BookingTransaction = TripTransaction;

export interface TransactionPayload {
  /** Create only. */
  kind?: TransactionKind;
  item?: string;
  categoryId?: string | null;
  amountCash?: number;
  amountPoints?: number;
  transactionDate?: string;
  notes?: string | null;
  paymentMethodId?: string | null;
  paymentMethodName?: string;
  loyaltyProgramId?: string | null;
  loyaltyProgramName?: string;
  foreignCurrency?: string | null;
  foreignAmount?: number | null;
  exchangeRate?: number | null;
  fxFeeCash?: number;
  otherFeesCash?: number;
  otherFeesLabel?: string | null;
  withdrawalMode?: WithdrawalMode | null;
  needsAttention?: boolean;
  reconciled?: boolean;
  includedTip?: number | null;
  atmFeeForeign?: number | null;
  bankFeeCash?: number;
  fxFeeRefund?: RefundStatus;
  atmFeeRefund?: RefundStatus;
  bankFeeRefund?: RefundStatus;
  /** Create only: this row is the tip of that expense. */
  parentTransactionId?: string;
  /** Create of an expense only: also create its linked tip. */
  tip?: { amount: number; paidWith: 'separate' | 'cash' };
}

export type AddBookingTransactionPayload = TransactionPayload;

export interface RefundPayload {
  amountCash?: number;
  amountPoints?: number;
  transactionDate?: string;
  paymentMethodId?: string | null;
  paymentMethodName?: string;
  notes?: string | null;
}

export interface CancelPayload {
  cancelledAt: string;
  refund?: RefundPayload | null;
}

// Fields for a replacement or newly-booked booking. Flights/stay are kept from the old booking.
export type LifecycleBookingPayload = Partial<Omit<CreateBookingPayload, 'elementIds' | 'status'>>;

export interface RebookPayload {
  cancel: CancelPayload;
  booking: LifecycleBookingPayload;
}

export type MarkBookedPayload = Omit<LifecycleBookingPayload, 'travelerIds'>;

export interface FirstTransactionPayload {
  transactionDate: string;
  paymentMethodId?: string | null;
  paymentMethodName?: string;
  /** Only sent when the user typed an amount; otherwise the server records the due at booking. */
  amountCash?: number | null;
  amountPoints?: number | null;
}

export interface PaymentMethod {
  id: string;
  nickname: string;
  archived: boolean;
  /** The family's built-in Cash method (cannot be renamed, archived or deleted). */
  isCash: boolean;
  /** Fee refund defaults for new transactions paid with this method. */
  refundsFxFees?: boolean;
  refundsAtmFees?: boolean;
  refundsBankFees?: boolean;
  transactionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyProgram {
  id: string;
  name: string;
  archived: boolean;
  /** Bookings plus transactions that use the program. */
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FlightTravelerSeat {
  id: string;
  legId: string;
  participantId: string;
  seatNumber: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FlightLegPayload {
  id?: string;
  legOrder?: number;
  departureAirport: string;
  departureDatetime: string;
  arrivalAirport: string;
  arrivalDatetime: string;
  airline?: string;
  flightNumber?: string;
  checkPriceUrl?: string;
}

export interface TripDestination {
  id: string;
  tripId: string;
  name: string;
  color: string | null;
  position: number;
  packingListId: string;
  memberIds: string[];
}

/** `trip_destination` on GET /packing-lists/:id */
export interface ListTripContext {
  tripId: string;
  tripName: string;
  destinations: TripDestination[];
}

/** `trip_destination` on each list from GET /families/:familyId/packing-lists */
export interface ListTripSummary {
  tripId: string;
  tripName: string;
  destinationId: string;
  destinationName: string;
  position: number;
  destinationCount: number;
  color?: string | null;
  tripStartDate?: string | null;
  tripEndDate?: string | null;
}

export interface DestinationWritePayload {
  name?: string;
  memberIds?: string[];
  itemGroupIds?: string[];
  packingListId?: string;
  color?: string;
  position?: number;
  /** Take the chosen people (and their items) out of the trip's other destinations. */
  moveFrom?: boolean;
  /** Only used when the trip had one destination: where its whole-family items go. */
  sharedItemsTo?: 'existing' | 'new';
}

export interface CopyTripPayload {
  name: string;
  includeOneOffs: boolean;
}

export interface CopyTripResult {
  trip: Trip;
  destinations: TripDestination[];
}

export interface SplitListPayload {
  sourceListId: string;
  destinations: { name: string; memberIds: string[] }[];
  sharedItemsDestinationIndex: number;
}

export interface SplitResult {
  destinations: TripDestination[];
  skippedCount: number;
}

export type SystemCategoryKey = 'flight' | 'lodging' | 'transit' | 'cash_withdrawal';

export interface ExpenseCategory {
  id: string;
  name: string;
  position: number;
  /** Built-in (locked) categories have a key. */
  systemKey: SystemCategoryKey | null;
  archived: boolean;
  /** Transactions plus bookings using the category. */
  transactionCount: number;
  createdAt: string;
  updatedAt: string;
}

export type RefundFlags = Partial<Pick<PaymentMethod, 'refundsFxFees' | 'refundsAtmFees' | 'refundsBankFees'>>;

/** A previous manual expense name, for the vendor type-ahead. */
export interface ExpenseVendor {
  name: string;
  categoryId: string | null;
  paymentMethodId: string | null;
  count: number;
  lastUsedAt: string;
}

export interface CashHistoryLine {
  date: string;
  label: string;
  /** Signed: + into the wallet, − out of it. */
  amount: number;
  transactionId: string | null;
  entryId: string | null;
}

export interface CashBalance {
  currency: string;
  balance: number;
  start: { entryId: string; amount: number; exchangeRate: number | null; date: string } | null;
  history: CashHistoryLine[];
}

export interface CashCountResult {
  balance: CashBalance;
  createdTransactionId: string | null;
  createdEntryId: string | null;
}
