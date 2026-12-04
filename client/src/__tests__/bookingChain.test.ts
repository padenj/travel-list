import { describe, it, expect } from 'vitest';
import { Booking } from '../types/trip';
import { bookingTotal, chainFor, chainHeads, chainSavings, formatYmd, isReplaced, previousBookingLine } from '../utils/bookingChain';

const b = (id: string, over: Partial<Booking> = {}): Booking => ({
  id, tripId: 't', confirmationNumber: id.toUpperCase(), advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['e1'], travelerIds: ['p1'], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', replacesBookingId: null, ...over,
});

const a = b('a', { status: 'cancelled', dueAtBookingCash: 480, actualTotalCash: 20 });
const m = b('m', { status: 'cancelled', replacesBookingId: 'a', dueAtBookingCash: 450, actualTotalCash: 0 });
const z = b('z', { replacesBookingId: 'm', dueAtBookingCash: 420, actualTotalCash: 420 });
const other = b('o', { elementIds: ['e2'] });
const all = [z, other, a, m];

describe('bookingChain', () => {
  it('walks back to the original', () => {
    expect(chainFor(z, all).map(x => x.id)).toEqual(['a', 'm', 'z']);
    expect(chainFor(a, all).map(x => x.id)).toEqual(['a']);
  });

  it('stops on a missing or cyclic link', () => {
    expect(chainFor(b('q', { replacesBookingId: 'gone' }), all).map(x => x.id)).toEqual(['q']);
    const x = b('x', { replacesBookingId: 'y' });
    const y = b('y', { replacesBookingId: 'x' });
    expect(chainFor(x, [x, y]).map(v => v.id)).toEqual(['y', 'x']);
  });

  it('finds replaced bookings and chain heads', () => {
    expect(isReplaced(a, all)).toBe(true);
    expect(isReplaced(z, all)).toBe(false);
    expect(chainHeads(all).map(x => x.id)).toEqual(['z', 'o']);
  });

  it('totals from dues', () => {
    expect(bookingTotal(b('t', { dueAtBookingCash: 400, dueLaterCash: 20, dueAtBookingPoints: 1000 }))).toEqual({ cash: 420, points: 1000 });
    expect(bookingTotal(b('t'))).toEqual({ cash: 0, points: 0 });
  });

  it('savings = drop − fees kept by cancelled bookings', () => {
    expect(chainSavings([a, m, z])).toEqual({
      rebooks: 2, dropCash: 60, dropPoints: 0, feesCash: 20, feesPoints: 0, savedCash: 40, savedPoints: 0,
      label: 'Rebooked 2× · Saved $40.00 (fees $20.00)',
    });
  });

  it('labels higher costs and no change', () => {
    const up = b('u', { replacesBookingId: 'a', dueAtBookingCash: 480, dueAtBookingPoints: 1000 });
    expect(chainSavings([b('a', { status: 'cancelled', dueAtBookingCash: 480 }), up])!.label).toBe('Rebooked 1× · Cost 1,000 pts more');
    const same = b('s', { replacesBookingId: 'a', dueAtBookingCash: 480 });
    expect(chainSavings([b('a', { status: 'cancelled', dueAtBookingCash: 480 }), same])!.label).toBe('Rebooked 1× · No change');
  });

  it('is null for a single booking', () => {
    expect(chainSavings([z])).toBeNull();
  });
});

describe('previousBookingLine', () => {
  it('shows gross paid, refunded and the cancellation date', () => {
    expect(formatYmd('2027-01-05')).toBe('Jan 5, 2027');
    expect(previousBookingLine(b('x', { status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 460 })))
      .toBe('Paid $480.00 · Refunded $460.00 · Cancelled Jan 5, 2027');
    expect(previousBookingLine(b('y', { status: 'cancelled', cancelledAt: '2027-01-05' }))).toBe('Paid $0.00 · Cancelled Jan 5, 2027');
  });
});
