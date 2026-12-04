import { describe, it, expect } from 'vitest';
import { Booking, TripElement } from '../types/trip';
import {
  JourneyGridValue, gridDues, gridHasPoints, gridWithoutPoints, gridFromBooking, gridPayload, gridTotals, journeyPriceLabel, journeyPriceLines, mergeGrid, setJourneyDefault, setPerTraveler, setTravelerPrice, syncGrid, validateGrid,
} from '../utils/journeyPrices';

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['out', 'back'], travelerIds: ['dad', 'mom'], actualTotalCash: 0, actualTotalPoints: 0,
  journeyPrices: [
    { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'mom', priceCash: 5.6, pricePoints: 0 }] },
    { elementId: 'back', priceCash: 5.6, pricePoints: 10500, travelerPrices: [] },
  ],
  ...over,
});

describe('gridFromBooking', () => {
  it('fills defaults and overrides; turns on per-traveler when any override exists', () => {
    const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    expect(grid.perTraveler).toBe(true);
    expect(grid.journeys[0]).toEqual({
      elementId: 'out', price: { cash: '5.6', points: '12000' },
      travelers: { dad: { cash: '5.6', points: '12000' }, mom: { cash: '5.6', points: '0' } },
    });
    expect(grid.journeys[1].travelers.mom).toEqual({ cash: '5.6', points: '10500' });
  });

  it('starts empty without a booking', () => {
    expect(gridFromBooking(null, ['out'], ['dad'])).toEqual({
      perTraveler: false, journeys: [{ elementId: 'out', price: { cash: '', points: '' }, travelers: { dad: { cash: '', points: '' } } }],
    });
  });
});

describe('syncGrid', () => {
  it('adds and removes journeys and travelers, keeping entered values', () => {
    const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    const next = syncGrid(grid, ['out', 'new'], ['mom', 'kid']);
    expect(next.journeys.map(j => j.elementId)).toEqual(['out', 'new']);
    expect(next.journeys[0].travelers).toEqual({ mom: { cash: '5.6', points: '0' }, kid: { cash: '5.6', points: '12000' } });
    expect(next.journeys[1].price).toEqual({ cash: '', points: '' });
  });
});

describe('setJourneyDefault', () => {
  it('moves travelers that matched the old default along with it', () => {
    const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    const next = setJourneyDefault(grid, 'out', { cash: '5.6', points: '9000' });
    expect(next.journeys[0].travelers).toEqual({ dad: { cash: '5.6', points: '9000' }, mom: { cash: '5.6', points: '0' } });
  });
});

describe('totals, dues and payload', () => {
  const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);

  it('sums override ?? default per traveler', () => {
    expect(gridTotals(grid, ['dad', 'mom'])).toEqual({ cash: 22.4, points: 33000, label: '33,000 pts + $22.40' });
    expect(gridDues(grid, ['dad', 'mom'])).toEqual({ dueAtBookingCash: 22.4, dueAtBookingPoints: 33000 });
  });

  it('ignores overrides when per-traveler is off', () => {
    const off: JourneyGridValue = { ...grid, perTraveler: false };
    expect(gridTotals(off, ['dad', 'mom']).points).toBe(45000);
    expect(gridPayload(off)).toEqual([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000 },
      { elementId: 'back', priceCash: 5.6, pricePoints: 10500 },
    ]);
  });

  it('sends only overrides that differ from the default', () => {
    expect(gridPayload(grid)).toEqual([
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: 'mom', priceCash: 5.6, pricePoints: 0 }] },
      { elementId: 'back', priceCash: 5.6, pricePoints: 10500 },
    ]);
  });

  it('dues are null when nothing is entered', () => {
    expect(gridDues(gridFromBooking(null, ['out'], ['dad']), ['dad'])).toEqual({ dueAtBookingCash: null, dueAtBookingPoints: null });
  });

  it('validates amounts', () => {
    expect(validateGrid(grid)).toBeNull();
    const bad = setJourneyDefault(grid, 'back', { cash: '-1', points: '' });
    expect(validateGrid(bad)).toBe('Amounts must be 0 or more');
    const badPoints = setJourneyDefault(grid, 'back', { cash: '', points: '1.5' });
    expect(validateGrid(badPoints)).toBe('Points must be a whole number, 0 or more');
  });
});

describe('journeyPriceLabel', () => {
  it('shows the per-person default and flags overrides', () => {
    expect(journeyPriceLabel(booking().journeyPrices![0])).toBe('12,000 pts + $5.60 (varies)');
    expect(journeyPriceLabel(booking().journeyPrices![1])).toBe('10,500 pts + $5.60');
  });

  it("says 'Varies' when only overrides carry a price", () => {
    const j = { elementId: 'out', priceCash: null, pricePoints: null, travelerPrices: [{ participantId: 'mom', priceCash: 5.6, pricePoints: 0 }] };
    expect(journeyPriceLabel(j)).toBe('Varies');
    expect(journeyPriceLabel({ ...j, travelerPrices: [] })).toBe('');
  });
});

describe('setTravelerPrice', () => {
  it('changes one traveler on one journey only', () => {
    const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    const next = setTravelerPrice(grid, 'back', 'mom', { cash: '1', points: '2' });
    expect(next.journeys[1].travelers.mom).toEqual({ cash: '1', points: '2' });
    expect(next.journeys[1].travelers.dad).toEqual(grid.journeys[1].travelers.dad);
    expect(next.journeys[0]).toEqual(grid.journeys[0]);
  });
});

describe('traveler rows', () => {
  const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);

  it('validateGrid checks traveler values only when per-traveler is on', () => {
    const bad = setTravelerPrice(grid, 'out', 'mom', { cash: '-1', points: '' });
    expect(validateGrid(bad)).toBe('Amounts must be 0 or more');
    expect(validateGrid({ ...bad, perTraveler: false })).toBeNull();
  });

  it('an override with a blank field counts that field as nothing, not the default', () => {
    const next = setTravelerPrice(grid, 'out', 'mom', { cash: '', points: '5000' });
    expect(gridDues(next, ['dad', 'mom'])).toEqual({ dueAtBookingCash: 16.8, dueAtBookingPoints: 12000 + 5000 + 10500 + 10500 });
  });
});

describe('setPerTraveler', () => {
  it('toggling off then on keeps per-traveler overrides', () => {
    const grid = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    const off = setPerTraveler(grid, false);
    expect(off.perTraveler).toBe(false);
    const on = setPerTraveler(off, true);
    expect(on.perTraveler).toBe(true);
    expect(on.journeys[0].travelers).toEqual({ dad: { cash: '5.6', points: '12000' }, mom: { cash: '5.6', points: '0' } });
  });
});

describe('mergeGrid', () => {
  it('keeps rows and traveler entries that the edited copy dropped', () => {
    const full = gridFromBooking(booking(), ['out', 'back'], ['dad', 'mom']);
    const synced = syncGrid(full, ['out'], ['dad']);
    const edited = setJourneyDefault(synced, 'out', { cash: '9', points: '' });
    const merged = mergeGrid(full, edited);
    expect(merged.journeys.map(j => j.elementId).sort()).toEqual(['back', 'out']);
    const out = merged.journeys.find(j => j.elementId === 'out')!;
    expect(out.price).toEqual({ cash: '9', points: '' });
    expect(out.travelers.mom).toEqual(full.journeys[0].travelers.mom);
    expect(merged.journeys.find(j => j.elementId === 'back')).toEqual(full.journeys[1]);
  });
});

describe('journeyPriceLines', () => {
  it('names each flight and skips journeys without a price', () => {
    const elements = [{ id: 'out', name: 'MCI → SAN' }, { id: 'back', name: 'SAN → MCI' }] as TripElement[];
    const priced = booking({ journeyPrices: [
      { elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [] },
      { elementId: 'back', priceCash: null, pricePoints: null, travelerPrices: [] },
    ] });
    expect(journeyPriceLines(priced, elements)).toEqual([{ elementId: 'out', text: 'MCI → SAN 12,000 pts + $5.60/person' }]);
  });
});

describe('grid points', () => {
  const grid: JourneyGridValue = {
    journeys: [{ elementId: 'out', price: { cash: '5', points: '' }, travelers: { dad: { cash: '5', points: '9000' } } }],
    perTraveler: true,
  };

  it('finds points on a journey default or on a traveler', () => {
    expect(gridHasPoints(grid)).toBe(true);
    expect(gridHasPoints({ ...grid, journeys: [{ ...grid.journeys[0], price: { cash: '5', points: '100' }, travelers: {} }] })).toBe(true);
    expect(gridHasPoints({ ...grid, journeys: [{ ...grid.journeys[0], travelers: {} }] })).toBe(false);
  });

  it('empties every points value and keeps cash', () => {
    const cleared = gridWithoutPoints(grid);
    expect(gridHasPoints(cleared)).toBe(false);
    expect(cleared.journeys[0].travelers.dad).toEqual({ cash: '5', points: '' });
    expect(cleared.perTraveler).toBe(true);
  });
});
