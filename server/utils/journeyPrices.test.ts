import { describe, it, expect } from 'vitest';
import { journeyDues, journeyPricesError, normalizeJourneyPrices, pruneJourneyPrices } from './journeyPrices';

describe('journeyPricesError', () => {
  const ok = (v: unknown) => journeyPricesError(v, ['out', 'back'], ['p1', 'p2']);
  it('accepts valid prices', () => {
    expect(ok([{ elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'p2', priceCash: 5.6, pricePoints: 0 }] }])).toBeNull();
    expect(ok([{ elementId: 'out' }])).toBeNull();
  });
  it('rejects bad shapes and references', () => {
    expect(ok('x')).toBe('journeyPrices must be an array');
    expect(ok([null])).toBe('journeyPrices must be an array of objects');
    expect(ok([{ elementId: 'other' }])).toBe('Price is for a flight that is not on this booking');
    expect(ok([{ elementId: 'out' }, { elementId: 'out' }])).toBe('Each flight may have one price');
    expect(ok([{ elementId: 'out', travelerPrices: 'x' }])).toBe('travelerPrices must be an array');
    expect(ok([{ elementId: 'out', travelerPrices: [{ participantId: 'p9' }] }])).toBe('Price is for a traveler who is not on this booking');
    expect(ok([{ elementId: 'out', travelerPrices: [{ participantId: 'p1' }, { participantId: 'p1' }] }])).toBe('Each traveler may have one price per flight');
  });
  it('rejects bad amounts', () => {
    expect(ok([{ elementId: 'out', priceCash: -1 }])).toBe('Amounts must be 0 or more');
    expect(ok([{ elementId: 'out', priceCash: '5' }])).toBe('Amounts must be 0 or more');
    expect(ok([{ elementId: 'out', pricePoints: 1.5 }])).toBe('Points must be a whole number, 0 or more');
    expect(ok([{ elementId: 'out', travelerPrices: [{ participantId: 'p1', pricePoints: -3 }] }])).toBe('Points must be a whole number, 0 or more');
  });
});

describe('normalizeJourneyPrices', () => {
  it('fills nulls and drops overrides equal to the journey default', () => {
    expect(normalizeJourneyPrices([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [
        { participantId: 'p1', priceCash: 5.6, pricePoints: 12000 },
        { participantId: 'p2', priceCash: 5.6, pricePoints: 0 },
      ] },
      { elementId: 'back' },
    ])).toEqual([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'p2', priceCash: 5.6, pricePoints: 0 }] },
      { elementId: 'back', priceCash: null, pricePoints: null, travelerPrices: [] },
    ]);
  });
});

describe('journeyDues', () => {
  it('sums override ?? default over journeys and travelers', () => {
    const prices = normalizeJourneyPrices([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'p3', priceCash: 5.6, pricePoints: 0 }] },
      { elementId: 'back', priceCash: 5.6, pricePoints: 10500, travelerPrices: [{ participantId: 'p3', priceCash: 5.6, pricePoints: 0 }] },
    ]);
    expect(journeyDues(prices, ['p1', 'p2', 'p3'])).toEqual({ dueAtBookingCash: 33.6, dueAtBookingPoints: 45000 });
  });
  it('returns nulls when no price is set', () => {
    expect(journeyDues(normalizeJourneyPrices([{ elementId: 'out' }]), ['p1'])).toEqual({ dueAtBookingCash: null, dueAtBookingPoints: null });
    expect(journeyDues([], ['p1'])).toEqual({ dueAtBookingCash: null, dueAtBookingPoints: null });
  });
});

describe('pruneJourneyPrices', () => {
  it('drops journeys and travelers no longer on the booking', () => {
    const prices = normalizeJourneyPrices([
      { elementId: 'out', priceCash: 10, travelerPrices: [{ participantId: 'p1', priceCash: 1 }, { participantId: 'p2', priceCash: 2 }] },
      { elementId: 'back', priceCash: 10 },
    ]);
    expect(pruneJourneyPrices(prices, ['out'], ['p2'])).toEqual([
      { elementId: 'out', priceCash: 10, pricePoints: null, travelerPrices: [{ participantId: 'p2', priceCash: 2, pricePoints: null }] },
    ]);
  });
});
