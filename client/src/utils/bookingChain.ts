import { Booking } from '../types/trip';
import { formatPrice } from './flightRows';
import { bookingStatus } from './elementStatus';

const round2 = (n: number) => Math.round(n * 100) / 100;

// [original, …, booking] following replacesBookingId back. Stops on a missing or repeated link.
export function chainFor(booking: Booking, bookings: Booking[]): Booking[] {
  const chain = [booking];
  const seen = new Set([booking.id]);
  let current = booking;
  while (current.replacesBookingId) {
    const previous = bookings.find(b => b.id === current.replacesBookingId);
    if (!previous || seen.has(previous.id)) break;
    chain.unshift(previous);
    seen.add(previous.id);
    current = previous;
  }
  return chain;
}

export function isReplaced(booking: Booking, bookings: Booking[]): boolean {
  return bookings.some(b => b.replacesBookingId === booking.id);
}

// Bookings that nothing replaced (the current booking of each chain), in input order.
export function chainHeads(bookings: Booking[]): Booking[] {
  return bookings.filter(b => !isReplaced(b, bookings));
}

export function bookingTotal(b: Booking): { cash: number; points: number } {
  return { cash: round2((b.dueAtBookingCash ?? 0) + (b.dueLaterCash ?? 0)), points: b.dueAtBookingPoints ?? 0 };
}

export interface ChainSavings {
  rebooks: number;
  dropCash: number;
  dropPoints: number;
  feesCash: number;
  feesPoints: number;
  savedCash: number;
  savedPoints: number;
  label: string;
}

// drop = original total − current total; fees = what cancelled bookings kept (net paid); saved = drop − fees.
export function chainSavings(chain: Booking[]): ChainSavings | null {
  if (chain.length < 2) return null;
  const first = bookingTotal(chain[0]);
  const last = bookingTotal(chain[chain.length - 1]);
  const dropCash = round2(first.cash - last.cash);
  const dropPoints = first.points - last.points;
  let feesCash = 0;
  let feesPoints = 0;
  for (const b of chain) {
    if (bookingStatus(b) !== 'cancelled') continue;
    feesCash += b.actualTotalCash;
    feesPoints += b.actualTotalPoints;
  }
  feesCash = round2(feesCash);
  const savedCash = round2(dropCash - feesCash);
  const savedPoints = dropPoints - feesPoints;

  const saved = formatPrice(Math.max(0, savedCash), Math.max(0, savedPoints));
  const more = formatPrice(Math.max(0, -savedCash), Math.max(0, -savedPoints));
  const fees = formatPrice(feesCash, feesPoints);
  const parts = [`Rebooked ${chain.length - 1}×`];
  if (saved) parts.push(`Saved ${saved}${fees ? ` (fees ${fees})` : ''}`);
  if (more) parts.push(`Cost ${more} more`);
  if (!saved && !more) parts.push('No change');
  return { rebooks: chain.length - 1, dropCash, dropPoints, feesCash, feesPoints, savedCash, savedPoints, label: parts.join(' · ') };
}

// "2027-01-05" -> "Jan 5, 2027"
export function formatYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// "Paid $480.00 · Refunded $460.00 · Cancelled Jan 5, 2027". Paid is before refunds.
export function previousBookingLine(b: Booking): string {
  const refundedCash = b.refundedCash ?? 0;
  const refundedPoints = b.refundedPoints ?? 0;
  const parts = [`Paid ${formatPrice(round2(b.actualTotalCash + refundedCash), b.actualTotalPoints + refundedPoints) || '$0.00'}`];
  const refunded = formatPrice(refundedCash, refundedPoints);
  if (refunded) parts.push(`Refunded ${refunded}`);
  if (b.cancelledAt) parts.push(`Cancelled ${formatYmd(b.cancelledAt)}`);
  return parts.join(' · ');
}
