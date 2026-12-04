import { describe, it, expect } from 'vitest';
import { bookingPriceLabel, shortDate, singleBooking, singleBookingTotals } from '../utils/bookingRows';
import { CAR_LABELS } from '../utils/bookingLabels';
import { Booking, TripElement } from '../types/trip';

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't1', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
  loyaltyProgramId: null, notes: null, createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, ...over,
});
const element = (id: string, elementType: TripElement['elementType'], over: Partial<TripElement> = {}): TripElement => ({
  id, tripId: 't1', elementType, name: id, sortPosition: 0, createdAt: '', updatedAt: '', ...over,
});

describe('bookingPriceLabel', () => {
  it('shows the dues per day and at pickup for a car', () => {
    expect(bookingPriceLabel(booking({ dueAtBookingCash: 350, dueLaterCash: 62 }), 4, CAR_LABELS))
      .toBe('$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)');
    expect(bookingPriceLabel(booking({ dueLaterCash: 380 }), 4, CAR_LABELS)).toBe('$380.00 total · at pickup ($95.00/day)');
  });

  it('shows the quote per day for a car', () => {
    expect(bookingPriceLabel(booking({ advertisedPriceCash: 380 }), 4, CAR_LABELS)).toBe('Quote $380 ($95/day)');
    expect(bookingPriceLabel(booking({ advertisedRateCash: 95 }), null, CAR_LABELS)).toBe('Quote $95/day');
  });

  it('keeps the stay wording by default', () => {
    expect(bookingPriceLabel(booking({ dueAtBookingCash: 746.58, dueLaterCash: 100 }), 2))
      .toBe('$846.58 total · $746.58 at booking · $100.00 at check-in ($423.29/nt)');
    expect(bookingPriceLabel(null, 2)).toBe('—');
  });
});

describe('singleBooking and singleBookingTotals', () => {
  it('finds the element booking and totals one element type', () => {
    const car = element('c1', 'car_rental', { bookingId: 'b1' });
    const car2 = element('c2', 'car_rental');
    const hotel = element('h1', 'hotel');
    const bookings = [
      booking({ id: 'b1', elementIds: ['c1'], dueAtBookingCash: 100, dueLaterCash: 280, actualTotalCash: 100 }),
      booking({ id: 'b2', elementIds: ['c2'], advertisedPriceCash: 300 }),
      booking({ id: 'b3', elementIds: ['h1'], dueAtBookingCash: 999, actualTotalCash: 999 }),
    ];
    expect(singleBooking(car, bookings)?.id).toBe('b1');
    expect(singleBooking(car2, bookings)?.id).toBe('b2');
    expect(singleBookingTotals([car, car2, hotel], bookings, 'car_rental'))
      .toMatchObject({ cash: 680, points: 0, label: '$680.00', paidCash: 100, paidLabel: '$100.00' });
  });

  it('formats short dates', () => {
    expect(shortDate('2027-03-01')).toBe('Mar 1');
    expect(shortDate(null)).toBe('');
  });
});
