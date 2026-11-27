import { Booking, LifecycleBookingPayload, TripElement } from '../types/trip';
import { FirstPaymentDraft, dueAtBookingLabel, emptyFirstPayment, firstTransactionForDues, firstTransactionPayload, hasDueAtBooking } from './priceEntry';
import { JourneyGridValue, gridDues, gridFromBooking, gridPayload, validateGrid } from './journeyPrices';
import { StayDraft, stayDraftFromElement, stayPayload, validateStayDraft } from './stayDraft';
import { formatPrice } from './flightRows';
import { sortFlightsByDate } from './bookingCoverage';
import { bookingTotal } from './bookingChain';

export interface FlightBookingDraft {
  kind: 'flight';
  confirmationNumber: string;
  loyaltyProgram: string;
  grid: JourneyGridValue;
  travelerIds: string[];
  first: FirstPaymentDraft;
}

export interface StayBookingDraft {
  kind: 'stay';
  stay: StayDraft;
  first: FirstPaymentDraft;
}

export type NewBookingDraft = FlightBookingDraft | StayBookingDraft;

// `fresh` (rebook): confirmation and itinerary numbers start blank. Otherwise (mark as booked) they're kept.
export function newBookingDraft(booking: Booking, elements: TripElement[], { fresh }: { fresh: boolean }): NewBookingDraft {
  const stay = elements.find(e => e.elementType === 'hotel' && booking.elementIds.includes(e.id));
  if (stay) {
    const draft = stayDraftFromElement(stay, booking);
    return { kind: 'stay', stay: fresh ? { ...draft, confirmationNumber: '', siteItineraryNumber: '' } : draft, first: emptyFirstPayment() };
  }
  const journeyIds = sortFlightsByDate(elements).filter(f => booking.elementIds.includes(f.id)).map(f => f.id);
  return {
    kind: 'flight',
    confirmationNumber: fresh ? '' : booking.confirmationNumber ?? '',
    loyaltyProgram: booking.loyaltyProgram ?? '',
    grid: gridFromBooking(booking, journeyIds, booking.travelerIds),
    travelerIds: booking.travelerIds,
    first: emptyFirstPayment(),
  };
}

// What "Also record payment" would record; '' when nothing is due at booking.
export function newBookingDueLabel(d: NewBookingDraft): string {
  if (d.kind === 'stay') return hasDueAtBooking(d.stay.price) ? dueAtBookingLabel(d.stay.price) : '';
  const dues = gridDues(d.grid, d.travelerIds);
  return formatPrice(dues.dueAtBookingCash, dues.dueAtBookingPoints);
}

// Bookings from before per-person prices only have stored dues; '' when there's nothing to show.
export function legacyTotalLabel(booking: Booking): string {
  if (booking.journeyPrices?.length) return '';
  const total = bookingTotal(booking);
  return formatPrice(total.cash, total.points);
}

// A rebooked flight must carry a price, otherwise the old fare would count as savings.
export function validateNewBooking(d: NewBookingDraft, { requirePrice = false }: { requirePrice?: boolean } = {}): string | null {
  if (d.kind === 'stay') return validateStayDraft(d.stay);
  const problem = validateGrid(d.grid);
  if (problem || !requirePrice) return problem;
  const dues = gridDues(d.grid, d.travelerIds);
  return dues.dueAtBookingCash == null && dues.dueAtBookingPoints == null ? 'Enter the new price' : null;
}

export function newBookingPayload(d: NewBookingDraft): LifecycleBookingPayload {
  if (d.kind === 'stay') {
    const firstTransaction = firstTransactionPayload(d.first, d.stay.price);
    return { ...stayPayload(d.stay).booking, ...(firstTransaction ? { firstTransaction } : {}) };
  }
  const firstTransaction = firstTransactionForDues(d.first, gridDues(d.grid, d.travelerIds));
  return {
    confirmationNumber: d.confirmationNumber.trim() || null,
    loyaltyProgram: d.loyaltyProgram.trim() || null,
    journeyPrices: gridPayload(d.grid),
    ...(firstTransaction ? { firstTransaction } : {}),
  };
}
