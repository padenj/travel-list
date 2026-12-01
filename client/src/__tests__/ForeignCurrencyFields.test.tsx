/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, fireEvent } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ForeignCurrencyFields } from '../components/ForeignCurrencyFields';
import { MoneyDraft, emptyMoney, hasForeignData, moneyError } from '../utils/moneyDraft';
import { startTriad } from '../utils/transactionMath';

let latest: MoneyDraft;

function Harness({ initial, defaultCurrency }: { initial: MoneyDraft; defaultCurrency?: string }) {
  const [value, setValue] = useState(initial);
  latest = value;
  return <ForeignCurrencyFields value={value} onChange={setValue} defaultCurrency={defaultCurrency} />;
}

const renderFields = (initial: MoneyDraft = emptyMoney(), defaultCurrency?: string) =>
  renderWithMantine(<Harness initial={initial} defaultCurrency={defaultCurrency} />);

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('ForeignCurrencyFields', () => {
  afterEach(() => cleanup());

  it('starts collapsed and opens with the default currency', () => {
    renderFields(emptyMoney(), 'EUR');
    const toggle = screen.getByRole('button', { name: /Foreign currency & fees/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByLabelText('Foreign amount')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(latest.currency).toBe('EUR');
    expect(screen.getByLabelText('Rate (USD per EUR)')).toBeTruthy();
  });

  it('computes USD from the foreign amount and rate', () => {
    renderFields({ ...emptyMoney(), open: true, currency: 'EUR' });
    type('Foreign amount', '12.50');
    type('Rate (USD per EUR)', '1.0824');
    expect(latest.triad.usd).toBe('13.53');
    expect(screen.getByText('1 USD = 0.9239 EUR')).toBeTruthy();
  });

  it('computes the rate when USD was typed first, and marks it calculated', () => {
    renderFields({ ...emptyMoney(), open: true, currency: 'EUR', triad: startTriad('13.53') });
    type('Foreign amount', '12.50');
    const rate = screen.getByLabelText(/Rate \(USD per EUR\)/) as HTMLInputElement;
    expect(rate.value).toBe('1.0824');
    expect(rate.getAttribute('data-computed')).toBe('true');
    expect(screen.getByText('Calculated')).toBeTruthy();
    // Editing the calculated rate makes it a source; the oldest source (USD) is recomputed.
    type(/Rate \(USD per EUR\)/, '1.1');
    expect(latest.triad.usd).toBe('13.75');
  });

  it('picks a currency from the searchable list', async () => {
    renderFields({ ...emptyMoney(), open: true });
    fireEvent.click(screen.getByRole('textbox', { name: 'Currency' }));
    fireEvent.click(await screen.findByRole('option', { name: 'JPY — Japanese yen' }));
    expect(latest.currency).toBe('JPY');
  });

  it('keeps the data when collapsed and clears it on request', () => {
    const initial: MoneyDraft = {
      triad: startTriad('216.20', '200', '1.081'), currency: 'EUR', fxFee: '', otherFees: '5', otherFeesLabel: 'ATM fee', open: true,
    };
    renderFields(initial);
    expect((screen.getByLabelText('Other fees (USD)') as HTMLInputElement).value).toBe('5');
    fireEvent.click(screen.getByRole('button', { name: /Foreign currency & fees/ }));
    expect(screen.queryByLabelText('Other fees (USD)')).toBeNull();
    expect(screen.getByText('EUR')).toBeTruthy();
    expect(latest.otherFees).toBe('5');
    fireEvent.click(screen.getByRole('button', { name: /Foreign currency & fees/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear foreign details' }));
    expect(latest).toMatchObject({ currency: '', fxFee: '', otherFees: '', otherFeesLabel: '', open: true });
    expect(latest.triad).toMatchObject({ usd: '216.20', foreign: '', rate: '' });
    expect(screen.queryByRole('button', { name: 'Clear foreign details' })).toBeNull();
  });

  it('leaves no currency behind when an empty panel is collapsed', () => {
    renderFields(emptyMoney(), 'EUR');
    const toggle = screen.getByRole('button', { name: /Foreign currency & fees/ });
    fireEvent.click(toggle);
    expect(latest.currency).toBe('EUR');
    fireEvent.click(toggle);
    expect(latest.open).toBe(false);
    expect(latest.currency).toBe('');
    expect(hasForeignData(latest)).toBe(false);
    expect(moneyError(latest)).toBeNull();
  });

  it('keeps the entered data when a panel with a foreign amount is collapsed', () => {
    renderFields(emptyMoney(), 'EUR');
    const toggle = screen.getByRole('button', { name: /Foreign currency & fees/ });
    fireEvent.click(toggle);
    type('Foreign amount', '12.50');
    fireEvent.click(toggle);
    expect(latest.currency).toBe('EUR');
    expect(latest.triad.foreign).toBe('12.50');
    expect(hasForeignData(latest)).toBe(true);
  });

  it('keeps a fee but drops the currency when no foreign amount or rate was entered', () => {
    renderFields(emptyMoney(), 'EUR');
    const toggle = screen.getByRole('button', { name: /Foreign currency & fees/ });
    fireEvent.click(toggle);
    type('Other fees (USD)', '3');
    fireEvent.click(toggle);
    expect(latest.currency).toBe('');
    expect(latest.otherFees).toBe('3');
    expect(moneyError(latest)).toBeNull();
  });
});
