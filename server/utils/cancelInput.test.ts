import { describe, it, expect } from 'vitest';
import { parseCancelInput } from './cancelInput';

describe('parseCancelInput', () => {
  it('parses a cancellation without a refund', () => {
    expect(parseCancelInput({ cancelledAt: '2027-01-05' })).toEqual({ value: { cancelledAt: '2027-01-05', refund: null } });
    expect(parseCancelInput({ cancelledAt: '2027-01-05', refund: null })).toEqual({ value: { cancelledAt: '2027-01-05', refund: null } });
  });

  it('parses a refund, defaulting its date to the cancellation date', () => {
    expect(parseCancelInput({ cancelledAt: '2027-01-05', refund: { amountCash: 460, paymentMethodId: 'pm1', notes: 'Fee $20' } })).toEqual({
      value: {
        cancelledAt: '2027-01-05',
        refund: { amountCash: 460, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: 'pm1', notes: 'Fee $20' },
      },
    });
    expect(parseCancelInput({ cancelledAt: '2027-01-05', refund: { amountPoints: 15000, transactionDate: '2027-01-09' } }).value!.refund)
      .toEqual({ amountCash: 0, amountPoints: 15000, transactionDate: '2027-01-09', paymentMethodId: null, notes: null });
  });

  it('rejects bad input', () => {
    const err = (body: unknown) => parseCancelInput(body).error;
    expect(err(undefined)).toBe('Cancellation must be an object');
    expect(err({})).toBe('Cancellation date must be YYYY-MM-DD');
    expect(err({ cancelledAt: '5 Jan' })).toBe('Cancellation date must be YYYY-MM-DD');
    expect(err({ cancelledAt: '2027-01-05', refund: 'x' })).toBe('refund must be an object');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: -1 } })).toBe('Refund amounts must be 0 or more');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountPoints: 1.5 } })).toBe('Refund amounts must be 0 or more');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: 0 } })).toBe('Refund must have a cash or points amount');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: 5, transactionDate: 'x' } })).toBe('Refund date must be YYYY-MM-DD');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: 5, paymentMethodId: 3 } })).toBe('Unknown payment method');
    expect(err({ cancelledAt: '2027-01-05', refund: { amountCash: 5, notes: 3 } })).toBe('notes must be a string');
  });
});
