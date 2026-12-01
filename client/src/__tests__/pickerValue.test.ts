// client/src/__tests__/pickerValue.test.ts
import { describe, it, expect } from 'vitest';
import { loyaltyProgramPayload, paymentMethodPayload, pickerFromId, pickerId } from '../utils/pickerValue';
import { resolvePickerText } from '../components/CreatableAutocomplete';

const options = [{ id: 'pm1', name: 'Visa - 1234' }, { id: 'pm2', name: 'Old Amex', archived: true }];

describe('pickerValue', () => {
  it('converts ids', () => {
    expect(pickerFromId('pm1')).toEqual({ id: 'pm1' });
    expect(pickerFromId(null)).toBeNull();
    expect(pickerId({ id: 'pm1' })).toBe('pm1');
    expect(pickerId({ name: 'New' })).toBeNull();
    expect(pickerId(null)).toBeNull();
  });

  it('builds request fields', () => {
    expect(paymentMethodPayload({ id: 'pm1' })).toEqual({ paymentMethodId: 'pm1' });
    expect(paymentMethodPayload({ name: 'Chase' })).toEqual({ paymentMethodName: 'Chase' });
    expect(paymentMethodPayload(null)).toEqual({ paymentMethodId: null });
    expect(loyaltyProgramPayload({ name: 'Hyatt' })).toEqual({ loyaltyProgramName: 'Hyatt' });
    expect(loyaltyProgramPayload(null)).toEqual({ loyaltyProgramId: null });
  });

  it('resolves typed text', () => {
    expect(resolvePickerText('  ', options)).toBeNull();
    expect(resolvePickerText('visa - 1234', options)).toEqual({ id: 'pm1' });
    expect(resolvePickerText(' Chase ', options)).toEqual({ name: 'Chase' });
    expect(resolvePickerText('Old Amex (archived)', options)).toEqual({ id: 'pm2' });
    expect(resolvePickerText('Old Amex', options)).toEqual({ name: 'Old Amex' });
  });
});
