// server/utils/activityValidation.test.ts
import { describe, it, expect } from 'vitest';
import { validateActivity } from './activityValidation';

const base = { name: 'Hamilton', kind: 'ticket', startDate: '2027-05-08' };

describe('validateActivity', () => {
  it('accepts a minimal activity and a full one', () => {
    expect(validateActivity(base, { partial: false })).toBeNull();
    expect(validateActivity({
      ...base, kind: 'tour', startTime: '05:00', endDate: '2027-05-11', endTime: '14:00', durationValue: 4, durationUnit: 'days',
      locationName: 'Cusco', address: '1 Plaza', quantity: 2, sourceType: 'website', website: 'https://x.example',
    }, { partial: false })).toBeNull();
  });

  it.each([
    [{ name: '  ' }, 'Name is required'],
    [{ kind: 'concert' }, 'Kind must be ticket, reservation or tour'],
    [{ kind: undefined }, 'Kind must be ticket, reservation or tour'],
    [{ startDate: undefined }, 'Start date is required'],
    [{ startDate: '05/08/2027' }, 'Start date must be YYYY-MM-DD'],
    [{ endDate: '2027-5-9' }, 'End date must be YYYY-MM-DD'],
    [{ startTime: '7:30 PM' }, 'Times must be HH:MM'],
    [{ endTime: '24:00' }, 'Times must be HH:MM'],
    [{ endDate: '2027-05-07' }, "End date can't be before the start date"],
    [{ startTime: '20:00', endTime: '19:00' }, "End time can't be before the start time"],
    [{ startTime: '20:00', endDate: '2027-05-08', endTime: '19:00' }, "End time can't be before the start time"],
    [{ durationValue: 0, durationUnit: 'hours' }, 'Duration must be more than 0'],
    [{ durationValue: 'two', durationUnit: 'hours' }, 'Duration must be more than 0'],
    [{ durationValue: 1.5, durationUnit: 'days' }, 'Days must be a whole number'],
    [{ durationValue: 2 }, 'Duration unit must be hours or days'],
    [{ durationValue: 2, durationUnit: 'weeks' }, 'Duration unit must be hours or days'],
    [{ quantity: 0 }, 'Quantity must be a whole number, 1 or more'],
    [{ quantity: 1.5 }, 'Quantity must be a whole number, 1 or more'],
    [{ sourceType: 'fax' }, 'Source must be direct, website, app, phone or other'],
  ])('rejects %o', (patch, message) => {
    expect(validateActivity({ ...base, ...patch }, { partial: false })).toBe(message);
  });

  it('allows an end time on the next day and an end time without an end date', () => {
    expect(validateActivity({ ...base, startTime: '20:00', endDate: '2027-05-09', endTime: '01:00' }, { partial: false })).toBeNull();
    expect(validateActivity({ ...base, startTime: '19:30', endTime: '22:00' }, { partial: false })).toBeNull();
  });

  it('compares a partial update with the stored values', () => {
    const existing = { startDate: '2027-05-08', endDate: '2027-05-09', startTime: '10:00', endTime: null, durationValue: null, durationUnit: null };
    expect(validateActivity({ startDate: '2027-05-10' }, { partial: true, existing })).toBe("End date can't be before the start date");
    expect(validateActivity({ endDate: '' , endTime: '09:00' }, { partial: true, existing })).toBe("End time can't be before the start time");
    expect(validateActivity({ startTime: '14:00' }, { partial: true, existing })).toBeNull();
    expect(validateActivity({ durationValue: 3 }, { partial: true, existing: { ...existing, durationUnit: 'hours' } })).toBeNull();
    expect(validateActivity({ startDate: null }, { partial: true, existing })).toBe('Start date is required');
    expect(validateActivity({}, { partial: true, existing })).toBeNull();
  });
});
