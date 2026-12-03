import { Booking, TripElement } from '../types/trip';
import { formatDayOffset, formatLayover } from './flightLegs';
import { dueTotals, paidTotals } from './dues';
import { formatMoney } from './money';
import { ElementStatus, bookingStatus, elementStatus } from './elementStatus';
import { bookingReference } from './flightBookingInfo';

export interface FlightRowLeg {
  id: string;
  label: string;
  route: string;
  times: string;
  layoverAfter: string | null;
}

export interface FlightRow {
  id: string;
  name: string;
  dateLabel: string;
  priceLabel: string;
  status: ElementStatus;
  confirmation: string;
  bookingCount: number;
  legs: FlightRowLeg[];
  sortKey: string;
}

export interface FlightTotals {
  cash: number;
  points: number;
  label: string;
  paidCash: number;
  paidPoints: number;
  /** '' when nothing was paid. */
  paidLabel: string;
}

// Negative net amounts (refunds above payments) show as nothing paid.
export function formatPaid(paidCash: number, paidPoints: number): string {
  return formatPrice(Math.max(0, paidCash), Math.max(0, paidPoints));
}

const DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

// Stored times are airport-local wall-clock values, so no timezone conversion happens here.
export function formatClock(value?: string | null): string {
  const match = value?.match(DATETIME);
  if (!match) return '';
  const hour = Number(match[4]);
  return `${hour % 12 || 12}:${match[5]} ${hour >= 12 ? 'PM' : 'AM'}`;
}

export function formatRowDate(value?: string | null): string {
  const match = value?.match(DATETIME);
  if (!match) return '';
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return `${date.toLocaleDateString('en-US', { weekday: 'short' })} ${Number(match[2])}/${Number(match[3])}`;
}

function dayOffset(from?: string | null, to?: string | null): number {
  const a = from?.match(DATETIME);
  const b = to?.match(DATETIME);
  if (!a || !b) return 0;
  const diff = Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3]);
  return Math.round(diff / 86400000);
}

export function formatPrice(cash?: number | null, points?: number | null): string {
  const parts: string[] = [];
  if (points) parts.push(`${points.toLocaleString('en-US')} pts`);
  if (cash) parts.push(formatMoney(cash));
  return parts.join(' + ');
}

function legTimes(departure?: string, arrival?: string): string {
  const from = formatClock(departure);
  const to = formatClock(arrival);
  if (!from && !to) return '';
  const offset = dayOffset(departure, arrival);
  return `${from} → ${to}${formatDayOffset(offset)}`;
}

export function buildFlightRows(elements: TripElement[], bookings: Booking[]): FlightRow[] {
  return elements
    .filter(element => element.elementType === 'flight')
    .map(element => {
      const linked = bookings.filter(b => b.elementIds.includes(element.id));
      const active = linked.filter(b => bookingStatus(b) !== 'cancelled');
      // Archived (cancelled-only) flights still show what was booked.
      const shown = active.length > 0 ? active : linked;
      const legs = [...(element.legs ?? [])].sort((a, b) => a.legOrder - b.legOrder);
      const first = legs[0];
      const prices = shown
        .map(b => {
          const journey = b.journeyPrices?.find(j => j.elementId === element.id);
          return journey ? formatPrice(journey.priceCash, journey.pricePoints) : '';
        })
        .filter(Boolean);
      const confirmations = shown.map(bookingReference).filter(Boolean);

      return {
        id: element.id,
        name: element.name,
        dateLabel: formatRowDate(first?.departureDatetime),
        priceLabel: prices.join(' · '),
        status: elementStatus(element, bookings),
        confirmation: confirmations.join(', '),
        bookingCount: shown.length,
        legs: legs.map((leg, index) => ({
          id: leg.id,
          label: `${leg.airline ?? ''}${leg.flightNumber ?? ''}`,
          route: `${leg.departureAirport || '—'} → ${leg.arrivalAirport || '—'}`,
          times: legTimes(leg.departureDatetime, leg.arrivalDatetime),
          layoverAfter:
            index < legs.length - 1 && leg.layoverMinutesAfter != null
              ? formatLayover(leg.layoverMinutesAfter)
              : null,
        })),
        sortKey: first?.departureDatetime ?? '9999',
      };
    })
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
}

// Total: booked bookings only, each counted once, from their dues (set from the per-person prices).
// Paid: every linked booking, any status.
export function flightTotals(elements: TripElement[], bookings: Booking[]): FlightTotals {
  const flightIds = new Set(elements.filter(e => e.elementType === 'flight').map(e => e.id));
  let cash = 0;
  let points = 0;
  for (const booking of bookings) {
    if (bookingStatus(booking) !== 'booked') continue;
    if (!booking.elementIds.some(id => flightIds.has(id))) continue;
    const totals = dueTotals(booking);
    if (!totals) continue;
    cash += totals.cash;
    points += totals.points;
  }
  cash = Math.round(cash * 100) / 100;
  const paid = paidTotals(bookings, flightIds);
  return { cash, points, label: formatPrice(cash, points), ...paid, paidLabel: formatPaid(paid.paidCash, paid.paidPoints) };
}
