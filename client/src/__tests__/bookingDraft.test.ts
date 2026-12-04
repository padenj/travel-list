import { describe, it, expect } from 'vitest';
import { bookingDraftHasPoints, bookingDraftWithoutPoints, bookingDraftFrom, bookingPayload, emptyBookingDraft, validateBookingDraft } from '../utils/bookingDraft';
import { Booking } from '../types/trip';

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't1', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
  loyaltyProgramId: null, notes: null, createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, ...over,
});

describe('bookingDraft', () => {
  it('round-trips a booking', () => {
    const draft = bookingDraftFrom(booking({
      bookingSite: 'Expedia', siteItineraryNumber: '72', confirmationNumber: 'R-1', loyaltyProgramId: 'lp1', loyaltyProgramName: 'Gold',
      advertisedPriceCash: 380, advertisedRateCash: 95, rateNotes: 'Unlimited miles',
      dueAtBookingCash: 0, dueLaterCash: 380, dueLaterNotes: 'Taxes',
      refundability: 'free', cancelBy: '2027-02-27T10:00', cancellationPolicy: 'Free until pickup',
      coupons: [{ id: 'c1', code: 'AAA', savingsCash: 20, savingsPoints: null, notes: null }],
    }));
    expect(draft).toMatchObject({ bookingSite: 'Expedia', rateCash: '95', priceCash: '380', cancelDate: '2027-02-27', cancelTime: '10:00' });
    expect(bookingPayload(draft)).toEqual({
      bookingSite: 'Expedia', siteItineraryNumber: '72', confirmationNumber: 'R-1', loyaltyProgramId: 'lp1',
      advertisedRateCash: 95, advertisedRatePoints: null, advertisedPriceCash: 380, advertisedPricePoints: null, rateNotes: 'Unlimited miles',
      dueAtBookingCash: 0, dueAtBookingPoints: null, dueLaterCash: 380, dueLaterNotes: 'Taxes',
      refundability: 'free', cancelBy: '2027-02-27T10:00', cancellationPolicy: 'Free until pickup',
      coupons: [{ code: 'AAA', savingsCash: 20, savingsPoints: null, notes: null }],
    });
  });

  it('sends a typed loyalty program by name, and clears it when planned', () => {
    const draft = { ...emptyBookingDraft(), loyaltyProgram: { name: 'Hyatt' } };
    const payload = bookingPayload(draft);
    expect(payload).toMatchObject({ loyaltyProgramName: 'Hyatt' });
    expect(payload).not.toHaveProperty('loyaltyProgramId');
    const planned = bookingPayload(draft, 'planned');
    expect(planned.loyaltyProgramId).toBeNull();
    expect(planned).not.toHaveProperty('loyaltyProgramName');
  });

  it('starts empty without a booking', () => {
    expect(bookingDraftFrom(null)).toEqual(emptyBookingDraft());
  });

  it('validates amounts, dues, the cancel time and coupons', () => {
    const d = emptyBookingDraft();
    expect(validateBookingDraft(d)).toBeNull();
    expect(validateBookingDraft({ ...d, priceCash: '-1' })).toBe('Amounts must be 0 or more');
    expect(validateBookingDraft({ ...d, ratePoints: '1.5' })).toBe('Points must be a whole number, 0 or more');
    const badDue = { ...d, price: { ...d.price, atBookingCash: '-5' } };
    expect(validateBookingDraft(badDue)).toBe('Amounts must be 0 or more');
    expect(validateBookingDraft(badDue, 'planned')).toBeNull();
    expect(validateBookingDraft({ ...d, cancelTime: '10:00' })).toBe('Add a cancel-by date for the time');
    expect(validateBookingDraft({ ...d, coupons: [{ code: ' ', savingsCash: '', savingsPoints: '', notes: '' }] })).toBe('Coupon code is required');
  });

  it('drops the booking, cancellation and dues fields when planned', () => {
    const draft = bookingDraftFrom(booking({ bookingSite: 'Expedia', confirmationNumber: 'R-1', advertisedPriceCash: 380, dueLaterCash: 380, refundability: 'free' }));
    const planned = bookingPayload(draft, 'planned');
    expect(planned).toMatchObject({ status: 'planned', bookingSite: null, confirmationNumber: null, refundability: null, advertisedPriceCash: 380 });
    expect(planned).not.toHaveProperty('dueLaterCash');
    expect(bookingPayload(draft)).not.toHaveProperty('status');
    expect(bookingPayload(draft, 'booked')).toMatchObject({ status: 'booked', dueLaterCash: 380 });
  });
});

describe('booking draft points', () => {
  const withPoints = {
    ...emptyBookingDraft(),
    ratePoints: '1000', pricePoints: '9000',
    price: { ...emptyBookingDraft().price, atBookingPoints: '9000' },
    coupons: [{ code: 'X', savingsCash: '5', savingsPoints: '300', notes: '' }],
  };

  it('finds points in the quote, rate, due at booking and coupons', () => {
    expect(bookingDraftHasPoints(withPoints)).toBe(true);
    expect(bookingDraftHasPoints(emptyBookingDraft())).toBe(false);
    for (const field of ['ratePoints', 'pricePoints'] as const) {
      expect(bookingDraftHasPoints({ ...emptyBookingDraft(), [field]: '5' })).toBe(true);
    }
    expect(bookingDraftHasPoints({ ...emptyBookingDraft(), price: { ...emptyBookingDraft().price, atBookingPoints: '5' } })).toBe(true);
    expect(bookingDraftHasPoints({ ...emptyBookingDraft(), coupons: [{ code: '', savingsCash: '', savingsPoints: '5', notes: '' }] })).toBe(true);
  });

  it('empties every points field and keeps the rest', () => {
    const cleared = bookingDraftWithoutPoints({ ...withPoints, priceCash: '747', rateCash: '100' });
    expect(bookingDraftHasPoints(cleared)).toBe(false);
    expect(cleared.priceCash).toBe('747');
    expect(cleared.rateCash).toBe('100');
    expect(cleared.coupons[0]).toMatchObject({ code: 'X', savingsCash: '5', savingsPoints: '' });
  });
});
