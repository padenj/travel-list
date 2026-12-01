import { describe, it, expect } from 'vitest';
import { CAR_BOOKING_SITES, CAR_LABELS, STAY_LABELS, capitalize } from '../utils/bookingLabels';
import { BOOKING_SITES } from '../utils/lodging';

describe('booking labels', () => {
  it('keeps the stay wording', () => {
    expect(STAY_LABELS).toMatchObject({
      confirmation: 'Hotel confirmation #', confirmationShort: 'Hotel', rateUnit: 'Nightly', rateSuffix: '/nt', later: 'check-in',
    });
    expect(STAY_LABELS.sites).toBe(BOOKING_SITES);
  });

  it('has the car wording', () => {
    expect(CAR_LABELS).toMatchObject({
      confirmation: 'Rental confirmation #', confirmationShort: 'Rental', rateUnit: 'Daily', rateSuffix: '/day', later: 'pickup',
      rateHelp: 'Daily is optional; shown as total ÷ days when blank.',
    });
    expect(CAR_LABELS.sites).toBe(CAR_BOOKING_SITES);
    expect(CAR_BOOKING_SITES).toEqual(['Expedia', 'Direct', 'Costco Travel', 'Priceline', 'Kayak', 'AutoSlash', 'Chase Travel', 'Amex Travel', 'Capital One Travel']);
  });

  it('capitalizes', () => {
    expect(capitalize('check-in')).toBe('Check-in');
    expect(capitalize('pickup')).toBe('Pickup');
    expect(capitalize('')).toBe('');
  });
});
