import { describe, it, expect } from 'vitest';
import { MoneyFields, costOf, moneyError, round2, round6 } from './transactionRules';

const base: MoneyFields = {
  kind: 'expense', amountCash: 10, amountPoints: 0,
  foreignCurrency: null, foreignAmount: null, exchangeRate: null,
  fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null, withdrawalMode: null,
};

describe('round helpers', () => {
  it('rounds to 2 and 6 places', () => {
    expect(round2(1.005 + 0.0001)).toBe(1.01);
    expect(round6(1.08243219)).toBe(1.082432);
  });
});

describe('moneyError', () => {
  it('accepts a plain USD expense', () => {
    expect(moneyError(base)).toBeNull();
  });

  it('requires a non-zero amount', () => {
    expect(moneyError({ ...base, amountCash: 0 })).toBe('Transaction must have a non-zero amountCash or amountPoints');
  });

  it('rejects negative expense and refund amounts but allows negative payments', () => {
    expect(moneyError({ ...base, amountCash: -1 })).toBe('Amounts must be 0 or more');
    expect(moneyError({ ...base, kind: 'refund', amountCash: -1 })).toBe('Refund amounts must be 0 or more');
    expect(moneyError({ ...base, kind: 'payment', amountCash: -1 })).toBeNull();
  });

  it('requires whole points', () => {
    expect(moneyError({ ...base, amountPoints: 1.5 })).toBe('Points must be a whole number');
  });

  it('applies withdrawal rules', () => {
    const w: MoneyFields = { ...base, kind: 'withdrawal', withdrawalMode: 'track' };
    expect(moneyError(w)).toBeNull();
    expect(moneyError({ ...w, amountPoints: 5 })).toBe('A cash withdrawal has no points');
    expect(moneyError({ ...w, amountCash: 0 })).toBe('Enter the amount withdrawn');
    expect(moneyError({ ...w, withdrawalMode: null })).toBe("withdrawalMode must be 'track' or 'spend'");
    expect(moneyError({ ...base, withdrawalMode: 'track' })).toBe('Only a cash withdrawal has a withdrawal mode');
  });

  it('checks fees and the fee label', () => {
    expect(moneyError({ ...base, fxFeeCash: -0.01 })).toBe('Fees must be 0 or more');
    expect(moneyError({ ...base, otherFeesCash: -1 })).toBe('Fees must be 0 or more');
    expect(moneyError({ ...base, otherFeesLabel: 'x'.repeat(61) })).toBe('Fee label must be 60 characters or fewer');
  });

  it('requires the foreign triple all-or-none and consistent', () => {
    const f = { ...base, amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824 };
    expect(moneyError(f)).toBeNull();
    expect(moneyError({ ...f, exchangeRate: null })).toBe('Enter the foreign currency, amount and exchange rate together');
    expect(moneyError({ ...f, foreignCurrency: 'eur' })).toBe('Currency must be a 3-letter code');
    expect(moneyError({ ...f, foreignAmount: 0 })).toBe('Foreign amount must be more than 0');
    expect(moneyError({ ...f, exchangeRate: -1 })).toBe('Exchange rate must be more than 0');
    expect(moneyError({ ...f, amountCash: 13.6 })).toBe('The USD amount does not match the foreign amount × exchange rate');
  });

  it('allows for the foreign amount being recorded to cents', () => {
    const kwd = { ...base, amountCash: 1.02, foreignCurrency: 'KWD', foreignAmount: 0.31, exchangeRate: 3.25 };
    expect(moneyError(kwd)).toBeNull();
    expect(moneyError({ ...kwd, amountCash: 1.2 })).toBe('The USD amount does not match the foreign amount × exchange rate');
  });

  it('compares refunds by absolute amount', () => {
    expect(moneyError({ ...base, kind: 'refund', amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824 })).toBeNull();
  });
});

describe('costOf', () => {
  it('adds fees to the stored cash amount', () => {
    expect(costOf('expense', 13.53, 0.41, 5, null)).toBe(18.94);
    expect(costOf('refund', -20, 0, 0, null)).toBe(-20);
  });

  it('counts only fees for a tracked withdrawal', () => {
    expect(costOf('withdrawal', 200, 1.5, 5, 'track')).toBe(6.5);
    expect(costOf('withdrawal', 200, 1.5, 5, 'spend')).toBe(206.5);
  });
});
