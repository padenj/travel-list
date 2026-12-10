import { describe, it, expect } from 'vitest';
import { cashRateHint, entryCurrency } from '../utils/entryCurrency';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';

describe('entryCurrency', () => {
  it('uses the most recently created manual row, ignoring booking rows', () => {
    const rows = [
      makeTransaction({ id: 'a', foreignCurrency: 'SGD', foreignAmount: 10, createdAt: '2026-12-14 10:00:00' }),
      makeTransaction({ id: 'b', foreignCurrency: 'THB', foreignAmount: 100, createdAt: '2026-12-15 09:00:00', transactionDate: '2026-12-01' }),
      makeBookingTransaction({ id: 'c', createdAt: '2026-12-16 09:00:00' }),
    ];
    expect(entryCurrency(rows, 'MYR')).toBe('THB');
  });

  it('ignores the unrecorded cash spending row a cash count creates', () => {
    const rows = [
      makeTransaction({ id: 'a', foreignCurrency: 'SGD', foreignAmount: 10, createdAt: '2026-12-14 10:00:00' }),
      makeTransaction({ id: 'b', item: 'Unrecorded cash spending', createdAt: '2026-12-15 09:00:00' }),
    ];
    expect(entryCurrency(rows, 'MYR')).toBe('SGD');
    expect(entryCurrency([rows[1]], 'MYR')).toBe('MYR');
  });

  it('returns USD when the last manual row was in USD', () => {
    const rows = [
      makeTransaction({ id: 'a', foreignCurrency: 'SGD', foreignAmount: 10, createdAt: '2026-12-14 10:00:00' }),
      makeTransaction({ id: 'b', createdAt: '2026-12-14 11:00:00' }),
    ];
    expect(entryCurrency(rows, 'SGD')).toBe('USD');
  });

  it('falls back to the trip default, then USD', () => {
    expect(entryCurrency([makeBookingTransaction()], 'SGD')).toBe('SGD');
    expect(entryCurrency([], null)).toBe('USD');
    expect(entryCurrency([], undefined)).toBe('USD');
  });
});

describe('cashRateHint', () => {
  const withdrawal = (id: string, date: string, rate: number | null, over: Record<string, unknown> = {}) => makeTransaction({
    id, kind: 'withdrawal', withdrawalMode: 'track', transactionDate: date, createdAt: `${date} 10:00:00`,
    foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: rate, rateSource: rate === null ? null : 'entered', ...over,
  });

  it('uses the latest withdrawal on or before the date', () => {
    const rows = [withdrawal('w1', '2026-12-10', 0.74), withdrawal('w2', '2026-12-14', 0.7457), withdrawal('w3', '2026-12-20', 0.75)];
    expect(cashRateHint(rows, 'SGD', '2026-12-15')).toEqual({ rate: 0.7457, date: '2026-12-14' });
    expect(cashRateHint(rows, 'SGD', '2026-12-14')).toEqual({ rate: 0.7457, date: '2026-12-14' });
  });

  it('falls back to the earliest later withdrawal, then the starting cash rate', () => {
    const rows = [withdrawal('w3', '2026-12-20', 0.75), withdrawal('w2', '2026-12-14', 0.7457)];
    expect(cashRateHint(rows, 'SGD', '2026-12-01')).toEqual({ rate: 0.7457, date: '2026-12-14' });
    expect(cashRateHint([], 'SGD', '2026-12-01', 0.73)).toEqual({ rate: 0.73, date: null });
    expect(cashRateHint([], 'SGD', '2026-12-01')).toBeNull();
  });

  it('prefers the latest-created of two same-date withdrawals before the date', () => {
    const rows = [
      withdrawal('late', '2026-12-14', 0.76, { createdAt: '2026-12-14 18:00:00' }),
      withdrawal('early', '2026-12-14', 0.74, { createdAt: '2026-12-14 08:00:00' }),
    ];
    expect(cashRateHint(rows, 'SGD', '2026-12-15')).toEqual({ rate: 0.76, date: '2026-12-14' });
  });

  it('prefers the earliest-created of two same-date withdrawals after the date', () => {
    const rows = [
      withdrawal('late', '2026-12-20', 0.76, { createdAt: '2026-12-20 18:00:00' }),
      withdrawal('early', '2026-12-20', 0.74, { createdAt: '2026-12-20 08:00:00' }),
    ];
    expect(cashRateHint(rows, 'SGD', '2026-12-01')).toEqual({ rate: 0.74, date: '2026-12-20' });
  });

  it('ignores pending, spend-mode and other-currency withdrawals', () => {
    const rows = [
      withdrawal('p', '2026-12-10', null),
      withdrawal('s', '2026-12-10', 0.7, { withdrawalMode: 'spend' }),
      withdrawal('t', '2026-12-10', 0.03, { foreignCurrency: 'THB' }),
    ];
    expect(cashRateHint(rows, 'SGD', '2026-12-15')).toBeNull();
  });
});
