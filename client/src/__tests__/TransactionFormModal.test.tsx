// client/src/__tests__/TransactionFormModal.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MantineProvider } from '@mantine/core';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    addBookingTransaction: vi.fn(), updateBookingTransaction: vi.fn(),
    createTripTransaction: vi.fn(), updateTripTransaction: vi.fn(), deleteTripTransaction: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'pm1', nickname: 'Southwest CC 1234', archived: false, isCash: false, transactionCount: 1, createdAt: '', updatedAt: '' },
      { id: 'cash', nickname: 'Cash', archived: false, isCash: true, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'lp1', name: 'Rapid Rewards', archived: false, usageCount: 1, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'lodging', name: 'Lodging', position: 1, systemKey: 'lodging', archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'food', name: 'Food', position: 2, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'cw', name: 'Cash withdrawal', position: 9, systemKey: 'cash_withdrawal', archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));

import { tripApi } from '../api/tripApi';
import { TransactionFormModal, transactionSummary } from '../components/TransactionFormModal';
import { ElementDialog } from '../components/ElementDialog';
import { todayLocal } from '../utils/priceEntry';

const txn = makeBookingTransaction({
  amountCash: 5, amountPoints: 2000, transactionDate: '2026-11-27', notes: 'Fee breakdown',
  paymentMethodId: 'pm1', paymentMethodNickname: 'Southwest CC 1234', cost: 5,
});

const EMPTY_FOREIGN = {
  foreignCurrency: null, foreignAmount: null, exchangeRate: null, fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null,
};

function renderModal(props: Partial<React.ComponentProps<typeof TransactionFormModal>> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  renderWithMantine(
    <TransactionFormModal opened tripId="trip-1" mode="booking" bookingId="b1" transaction={null} onClose={onClose} onSaved={onSaved} {...props} />,
  );
  return { onClose, onSaved };
}

async function pickOption(label: string, option: string) {
  fireEvent.click(await screen.findByRole('textbox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

describe('transactionSummary', () => {
  it('formats date, amounts and payment method', () => {
    expect(transactionSummary(txn)).toBe('Nov 27, 2026 · $5.00 + 2,000 pts · Southwest CC 1234');
  });

  it('shows refunds as negative', () => {
    expect(transactionSummary({ ...txn, kind: 'refund', amountPoints: 0 })).toBe('Refund · Nov 27, 2026 · -$5.00 · Southwest CC 1234');
  });
});

describe('TransactionFormModal — booking mode', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it('adds a payment (negative cash allowed)', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    const { onSaved } = renderModal();
    expect(await screen.findByText('Add transaction', { selector: 'h2' })).toBeTruthy();
    expect(screen.queryByRole('radiogroup', { name: 'Type' })).toBeNull();
    expect(screen.queryByLabelText('Item / merchant')).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', {
      kind: 'payment', transactionDate: todayLocal(), amountCash: -10, amountPoints: 0, loyaltyProgramId: null,
      paymentMethodId: null, notes: null, ...EMPTY_FOREIGN,
    }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('adds a refund with positive amounts', async () => {
    (tripApi.addBookingTransaction as any).mockResolvedValue({});
    renderModal({ kind: 'refund' });
    expect(await screen.findByText('Add refund', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Refund to' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Refund (cash)'), { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add refund' }));
    expect(await screen.findByText('Refund amounts must be 0 or more')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Refund (cash)'), { target: { value: '460' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add refund' }));
    await waitFor(() => expect(tripApi.addBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      kind: 'refund', amountCash: 460,
    })));
  });

  it('edits a refund in refund mode', async () => {
    renderModal({ transaction: { ...txn, kind: 'refund', amountPoints: 0 } });
    expect(await screen.findByText('Edit refund', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Refund · Nov 27, 2026 · -$5.00 · Southwest CC 1234')).toBeTruthy();
    expect((screen.getByLabelText('Refund (cash)') as HTMLInputElement).value).toBe('5');
  });

  it("edits a payment prefilled, shows the booking and keeps the booking's points program", async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    const { onSaved } = renderModal({ transaction: txn });
    expect(await screen.findByText('Edit transaction', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Coast Hotel · Lodging')).toBeTruthy();
    expect(screen.getByText('Nov 27, 2026 · $5.00 + 2,000 pts · Southwest CC 1234')).toBeTruthy();
    expect(screen.getByText("Leave empty to use the booking's program.")).toBeTruthy();
    const cash = screen.getByLabelText('Amount (cash)') as HTMLInputElement;
    expect(cash.value).toBe('5');
    expect((screen.getByLabelText('Amount (points)') as HTMLInputElement).value).toBe('2000');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-11-27');
    fireEvent.change(cash, { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', 't1', {
      transactionDate: '2026-11-27', amountCash: 8, amountPoints: 2000, paymentMethodId: 'pm1', notes: null, ...EMPTY_FOREIGN,
    }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('hides points until "Use points" is ticked', async () => {
    renderModal();
    await screen.findByText('Add transaction', { selector: 'h2' });
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    fireEvent.click(screen.getByLabelText('Use points'));
    expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
  });

  it('starts ticked for a transaction with points, and unticking saves it cash only', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    renderModal({ transaction: txn });
    const box = (await screen.findByLabelText('Use points')) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith(
      'trip-1', 'b1', 't1', expect.objectContaining({ amountCash: 5, amountPoints: 0 }),
    ));
  });

  it('re-derives the tick when reopened for a different transaction', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const cashOnly = { ...txn, id: 't2', amountPoints: 0 };
    const modal = (opened: boolean, transaction: typeof txn | null) => (
      <MantineProvider env="test">
        <TransactionFormModal opened={opened} tripId="trip-1" mode="booking" bookingId="b1" transaction={transaction} onClose={onClose} onSaved={onSaved} />
      </MantineProvider>
    );
    const { rerender } = renderWithMantine(modal(true, txn));
    expect(((await screen.findByLabelText('Use points')) as HTMLInputElement).checked).toBe(true);
    rerender(modal(false, txn));
    rerender(modal(true, cashOnly));
    await waitFor(() => expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(false));
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    fireEvent.click(screen.getByLabelText('Use points'));
    rerender(modal(false, cashOnly));
    rerender(modal(true, null));
    await waitFor(() => expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(false));
  });

  it('uses the transaction booking when no bookingId is passed (opened from the ledger)', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    renderModal({ bookingId: undefined, transaction: makeBookingTransaction({ bookingId: 'b9' }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith('trip-1', 'b9', 't1', expect.any(Object)));
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('requires an amount', async () => {
    const { onSaved } = renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Add transaction' }));
    expect(await screen.findByText(/enter a cash or points amount/i)).toBeTruthy();
    expect(tripApi.addBookingTransaction).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows API errors and stays open', async () => {
    (tripApi.addBookingTransaction as any).mockRejectedValue(new Error('Payment method is archived'));
    const { onSaved, onClose } = renderModal();
    fireEvent.change(await screen.findByLabelText('Amount (cash)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    expect(await screen.findByText('Payment method is archived')).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('cancel closes', async () => {
    const { onClose } = renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('Escape closes only this modal, not the dialog underneath', async () => {
    const parentClose = vi.fn();
    const onClose = vi.fn();
    renderWithMantine(
      <ElementDialog opened onClose={parentClose} title="Stay" tabs={[{
        value: 'payments', label: 'Payments',
        content: <TransactionFormModal opened tripId="trip-1" mode="booking" bookingId="b1" transaction={null} onClose={onClose} onSaved={() => {}} />,
      }]} />,
    );
    const cash = await screen.findByLabelText('Amount (cash)');
    fireEvent.keyDown(cash, { key: 'Escape' });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(parentClose).not.toHaveBeenCalled();
  });
});

describe('TransactionFormModal — activity booking category', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  const activity = makeBookingTransaction({
    bookingId: 'b2', label: 'Snorkel', categoryId: 'food', categoryName: 'Food', categoryEditable: true,
  });
  const renderLedger = (transaction: typeof activity, props: Partial<React.ComponentProps<typeof TransactionFormModal>> = {}) =>
    renderModal({ bookingId: undefined, transaction, editBookingCategory: true, ...props });

  it("changes the booking's category from the expense dialog", async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    renderLedger(activity);
    expect(await screen.findByText('Applies to every payment on this booking.')).toBeTruthy();
    expect(screen.getByText('Snorkel')).toBeTruthy();
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'Category' }) as HTMLInputElement).value).toBe('Food'));
    await pickOption('Category', 'Lodging');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith(
      'trip-1', 'b2', 't1', expect.objectContaining({ categoryId: 'lodging', amountCash: 10 }),
    ));
  });

  it('can clear the category to Uncategorized', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    renderLedger(activity);
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'Category' }) as HTMLInputElement).value).toBe('Food'));
    const input = screen.getByRole('textbox', { name: 'Category' });
    const clear = input.closest('.mantine-Input-wrapper')?.querySelector('button');
    fireEvent.click(clear!);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith(
      'trip-1', 'b2', 't1', expect.objectContaining({ categoryId: null }),
    ));
  });

  it('sends no category when it is unchanged', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    renderLedger(activity);
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalled());
    expect((tripApi.updateBookingTransaction as any).mock.calls[0][3]).not.toHaveProperty('categoryId');
  });

  it('shows no picker for bookings categorised by kind', async () => {
    renderLedger(makeBookingTransaction());
    expect(await screen.findByText('Coast Hotel · Lodging')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
  });

  it('shows no picker unless the caller allows it', async () => {
    renderLedger(activity, { editBookingCategory: false });
    expect(await screen.findByText('Snorkel · Food')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
  });
});

describe('TransactionFormModal — trip mode', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  const renderTrip = (props: Partial<React.ComponentProps<typeof TransactionFormModal>> = {}) =>
    renderModal({ mode: 'trip', bookingId: undefined, ...props });

  it('adds an expense with a category and a new payment method', async () => {
    (tripApi.createTripTransaction as any).mockResolvedValue({});
    const { onSaved } = renderTrip();
    expect(await screen.findByText('Add expense', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Expense' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Item \/ merchant/), { target: { value: 'Café de Flore' } });
    await pickOption('Category', 'Food');
    fireEvent.change(screen.getByLabelText('Amount (USD)'), { target: { value: '12.5' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Payment method' }), { target: { value: 'Visa 2002' } });
    expect(await screen.findByText(/New payment method "Visa 2002" will be created on save/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(tripApi.createTripTransaction).toHaveBeenCalledWith('trip-1', {
      kind: 'expense', transactionDate: todayLocal(), amountCash: 12.5, amountPoints: 0, loyaltyProgramId: null,
      paymentMethodName: 'Visa 2002', notes: null, item: 'Café de Flore', categoryId: 'food', ...EMPTY_FOREIGN,
    }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('never offers the Cash withdrawal category', async () => {
    renderTrip();
    fireEvent.click(await screen.findByRole('textbox', { name: 'Category' }));
    expect(await screen.findByRole('option', { name: 'Food' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Cash withdrawal' })).toBeNull();
  });

  it('validates item, category and points program', async () => {
    renderTrip();
    fireEvent.click(await screen.findByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Enter an item or merchant')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Item \/ merchant/), { target: { value: 'Museum' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Choose a category')).toBeTruthy();
    await pickOption('Category', 'Food');
    expect(screen.queryByLabelText('Points')).toBeNull();
    fireEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(screen.getByLabelText('Points'), { target: { value: '500' } });
    expect(await screen.findByRole('textbox', { name: 'Loyalty program' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Choose the loyalty program for these points')).toBeTruthy();
    expect(tripApi.createTripTransaction).not.toHaveBeenCalled();
  });

  it('adds a cash withdrawal', async () => {
    (tripApi.createTripTransaction as any).mockResolvedValue({});
    renderTrip();
    fireEvent.click(await screen.findByRole('radio', { name: 'Cash withdrawal' }));
    expect(await screen.findByText('Add cash withdrawal', { selector: 'h2' })).toBeTruthy();
    expect((screen.getByLabelText(/Item \/ merchant/) as HTMLInputElement).value).toBe('ATM withdrawal');
    expect(screen.queryByLabelText('Points')).toBeNull();
    expect(screen.queryByLabelText('Use points')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Withdrawn from' })).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'Track cash purchases' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Count as spending' }));
    expect(await screen.findByText("Don't also record purchases made with this cash.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount (USD)'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add cash withdrawal' }));
    await waitFor(() => expect(tripApi.createTripTransaction).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      kind: 'withdrawal', item: 'ATM withdrawal', amountCash: 200, amountPoints: 0, withdrawalMode: 'spend',
    })));
  });

  it('edits an expense without changing its kind', async () => {
    (tripApi.updateTripTransaction as any).mockResolvedValue({});
    renderTrip({ transaction: makeTransaction() });
    expect(await screen.findByText('Edit expense', { selector: 'h2' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Cash withdrawal' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (USD)'), { target: { value: '11' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateTripTransaction).toHaveBeenCalledWith('trip-1', 't1', expect.objectContaining({
      item: 'Lunch', categoryId: 'food', amountCash: 11,
    })));
    expect((tripApi.updateTripTransaction as any).mock.calls[0][2]).not.toHaveProperty('kind');
  });

  it('deletes after confirming', async () => {
    (tripApi.deleteTripTransaction as any).mockResolvedValue(undefined);
    const { onSaved } = renderTrip({ transaction: makeTransaction() });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Delete this expense?')).toBeTruthy();
    expect(tripApi.deleteTripTransaction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(tripApi.deleteTripTransaction).toHaveBeenCalledWith('trip-1', 't1'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
});

describe('TransactionFormModal — foreign currency & fees', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  const eurLunch = makeTransaction({
    id: 'old', transactionDate: '2026-09-28', foreignCurrency: 'EUR', foreignAmount: 10, exchangeRate: 1.08, amountCash: 10.8, cost: 10.8,
  });
  const eurWithdrawal = makeTransaction({
    id: 'w1', kind: 'withdrawal', item: 'ATM withdrawal', label: 'ATM withdrawal', transactionDate: '2026-09-29', withdrawalMode: 'track',
    foreignCurrency: 'EUR', foreignAmount: 200, exchangeRate: 1.081, amountCash: 216.2, otherFeesCash: 5, cost: 5,
  });
  const openPanel = () => fireEvent.click(screen.getByRole('button', { name: /Foreign currency & fees/ }));

  it('adds a foreign expense: USD from amount × rate, fees in the total', async () => {
    (tripApi.createTripTransaction as any).mockResolvedValue({});
    renderModal({ mode: 'trip', bookingId: undefined, tripTransactions: [eurLunch] });
    fireEvent.change(await screen.findByLabelText(/Item \/ merchant/), { target: { value: 'Café de Flore' } });
    await pickOption('Category', 'Food');
    openPanel();
    expect(screen.getByLabelText('Rate (USD per EUR)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByLabelText('Rate (USD per EUR)'), { target: { value: '1.0824' } });
    const usd = screen.getByLabelText('Amount (USD)') as HTMLInputElement;
    expect(usd.value).toBe('13.53');
    expect(usd.getAttribute('data-computed')).toBe('true');
    expect(screen.getByText('= €12.50 × 1.0824')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('FX fee (USD)'), { target: { value: '0.41' } });
    expect(screen.getByText('Total cost $13.94 = $13.53 + $0.41 FX fee')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(tripApi.createTripTransaction).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41, otherFeesCash: 0,
    })));
  });

  it('opens the panel when editing a foreign row; a new USD amount recomputes the rate', async () => {
    (tripApi.updateTripTransaction as any).mockResolvedValue({});
    renderModal({
      mode: 'trip', bookingId: undefined,
      transaction: makeTransaction({ amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, cost: 13.53 }),
    });
    expect(((await screen.findByLabelText('Foreign amount')) as HTMLInputElement).value).toBe('12.5');
    fireEvent.change(screen.getByLabelText('Amount (USD)'), { target: { value: '14' } });
    expect((screen.getByLabelText(/Rate \(USD per EUR\)/) as HTMLInputElement).value).toBe('1.12');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateTripTransaction).toHaveBeenCalledWith('trip-1', 't1', expect.objectContaining({
      amountCash: 14, foreignAmount: 12.5, exchangeRate: 1.12,
    })));
  });

  const cashTrip = [eurLunch, eurWithdrawal];
  const rateInput = () => screen.getByLabelText('Rate (USD per EUR)') as HTMLInputElement;
  const usdInput = () => screen.getByLabelText('Amount (USD)') as HTMLInputElement;

  it('fills the tracked withdrawal rate once a foreign amount is typed for cash', async () => {
    renderModal({ mode: 'trip', bookingId: undefined, tripTransactions: cashTrip });
    await pickOption('Payment method', 'Cash');
    openPanel();
    expect(rateInput().value).toBe('');
    expect(rateInput().placeholder).toBe('1.081');
    expect(screen.getByText('Rate 1.081 from your cash withdrawal')).toBeTruthy();
    expect(usdInput().value).toBe('');
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '30' } });
    expect(rateInput().value).toBe('1.081');
    expect(usdInput().value).toBe('32.43');
  });

  it('keeps an emptied cash rate empty so another can be typed', async () => {
    renderModal({ mode: 'trip', bookingId: undefined, tripTransactions: cashTrip });
    await pickOption('Payment method', 'Cash');
    openPanel();
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '30' } });
    expect(rateInput().value).toBe('1.081');
    fireEvent.change(rateInput(), { target: { value: '' } });
    expect(rateInput().value).toBe('');
    fireEvent.change(rateInput(), { target: { value: '1.1' } });
    expect(rateInput().value).toBe('1.1');
    expect(usdInput().value).toBe('33.00');
  });

  it('does not turn a USD cash expense into a foreign one by opening the panel', async () => {
    (tripApi.createTripTransaction as any).mockResolvedValue({});
    renderModal({ mode: 'trip', bookingId: undefined, tripTransactions: cashTrip });
    fireEvent.change(await screen.findByLabelText(/Item \/ merchant/), { target: { value: 'Market' } });
    await pickOption('Category', 'Food');
    await pickOption('Payment method', 'Cash');
    fireEvent.change(usdInput(), { target: { value: '20' } });
    openPanel();
    expect(rateInput().value).toBe('');
    expect((screen.getByLabelText('Foreign amount') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(tripApi.createTripTransaction).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      amountCash: 20, foreignCurrency: null, foreignAmount: null, exchangeRate: null,
    })));
  });

  it('leaves the rate empty when the panel is opened and collapsed before USD is typed', async () => {
    renderModal({ mode: 'trip', bookingId: undefined, tripTransactions: cashTrip });
    await pickOption('Payment method', 'Cash');
    openPanel();
    openPanel();
    fireEvent.change(usdInput(), { target: { value: '20' } });
    openPanel();
    expect(rateInput().value).toBe('');
    expect((screen.getByLabelText('Foreign amount') as HTMLInputElement).value).toBe('');
  });

  it('does not fill the rate for a non-cash payment method', async () => {
    renderModal({ mode: 'trip', bookingId: undefined, tripTransactions: cashTrip });
    await pickOption('Payment method', 'Southwest CC 1234');
    openPanel();
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '30' } });
    expect(rateInput().value).toBe('');
    expect(usdInput().value).toBe('');
  });

  it('shows the withdrawal fee as the total cost of tracked cash', async () => {
    renderModal({ mode: 'trip', bookingId: undefined, kind: 'withdrawal' });
    fireEvent.change(await screen.findByLabelText('Amount (USD)'), { target: { value: '216.20' } });
    openPanel();
    fireEvent.change(screen.getByLabelText('Other fees (USD)'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Other fee label'), { target: { value: 'ATM fee' } });
    expect(screen.getByText('Total cost $5.00 = $5.00 ATM fee')).toBeTruthy();
  });

  it('rejects foreign details without a currency (booking mode)', async () => {
    renderModal();
    fireEvent.change(await screen.findByLabelText('Amount (cash)'), { target: { value: '10' } });
    openPanel();
    fireEvent.change(screen.getByLabelText('Foreign amount'), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
    expect(await screen.findByText('Enter the currency, foreign amount and rate, or clear them')).toBeTruthy();
    expect(tripApi.addBookingTransaction).not.toHaveBeenCalled();
  });
});
