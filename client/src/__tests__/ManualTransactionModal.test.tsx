// client/src/__tests__/ManualTransactionModal.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { makeTransaction } from '../test-utils/transactions';

vi.mock('../api/tripApi', () => ({
  tripApi: { createTripTransaction: vi.fn(), updateTripTransaction: vi.fn(), deleteTripTransaction: vi.fn() },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: {
    list: vi.fn().mockResolvedValue([
      {
        id: 'pm1', nickname: 'Visa 2002', archived: false, isCash: false, transactionCount: 1, createdAt: '', updatedAt: '',
        refundsFxFees: true, refundsAtmFees: true, refundsBankFees: true,
      },
      { id: 'cash', nickname: 'Cash', archived: false, isCash: true, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/loyaltyProgramApi', () => ({ loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'food', name: 'Food', position: 2, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'cw', name: 'Cash withdrawal', position: 9, systemKey: 'cash_withdrawal', archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/expenseVendorApi', () => ({
  expenseVendorApi: {
    list: vi.fn().mockResolvedValue([
      { name: 'Grab', categoryId: 'food', paymentMethodId: 'pm1', count: 3, lastUsedAt: '2026-12-13 10:00:00' },
    ]),
  },
}));

import { tripApi } from '../api/tripApi';
import { ManualTransactionModal } from '../components/ManualTransactionModal';

const create = tripApi.createTripTransaction as ReturnType<typeof vi.fn>;
const update = tripApi.updateTripTransaction as ReturnType<typeof vi.fn>;

function renderManual(props: Partial<React.ComponentProps<typeof ManualTransactionModal>> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const element = (extra: Partial<React.ComponentProps<typeof ManualTransactionModal>> = {}) => (
    <MantineProvider env="test">
      <ManualTransactionModal opened tripId="trip-1" transaction={null} defaultCurrency="SGD" onClose={onClose} onSaved={onSaved} {...props} {...extra} />
    </MantineProvider>
  );
  const view = renderWithMantine(element().props.children);
  return { onClose, onSaved, rerenderWith: (extra: Partial<React.ComponentProps<typeof ManualTransactionModal>>) => view.rerender(element(extra)) };
}

async function pickOption(label: string, option: string) {
  fireEvent.click(await screen.findByRole('textbox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

async function fillReceipt(vendor: string, amount: string) {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Vendor' }), { target: { value: vendor } });
  await pickOption('Category', 'Food');
  fireEvent.change(screen.getByLabelText('Amount (SGD)'), { target: { value: amount } });
}

describe('ManualTransactionModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    create.mockResolvedValue({});
    update.mockResolvedValue({});
  });
  afterEach(() => cleanup());

  it('opens in the entry currency and saves without a USD amount', async () => {
    const { onSaved } = renderManual();
    expect(await screen.findByText('Add expense', { selector: 'h2' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /Needs attention/ })).toBeNull();
    await fillReceipt('Hawker stall', '18.40');
    expect(screen.getByText('⚠ USD amount not entered — will be marked Needs attention')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      kind: 'expense', item: 'Hawker stall', categoryId: 'food', amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null,
    })));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('only blocks what cannot be reconciled later', async () => {
    renderManual();
    fireEvent.click(await screen.findByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Enter the vendor')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it('fills an empty category and payment method from a picked vendor', async () => {
    renderManual();
    const vendor = await screen.findByRole('textbox', { name: 'Vendor' });
    fireEvent.change(vendor, { target: { value: 'Gr' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Grab' }));
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'Category' }) as HTMLInputElement).value).toBe('Food'));
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'Payment method' }) as HTMLInputElement).value).toBe('Visa 2002'));
    expect((vendor as HTMLInputElement).value).toBe('Grab');
  });

  it('sends a separate tip as a linked row', async () => {
    renderManual();
    await fillReceipt('Grab', '20');
    fireEvent.change(screen.getByLabelText('Tip (SGD)'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Separate charge' }));
    expect(screen.getByText('Charged on its own (e.g. a ride tip); saved as a linked tip.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      foreignAmount: 20, includedTip: null, tip: { amount: 3, paidWith: 'separate' },
    })));
  });

  it('defaults fee refunds from the payment method until a select is changed', async () => {
    renderManual();
    await pickOption('Payment method', 'Visa 2002');
    fireEvent.click(screen.getByRole('button', { name: 'Statement details' }));
    const fx = () => screen.getByLabelText('FX fee refund') as HTMLSelectElement;
    const bank = () => screen.getByLabelText('Bank fee refund') as HTMLSelectElement;
    await waitFor(() => expect(fx().value).toBe('expected'));
    expect(bank().value).toBe('expected');
    fireEvent.change(fx(), { target: { value: 'refunded' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Payment method' }), { target: { value: 'Cash' } });
    await waitFor(() => expect(bank().value).toBe('none'));
    expect(fx().value).toBe('refunded');
  });

  it.each([
    ['refunded', 'pm1', 'Cash'],
    ['none', 'cash', 'Visa 2002'],
  ] as const)('keeps a stored %s FX fee status when the method of an existing row changes', async (status, from, to) => {
    const row = makeTransaction({
      id: 'e1', item: 'Hawker', foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: 0.745652, amountCash: 13.72,
      rateSource: 'entered', paymentMethodId: from, fxFeeCash: 0.41, fxFeeRefund: status,
    });
    renderManual({ transaction: row });
    await screen.findByText('Edit expense', { selector: 'h2' });
    fireEvent.change(await screen.findByRole('textbox', { name: 'Payment method' }), { target: { value: to } });
    expect((screen.getByLabelText('FX fee refund') as HTMLSelectElement).value).toBe(status);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('trip-1', 'e1', expect.objectContaining({ fxFeeRefund: status })));
  });

  it('derives the rate from the charged USD', async () => {
    renderManual();
    await fillReceipt('Hawker stall', '18.40');
    expect(screen.getByRole('button', { name: 'Statement details' }).getAttribute('aria-expanded')).toBe('false');
    fireEvent.change(screen.getByLabelText('Charged (USD)'), { target: { value: '13.72' } });
    fireEvent.click(screen.getByRole('button', { name: 'Statement details' }));
    const rate = screen.getByLabelText('Rate (USD per SGD)') as HTMLInputElement;
    expect(rate.value).toBe('0.745652');
    expect(rate.getAttribute('data-computed')).toBe('true');
    expect(screen.queryByText(/USD amount not entered/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      amountCash: 13.72, exchangeRate: 0.745652, foreignAmount: 18.4,
    })));
  });

  it('shows the cash rate instead of the warning when paying cash', async () => {
    const withdrawal = makeTransaction({
      id: 'w1', kind: 'withdrawal', withdrawalMode: 'track', foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.7457,
      rateSource: 'entered', amountCash: 149.14, transactionDate: '2026-12-14',
    });
    renderManual({ tripTransactions: [withdrawal] });
    fireEvent.change(await screen.findByLabelText('Amount (SGD)'), { target: { value: '30' } });
    await pickOption('Payment method', 'Cash');
    expect(await screen.findByText('Rate 0.7457 from your cash withdrawal (Dec 14)')).toBeTruthy();
    expect(screen.queryByText(/USD amount not entered/)).toBeNull();
  });

  it('adds a withdrawal with its ATM fee and previews cash on hand', async () => {
    renderManual({
      cashBalances: [
        { currency: 'SGD', balance: 42.5, start: null, history: [] },
        { currency: 'USD', balance: 0, start: null, history: [] },
      ],
    });
    fireEvent.click(await screen.findByRole('radio', { name: 'Cash withdrawal' }));
    expect(await screen.findByText('Add cash withdrawal', { selector: 'h2' })).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Description' }) as HTMLInputElement).value).toBe('ATM withdrawal');
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Withdrawn from' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Withdrawn (SGD)'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('ATM fee (SGD)'), { target: { value: '5' } });
    expect(screen.getByText('Cash on hand: SGD 42.50 → SGD 242.50')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add cash withdrawal' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      kind: 'withdrawal', item: 'ATM withdrawal', foreignAmount: 200, atmFeeForeign: 5, amountCash: 0, exchangeRate: null,
    })));
    expect(create.mock.calls[0][1]).not.toHaveProperty('withdrawalMode');
  });

  it('adds a tip to an expense', async () => {
    const parent = makeTransaction({ id: 'p1', item: 'Grab', foreignCurrency: 'SGD', foreignAmount: 20, paymentMethodId: 'pm1' });
    renderManual({ parentTransaction: parent });
    expect(await screen.findByText('Add tip', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Tip for Grab · Food')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Vendor' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (SGD)'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tip' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      kind: 'expense', parentTransactionId: 'p1', foreignAmount: 3, paymentMethodId: 'pm1',
    })));
  });

  it('edits a tip without vendor, category or tip fields', async () => {
    const tip = makeTransaction({
      id: 'tip1', item: 'Grab', parentTransactionId: 'p1', foreignCurrency: 'SGD', foreignAmount: 3, amountCash: 0, usdPending: true,
    });
    renderManual({ transaction: tip });
    expect(await screen.findByText('Edit tip', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Tip for Grab · Food')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
    expect(screen.queryByLabelText(/tip \(/i)).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (SGD)'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('trip-1', 'tip1', expect.objectContaining({ foreignAmount: 4 })));
    expect(update.mock.calls[0][2]).not.toHaveProperty('item');
    expect(update.mock.calls[0][2]).not.toHaveProperty('categoryId');
  });

  it("opens an expense's linked tip, or adds one", async () => {
    const parent = makeTransaction({ id: 'p1', item: 'Grab', foreignCurrency: 'SGD', foreignAmount: 20, tipTransactionId: 'tip1' });
    const tip = makeTransaction({ id: 'tip1', parentTransactionId: 'p1', foreignCurrency: 'SGD', foreignAmount: 3, transactionDate: '2026-12-14' });
    const onOpenTip = vi.fn();
    renderManual({ transaction: parent, tripTransactions: [parent, tip], onOpenTip });
    fireEvent.click(await screen.findByText('↳ Tip SGD 3.00 · Dec 14'));
    expect(onOpenTip).toHaveBeenCalledWith(parent, tip);
    cleanup();
    renderManual({ transaction: { ...parent, tipTransactionId: null }, onOpenTip });
    fireEvent.click(await screen.findByRole('button', { name: 'Add tip' }));
    expect(onOpenTip).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'p1' }), null);
  });

  it('flags a row for attention when editing', async () => {
    renderManual({ transaction: makeTransaction() });
    fireEvent.click(await screen.findByRole('checkbox', { name: /Needs attention/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('trip-1', 't1', expect.objectContaining({ needsAttention: true, amountCash: 10 })));
  });

  it('deletes an expense together with its tip after confirming', async () => {
    (tripApi.deleteTripTransaction as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    const { onSaved } = renderManual({ transaction: makeTransaction({ id: 'p1', tipTransactionId: 'tip1' }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Delete this expense and its tip?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(tripApi.deleteTripTransaction).toHaveBeenCalledWith('trip-1', 'p1'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('keeps the typed draft when the default currency changes while open', async () => {
    const { rerenderWith } = renderManual();
    await fillReceipt('Hawker stall', '18.40');
    rerenderWith({ defaultCurrency: 'THB' });
    expect((screen.getByRole('textbox', { name: 'Vendor' }) as HTMLInputElement).value).toBe('Hawker stall');
    expect((screen.getByLabelText('Amount (SGD)') as HTMLInputElement).value).toBe('18.40');
  });

  it('shows a save error next to the buttons and does not report success', async () => {
    create.mockRejectedValue(new Error('Server says no'));
    const { onSaved } = renderManual();
    await fillReceipt('Hawker stall', '18.40');
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Server says no')).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('cannot be cancelled while a save is in flight', async () => {
    let finish: (v: unknown) => void = () => {};
    create.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const { onSaved } = renderManual();
    await fillReceipt('Hawker stall', '18.40');
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true));
    finish({});
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('creates a new payment method typed into the select', async () => {
    const { onSaved } = renderManual();
    await fillReceipt('Café de Flore', '12.50');
    fireEvent.change(screen.getByRole('textbox', { name: 'Payment method' }), { target: { value: 'Amex 7777' } });
    expect(await screen.findByText(/New payment method "Amex 7777" will be created on save/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('trip-1', expect.objectContaining({ item: 'Café de Flore', paymentMethodName: 'Amex 7777' })));
    expect(create.mock.calls[0][1]).not.toHaveProperty('paymentMethodId');
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('blocks points without a loyalty program', async () => {
    renderManual();
    await fillReceipt('Museum', '20');
    expect(screen.queryByLabelText('Points')).toBeNull();
    fireEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(screen.getByLabelText('Points'), { target: { value: '500' } });
    expect(await screen.findByRole('textbox', { name: 'Loyalty program' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Choose the loyalty program for these points')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });
});
