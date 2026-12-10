import { describe, it, expect } from 'vitest';
import { cashRateFor, WithdrawalRate } from './cashRate';

const w = (date: string, rate: number, createdAt = `${date} 10:00:00`, currency = 'SGD'): WithdrawalRate => ({ currency, rate, date, createdAt });

describe('cashRateFor', () => {
  const withdrawals = [w('2026-12-12', 0.74), w('2026-12-14', 0.745), w('2026-12-14', 0.746, '2026-12-14 12:00:00'), w('2026-12-14', 0.5, '2026-12-14 13:00:00', 'THB')];

  it('uses the latest withdrawal on or before the date, latest created on a tie', () => {
    expect(cashRateFor('SGD', '2026-12-14', withdrawals, new Map())).toEqual({ rate: 0.746, date: '2026-12-14' });
    expect(cashRateFor('SGD', '2026-12-13', withdrawals, new Map())).toEqual({ rate: 0.74, date: '2026-12-12' });
  });

  it('falls back to the earliest withdrawal after the date', () => {
    expect(cashRateFor('SGD', '2026-12-10', withdrawals, new Map())).toEqual({ rate: 0.74, date: '2026-12-12' });
  });

  it('breaks a same-date tie after the date by the earliest created', () => {
    const later = [w('2026-12-12', 0.75, '2026-12-12 15:00:00'), w('2026-12-12', 0.74, '2026-12-12 09:00:00')];
    expect(cashRateFor('SGD', '2026-12-10', later, new Map())).toEqual({ rate: 0.74, date: '2026-12-12' });
  });

  it('then to the starting cash rate, else null', () => {
    expect(cashRateFor('EUR', '2026-12-10', withdrawals, new Map([['EUR', 1.08]]))).toEqual({ rate: 1.08, date: null });
    expect(cashRateFor('EUR', '2026-12-10', withdrawals, new Map())).toBeNull();
  });
});
