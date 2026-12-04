// client/src/__tests__/CreatableAutocomplete.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { CreatableAutocomplete } from '../components/CreatableAutocomplete';
import { PickerValue } from '../utils/pickerValue';

const OPTIONS = [
  { id: 'pm1', name: 'Visa - 1234' },
  { id: 'pm2', name: 'Old Amex', archived: true },
  { id: 'pm3', name: 'Gone', archived: true },
];

function Harness({ initial = null, onChange }: { initial?: PickerValue; onChange: (v: PickerValue) => void }) {
  const [value, setValue] = useState<PickerValue>(initial);
  return (
    <CreatableAutocomplete
      label="Payment method" options={OPTIONS} value={value}
      onChange={v => { setValue(v); onChange(v); }}
      newLabel={n => `New payment method "${n}" will be created on save`}
    />
  );
}

const input = () => screen.getByLabelText('Payment method') as HTMLInputElement;

describe('CreatableAutocomplete', () => {
  afterEach(() => cleanup());

  it('selects an option as {id}', async () => {
    const onChange = vi.fn();
    renderWithMantine(<Harness onChange={onChange} />);
    await userEvent.click(input());
    expect(screen.queryByRole('option', { name: 'Gone' })).toBeNull();
    await userEvent.click(await screen.findByRole('option', { name: 'Visa - 1234' }));
    expect(onChange).toHaveBeenLastCalledWith({ id: 'pm1' });
    expect(screen.queryByText(/will be created on save/)).toBeNull();
  });

  it('turns unknown text into a new name with a hint', async () => {
    const onChange = vi.fn();
    renderWithMantine(<Harness onChange={onChange} />);
    await userEvent.type(input(), 'Chase ');
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Chase' });
    expect(screen.getByText('✚ New payment method "Chase" will be created on save')).toBeTruthy();
  });

  it('resolves text that matches an option, ignoring case', async () => {
    const onChange = vi.fn();
    renderWithMantine(<Harness onChange={onChange} />);
    await userEvent.type(input(), 'visa - 1234');
    expect(onChange).toHaveBeenLastCalledWith({ id: 'pm1' });
    expect(screen.queryByText(/will be created on save/)).toBeNull();
  });

  it('shows the current value and clears to null', async () => {
    const onChange = vi.fn();
    renderWithMantine(<Harness initial={{ id: 'pm1' }} onChange={onChange} />);
    expect(input().value).toBe('Visa - 1234');
    await userEvent.clear(input());
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('shows a current archived option as (archived)', () => {
    renderWithMantine(<Harness initial={{ id: 'pm2' }} onChange={() => {}} />);
    expect(input().value).toBe('Old Amex (archived)');
  });
});
