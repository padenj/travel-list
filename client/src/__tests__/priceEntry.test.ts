import { describe, it, expect } from 'vitest';
import {
  emptyPriceEntry, toDues, fromDues, validatePriceEntry, duesLine, hasDueAtBooking, dueAtBookingLabel,
  todayLocal, emptyFirstPayment, firstTransactionPayload, firstTransactionForDues, PriceEntryValue,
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

  it('hasDueAtBooking / dueAtBookingLabel', () => {
    expect(hasDueAtBooking(entry({ atCheckInCash: '500' }))).toBe(false);
    expect(hasDueAtBooking(entry({ atBookingPoints: '9000' }))).toBe(true);
    expect(hasDueAtBooking(entry({ atBookingCash: '-5' }))).toBe(false);
    expect(dueAtBookingLabel(entry({ atBookingCash: '1250', atBookingPoints: '9000', atCheckInCash: '39.60' }))).toBe('9,000 pts + $1,250.00');
  });
});

describe('first payment', () => {
  it('todayLocal formats the local date', () => {
    expect(todayLocal(new Date(2027, 0, 5, 23, 30))).toBe('2027-01-05');
  });

  it('builds the payload only when enabled and something is due at booking', () => {
    const first = { ...emptyFirstPayment(new Date(2027, 0, 5)), paymentMethodId: 'pm1' };
    expect(first).toMatchObject({ enabled: true, transactionDate: '2027-01-05' });
    const due = entry({ atBookingCash: '100' });
    expect(firstTransactionPayload(first, due)).toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1' });
    expect(firstTransactionPayload({ ...first, enabled: false }, due)).toBeUndefined();
    expect(firstTransactionPayload(first, entry({ atCheckInCash: '100' }))).toBeUndefined();
  });
});

describe('firstTransactionForDues', () => {
  it('returns a payload only when enabled and something is due', () => {
    const first = { enabled: true, transactionDate: '2027-01-05', paymentMethodId: 'pm1' };
    expect(firstTransactionForDues(first, { dueAtBookingCash: 10, dueAtBookingPoints: null }))
      .toEqual({ transactionDate: '2027-01-05', paymentMethodId: 'pm1' });
    expect(firstTransactionForDues(first, { dueAtBookingCash: null, dueAtBookingPoints: 0 })).toBeUndefined();
    expect(firstTransactionForDues({ ...first, enabled: false }, { dueAtBookingCash: 10, dueAtBookingPoints: null })).toBeUndefined();
  });
});
