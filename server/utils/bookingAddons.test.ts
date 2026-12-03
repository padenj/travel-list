// server/utils/bookingAddons.test.ts
import { describe, it, expect } from 'vitest';
import { addonsError, normalizeAddons, withAddonDues } from './bookingAddons';

describe('addonsError', () => {
  it('accepts named, non-negative per-person amounts on flights', () => {
    expect(addonsError([{ label: 'Trip Protection Plus', priceCash: 68.44 }, { label: 'Seats', priceCash: 0 }], 'flight')).toBeNull();
    expect(addonsError([], 'flight')).toBeNull();
  });

  it.each([
    [{}, 'addons must be an array'],
    [[null], 'addons must be an array of objects'],
    [[{ label: '  ', priceCash: 1 }], 'Each add-on needs a name'],
    [[{ label: 'x'.repeat(101), priceCash: 1 }], 'Each add-on needs a name'],
    [[{ label: 'Bags', priceCash: -1 }], 'Add-on amounts must be 0 or more'],
    [[{ label: 'Bags', priceCash: '5' }], 'Add-on amounts must be 0 or more'],
    [[{ label: 'Bags' }], 'Add-on amounts must be 0 or more'],
    [Array.from({ length: 21 }, () => ({ label: 'A', priceCash: 1 })), 'At most 20 add-ons'],
  ])('rejects %j', (value, error) => {
    expect(addonsError(value, 'flight')).toBe(error);
  });

  it('only allows add-ons on flight bookings', () => {
    expect(addonsError([], 'hotel')).toBe('Add-ons are only for flight bookings');
  });
});

describe('normalizeAddons', () => {
  it('trims labels and rounds amounts to cents', () => {
    expect(normalizeAddons([{ label: ' Trip Protection Plus ', priceCash: 68.444 }])).toEqual([{ label: 'Trip Protection Plus', priceCash: 68.44 }]);
  });
});

describe('withAddonDues', () => {
  it('adds every traveler\'s add-ons to the cash due', () => {
    const dues = { dueAtBookingCash: 2899.96, dueAtBookingPoints: null };
    expect(withAddonDues(dues, [{ label: 'Trip Protection Plus', priceCash: 68.44 }], 4)).toEqual({ dueAtBookingCash: 3173.72, dueAtBookingPoints: null });
  });

  it('starts from zero cash when only points were priced, and keeps points', () => {
    expect(withAddonDues({ dueAtBookingCash: null, dueAtBookingPoints: 30000 }, [{ label: 'Bags', priceCash: 35 }], 2))
      .toEqual({ dueAtBookingCash: 70, dueAtBookingPoints: 30000 });
  });

  it('returns the dues unchanged without add-ons', () => {
    const dues = { dueAtBookingCash: null, dueAtBookingPoints: null };
    expect(withAddonDues(dues, [], 4)).toBe(dues);
  });
});
