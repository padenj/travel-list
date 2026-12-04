import { describe, it, expect } from 'vitest';
import { NewBookingDraft, newBookingHasPoints, newBookingWithoutPoints } from '../utils/newBookingDraft';
import { emptyFirstPayment } from '../utils/priceEntry';
import { emptyStayDraft } from '../utils/stayDraft';
import { emptyCarDraft } from '../utils/carDraft';
import { flightInfoFrom } from '../utils/flightBookingInfo';

const flight = (points: string): NewBookingDraft => ({
  kind: 'flight', info: flightInfoFrom(undefined), addons: [], travelerIds: ['dad'],
  grid: { journeys: [{ elementId: 'out', price: { cash: '5', points }, travelers: {} }], perTraveler: false },
  first: emptyFirstPayment(),
});

describe('newBookingHasPoints / newBookingWithoutPoints', () => {
  it('flight: grid, advertised and first-payment points', () => {
    expect(newBookingHasPoints(flight(''))).toBe(false);
    expect(newBookingHasPoints(flight('12000'))).toBe(true);
    const advertised = flight('');
    if (advertised.kind !== 'flight') throw new Error('flight');
    expect(newBookingHasPoints({ ...advertised, info: { ...advertised.info, advertisedPoints: '750' } })).toBe(true);
    expect(newBookingHasPoints({ ...advertised, first: { ...advertised.first, amountEdited: true, amountPoints: '5' } })).toBe(true);

    const full = flight('12000');
    if (full.kind !== 'flight') throw new Error('flight');
    const cleared = newBookingWithoutPoints({ ...full, info: { ...full.info, advertisedPoints: '750' }, first: { ...full.first, amountPoints: '5' } });
    expect(newBookingHasPoints(cleared)).toBe(false);
    if (cleared.kind !== 'flight') throw new Error('flight');
    expect(cleared.grid.journeys[0].price.cash).toBe('5');
  });

  it('stay and car: booking draft and first payment', () => {
    const stay: NewBookingDraft = { kind: 'stay', stay: { ...emptyStayDraft(), pricePoints: '9000' }, first: emptyFirstPayment() };
    expect(newBookingHasPoints(stay)).toBe(true);
    expect(newBookingHasPoints(newBookingWithoutPoints(stay))).toBe(false);
    const car: NewBookingDraft = { kind: 'car', car: emptyCarDraft(), first: { ...emptyFirstPayment(), amountPoints: '1' } };
    expect(newBookingHasPoints(car)).toBe(true);
    expect(newBookingHasPoints(newBookingWithoutPoints(car))).toBe(false);
  });
});
