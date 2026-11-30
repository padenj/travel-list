import { Booking, BookingMoneyFields } from '../types/trip';

type DueFields = Pick<BookingMoneyFields, 'dueAtBookingCash' | 'dueAtBookingPoints' | 'dueLaterCash'>;

// The booking's total price, derived from its dues. Null when no due field is set.
export function dueTotals(d: DueFields): { cash: number; points: number } | null {
  if (d.dueAtBookingCash == null && d.dueAtBookingPoints == null && d.dueLaterCash == null) return null;
  return {
    cash: Math.round(((d.dueAtBookingCash ?? 0) + (d.dueLaterCash ?? 0)) * 100) / 100,
    points: d.dueAtBookingPoints ?? 0,
  };
}

// Net paid over every booking (any status, each once) linked to one of the elements.
// Cancelled bookings count until their refund is recorded.
export function paidTotals(bookings: Booking[], elementIds: Set<string>): { paidCash: number; paidPoints: number } {
  let paidCash = 0;
  let paidPoints = 0;
  for (const booking of bookings) {
    if (!booking.elementIds.some(id => elementIds.has(id))) continue;
    paidCash += booking.actualTotalCash ?? 0;
    paidPoints += booking.actualTotalPoints ?? 0;
  }
  return { paidCash: Math.round(paidCash * 100) / 100, paidPoints };
}
