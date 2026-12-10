import { describe, it, expect } from 'vitest';
import { CostFields, MoneyFields, costOf, moneyError, round2, round6 } from './transactionRules';

const base: MoneyFields = {
  kind: 'expense', amountCash: 10, amountPoints: 0,
  foreignCurrency: null, foreignAmount: null, exchangeRate: null,
  fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null, withdrawalMode: null,
  bankFeeCash: 0, atmFeeForeign: null, includedTip: null,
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
    expect(moneyError({ ...base, bankFeeCash: -1 })).toBe('Fees must be 0 or more');
    expect(moneyError({ ...base, otherFeesLabel: 'x'.repeat(61) })).toBe('Fee label must be 60 characters or fewer');
  });

  it('allows an ATM fee on withdrawals only and an included tip on expenses only', () => {
    const w: MoneyFields = { ...base, kind: 'withdrawal', withdrawalMode: 'track' };
    expect(moneyError({ ...w, atmFeeForeign: 5 })).toBeNull();
    expect(moneyError({ ...w, atmFeeForeign: -1 })).toBe('Fees must be 0 or more');
    expect(moneyError({ ...base, atmFeeForeign: 5 })).toBe('Only a cash withdrawal has an ATM fee');
    expect(moneyError({ ...base, includedTip: 2 })).toBeNull();
    expect(moneyError({ ...base, includedTip: -2 })).toBe('Tip must be 0 or more');
    expect(moneyError({ ...w, includedTip: 2 })).toBe('Only an expense has a tip');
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

  it('allows a manual row to be USD pending: foreign amount, no rate, no USD', () => {
    const pending = { ...base, amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null };
    expect(moneyError(pending)).toBeNull();
    expect(moneyError({ ...pending, kind: 'withdrawal', withdrawalMode: 'track' })).toBeNull();
    expect(moneyError({ ...pending, amountCash: 5 })).toBe('Enter the foreign currency, amount and exchange rate together');
    expect(moneyError({ ...base, foreignCurrency: 'SGD' })).toBe('Enter the foreign currency, amount and exchange rate together');
    expect(moneyError({ ...base, foreignAmount: 5 })).toBe('Enter the foreign currency, amount and exchange rate together');
    expect(moneyError({ ...base, exchangeRate: 1.2 })).toBe('Enter the foreign currency, amount and exchange rate together');
  });

  it('keeps booking rows all-or-nothing', () => {
    const pending = { ...base, kind: 'payment' as const, amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null };
    expect(moneyError(pending)).toBe('Transaction must have a non-zero amountCash or amountPoints');
    expect(moneyError({ ...pending, amountCash: 13 })).toBe('Enter the foreign currency, amount and exchange rate together');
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
  const c: CostFields = {
    kind: 'expense', usd: 13.53, fxFeeCash: 0.41, fxFeeRefund: 'none', bankFeeCash: 0, bankFeeRefund: 'none',
    atmFeeCash: null, atmFeeRefund: 'none', otherFeesCash: 5, withdrawalMode: null,
  };

  it('adds fees to the USD amount', () => {
    expect(costOf(c)).toBe(18.94);
    expect(costOf({ ...c, kind: 'refund', usd: -20, fxFeeCash: 0, otherFeesCash: 0 })).toBe(-20);
  });

  it('counts only fees for a tracked withdrawal', () => {
    const w: CostFields = { ...c, kind: 'withdrawal', usd: 200, fxFeeCash: 1.5, withdrawalMode: 'track' };
    expect(costOf(w)).toBe(6.5);
    expect(costOf({ ...w, withdrawalMode: 'spend' })).toBe(206.5);
    expect(costOf({ ...w, atmFeeCash: 3.72, bankFeeCash: 5 })).toBe(15.22);
  });

  it('leaves out fees whose refund is expected or done', () => {
    const w: CostFields = { ...c, kind: 'withdrawal', usd: 200, fxFeeCash: 1, otherFeesCash: 0, withdrawalMode: 'track', atmFeeCash: 3.72, bankFeeCash: 5 };
    expect(costOf({ ...w, atmFeeRefund: 'expected' })).toBe(6);
    expect(costOf({ ...w, bankFeeRefund: 'refunded', fxFeeRefund: 'expected' })).toBe(3.72);
  });
});
