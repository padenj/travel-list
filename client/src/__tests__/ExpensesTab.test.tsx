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
  },
}));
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
  .getAllByRole('row').slice(1, -1).map(r => within(r).getAllByRole('cell')[1].querySelector('button')!.textContent);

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

  it('shows an empty state that adds an expense', async () => {
    (tripApi.listTripTransactions as any).mockResolvedValue([]);
    renderTab();
    expect(await screen.findByText('No expenses yet')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Category' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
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
});
