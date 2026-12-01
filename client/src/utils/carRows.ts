import { Booking, TripDestination, TripElement } from '../types/trip';
import { FlightTotals, formatPrice } from './flightRows';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { DeadlineState, cancelDeadlineState, cancelLabel, paymentSummary } from './lodging';
import { bookingPriceLabel, shortDate, singleBooking, singleBookingTotals } from './bookingRows';
import { CAR_LABELS } from './bookingLabels';
import { carTitle, rentalDays, routeLabel } from './carRental';

export interface CarRow {
  id: string;
  /** "Hertz · Midsize". */
  name: string;
  pickupDate: string;
  dateLabel: string;
  days: number | null;
  locationLabel: string;
  priceLabel: string;
  confirmation: string;
  status: ElementStatus;
  destination: { name: string; color: string | null } | null;
  deadline: { label: string; state: Exclude<DeadlineState, 'none'> } | null;
  /** "Paid $350.00" when the booking has net payments; null when none or when the price label already says it. */
  paid: string | null;
  remaining: string | null;
}

export function buildCarRows(elements: TripElement[], bookings: Booking[], destinations: TripDestination[], now: Date = new Date()): CarRow[] {
  return elements
    .filter(e => e.elementType === 'car_rental')
    .map(element => {
      const c = element.carRentalDetails;
      const b = singleBooking(element, bookings);
      const booked = b !== null && bookingStatus(b) === 'booked';
      const days = rentalDays(c);
      const dateLabel = c?.pickupDate && c?.returnDate
        ? `${shortDate(c.pickupDate)} → ${shortDate(c.returnDate)}${days ? ` · ${days} day${days === 1 ? '' : 's'}` : ''}`
        : '';

      const priceLabel = bookingPriceLabel(b, days, CAR_LABELS);
      const paidCash = Math.max(0, b?.actualTotalCash ?? 0);
      const paidPoints = Math.max(0, b?.actualTotalPoints ?? 0);
      const paidText = paidCash > 0 || paidPoints > 0 ? `Paid ${formatPrice(paidCash, paidPoints)}` : null;

      const state = booked ? cancelDeadlineState(b.cancelBy ?? null, now) : 'none';
      const summary = booked ? paymentSummary(b, CAR_LABELS.later) : null;
      const dest = c?.destinationId ? destinations.find(d => d.id === c.destinationId) : undefined;

      return {
        id: element.id,
        name: carTitle(element),
        pickupDate: c?.pickupDate ?? '',
        dateLabel,
        days,
        locationLabel: routeLabel(c),
        priceLabel,
        confirmation: b ? [b.siteItineraryNumber, b.confirmationNumber].filter(Boolean).join(' / ') || '—' : '—',
        status: elementStatus(element, bookings),
        destination: dest ? { name: dest.name, color: dest.color } : null,
        deadline: state !== 'none' ? { label: cancelLabel(b), state } : null,
        paid: paidText && paidText !== priceLabel ? paidText : null,
        remaining: summary && (summary.remainingCash > 0 || summary.remainingPoints > 0) ? summary.label : null,
      };
    })
    .sort((a, b) => {
      if (a.pickupDate !== b.pickupDate) {
        if (!a.pickupDate) return 1;
        if (!b.pickupDate) return -1;
        return a.pickupDate < b.pickupDate ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
}

// Per booked car: the amounts due if any are set, else the advertised total, else what was paid.
export function carTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  return singleBookingTotals(elements, bookings, 'car_rental');
}
