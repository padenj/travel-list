// client/src/__tests__/expenseFormat.test.ts
import { describe, it, expect } from 'vitest';
import { dayHeading, foreignLine, formatCurrency, monthDay, pointsLabel, shortDate, tipLine, withdrawalLine } from '../utils/expenseFormat';
import { makeTransaction } from '../test-utils/transactions';

describe('expenseFormat', () => {
  it('formats currencies, points and dates', () => {
    expect(formatCurrency(12.5, 'EUR')).toBe('€12.50');
    expect(formatCurrency(3, 'X1')).toBe('X1 3.00');
    expect(pointsLabel(25000, 'World of Hyatt')).toBe('25,000 World of Hyatt');
    expect(pointsLabel(500, null)).toBe('500 pts');
    expect(shortDate('2026-09-29')).toBe('9/29');
    expect(dayHeading('2026-09-29')).toBe('Tue, Sep 29');
  });

  it('describes foreign amounts and fees', () => {
    const lunch = makeTransaction({ amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41 });
    expect(foreignLine(lunch)).toBe('€12.50 @ 1.0824 = $13.53 + $0.41 FX fee');
    const atm = makeTransaction({ amountCash: 216.2, foreignCurrency: 'EUR', foreignAmount: 200, exchangeRate: 1.081, otherFeesCash: 5, otherFeesLabel: 'ATM fee' });
    expect(foreignLine(atm)).toBe('€200.00 @ 1.081 = $216.20 + $5.00 ATM fee');
    expect(foreignLine(makeTransaction({ amountCash: 20, otherFeesCash: 2 }))).toBe('$20.00 + $2.00 other fees');
    expect(foreignLine(makeTransaction())).toBeNull();
  });
});

const plain = (s: string | null) => (s === null ? null : s.replace(/\u00a0/g, ' '));

describe('receipt-first formatting', () => {
  it('marks fees awaiting or past refund and shows the bank fee', () => {
    const t = makeTransaction({
      amountCash: 13.72, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: 0.745652,
      fxFeeCash: 0.41, fxFeeRefund: 'expected', bankFeeCash: 1, bankFeeRefund: 'refunded',
    });
    expect(plain(foreignLine(t))).toBe('SGD 18.40 @ 0.745652 = $13.72 + $0.41 FX fee (refund expected) + $1.00 bank fee (refunded)');
  });

  it('leaves out the $0 USD of a pending row', () => {
    const t = makeTransaction({ amountCash: 0, usdPending: true, foreignCurrency: 'SGD', foreignAmount: 18.4, fxFeeCash: 0.41 });
    expect(foreignLine(t)).toBe('$0.41 FX fee');
    expect(foreignLine({ ...t, fxFeeCash: 0 })).toBeNull();
  });

  it('shows the foreign amount and the estimated rate of an estimated row', () => {
    const t = makeTransaction({
      amountCash: 0, usdPending: true, foreignCurrency: 'PHP', foreignAmount: 680, estimatedRate: 0.017, estimatedUsd: 11.56,
    });
    expect(plain(foreignLine(t))).toBe('₱680.00 @ ≈0.017 = ≈$11.56');
  });

  it('describes a withdrawal as cash in plus its fees', () => {
    const w = makeTransaction({
      kind: 'withdrawal', withdrawalMode: 'track', foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.7457, amountCash: 149.14,
      atmFeeForeign: 5, atmFeeRefund: 'expected', bankFeeCash: 2,
    });
    expect(plain(withdrawalLine(w))).toBe('+SGD 200.00 cash · ATM fee SGD 5.00 (refund expected) · $2.00 bank fee');
    const legacy = makeTransaction({ kind: 'withdrawal', amountCash: 216.2, otherFeesCash: 5, otherFeesLabel: 'ATM fee' });
    expect(withdrawalLine(legacy)).toBe('+$216.20 cash · $5.00 ATM fee');
  });

  it('describes a tip with its short date', () => {
    expect(monthDay('2026-12-14')).toBe('Dec 14');
    expect(plain(tipLine(makeTransaction({ foreignCurrency: 'SGD', foreignAmount: 3, transactionDate: '2026-12-14' })))).toBe('↳ Tip SGD 3.00 · Dec 14');
    expect(tipLine(makeTransaction({ amountCash: 2 }))).toBe('↳ Tip $2.00 · Sep 29');
  });
});
