import { Booking, TripElement } from '../types/trip';
import { FlightTotals, formatPaid, formatPrice } from './flightRows';
import { formatMoney } from './money';
import { dueTotals, paidTotals } from './dues';
import { bookingStatus } from './elementStatus';
import { formatQuoteMoney, formatQuotePrice, paymentSummary, unitPrice } from './lodging';
import { BookingLabels, STAY_LABELS } from './bookingLabels';

export function shortDate(ymd: string | null | undefined): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// A row's price: the dues when any is above 0, else the quote, else what was paid. `units` is nights (stays) or
// days (cars). A planned element only has a quote, so its dues (copied from a duplicated one) are ignored.
export function bookingPriceLabel(b: Booking | null, units: number | null, labels: BookingLabels = STAY_LABELS): string {
  if (!b) return '—';
  const totals = bookingStatus(b) === 'planned' ? null : dueTotals(b);
  if (totals && (totals.cash > 0 || totals.points > 0)) {
    let label = `${formatPrice(totals.cash, totals.points)} total`;
    const atBooking = formatPrice(b.dueAtBookingCash, b.dueAtBookingPoints);
    const later = b.dueLaterCash ? formatMoney(b.dueLaterCash) : '';
    if (atBooking && later) label += ` · ${atBooking} at booking · ${later} at ${labels.later}`;
    else if (later) label += ` · at ${labels.later}`;
    if (totals.points === 0 && units && units > 0) label += ` (${formatMoney(round2(totals.cash / units))}${labels.rateSuffix})`;
    return label;
  }
  const quote = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const rate = unitPrice(b, units);
  if (quote) return `Quote ${quote}${rate ? ` (${formatQuoteMoney(rate)}${labels.rateSuffix})` : ''}`;
  if (rate) return `Quote ${formatQuoteMoney(rate)}${labels.rateSuffix}`;
  if (b.actualTotalCash || b.actualTotalPoints) return `Paid ${formatPrice(b.actualTotalCash, b.actualTotalPoints)}`;
  return '—';
}

// A stay's, car's or activity's booking: by bookingId (the server's active booking), else the non-cancelled one linking only
// this element, else the last cancelled one (an archived element).
export function singleBooking(element: TripElement, bookings: Booking[]): Booking | null {
  if (element.bookingId) {
    const byId = bookings.find(b => b.id === element.bookingId);
    if (byId) return byId;
  }
  const linked = bookings.filter(b => b.elementIds.length === 1 && b.elementIds[0] === element.id);
  return linked.find(b => bookingStatus(b) !== 'cancelled') ?? linked[linked.length - 1] ?? null;
}

// Per element of `type` with a booked booking: the amounts due if any are set, else the advertised total, else what
// was paid. Paid covers every booking of those elements.
export function singleBookingTotals(elements: TripElement[], bookings: Booking[], type: TripElement['elementType']): FlightTotals {
  let cash = 0;
  let points = 0;
  const ofType = elements.filter(e => e.elementType === type);
  for (const element of ofType) {
    const b = singleBooking(element, bookings);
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
  cash = round2(cash);
  const paid = paidTotals(bookings, new Set(ofType.map(e => e.id)));
  return { cash, points, label: formatPrice(cash, points), ...paid, paidLabel: formatPaid(paid.paidCash, paid.paidPoints) };
}
