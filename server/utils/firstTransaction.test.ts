import { describe, it, expect } from 'vitest';
import { parseFirstTransaction } from './firstTransaction';
import { parseCancelInput } from './cancelInput';

const date = '2027-01-05';

describe('parseFirstTransaction', () => {
  it('returns null when no first transaction was sent', () => {
    expect(parseFirstTransaction(undefined, { dueAtBookingCash: 10 })).toEqual({ value: null });
    expect(parseFirstTransaction(null, {})).toEqual({ value: null });
  });

  it('pays the due at booking when no amount is sent', () => {
    expect(parseFirstTransaction({ transactionDate: date, paymentMethodId: 'pm1' }, { dueAtBookingCash: 746.58, dueAtBookingPoints: 9000 }))
      .toEqual({ value: { transactionDate: date, paymentMethodId: 'pm1', amountCash: 746.58, amountPoints: 9000 } });
    expect(parseFirstTransaction({ transactionDate: date }, {})).toEqual({ value: null, error: 'Nothing is due at booking' });
  });

  it('uses the override when either amount is sent, more or less than the due at booking', () => {
    expect(parseFirstTransaction({ transactionDate: date, amountCash: 500 }, { dueAtBookingCash: 746.58 }))
      .toEqual({ value: { transactionDate: date, paymentMethodId: null, amountCash: 500, amountPoints: 0 } });
    expect(parseFirstTransaction({ transactionDate: date, amountCash: 900 }, { dueAtBookingCash: 746.58 }).value?.amountCash).toBe(900);
    expect(parseFirstTransaction({ transactionDate: date, amountCash: null, amountPoints: 40000 }, {}))
      .toEqual({ value: { transactionDate: date, paymentMethodId: null, amountCash: 0, amountPoints: 40000 } });
    expect(parseFirstTransaction({ transactionDate: date, amountCash: 100 }, {}).value?.amountCash).toBe(100);
  });

  it('validates override amounts', () => {
    const err = (extra: Record<string, unknown>) => parseFirstTransaction({ transactionDate: date, ...extra }, { dueAtBookingCash: 10 }).error;
    expect(err({ amountCash: -1 })).toBe('Payment amount must be 0 or more');
    expect(err({ amountCash: '500' })).toBe('Payment amount must be 0 or more');
    expect(err({ amountCash: Infinity })).toBe('Payment amount must be 0 or more');
    expect(err({ amountPoints: 1.5 })).toBe('Payment points must be a whole number, 0 or more');
    expect(err({ amountPoints: -3 })).toBe('Payment points must be a whole number, 0 or more');
    expect(err({ amountCash: 0, amountPoints: 0 })).toBe('Enter a payment amount');
    expect(err({ amountCash: null })).toBe('Enter a payment amount');
  });

  it('still checks the date and the method first', () => {
    expect(parseFirstTransaction({ transactionDate: '01/05/2027', amountCash: 5 }, {}).error).toBe('Payment date must be YYYY-MM-DD');
    expect(parseFirstTransaction({ transactionDate: date, paymentMethodId: 5, amountCash: 5 }, {}).error).toBe('Unknown payment method');
  });
});

describe('payment method names on first payments and refunds', () => {
  it('accepts a name instead of an id', () => {
    expect(parseFirstTransaction({ transactionDate: '2027-01-01', paymentMethodName: ' Chase ', amountCash: 5 }, {}).value)
      .toEqual({ transactionDate: '2027-01-01', paymentMethodId: null, paymentMethodName: 'Chase', amountCash: 5, amountPoints: 0 });
  });

  it('rejects both, or a blank name', () => {
    expect(parseFirstTransaction({ transactionDate: '2027-01-01', paymentMethodId: 'a', paymentMethodName: 'b', amountCash: 5 }, {}).error)
      .toBe('Send paymentMethodId or paymentMethodName, not both');
    expect(parseFirstTransaction({ transactionDate: '2027-01-01', paymentMethodName: ' ', amountCash: 5 }, {}).error)
      .toBe('Enter a payment method name');
  });

  it('carries a refund name through', () => {
    expect(parseCancelInput({ cancelledAt: '2027-01-02', refund: { amountCash: 5, paymentMethodName: 'Chase' } }).value?.refund)
      .toMatchObject({ paymentMethodId: null, paymentMethodName: 'Chase' });
    expect(parseCancelInput({ cancelledAt: '2027-01-02', refund: { amountCash: 5, paymentMethodId: 'a', paymentMethodName: 'b' } }).error)
      .toBe('Send paymentMethodId or paymentMethodName, not both');
  });
});
