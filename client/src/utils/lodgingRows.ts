import { Booking, TripDestination, TripElement } from '../types/trip';
import { FlightTotals, formatPaid, formatPrice } from './flightRows';
import { formatMoney } from './money';
import { dueTotals, paidTotals } from './dues';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { nightsBetween } from './tripDates';
import {
  DeadlineState, cancelDeadlineState, cancelLabel, formatQuoteMoney, formatQuotePrice, nightlyPrice, paymentSummary,
} from './lodging';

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

function shortDate(ymd: string | null | undefined): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// The row's price: the dues when any is above 0, else the quote, else what was paid.
// A planned stay only has a quote, so its dues (copied from a duplicated stay) are ignored.
export function stayPriceLabel(b: Booking | null, nights: number | null): string {
  if (!b) return '—';
  const totals = bookingStatus(b) === 'planned' ? null : dueTotals(b);
  if (totals && (totals.cash > 0 || totals.points > 0)) {
    let label = `${formatPrice(totals.cash, totals.points)} total`;
    const atBooking = formatPrice(b.dueAtBookingCash, b.dueAtBookingPoints);
    const atCheckIn = b.dueLaterCash ? formatMoney(b.dueLaterCash) : '';
    if (atBooking && atCheckIn) label += ` · ${atBooking} at booking · ${atCheckIn} at check-in`;
    else if (atCheckIn) label += ' · at check-in';
    if (totals.points === 0 && nights && nights > 0) label += ` (${formatMoney(round2(totals.cash / nights))}/nt)`;
    return label;
  }
  const quote = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const nightly = nightlyPrice(b, nights);
  if (quote) return `Quote ${quote}${nightly ? ` (${formatQuoteMoney(nightly)}/nt)` : ''}`;
  if (nightly) return `Quote ${formatQuoteMoney(nightly)}/nt`;
  if (b.actualTotalCash || b.actualTotalPoints) return `Paid ${formatPrice(b.actualTotalCash, b.actualTotalPoints)}`;
  return '—';
}

// The stay's booking: by bookingId (the server's active booking), else the non-cancelled one linking only this stay,
// else the last cancelled one (an archived stay).
export function stayBooking(element: TripElement, bookings: Booking[]): Booking | null {
  if (element.bookingId) {
    const byId = bookings.find(b => b.id === element.bookingId);
    if (byId) return byId;
  }
  const linked = bookings.filter(b => b.elementIds.length === 1 && b.elementIds[0] === element.id);
  return linked.find(b => bookingStatus(b) !== 'cancelled') ?? linked[linked.length - 1] ?? null;
}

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

// Per element (each owns one booking): the amounts due if any are set, else the advertised total, else what was paid.
export function elementTotals(elements: TripElement[], bookings: Booking[], elementType: 'hotel' | 'activity'): FlightTotals {
  let cash = 0;
  let points = 0;
  for (const element of elements) {
    if (element.elementType !== elementType) continue;
    const b = stayBooking(element, bookings);
    if (!b || bookingStatus(b) !== 'booked') continue;
    const summary = paymentSummary(b);
    if (summary) {
      cash += summary.dueCash;
      points += summary.duePoints;
    } else if (b.advertisedPriceCash || b.advertisedPricePoints) {
      cash += b.advertisedPriceCash ?? 0;
      points += b.advertisedPricePoints ?? 0;
    } else {
      cash += b.actualTotalCash;
      points += b.actualTotalPoints;
    }
  }
  cash = Math.round(cash * 100) / 100;
  const ids = new Set(elements.filter(e => e.elementType === elementType).map(e => e.id));
  const paid = paidTotals(bookings, ids);
  return { cash, points, label: formatPrice(cash, points), ...paid, paidLabel: formatPaid(paid.paidCash, paid.paidPoints) };
}

export function lodgingTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  return elementTotals(elements, bookings, 'hotel');
}
