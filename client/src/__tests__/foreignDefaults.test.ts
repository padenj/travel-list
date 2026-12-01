// client/src/__tests__/foreignDefaults.test.ts
import { describe, it, expect } from 'vitest';
import { cashWithdrawalRate, defaultForeignCurrency } from '../utils/foreignDefaults';
import { makeTransaction } from '../test-utils/transactions';

const eur = { foreignCurrency: 'EUR', foreignAmount: 10, exchangeRate: 1.08 };

describe('defaultForeignCurrency', () => {
  it('is the most recent foreign currency on the trip', () => {
    expect(defaultForeignCurrency([
      makeTransaction({ id: 'a', transactionDate: '2026-09-29', ...eur }),
      makeTransaction({ id: 'b', transactionDate: '2026-10-02', foreignCurrency: 'CHF', foreignAmount: 5, exchangeRate: 1.1 }),
      makeTransaction({ id: 'c', transactionDate: '2026-10-03' }),
    ])).toBe('CHF');
  });

  it('breaks same-day ties by creation time', () => {
    expect(defaultForeignCurrency([
      makeTransaction({ id: 'a', createdAt: '2026-09-29T10:00:00Z', foreignCurrency: 'GBP', foreignAmount: 5, exchangeRate: 1.3 }),
      makeTransaction({ id: 'b', createdAt: '2026-09-29T09:00:00Z', ...eur }),
    ])).toBe('GBP');
  });

  it('is null when nothing was foreign', () => {
    expect(defaultForeignCurrency([makeTransaction()])).toBeNull();
  });
});

describe('cashWithdrawalRate', () => {
  const withdrawal = (id: string, date: string, rate: number, mode: 'track' | 'spend' = 'track') => makeTransaction({
    id, kind: 'withdrawal', withdrawalMode: mode, transactionDate: date, foreignCurrency: 'EUR', foreignAmount: 200, exchangeRate: rate,
  });

  it('uses the most recent tracked withdrawal in that currency', () => {
    const rows = [withdrawal('w1', '2026-09-29', 1.08), withdrawal('w2', '2026-10-01', 1.081), withdrawal('w3', '2026-10-02', 1.09, 'spend')];
    expect(cashWithdrawalRate(rows, 'EUR')).toBe(1.081);
    expect(cashWithdrawalRate(rows, 'GBP')).toBeNull();
    expect(cashWithdrawalRate(rows, '')).toBeNull();
  });
});
