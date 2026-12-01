// client/src/utils/activityRows.ts
import { ActivityDetails, ActivityKind, Booking, TripElement, TripParticipant } from '../types/trip';
import { FlightTotals, formatPrice } from './flightRows';
import { formatMoney } from './money';
import { dueTotals } from './dues';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { DeadlineState, cancelDeadlineState, cancelLabel, formatQuotePrice, formatTime, paymentSummary } from './lodging';
import { singleBooking, singleBookingTotals } from './bookingRows';
import { duesLine } from './priceEntry';
import { DUE_LATER_LABEL, DUE_LATER_SHORT } from './activityLabels';

export interface ActivityRow {
  id: string;
  name: string;
  kind: ActivityKind;
  startDate: string;
  startTime: string;
  whenLabel: string;
  location: string;
  whoLabel: string;
  priceLabel: string;
  confirmation: string;
  status: ElementStatus;
  deadline: { label: string; state: Exclude<DeadlineState, 'none'> } | null;
  paid: string | null;
  remaining: string | null;
}

function localDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const longDay = (ymd: string) => localDate(ymd).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const shortDay = (ymd: string) => localDate(ymd).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function inclusiveDays(start: string, end: string): number {
  const utc = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(end) - utc(start)) / 86400000) + 1;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function durationLabel(value: number | null | undefined, unit: string | null | undefined): string {
  if (!value) return '';
  return unit === 'days' ? plural(value, 'day', 'days') : plural(value, 'hr', 'hrs');
}

// "Sat, May 8 · 7:30 PM", "Sat, May 8 · 10:00 AM–12:00 PM", "May 10 → May 13 · 4 days", "Sat, May 8 · 9:00 AM · 3 hrs".
export function activityWhenLabel(a: ActivityDetails | null | undefined): string {
  if (!a?.startDate) return '';
  if (a.endDate && a.endDate !== a.startDate) {
    return `${shortDay(a.startDate)} → ${shortDay(a.endDate)} · ${plural(inclusiveDays(a.startDate, a.endDate), 'day', 'days')}`;
  }
  const start = formatTime(a.startTime);
  const end = formatTime(a.endTime);
  const time = start && end ? `${start}–${end}` : start;
  const duration = end ? '' : durationLabel(a.durationValue, a.durationUnit);
  return [longDay(a.startDate), time, duration].filter(Boolean).join(' · ');
}

const QUANTITY_TEXT: Record<ActivityKind, (n: number) => string> = {
  ticket: n => plural(n, 'ticket', 'tickets'),
  reservation: n => `party of ${n}`,
  tour: n => plural(n, 'person', 'people'),
};

// Names for 1–3 travelers, else "N travelers"; then the quantity ("2 tickets", "party of 4", "2 people").
export function activityWhoLabel(
  kind: ActivityKind, travelerIds: string[], participants: TripParticipant[], quantity: number | null | undefined,
): string {
  const names = travelerIds.map(id => participants.find(p => p.id === id)?.displayName).filter((n): n is string => Boolean(n));
  const who = travelerIds.length === 0 ? ''
    : travelerIds.length <= 3 && names.length === travelerIds.length ? names.join(', ')
      : `${travelerIds.length} travelers`;
  return [who, quantity ? QUANTITY_TEXT[kind](quantity) : ''].filter(Boolean).join(' · ');
}

// The dues if any is above 0 (a planned booking's dues are ignored), else the quote, else what was paid.
export function activityPriceLabel(b: Booking | null, kind: ActivityKind): string {
  if (!b) return '—';
  const later = DUE_LATER_SHORT[kind];
  const planned = bookingStatus(b) === 'planned';
  const totals = planned ? null : dueTotals(b);
  if (totals && (totals.cash > 0 || totals.points > 0)) {
    const atBooking = formatPrice(b.dueAtBookingCash, b.dueAtBookingPoints);
    const dueLater = b.dueLaterCash ? formatMoney(b.dueLaterCash) : '';
    const prices = b.journeyPrices ?? [];
    const single = prices.length === 1 && prices[0].travelerPrices.length === 0 ? prices[0] : null;
    const each = single ? formatPrice(single.priceCash, single.pricePoints) : '';
    if (each && atBooking) return `${formatPrice(totals.cash, totals.points)} total (${each}/person)${dueLater ? ` · ${dueLater} ${later}` : ''}`;
    if (atBooking && dueLater) return `${formatPrice(totals.cash, totals.points)} total · ${atBooking} at booking · ${dueLater} ${later}`;
    if (dueLater) return `${dueLater} ${later}`;
    return `${formatPrice(totals.cash, totals.points)} total`;
  }
  const quote = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  if (quote) return `Quote ${quote}`;
  if (b.actualTotalCash || b.actualTotalPoints) return `Paid ${formatPrice(b.actualTotalCash, b.actualTotalPoints)}`;
  return planned ? '—' : 'No prepayment';
}

// "Total $180.00 · At booking $120.00 · Due at venue $60.00 (note)".
export function activityDuesLine(b: Booking, kind: ActivityKind): string {
  return duesLine(b, { withTotal: true, laterLabel: DUE_LATER_LABEL[kind] });
}

export function buildActivityRows(
  elements: TripElement[], bookings: Booking[], participants: TripParticipant[], now: Date = new Date(),
): ActivityRow[] {
  return elements
    .filter(e => e.elementType === 'activity')
    .map(element => {
      const a = element.activityDetails;
      const kind = a?.kind ?? 'ticket';
      const b = singleBooking(element, bookings);
      const booked = b !== null && bookingStatus(b) === 'booked';
      const priceLabel = activityPriceLabel(b, kind);
      const paidCash = Math.max(0, b?.actualTotalCash ?? 0);
      const paidPoints = Math.max(0, b?.actualTotalPoints ?? 0);
      const paidText = paidCash > 0 || paidPoints > 0 ? `Paid ${formatPrice(paidCash, paidPoints)}` : null;
      const state = booked ? cancelDeadlineState(b.cancelBy ?? null, now) : 'none';
      const summary = booked ? paymentSummary(b) : null;
      return {
        id: element.id,
        name: element.name,
        kind,
        startDate: a?.startDate ?? '',
        startTime: a?.startTime ?? '',
        whenLabel: activityWhenLabel(a),
        location: a?.locationName ?? '',
        whoLabel: activityWhoLabel(kind, b?.travelerIds ?? [], participants, a?.quantity),
        priceLabel,
        confirmation: b ? [b.siteItineraryNumber, b.confirmationNumber].filter(Boolean).join(' / ') || '—' : '—',
        status: elementStatus(element, bookings),
        deadline: state !== 'none' ? { label: cancelLabel(b), state } : null,
        paid: paidText && paidText !== priceLabel ? paidText : null,
        remaining: summary && (summary.remainingCash > 0 || summary.remainingPoints > 0)
          ? summary.label.replace(/ at check-in$/, ` ${DUE_LATER_SHORT[kind]}`)
          : null,
      };
    })
    .sort((x, y) => {
      if (x.startDate !== y.startDate) {
        if (!x.startDate) return 1;
        if (!y.startDate) return -1;
        return x.startDate < y.startDate ? -1 : 1;
      }
      if (x.startTime !== y.startTime) return x.startTime < y.startTime ? -1 : 1;
      return x.name.localeCompare(y.name);
    });
}

export function activityTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  return singleBookingTotals(elements, bookings, 'activity');
}
