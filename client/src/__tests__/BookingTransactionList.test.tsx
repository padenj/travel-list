// client/src/__tests__/BookingTransactionList.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { makeBookingTransaction } from '../test-utils/transactions';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    listBookingTransactions: vi.fn(),
    addBookingTransaction: vi.fn(),
    deleteBookingTransaction: vi.fn(),
    updateBookingTransaction: vi.fn(),
  },
}));

vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: {
    list: vi.fn().mockResolvedValue([{ id: 'pm1', nickname: 'Visa - 1234', archived: false, isCash: false, transactionCount: 1, createdAt: '', updatedAt: '' }]),
  },
}));
vi.mock('../api/loyaltyProgramApi', () => ({ loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]) } }));

import { tripApi } from '../api/tripApi';
import { BookingTransactionList } from '../components/BookingTransactionList';

function renderList(props: Partial<React.ComponentProps<typeof BookingTransactionList>> = {}) {
  return renderWithMantine(<BookingTransactionList tripId="trip-1" bookingId="b1" onChanged={() => {}} {...props} />);
}

describe('BookingTransactionList', () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.clearAllMocks();
    (tripApi.listBookingTransactions as any).mockResolvedValue([
      makeBookingTransaction({ id: 't1', amountCash: 78.98, cost: 78.98, transactionDate: '2026-01-15', notes: 'Fee breakdown', paymentMethodId: 'pm1', paymentMethodNickname: 'Visa - 1234' }),
    ]);
  });

  it('lists transactions in a table with the note on a second line', async () => {
    renderList();
    expect(await screen.findByText('$78.98')).toBeTruthy();
    expect(screen.getByText('2026-01-15')).toBeTruthy();
    expect(screen.getByText(/Fee breakdown/)).toBeTruthy();
    expect(screen.queryByText(/total paid/i)).toBeNull();
  });

  it('shows points, negative amounts and refunds with a badge', async () => {
    (tripApi.listBookingTransactions as any).mockResolvedValue([
      makeBookingTransaction({ id: 't1', amountCash: -20, amountPoints: 5000, transactionDate: '2026-10-24' }),
      makeBookingTransaction({ id: 't2', kind: 'refund', amountCash: 460, amountPoints: 1000, transactionDate: '2026-10-26' }),
    ]);
    renderList();
    expect(await screen.findByText('-$20.00')).toBeTruthy();
    expect(screen.getByText('5,000 pts')).toBeTruthy();
    expect(screen.getByText('-$460.00')).toBeTruthy();
    expect(screen.getByText('-1,000 pts')).toBeTruthy();
    expect(screen.getAllByText('Refund')).toHaveLength(1);
    expect(screen.queryByText(/New conf #/)).toBeNull();
  });

  it('offers "+ Refund" when addKind is refund', async () => {
    renderList({ addKind: 'refund' });
    await screen.findByText('$78.98');
    expect(screen.queryByRole('button', { name: /\+ transaction/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ Refund' }));
    expect(await screen.findByRole('dialog', { name: 'Add refund' })).toBeTruthy();
  });

  it('names the loyalty program and shows foreign details and fees', async () => {
    (tripApi.listBookingTransactions as any).mockResolvedValue([
      makeBookingTransaction({ id: 't1', amountCash: 0, amountPoints: 12000, loyaltyProgramId: 'lp1', loyaltyProgramName: 'Marriott Bonvoy' }),
      makeBookingTransaction({
        id: 't2', amountCash: 108.24, foreignCurrency: 'EUR', foreignAmount: 100, exchangeRate: 1.0824, fxFeeCash: 3.25, cost: 111.49,
      }),
    ]);
    renderList();
    expect(await screen.findByText('12,000 Marriott Bonvoy')).toBeTruthy();
    expect(screen.getByText('€100.00 @ 1.0824 = $108.24 + $3.25 FX fee')).toBeTruthy();
  });

  it('shows an empty message when there are no transactions', async () => {
    (tripApi.listBookingTransactions as any).mockResolvedValue([]);
    renderList();
    expect(await screen.findByText(/no transactions yet/i)).toBeTruthy();
  });

  it('opens an "Add transaction" dialog from "+ Transaction"', async () => {
    renderList();
    await screen.findByText('$78.98');
    expect(screen.queryByLabelText(/amount \(cash\)/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    expect(await screen.findByRole('dialog', { name: 'Add transaction' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    await waitFor(() => expect(screen.queryByLabelText(/amount \(cash\)/i)).toBeNull());
  });

  it('uses a multi-line textarea for notes', async () => {
    renderList();
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    const notes = screen.getByLabelText(/^notes$/i) as HTMLTextAreaElement;
    expect(notes.tagName).toBe('TEXTAREA');
  });

  it('adds a transaction through the dialog, then closes it and reloads', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue(makeBookingTransaction({ id: 't2', amountCash: -10, cost: -10 }));
    const onChanged = vi.fn();
    renderList({ onChanged });
    await screen.findByText('$78.98');

    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    fireEvent.change(screen.getByLabelText(/amount \(cash\)/i), { target: { value: '-10' } });
    fireEvent.click(screen.getByRole('button', { name: /add transaction/i }));

    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      amountCash: -10,
    })));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    await waitFor(() => expect(tripApi.listBookingTransactions).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByLabelText(/amount \(cash\)/i)).toBeNull());
  });

  it('shows a validation error when both amounts are left blank', async () => {
    renderList();
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    fireEvent.click(screen.getByRole('button', { name: /add transaction/i }));
    expect(await screen.findByText(/enter a cash or points amount/i)).toBeTruthy();
    expect(tripApi.addBookingTransaction).not.toHaveBeenCalled();
  });

  it('asks for confirmation before removing, and cancel keeps the transaction', async () => {
    (tripApi.deleteBookingTransaction as any).mockResolvedValue(undefined);
    const onChanged = vi.fn();
    renderList({ onChanged });
    await screen.findByText('$78.98');

    fireEvent.click(screen.getByRole('button', { name: /remove transaction/i }));
    expect(screen.getByText(/remove\?/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(tripApi.deleteBookingTransaction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /remove transaction/i }));
    fireEvent.click(screen.getByRole('button', { name: /^confirm$/i }));
    await waitFor(() => expect(tripApi.deleteBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', 't1'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('reports the number of transactions after loading', async () => {
    const onCountChange = vi.fn();
    renderList({ onCountChange });
    await screen.findByText('$78.98');
    expect(onCountChange).toHaveBeenLastCalledWith(1);
  });

  it('reports editing state while the add-transaction form is open', async () => {
    const onEditingChange = vi.fn();
    renderList({ onEditingChange });
    await screen.findByText('$78.98');
    expect(onEditingChange).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    expect(onEditingChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(onEditingChange).toHaveBeenLastCalledWith(false);
  });

  it('shows the payment method on each row', async () => {
    renderList();
    expect(await screen.findByText('Visa - 1234')).toBeTruthy();
  });

  it('edits a transaction in an "Edit transaction" dialog', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    const onChanged = vi.fn();
    renderList({ onChanged });
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: 'Edit transaction' }));
    expect(await screen.findByRole('dialog', { name: 'Edit transaction' })).toBeTruthy();
    expect(screen.getByText('Jan 15, 2026 · $78.98 · Visa - 1234')).toBeTruthy();
    const cash = screen.getByLabelText('Amount (cash)') as HTMLInputElement;
    expect(cash.value).toBe('78.98');
    fireEvent.change(cash, { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', 't1', {
      transactionDate: '2026-01-15', amountCash: 80, amountPoints: 0, loyaltyProgramId: null, paymentMethodId: 'pm1', notes: null,
      foreignCurrency: null, foreignAmount: null, exchangeRate: null, fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null,
    }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByLabelText('Amount (cash)')).toBeNull());
  });

  it('reports editing while the edit dialog is open', async () => {
    const onEditingChange = vi.fn();
    renderList({ onEditingChange });
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: 'Edit transaction' }));
    expect(onEditingChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(await screen.findByRole('button', { name: /^cancel$/i }));
    expect(onEditingChange).toHaveBeenLastCalledWith(false);
  });

  it('sends the chosen payment method when adding', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    renderList();
    await screen.findByText('$78.98');
    fireEvent.click(screen.getByRole('button', { name: /\+ transaction/i }));
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '25' } });
    const select = screen.getByRole('textbox', { name: 'Payment method' });
    fireEvent.click(select);
    fireEvent.click(await screen.findByRole('option', { name: 'Visa - 1234' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      amountCash: 25, paymentMethodId: 'pm1',
    })));
  });
});
