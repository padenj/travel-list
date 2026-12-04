import { describe, it, expect } from 'vitest';
import { addonDraftsFrom, addonLines, addonPayload, addonsPerPerson, validateAddonDrafts, withAddonDues } from '../utils/bookingAddons';

const protection = { label: 'Trip Protection Plus', cash: '68.44' };

describe('add-on drafts', () => {
  it('round-trips stored add-ons', () => {
    expect(addonDraftsFrom([{ label: 'Trip Protection Plus', priceCash: 68.44 }])).toEqual([protection]);
    expect(addonDraftsFrom(undefined)).toEqual([]);
    expect(addonPayload([{ label: ' Trip Protection Plus ', cash: '68.44' }, { label: '', cash: '' }])).toEqual([
      { label: 'Trip Protection Plus', priceCash: 68.44 },
    ]);
  });

  it('validates rows, ignoring blank ones', () => {
    expect(validateAddonDrafts([protection, { label: ' ', cash: '' }])).toBeNull();
    expect(validateAddonDrafts([{ label: '', cash: '5' }])).toBe('Each add-on needs a name');
    expect(validateAddonDrafts([{ label: 'Bags', cash: '' }])).toBe('Add-on amounts must be 0 or more');
    expect(validateAddonDrafts([{ label: 'Bags', cash: '-1' }])).toBe('Add-on amounts must be 0 or more');
  });

  it('rejects add-on names over 100 characters', () => {
    expect(validateAddonDrafts([{ label: 'a'.repeat(101), cash: '5' }])).toBe('Add-on names must be 100 characters or fewer');
    expect(validateAddonDrafts([{ label: 'a'.repeat(100), cash: '5' }])).toBeNull();
  });

  it('sums valid per-person amounts', () => {
    expect(addonsPerPerson([protection, { label: 'Bags', cash: '35' }, { label: 'Typo', cash: 'x' }])).toBe(103.44);
    expect(addonsPerPerson([])).toBe(0);
  });

  it('rounds each add-on to cents before summing, like the server', () => {
    expect(addonsPerPerson([{ label: 'A', cash: '0.005' }, { label: 'B', cash: '0.005' }])).toBe(0.02);
  });

  it('adds add-ons for every traveler to the cash due, like the server', () => {
    expect(withAddonDues({ dueAtBookingCash: 2899.96, dueAtBookingPoints: null }, [protection], 4))
      .toEqual({ dueAtBookingCash: 3173.72, dueAtBookingPoints: null });
    const none = { dueAtBookingCash: null, dueAtBookingPoints: null };
    expect(withAddonDues(none, [{ label: '', cash: '' }], 4)).toBe(none);
  });

  it('describes stored add-ons per person', () => {
    expect(addonLines({ addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }] })).toEqual(['Trip Protection Plus $68.44/person']);
    expect(addonLines({})).toEqual([]);
  });
});
