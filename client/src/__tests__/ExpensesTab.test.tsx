// client/src/__tests__/ExpensesTab.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    listTripTransactions: vi.fn(), createTripTransaction: vi.fn(), updateTripTransaction: vi.fn(), deleteTripTransaction: vi.fn(),
    addBookingTransaction: vi.fn(), updateBookingTransaction: vi.fn(),
    getTrip: vi.fn(), updateTrip: vi.fn(), getCash: vi.fn(), setCashStart: vi.fn(), countCash: vi.fn(), deleteCashEntry: vi.fn(),
  },
}));
vi.mock('../api/expenseVendorApi', () => ({ expenseVendorApi: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'lodging', name: 'Lodging', position: 1, systemKey: 'lodging', archived: false, transactionCount: 1, createdAt: '', updatedAt: '' },
      { id: 'food', name: 'Food', position: 3, systemKey: null, archived: false, transactionCount: 2, createdAt: '', updatedAt: '' },
      { id: 'gifts', name: 'Gifts', position: 4, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'amex', nickname: 'Amex 1001', archived: false, isCash: false, transactionCount: 1, createdAt: '', updatedAt: '' },
      { id: 'visa', nickname: 'Visa 2002', archived: false, isCash: false, transactionCount: 2, createdAt: '', updatedAt: '' },
    ]),
  },
}));
vi.mock('../api/loyaltyProgramApi', () => ({ loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]) } }));

import { tripApi } from '../api/tripApi';
import { ExpensesTab } from '../components/ExpensesTab';

const hotel = makeBookingTransaction({
  id: 'b1', transactionDate: '2026-09-28', amountCash: 149.66, cost: 149.66, paymentMethodId: 'amex', paymentMethodNickname: 'Amex 1001',
});
const pizza = makeTransaction({
  id: 'e1', item: 'Zeeks Pizza', label: 'Zeeks Pizza', transactionDate: '2026-09-29', amountCash: 41.71, cost: 41.71,
  paymentMethodId: 'visa', paymentMethodNickname: 'Visa 2002',
});
const cafe = makeTransaction({
  id: 'e2', item: 'Compass Cafe', label: 'Compass Cafe', transactionDate: '2026-09-30', amountCash: 6.28, cost: 6.28,
  paymentMethodId: 'visa', paymentMethodNickname: 'Visa 2002',
});

function renderTab(props: Partial<React.ComponentProps<typeof ExpensesTab>> = {}) {
  const handlers = { onOpenBooking: vi.fn(), onBookingsChanged: vi.fn(), onTotalChange: vi.fn() };
  const view = renderWithMantine(<ExpensesTab tripId="trip-1" refreshKey={0} {...handlers} {...props} />);
  return { ...handlers, ...view };
}

const ledgerItems = () => within(screen.getByRole('table', { name: 'Expenses' }))
  .getAllByRole('row').filter(r => within(r).queryAllByRole('cell').length > 1)
    .map(r => within(r).getAllByRole('cell')[2].querySelector('button')!.textContent);

const summaryTotal = () => {
  const summaryRows = within(screen.getByRole('table', { name: 'Totals by category' })).getAllByRole('row');
  return summaryRows[summaryRows.length - 1].textContent;
};

async function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole('textbox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

describe('ExpensesTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, pizza, cafe]);
    (tripApi.getTrip as any).mockResolvedValue({ id: 'trip-1', name: 'Trip', defaultCurrency: null });
    (tripApi.updateTrip as any).mockResolvedValue({});
    (tripApi.getCash as any).mockResolvedValue([{ currency: 'USD', balance: 0, start: null, history: [] }]);
  });
  afterEach(() => cleanup());

  it('shows the ledger and summary and reports the total', async () => {
    const { onTotalChange } = renderTab();
    expect(await screen.findByRole('table', { name: 'Expenses' })).toBeTruthy();
    expect(ledgerItems()).toEqual(['Coast Hotel', 'Zeeks Pizza', 'Compass Cafe']);
    expect(summaryTotal()).toBe('Total$197.65');
    expect(onTotalChange).toHaveBeenCalledWith(197.65);
    expect(tripApi.listTripTransactions).toHaveBeenCalledWith('trip-1');
  });

  it('toggles reconciled optimistically and filters to unreconciled', async () => {
    (tripApi.updateTripTransaction as any).mockResolvedValue({});
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByLabelText('Reconciled: Zeeks Pizza'));
    expect((screen.getByLabelText('Reconciled: Zeeks Pizza') as HTMLInputElement).checked).toBe(true);
    expect(tripApi.updateTripTransaction).toHaveBeenCalledWith('trip-1', 'e1', { reconciled: true });
    fireEvent.click(screen.getByRole('button', { name: 'Unreconciled · 2' }));
    expect(ledgerItems()).toEqual(['Coast Hotel', 'Compass Cafe']);
  });

  it('accepts the estimated USD when reconciling a foreign row without one', async () => {
    const foreign = makeTransaction({
      id: 'f1', item: 'Ramen', label: 'Ramen', amountCash: 0, cost: 6.5, foreignCurrency: 'JPY', foreignAmount: 1000,
      usdPending: true, estimatedUsd: 6.5, estimatedRate: 0.0065, estimatedRateSource: 'trip',
    });
    (tripApi.listTripTransactions as any).mockResolvedValue([foreign]);
    (tripApi.updateTripTransaction as any).mockResolvedValue({});
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByLabelText('Reconciled: Ramen'));
    expect(tripApi.updateTripTransaction).toHaveBeenCalledWith('trip-1', 'f1', { reconciled: true, amountCash: 6.5, exchangeRate: 0.0065 });
  });

  it('rolls back the checkbox when saving fails', async () => {
    (tripApi.updateTripTransaction as any).mockRejectedValue(new Error('nope'));
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByLabelText('Reconciled: Zeeks Pizza'));
    await screen.findByText('nope');
    expect((screen.getByLabelText('Reconciled: Zeeks Pizza') as HTMLInputElement).checked).toBe(false);
  });

  it('shows an empty state that adds an expense', async () => {
    (tripApi.listTripTransactions as any).mockResolvedValue([]);
    renderTab();
    expect(await screen.findByText('No expenses yet')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByRole('dialog', { name: 'Add expense' })).toBeTruthy();
  });

  it('opens the add form when the page requests it, but not on remount', async () => {
    const view = renderTab({ addRequest: 1 });
    await screen.findByRole('table', { name: 'Expenses' });
    expect(screen.queryByRole('dialog', { name: 'Add expense' })).toBeNull();
    view.rerender(<MantineProvider env="test"><ExpensesTab tripId="trip-1" refreshKey={0} onOpenBooking={vi.fn()} onBookingsChanged={vi.fn()} addRequest={2} /></MantineProvider>);
    expect(await screen.findByRole('dialog', { name: 'Add expense' })).toBeTruthy();
  });

  it('filters ledger and summary by category', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Category', 'Lodging');
    await waitFor(() => expect(ledgerItems()).toEqual(['Coast Hotel']));
    expect(summaryTotal()).toBe('Total$149.66');
  });

  it('filters by payment method', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Payment method', 'Visa 2002');
    await waitFor(() => expect(ledgerItems()).toEqual(['Zeeks Pizza', 'Compass Cafe']));
    expect(summaryTotal()).toBe('Total$47.99');
    await choose('Payment method', 'None');
    expect(await screen.findByText('No expenses match these filters')).toBeTruthy();
  });

  it('sorts by date or amount', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Sort', 'Date ↓');
    await waitFor(() => expect(ledgerItems()).toEqual(['Compass Cafe', 'Zeeks Pizza', 'Coast Hotel']));
    await choose('Sort', 'Amount ↓');
    await waitFor(() => expect(ledgerItems()).toEqual(['Coast Hotel', 'Zeeks Pizza', 'Compass Cafe']));
  });

  it('edits a manual expense and reloads', async () => {
    (tripApi.updateTripTransaction as any).mockResolvedValue({});
    const { onBookingsChanged } = renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: 'Zeeks Pizza' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit expense' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateTripTransaction).toHaveBeenCalledWith('trip-1', 'e1', expect.any(Object)));
    await waitFor(() => expect(tripApi.listTripTransactions).toHaveBeenCalledTimes(2));
    expect(onBookingsChanged).not.toHaveBeenCalled();
  });

  it('edits a booking payment in booking mode and tells the page', async () => {
    (tripApi.updateBookingTransaction as any).mockResolvedValue({});
    const { onBookingsChanged } = renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: 'Coast Hotel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit transaction' });
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith('trip-1', 'b1', 'b1', expect.any(Object)));
    await waitFor(() => expect(onBookingsChanged).toHaveBeenCalled());
  });

  it("offers the category of an activity booking's payment", async () => {
    const snorkel = makeBookingTransaction({
      id: 'a1', bookingId: 'b2', label: 'Snorkel', categoryId: 'food', categoryName: 'Food', categoryEditable: true, transactionDate: '2026-09-30',
    });
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, snorkel]);
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: 'Snorkel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit transaction' });
    expect(within(dialog).getByRole('textbox', { name: 'Category' })).toBeTruthy();
    expect(within(dialog).getByText('Applies to every payment on this booking.')).toBeTruthy();
  });

  it('opens the booking from a booking row', async () => {
    const { onOpenBooking } = renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: 'Open booking' }));
    expect(onOpenBooking).toHaveBeenCalledWith('el-1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reloads when refreshKey changes', async () => {
    const { rerender, onOpenBooking, onBookingsChanged } = renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    (tripApi.listTripTransactions as any).mockResolvedValue([pizza]);
    rerender(
      <MantineProvider env="test">
        <ExpensesTab tripId="trip-1" refreshKey={1} onOpenBooking={onOpenBooking} onBookingsChanged={onBookingsChanged} />
      </MantineProvider>,
    );
    await waitFor(() => expect(ledgerItems()).toEqual(['Zeeks Pizza']));
  });

  it('shows a load error', async () => {
    (tripApi.listTripTransactions as any).mockRejectedValue(new Error('Trip not found'));
    renderTab();
    expect(await screen.findByText('Trip not found')).toBeTruthy();
  });

  it('filters to rows needing attention', async () => {
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, { ...pizza, needsAttention: true }, cafe]);
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    const toggle = screen.getByRole('button', { name: '⚠ Needs attention · 1' });
    fireEvent.click(toggle);
    await waitFor(() => expect(ledgerItems()).toEqual(['Zeeks Pizza']));
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    await waitFor(() => expect(ledgerItems()).toEqual(['Coast Hotel', 'Zeeks Pizza', 'Compass Cafe']));
  });

  it('keeps the footer to rows that match the filter when a context parent is shown', async () => {
    const grab = makeTransaction({
      id: 'g1', item: 'Grab', label: 'Grab', transactionDate: '2026-12-14', amountCash: 14.91, cost: 14.91, tipTransactionId: 'g1-tip',
    });
    const tip = makeTransaction({
      id: 'g1-tip', item: 'Grab', label: 'Grab', parentTransactionId: 'g1', transactionDate: '2026-12-14', amountCash: 3, cost: 3,
      needsAttention: true,
    });
    (tripApi.listTripTransactions as any).mockResolvedValue([grab, tip, cafe]);
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: '⚠ Needs attention · 1' }));
    await waitFor(() => expect(ledgerItems()).toEqual(['Grab', '↳ Tip']));
    const footer = screen.getByText('Total (1)').closest('tfoot')!;
    expect(within(footer).getByText('$3.00')).toBeTruthy();
    expect(summaryTotal()).toBe('Total$3.00');
  });

  it('hides the attention toggle when nothing needs attention', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    expect(screen.queryByRole('button', { name: /Needs attention/ })).toBeNull();
  });

  it('shows cash on hand and opens the drawer', async () => {
    (tripApi.getCash as any).mockResolvedValue([
      { currency: 'SGD', balance: 212.4, start: null, history: [] },
      { currency: 'USD', balance: 40, start: null, history: [] },
    ]);
    renderTab();
    fireEvent.click(await screen.findByText('Cash: SGD 212.40 · $40.00'));
    const drawer = await screen.findByRole('dialog', { name: 'Cash on hand' });
    expect(within(drawer).getByText('Balance $40.00')).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('radio', { name: 'SGD' }));
    expect(await within(drawer).findByText('Balance SGD 212.40')).toBeTruthy();
  });

  it('saves the trip currency and opens the next expense in it', async () => {
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Trip currency', 'SGD — Singapore dollar');
    await waitFor(() => expect(tripApi.updateTrip).toHaveBeenCalledWith('trip-1', { defaultCurrency: 'SGD' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' });
    expect(within(dialog).getByLabelText('Amount (SGD)')).toBeTruthy();
  });

  it('opens a new expense in the currency of the last manual entry', async () => {
    const hawker = makeTransaction({
      id: 'e3', item: 'Hawker', label: 'Hawker', transactionDate: '2026-10-01', foreignCurrency: 'MYR', foreignAmount: 10,
      amountCash: 0, cost: 0, usdPending: true, pendingForeign: { currency: 'MYR', amount: 10 }, createdAt: '2026-10-01 12:00:00',
    });
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, pizza, hawker]);
    (tripApi.getTrip as any).mockResolvedValue({ id: 'trip-1', name: 'Trip', defaultCurrency: 'SGD' });
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' });
    expect(within(dialog).getByLabelText('Amount (MYR)')).toBeTruthy();
  });

  it('lists a tip under its expense and opens it from the expense', async () => {
    const grab = makeTransaction({
      id: 'g1', item: 'Grab', label: 'Grab', transactionDate: '2026-12-14', foreignCurrency: 'SGD', foreignAmount: 20,
      exchangeRate: 0.7455, rateSource: 'entered', amountCash: 14.91, cost: 14.91, tipTransactionId: 'g1-tip',
    });
    const tip = makeTransaction({
      id: 'g1-tip', item: 'Grab', label: 'Grab', parentTransactionId: 'g1', transactionDate: '2026-12-15', foreignCurrency: 'SGD',
      foreignAmount: 3, amountCash: 0, cost: 0, usdPending: true, pendingForeign: { currency: 'SGD', amount: 3 }, needsAttention: true,
    });
    (tripApi.listTripTransactions as any).mockResolvedValue([hotel, tip, grab]);
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    expect(ledgerItems()).toEqual(['Coast Hotel', 'Grab', '↳ Tip']);
    fireEvent.click(screen.getByRole('button', { name: 'Grab' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit expense' });
    fireEvent.click(within(dialog).getByText('↳ Tip SGD 3.00 · Dec 15'));
    const tipDialog = await screen.findByRole('dialog', { name: 'Edit tip' });
    expect(within(tipDialog).getByText('Tip for Grab · Food')).toBeTruthy();
  });

  it('rolls back the trip currency and the next entry currency when the save fails', async () => {
    (tripApi.updateTrip as any).mockRejectedValue(new Error('Save failed'));
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Trip currency', 'SGD — Singapore dollar');
    expect(await screen.findByText('Save failed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' });
    expect(within(dialog).getByLabelText('Amount (USD)')).toBeTruthy();
  });

  it('keeps the trip currency choice after editing an existing expense', async () => {
    (tripApi.updateTripTransaction as any).mockResolvedValue({});
    renderTab();
    await screen.findByRole('table', { name: 'Expenses' });
    await choose('Trip currency', 'SGD — Singapore dollar');
    await waitFor(() => expect(tripApi.updateTrip).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Zeeks Pizza' }));
    const edit = await screen.findByRole('dialog', { name: 'Edit expense' });
    fireEvent.click(within(edit).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.listTripTransactions).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit expense' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' });
    expect(within(dialog).getByLabelText('Amount (SGD)')).toBeTruthy();
  });

  it('keeps the last cash balances when a reload fails', async () => {
    (tripApi.getCash as any).mockResolvedValue([{ currency: 'SGD', balance: 50, start: null, history: [] }]);
    const { onOpenBooking, onBookingsChanged, rerender } = renderTab();
    await screen.findByText('Cash: SGD 50.00');
    (tripApi.getCash as any).mockRejectedValue(new Error('down'));
    rerender(
      <MantineProvider env="test">
        <ExpensesTab tripId="trip-1" refreshKey={1} onOpenBooking={onOpenBooking} onBookingsChanged={onBookingsChanged} />
      </MantineProvider>,
    );
    await waitFor(() => expect(tripApi.getCash).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Cash: SGD 50.00')).toBeTruthy();
  });
});
