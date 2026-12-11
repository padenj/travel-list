import { describe, it, expect } from 'vitest';
import { estimatedRateFor, RatedTransaction } from './estimatedRate';

const row = (currency: string, rate: number, date: string, createdAt = '1'): RatedTransaction => ({ currency, rate, date, createdAt });

describe('estimatedRateFor', () => {
  it('uses the closest same-currency row by date', () => {
    const rated = [row('MYR', 0.2, '2026-05-01'), row('MYR', 0.22, '2026-05-09'), row('SGD', 0.7, '2026-05-10')];
    expect(estimatedRateFor('MYR', '2026-05-08', rated, new Map())).toEqual({ rate: 0.22, source: 'nearby' });
  });
  it('prefers the earlier row on a tie', () => {
    const rated = [row('MYR', 0.2, '2026-05-01'), row('MYR', 0.22, '2026-05-03')];
    expect(estimatedRateFor('MYR', '2026-05-02', rated, new Map())).toEqual({ rate: 0.2, source: 'nearby' });
  });
  it('prefers a nearby rate over the trip estimate', () => {
    expect(estimatedRateFor('MYR', '2026-05-02', [row('MYR', 0.2, '2026-06-01')], new Map([['MYR', 0.5]]))).toEqual({ rate: 0.2, source: 'nearby' });
  });
  it('falls back to the trip estimate, then null', () => {
    expect(estimatedRateFor('MYR', '2026-05-02', [], new Map([['MYR', 0.5]]))).toEqual({ rate: 0.5, source: 'trip' });
    expect(estimatedRateFor('MYR', '2026-05-02', [], new Map())).toBeNull();
  });
});
