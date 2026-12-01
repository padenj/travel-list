import { Booking, TripDestination, TripElement } from '../types/trip';
import { FlightTotals, formatPrice } from './flightRows';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { nightsBetween } from './tripDates';
import { DeadlineState, cancelDeadlineState, cancelLabel, paymentSummary } from './lodging';
import { bookingPriceLabel, shortDate, singleBooking, singleBookingTotals } from './bookingRows';

export interface LodgingRow {
  id: string;
  name: string;
  checkInDate: string;
  dateLabel: string;
  nights: number | null;
  priceLabel: string;
  confirmation: string;
  roomCount: number;
  status: ElementStatus;
  destination: { name: string; color: string | null } | null;
  deadline: { label: string; state: Exclude<DeadlineState, 'none'> } | null;
  /** "Paid $500.00" when the booking has net payments (any status); null when none or when the price label already says it. */
  paid: string | null;
  remaining: string | null;
}

// The row's price; see bookingPriceLabel.
export function stayPriceLabel(b: Booking | null, nights: number | null): string {
  return bookingPriceLabel(b, nights);
}

// The stay's booking; see singleBooking.
export const stayBooking = singleBooking;

export function buildLodgingRows(elements: TripElement[], bookings: Booking[], destinations: TripDestination[], now: Date = new Date()): LodgingRow[] {
  return elements
    .filter(e => e.elementType === 'hotel')
    .map(element => {
      const h = element.hotelDetails;
      const b = stayBooking(element, bookings);
      const status = elementStatus(element, bookings);
      const booked = b !== null && bookingStatus(b) === 'booked';
      const nights = nightsBetween(h?.checkInDate, h?.checkOutDate);
      const dateLabel = h?.checkInDate && h?.checkOutDate
        ? `${shortDate(h.checkInDate)} → ${shortDate(h.checkOutDate)}${nights ? ` · ${nights} nt${nights === 1 ? '' : 's'}` : ''}`
        : '';

      const priceLabel = stayPriceLabel(b, nights);
      const paidCash = Math.max(0, b?.actualTotalCash ?? 0);
      const paidPoints = Math.max(0, b?.actualTotalPoints ?? 0);
      const paidText = paidCash > 0 || paidPoints > 0 ? `Paid ${formatPrice(paidCash, paidPoints)}` : null;

      const confirmation = b ? [b.siteItineraryNumber, b.confirmationNumber].filter(Boolean).join(' / ') || '—' : '—';
      const state = booked ? cancelDeadlineState(b.cancelBy ?? null, now) : 'none';
      const summary = booked ? paymentSummary(b) : null;
      const dest = h?.destinationId ? destinations.find(d => d.id === h.destinationId) : undefined;

      return {
        id: element.id,
        name: element.name,
        checkInDate: h?.checkInDate ?? '',
        dateLabel,
        nights,
        priceLabel,
        confirmation,
        roomCount: element.rooms?.length ?? 0,
        status,
        destination: dest ? { name: dest.name, color: dest.color } : null,
        deadline: state !== 'none' ? { label: cancelLabel(b), state } : null,
        paid: paidText && paidText !== priceLabel ? paidText : null,
        remaining: summary && (summary.remainingCash > 0 || summary.remainingPoints > 0) ? summary.label : null,
      };
    })
    .sort((a, b) => {
      if (a.checkInDate !== b.checkInDate) {
        if (!a.checkInDate) return 1;
        if (!b.checkInDate) return -1;
        return a.checkInDate < b.checkInDate ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
}

// Per stay: the amounts due if any are set, else the advertised total, else what was paid.
export function lodgingTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  return singleBookingTotals(elements, bookings, 'hotel');
}
