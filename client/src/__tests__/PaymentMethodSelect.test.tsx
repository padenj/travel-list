/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';

vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { paymentMethodApi } from '../api/paymentMethodApi';
import { PaymentMethodSelect } from '../components/PaymentMethodSelect';

const method = (id: string, nickname: string, archived = false) =>
  ({ id, nickname, archived, isCash: false, transactionCount: 0, createdAt: '', updatedAt: '' });

describe('PaymentMethodSelect', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(paymentMethodApi.list).mockResolvedValue([method('pm1', 'Visa - 1234'), method('pm2', 'Old Amex', true)]);
  });

  it('lists active methods and picks one', async () => {
    const onChange = vi.fn();
    renderWithMantine(<PaymentMethodSelect value={null} onChange={onChange} />);
    await waitFor(() => expect(paymentMethodApi.list).toHaveBeenCalledWith(true));
    await userEvent.click(screen.getByLabelText('Payment method'));
    expect(await screen.findByRole('option', { name: 'Visa - 1234' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Old Amex/ })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Visa - 1234' }));
    expect(onChange).toHaveBeenCalledWith({ id: 'pm1' });
  });

  it('shows the current archived method as (archived)', async () => {
    renderWithMantine(<PaymentMethodSelect value={{ id: 'pm2' }} onChange={() => {}} />);
    await waitFor(() => expect((screen.getByLabelText('Payment method') as HTMLInputElement).value).toBe('Old Amex (archived)'));
  });

  it('turns a typed nickname into a new method without calling the API', async () => {
    const onChange = vi.fn();
    renderWithMantine(<PaymentMethodSelect value={null} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText('Payment method'), 'Southwest CC - 9876');
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Southwest CC - 9876' });
    expect(paymentMethodApi.create).not.toHaveBeenCalled();
  });

  it('reminds users a new method is a nickname only', () => {
    renderWithMantine(<PaymentMethodSelect value={{ name: 'Southwest CC - 9876' }} onChange={() => {}} />);
    const hint = screen.getByText(/will be created on save/);
    expect(hint.textContent).toContain('"Southwest CC - 9876"');
    expect(hint.textContent).toContain('never a full card number');
  });

  it('reports the loaded list', async () => {
    const onLoaded = vi.fn();
    renderWithMantine(<PaymentMethodSelect value={null} onChange={() => {}} onLoaded={onLoaded} />);
    await waitFor(() => expect(onLoaded).toHaveBeenCalledWith([expect.objectContaining({ id: 'pm1' }), expect.objectContaining({ id: 'pm2' })]));
  });

  it('labels the field', () => {
    renderWithMantine(<PaymentMethodSelect value={null} onChange={() => {}} label="Refund to" />);
    expect(screen.getByLabelText('Refund to')).toBeTruthy();
  });
});
