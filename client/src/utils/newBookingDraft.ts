import { Booking, LifecycleBookingPayload, TripElement } from '../types/trip';
import { DueAtBooking, FirstPaymentDraft, emptyFirstPayment, firstPaymentHasPoints, firstPaymentWithoutPoints, firstTransactionFor, toDues, validateFirstPayment } from './priceEntry';
import { JourneyGridValue, gridDues, gridFromBooking, gridHasPoints, gridPayload, gridWithoutPoints, validateGrid } from './journeyPrices';
import { StayDraft, stayDraftFromElement, stayPayload, validateStayDraft } from './stayDraft';
import { CarDraft, carDraftFromElement, carPayload, validateCarDraft } from './carDraft';
import { formatPrice } from './flightRows';
import { sortFlightsByDate } from './bookingCoverage';
import { bookingTotal } from './bookingChain';
import { AddonDraft, addonDraftsFrom, addonPayload, validateAddonDrafts, withAddonDues } from './bookingAddons';
import { FlightBookingInfo, flightInfoFrom, flightInfoHasPoints, flightInfoPayload, flightInfoWithoutPoints, validateFlightInfo } from './flightBookingInfo';
import { bookingDraftHasPoints, bookingDraftWithoutPoints } from './bookingDraft';

export interface FlightBookingDraft {
  kind: 'flight';
  info: FlightBookingInfo;
  addons: AddonDraft[];
  grid: JourneyGridValue;
  travelerIds: string[];
  first: FirstPaymentDraft;
}

export interface StayBookingDraft {
  kind: 'stay';
  stay: StayDraft;
  first: FirstPaymentDraft;
}

export interface CarBookingDraft {
  kind: 'car';
  car: CarDraft;
  first: FirstPaymentDraft;
}

export type NewBookingDraft = FlightBookingDraft | StayBookingDraft | CarBookingDraft;

// `fresh` (rebook): confirmation and itinerary numbers start blank. Otherwise (mark as booked) they're kept.
export function newBookingDraft(booking: Booking, elements: TripElement[], { fresh }: { fresh: boolean }): NewBookingDraft {
  const stay = elements.find(e => e.elementType === 'hotel' && booking.elementIds.includes(e.id));
  if (stay) {
    const draft = stayDraftFromElement(stay, booking);
    return { kind: 'stay', stay: fresh ? { ...draft, confirmationNumber: '', siteItineraryNumber: '' } : draft, first: emptyFirstPayment() };
  }
  const car = elements.find(e => e.elementType === 'car_rental' && booking.elementIds.includes(e.id));
  if (car) {
    const draft = carDraftFromElement(car, booking);
    return { kind: 'car', car: fresh ? { ...draft, confirmationNumber: '', siteItineraryNumber: '' } : draft, first: emptyFirstPayment() };
  }
  const journeyIds = sortFlightsByDate(elements).filter(f => booking.elementIds.includes(f.id)).map(f => f.id);
  const info = flightInfoFrom(booking);
  return {
    kind: 'flight',
    info: fresh ? { ...info, confirmationNumber: '', siteItineraryNumber: '' } : info,
    addons: addonDraftsFrom(booking.addons),
    grid: gridFromBooking(booking, journeyIds, booking.travelerIds),
    travelerIds: booking.travelerIds,
    first: emptyFirstPayment(),
  };
}

// The new booking's due at booking, which "Also record payment" follows.
export function newBookingDues(d: NewBookingDraft): DueAtBooking {
  if (d.kind === 'stay' || d.kind === 'car') {
    const { dueAtBookingCash, dueAtBookingPoints } = toDues(d.kind === 'stay' ? d.stay.price : d.car.price);
    return { dueAtBookingCash, dueAtBookingPoints };
  }
  return withAddonDues(gridDues(d.grid, d.travelerIds), d.addons, d.travelerIds.length);
}

// The "Use points" box starts ticked when the draft or its first payment already holds points.
export function newBookingHasPoints(d: NewBookingDraft): boolean {
  const own = d.kind === 'stay' ? bookingDraftHasPoints(d.stay)
    : d.kind === 'car' ? bookingDraftHasPoints(d.car)
      : gridHasPoints(d.grid) || flightInfoHasPoints(d.info);
  return own || firstPaymentHasPoints(d.first);
}

export function newBookingWithoutPoints(d: NewBookingDraft): NewBookingDraft {
  const first = firstPaymentWithoutPoints(d.first);
  if (d.kind === 'stay') return { ...d, stay: bookingDraftWithoutPoints(d.stay), first };
  if (d.kind === 'car') return { ...d, car: bookingDraftWithoutPoints(d.car), first };
  return { ...d, grid: gridWithoutPoints(d.grid), info: flightInfoWithoutPoints(d.info), first };
}

// Bookings from before per-person prices only have stored dues; '' when there's nothing to show.
export function legacyTotalLabel(booking: Booking): string {
  if (booking.journeyPrices?.length) return '';
  const total = bookingTotal(booking);
  return formatPrice(total.cash, total.points);
}

// A rebooked flight must carry a price, otherwise the old fare would count as savings.
export function validateNewBooking(d: NewBookingDraft, { requirePrice = false }: { requirePrice?: boolean } = {}): string | null {
  if (d.kind === 'stay') return validateStayDraft(d.stay) ?? validateFirstPayment(d.first);
  if (d.kind === 'car') return validateCarDraft(d.car) ?? validateFirstPayment(d.first);
  const problem = validateGrid(d.grid) ?? validateFlightInfo(d.info) ?? validateAddonDrafts(d.addons) ?? validateFirstPayment(d.first);
  if (problem || !requirePrice) return problem;
  const dues = gridDues(d.grid, d.travelerIds);
  return dues.dueAtBookingCash == null && dues.dueAtBookingPoints == null ? 'Enter the new price' : null;
}

export function newBookingPayload(d: NewBookingDraft): LifecycleBookingPayload {
  const firstTransaction = firstTransactionFor(d.first, newBookingDues(d));
  if (d.kind === 'stay') {
    return { ...stayPayload(d.stay).booking, ...(firstTransaction ? { firstTransaction } : {}) };
  }
  if (d.kind === 'car') {
    return { ...carPayload(d.car).booking, ...(firstTransaction ? { firstTransaction } : {}) };
  }
  return {
    ...flightInfoPayload(d.info),
    journeyPrices: gridPayload(d.grid),
    addons: addonPayload(d.addons),
    ...(firstTransaction ? { firstTransaction } : {}),
  };
}
