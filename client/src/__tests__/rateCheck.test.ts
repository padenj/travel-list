import { describe, expect, it } from 'vitest';
import { rateWarning, referenceRate } from '../utils/rateCheck';
import { TripTransaction } from '../types/trip';

const row = (o: Partial<TripTransaction>) => ({
  id: 'a', foreignCurrency: 'PHP', exchangeRate: 0.016, rateSource: 'entered', estimatedRate: null, estimatedRateSource: null, ...o,
}) as TripTransaction;

describe('referenceRate', () => {
  it('uses the median entered rate of the currency, skipping the edited row', () => {
    const rows = [row({ id: '1', exchangeRate: 0.01 }), row({ id: '2', exchangeRate: 0.02 }), row({ id: '3', exchangeRate: 0.5 }),
      row({ id: '4', foreignCurrency: 'EUR', exchangeRate: 1.1 })];
    expect(referenceRate(rows, 'PHP')).toBe(0.02);
    expect(referenceRate(rows, 'PHP', '3')).toBe(0.015);
  });
  it('falls back to the trip estimate, then null', () => {
    const est = row({ id: '9', exchangeRate: null, rateSource: null, estimatedRate: 0.017, estimatedRateSource: 'trip' });
    expect(referenceRate([est], 'PHP')).toBe(0.017);
    expect(referenceRate([], 'PHP')).toBeNull();
  });
});

describe('rateWarning', () => {
  it('is quiet within 20% or without a reference', () => {
    expect(rateWarning(0.018, 0.016, 'PHP')).toBeNull();
    expect(rateWarning(0.018, null, 'PHP')).toBeNull();
  });
  it('warns on a large difference and spots an inverted rate', () => {
    expect(rateWarning(0.032, 0.016, 'PHP')).toContain('100%');
    expect(rateWarning(62.5, 0.016, 'PHP')).toContain('inverted');
    expect(rateWarning(0.032, 0.016, 'PHP')).not.toContain('inverted');
  });
});
