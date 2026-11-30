import { describe, it, expect } from 'vitest';
import { driverIds, driversError, validateCarRental } from './carRentalValidation';

const valid = { name: 'Hertz', pickupDate: '2027-03-01', returnDate: '2027-03-05' };
const create = (over: Record<string, unknown>) => validateCarRental({ ...valid, ...over }, { partial: false });

describe('validateCarRental', () => {
  it('accepts a minimal car', () => {
    expect(validateCarRental(valid, { partial: false })).toBeNull();
  });

  it('requires the company and both dates on create', () => {
    expect(create({ name: ' ' })).toBe('Rental company is required');
    expect(create({ pickupDate: '' })).toBe('Pickup date is required');
    expect(create({ returnDate: null })).toBe('Return date is required');
    expect(create({ returnDate: '03/05/2027' })).toBe('Dates must be YYYY-MM-DD');
  });

  it('requires the return after the pickup', () => {
    expect(create({ returnDate: '2027-02-28' })).toBe('Return must be after pickup');
    expect(create({ returnDate: '2027-03-01' })).toBeNull();
    expect(create({ returnDate: '2027-03-01', pickupTime: '10:30', returnTime: '10:30' })).toBe('Return must be after pickup');
    expect(create({ returnDate: '2027-03-01', pickupTime: '10:30', returnTime: '18:45' })).toBeNull();
  });

  it('checks times, class, location types, airport codes and the same-location flag', () => {
    expect(create({ pickupTime: '9:30' })).toBe('Times must be HH:mm');
    expect(create({ pickupTime: '', returnTime: null })).toBeNull();
    expect(create({ carClass: 'tank' })).toBe('Unknown car class');
    expect(create({ carClass: 'mystery' })).toBeNull();
    expect(create({ returnLocationType: 'boat' })).toBe('Unknown location type');
    expect(create({ pickupLocationType: 'shuttle', returnLocationType: null })).toBeNull();
    expect(create({ pickupAirportCode: 'MC' })).toBe('Airport codes must be 3 or 4 letters');
    expect(create({ pickupAirportCode: 'kmco', returnAirportCode: '' })).toBeNull();
    expect(create({ returnSameAsPickup: 'yes' })).toBe('returnSameAsPickup must be true or false');
  });

  it('validates partial updates against the stored dates', () => {
    const existing = { pickupDate: '2027-03-01', pickupTime: '10:30', returnDate: '2027-03-05', returnTime: null };
    expect(validateCarRental({ exampleModel: 'Corolla' }, { partial: true, existing })).toBeNull();
    expect(validateCarRental({ returnDate: '2027-02-27' }, { partial: true, existing })).toBe('Return must be after pickup');
    expect(validateCarRental({ returnDate: '2027-03-01', returnTime: '09:00' }, { partial: true, existing })).toBe('Return must be after pickup');
    expect(validateCarRental({ name: '' }, { partial: true, existing })).toBe('Rental company is required');
  });

  it('checks the drivers', () => {
    expect(create({ drivers: [{ participantId: 'a', isPrimary: true }, { participantId: 'b', isPrimary: true }] })).toBe('Only one primary driver');
  });
});

describe('driversError', () => {
  it('allows no drivers, or one primary', () => {
    expect(driversError(undefined)).toBeNull();
    expect(driversError([])).toBeNull();
    expect(driversError([{ participantId: 'a', isPrimary: true }, { participantId: 'b', isPrimary: false }])).toBeNull();
    expect(driversError([{ participantId: 'a' }])).toBeNull();
  });

  it('rejects bad lists', () => {
    expect(driversError('a')).toBe('Drivers must be an array');
    expect(driversError([{ isPrimary: true }])).toBe('Each driver needs a participantId');
    expect(driversError([{ participantId: 'a', isPrimary: 'yes' }])).toBe('isPrimary must be true or false');
    expect(driversError([{ participantId: 'a' }, { participantId: 'a' }])).toBe('A driver can only be listed once');
    expect(driversError([{ participantId: 'a', isPrimary: true }, { participantId: 'b', isPrimary: true }])).toBe('Only one primary driver');
  });

  it('lists the driver ids', () => {
    expect(driverIds([{ participantId: 'a' }, { participantId: 'b' }])).toEqual(['a', 'b']);
    expect(driverIds(undefined)).toEqual([]);
  });
});
