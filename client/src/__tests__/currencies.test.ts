import { describe, it, expect } from 'vitest';
import { COMMON_CURRENCIES, currencyOptions } from '../utils/currencies';

describe('currencyOptions', () => {
  it('lists the common currencies as "CODE — Name" with unique 3-letter codes', () => {
    const options = currencyOptions();
    expect(options[0]).toEqual({ value: 'EUR', label: 'EUR — Euro' });
    expect(new Set(options.map(o => o.value)).size).toBe(COMMON_CURRENCIES.length);
    expect(options.every(o => /^[A-Z]{3}$/.test(o.value))).toBe(true);
  });

  it('keeps a saved code that is not in the list', () => {
    expect(currencyOptions('XOF')[0]).toEqual({ value: 'XOF', label: 'XOF' });
    expect(currencyOptions('EUR')).toHaveLength(COMMON_CURRENCIES.length);
  });
});
