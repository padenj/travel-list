// client/src/__tests__/expenseFormat.test.ts
import { describe, it, expect } from 'vitest';
import { dayHeading, foreignLine, formatCurrency, pointsLabel, shortDate } from '../utils/expenseFormat';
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
