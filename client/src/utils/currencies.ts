// Common travel currencies for the picker; any other valid ISO code still displays and saves.
export const COMMON_CURRENCIES: { code: string; name: string }[] = [
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'British pound' },
  { code: 'CAD', name: 'Canadian dollar' },
  { code: 'MXN', name: 'Mexican peso' },
  { code: 'JPY', name: 'Japanese yen' },
  { code: 'AUD', name: 'Australian dollar' },
  { code: 'NZD', name: 'New Zealand dollar' },
  { code: 'CHF', name: 'Swiss franc' },
  { code: 'CNY', name: 'Chinese yuan' },
  { code: 'HKD', name: 'Hong Kong dollar' },
  { code: 'SGD', name: 'Singapore dollar' },
  { code: 'KRW', name: 'South Korean won' },
  { code: 'TWD', name: 'New Taiwan dollar' },
  { code: 'THB', name: 'Thai baht' },
  { code: 'VND', name: 'Vietnamese dong' },
  { code: 'PHP', name: 'Philippine peso' },
  { code: 'IDR', name: 'Indonesian rupiah' },
  { code: 'MYR', name: 'Malaysian ringgit' },
  { code: 'INR', name: 'Indian rupee' },
  { code: 'AED', name: 'UAE dirham' },
  { code: 'ILS', name: 'Israeli new shekel' },
  { code: 'TRY', name: 'Turkish lira' },
  { code: 'EGP', name: 'Egyptian pound' },
  { code: 'MAD', name: 'Moroccan dirham' },
  { code: 'ZAR', name: 'South African rand' },
  { code: 'SEK', name: 'Swedish krona' },
  { code: 'NOK', name: 'Norwegian krone' },
  { code: 'DKK', name: 'Danish krone' },
  { code: 'ISK', name: 'Icelandic króna' },
  { code: 'CZK', name: 'Czech koruna' },
  { code: 'PLN', name: 'Polish złoty' },
  { code: 'HUF', name: 'Hungarian forint' },
  { code: 'BRL', name: 'Brazilian real' },
  { code: 'ARS', name: 'Argentine peso' },
  { code: 'CLP', name: 'Chilean peso' },
  { code: 'COP', name: 'Colombian peso' },
  { code: 'PEN', name: 'Peruvian sol' },
  { code: 'CRC', name: 'Costa Rican colón' },
  { code: 'DOP', name: 'Dominican peso' },
];

// Select options; a saved code outside the list is kept so it still shows.
export function currencyOptions(current?: string | null): { value: string; label: string }[] {
  const options = COMMON_CURRENCIES.map(c => ({ value: c.code, label: `${c.code} — ${c.name}` }));
  if (current && !COMMON_CURRENCIES.some(c => c.code === current)) options.unshift({ value: current, label: current });
  return options;
}

// Manual expense currency select: USD first, then the common currencies (and a saved code outside the list).
export function currencyOptionsWithUsd(current?: string | null): { value: string; label: string }[] {
  return [{ value: 'USD', label: 'USD — US dollar' }, ...currencyOptions(current === 'USD' ? null : current)];
}
