import { describe, it, expect } from 'vitest';
import { Booking } from '../types/trip';
import { cancelDraftFor, cancelPayload, feeLine, validateCancelDraft } from '../utils/cancelDraft';

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't', confirmationNumber: 'ABC', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['e'], travelerIds: [], actualTotalCash: 480, actualTotalPoints: 15000, ...over,
});
const now = new Date(2027, 0, 5);

describe('cancelDraftFor', () => {
  it('pre-fills the refund with net paid and today', () => {
    expect(cancelDraftFor(booking(), now)).toEqual({
      cancelledAt: '2027-01-05', noRefund: false, refundCash: '480', refundPoints: '15000', refundDate: '', paymentMethod: null, notes: '',
    });
  });

  it('defaults to no refund when nothing was paid', () => {
    expect(cancelDraftFor(booking({ actualTotalCash: 0, actualTotalPoints: 0 }), now)).toMatchObject({ noRefund: true, refundCash: '', refundPoints: '' });
  });
});

describe('validateCancelDraft', () => {
  const draft = cancelDraftFor(booking(), now);
  it('accepts the default', () => expect(validateCancelDraft(draft, booking())).toBeNull());
  it('needs a date', () => expect(validateCancelDraft({ ...draft, cancelledAt: '' }, booking())).toBe('Cancellation date is required'));
  it('rejects negative, fractional points and over-refunds', () => {
    expect(validateCancelDraft({ ...draft, refundCash: '-1' }, booking())).toBe('Refund amounts must be 0 or more');
    expect(validateCancelDraft({ ...draft, refundPoints: '1.5' }, booking())).toBe('Refund points must be a whole number');
    expect(validateCancelDraft({ ...draft, refundCash: '480.01' }, booking())).toBe('Refund is more than was paid');
    expect(validateCancelDraft({ ...draft, refundCash: '', refundPoints: '' }, booking())).toBe('Enter a refund amount or tick "No refund yet"');
  });
  it('skips refund checks when there is no refund', () => {
    expect(validateCancelDraft({ ...draft, noRefund: true, refundCash: '-5' }, booking())).toBeNull();
  });
});

describe('cancelPayload', () => {
  it('builds the refund, defaulting its date to the cancellation date', () => {
    const draft = { ...cancelDraftFor(booking(), now), refundCash: '460', refundPoints: '15000', paymentMethod: { id: 'pm1' }, notes: ' Fee $20 ' };
    expect(cancelPayload(draft)).toEqual({
      cancelledAt: '2027-01-05',
      refund: { amountCash: 460, amountPoints: 15000, transactionDate: '2027-01-05', paymentMethodId: 'pm1', notes: 'Fee $20' },
    });
  });
  it('omits the refund when ticked off', () => {
    expect(cancelPayload({ ...cancelDraftFor(booking(), now), noRefund: true })).toEqual({ cancelledAt: '2027-01-05', refund: null });
  });
});

describe('feeLine', () => {
  it('shows paid, refund and fee', () => {
    const draft = { ...cancelDraftFor(booking(), now), refundCash: '460', refundPoints: '15000' };
    expect(feeLine(draft, booking())).toBe('Paid 15,000 pts + $480.00 · Refund 15,000 pts + $460.00 · Fee $20.00');
  });
  it('treats no refund as a full fee', () => {
    expect(feeLine({ ...cancelDraftFor(booking({ actualTotalPoints: 0 }), now), noRefund: true }, booking({ actualTotalPoints: 0 })))
      .toBe('Paid $480.00 · Refund $0.00 · Fee $480.00');
  });
});
