import { describe, it, expect } from 'vitest';
import {
  emptyPriceEntry, priceEntryWithoutPoints, firstPaymentHasPoints, firstPaymentWithoutPoints, toDues, fromDues, validatePriceEntry, duesLine,
  todayLocal, emptyFirstPayment, firstPaymentAmounts, validateFirstPayment, firstTransactionFor, DueAtBooking, PriceEntryValue,
} from '../utils/priceEntry';
import { dueTotals } from '../utils/dues';

const entry = (extra: Partial<PriceEntryValue>): PriceEntryValue => ({ ...emptyPriceEntry(), ...extra });

describe('toDues', () => {
  it('copies due at booking and at check-in as typed; nothing is subtracted', () => {
    expect(toDues(entry({ atBookingCash: '746.58', atCheckInCash: '100', checkInNotes: ' Resort fee $10/nt ' }))).toEqual({
      dueAtBookingCash: 746.58, dueAtBookingPoints: null, dueLaterCash: 100, dueLaterNotes: 'Resort fee $10/nt',
    });
  });

  it('pay at property: only check-in is set', () => {
    expect(toDues(entry({ atCheckInCash: '820.49', checkInNotes: 'PHP 52,275.00' }))).toEqual({
      dueAtBookingCash: null, dueAtBookingPoints: null, dueLaterCash: 820.49, dueLaterNotes: 'PHP 52,275.00',
    });
  });

  it('points with cash taxes at booking', () => {
    expect(toDues(entry({ atBookingPoints: '40000', atBookingCash: '79.96' }))).toMatchObject({ dueAtBookingCash: 79.96, dueAtBookingPoints: 40000 });
  });

  it('rounds cash to cents and keeps an explicit 0', () => {
    expect(toDues(entry({ atBookingCash: '10.126', atCheckInCash: '0' }))).toMatchObject({ dueAtBookingCash: 10.13, dueLaterCash: 0 });
  });

  it('has no pay-at field', () => {
    expect(toDues(emptyPriceEntry())).not.toHaveProperty('payAt');
  });
});

describe('fromDues', () => {
  it('copies the stored dues into the fields', () => {
    expect(fromDues({ dueAtBookingCash: 1430, dueLaterCash: 182.4, dueLaterNotes: 'Resort fee' })).toEqual({
      atBookingCash: '1430', atBookingPoints: '', atCheckInCash: '182.4', checkInNotes: 'Resort fee',
    });
    expect(fromDues({})).toEqual(emptyPriceEntry());
  });

  it('round-trips', () => {
    const v = entry({ atBookingCash: '1250', atBookingPoints: '9000', atCheckInCash: '39.6', checkInNotes: 'Resort fee' });
    expect(fromDues(toDues(v))).toEqual(v);
  });
});

describe('validatePriceEntry', () => {
  it('accepts blank and valid values, in any proportion', () => {
    expect(validatePriceEntry(emptyPriceEntry())).toBeNull();
    expect(validatePriceEntry(entry({ atBookingCash: '10', atCheckInCash: '820.49' }))).toBeNull();
    expect(validatePriceEntry(entry({ atCheckInCash: '5' }))).toBeNull();
  });
  it('rejects bad values', () => {
    expect(validatePriceEntry(entry({ atBookingCash: '-1' }))).toBe('Amounts must be 0 or more');
    expect(validatePriceEntry(entry({ atCheckInCash: 'abc' }))).toBe('Amounts must be 0 or more');
    expect(validatePriceEntry(entry({ atBookingPoints: '1.5' }))).toBe('Points must be a whole number, 0 or more');
    expect(validatePriceEntry(entry({ atBookingPoints: '-2' }))).toBe('Points must be a whole number, 0 or more');
  });
});

describe('summaries', () => {
  it('dueTotals is null until a due field is set', () => {
    expect(dueTotals({})).toBeNull();
    expect(dueTotals({ dueAtBookingCash: 0.1, dueLaterCash: 0.2, dueAtBookingPoints: 5 })).toEqual({ cash: 0.3, points: 5 });
  });

  it('duesLine', () => {
    const d = { dueAtBookingCash: 1250, dueAtBookingPoints: 9000, dueLaterCash: 39.6, dueLaterNotes: 'Resort fee' };
    expect(duesLine(d)).toBe('At booking 9,000 pts + $1,250.00 · At check-in $39.60 (Resort fee)');
    expect(duesLine(d, { withTotal: true })).toBe('Total 9,000 pts + $1,289.60 · At booking 9,000 pts + $1,250.00 · At check-in $39.60 (Resort fee)');
    expect(duesLine({})).toBe('');
  });
});

describe('first payment', () => {
  const first = { ...emptyFirstPayment(new Date(2027, 0, 5)), paymentMethod: { id: 'pm1' } };
  const due = (cash: number | null, points: number | null = null): DueAtBooking => ({ dueAtBookingCash: cash, dueAtBookingPoints: points });
  const typed = (amountCash: string, amountPoints = '') => ({ ...first, amountEdited: true, amountCash, amountPoints });

  it('todayLocal formats the local date', () => {
    expect(todayLocal(new Date(2027, 0, 5, 23, 30))).toBe('2027-01-05');
  });

  it('starts enabled, dated today, following the due at booking', () => {
    expect(first).toEqual({
      enabled: true, transactionDate: '2027-01-05', paymentMethod: { id: 'pm1' }, amountCash: '', amountPoints: '', amountEdited: false,
    });
  });

  it('firstPaymentAmounts follows the due at booking until edited', () => {
    expect(firstPaymentAmounts(first, due(1250, 9000))).toEqual({ cash: '1250', points: '9000' });
    expect(firstPaymentAmounts(first, due(null, 0))).toEqual({ cash: '', points: '' });
    expect(firstPaymentAmounts(typed('500'), due(746.58))).toEqual({ cash: '500', points: '' });
  });

  it('validateFirstPayment checks typed amounts only, with the server messages', () => {
    expect(validateFirstPayment(first)).toBeNull();
    expect(validateFirstPayment(typed('500'))).toBeNull();
    expect(validateFirstPayment(typed('', '40000'))).toBeNull();
    expect(validateFirstPayment(typed('-1'))).toBe('Payment amount must be 0 or more');
    expect(validateFirstPayment(typed('', '1.5'))).toBe('Payment points must be a whole number, 0 or more');
    expect(validateFirstPayment(typed('0', '0'))).toBe('Enter a payment amount');
    expect(validateFirstPayment(typed(''))).toBe('Enter a payment amount');
    expect(validateFirstPayment(typed('0.004'))).toBe('Enter a payment amount');
    expect(validateFirstPayment({ ...typed('-1'), enabled: false })).toBeNull();
  });

  it('firstTransactionFor sends no amounts while following the due at booking', () => {
    expect(firstTransactionFor(first, due(746.58))).toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1' });
    expect(firstTransactionFor(first, due(null, 9000))).toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1' });
    expect(firstTransactionFor(first, due(null))).toBeUndefined();
    expect(firstTransactionFor(first, due(0, 0))).toBeUndefined();
    expect(firstTransactionFor({ ...first, enabled: false }, due(746.58))).toBeUndefined();
  });

  it('sends a typed payment method by name', () => {
    const named = { ...emptyFirstPayment(new Date(2027, 0, 5)), paymentMethod: { name: 'Chase' } };
    expect(firstTransactionFor(named, due(100, null)))
      .toEqual({ transactionDate: '2027-01-05', paymentMethodName: 'Chase' });
  });

  it('firstTransactionFor sends typed amounts, even when nothing is due at booking', () => {
    expect(firstTransactionFor(typed('500'), due(746.58)))
      .toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1', amountCash: 500, amountPoints: 0 });
    expect(firstTransactionFor(typed('10.126'), due(null))).toMatchObject({ amountCash: 10.13, amountPoints: 0 });
    expect(firstTransactionFor(typed('', '40000'), due(null))).toMatchObject({ amountCash: 0, amountPoints: 40000 });
    expect(firstTransactionFor(typed('0'), due(746.58))).toBeUndefined();
  });

  it('falls back to today when the date is blank', () => {
    expect(firstTransactionFor({ ...first, transactionDate: '' }, due(10))?.transactionDate).toBe(todayLocal());
  });
});

describe('duesLine for a car', () => {
  it('says At pickup', () => {
    expect(duesLine({ dueAtBookingCash: 100, dueLaterCash: 280, dueLaterNotes: 'Taxes' }, { withTotal: true, later: 'pickup' }))
      .toBe('Total $380.00 · At booking $100.00 · At pickup $280.00 (Taxes)');
  });
});

describe('points helpers', () => {
  it('clears points from a price entry', () => {
    expect(priceEntryWithoutPoints({ ...emptyPriceEntry(), atBookingCash: '10', atBookingPoints: '500' }))
      .toEqual({ ...emptyPriceEntry(), atBookingCash: '10', atBookingPoints: '' });
  });

  it('detects and clears first-payment points', () => {
    const first = { ...emptyFirstPayment(), amountEdited: true, amountCash: '5', amountPoints: '2000' };
    expect(firstPaymentHasPoints(first)).toBe(true);
    expect(firstPaymentHasPoints(emptyFirstPayment())).toBe(false);
    expect(firstPaymentWithoutPoints(first)).toMatchObject({ amountCash: '5', amountPoints: '', amountEdited: true });
  });
});
