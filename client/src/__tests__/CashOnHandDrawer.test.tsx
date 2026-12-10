// client/src/__tests__/CashOnHandDrawer.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import type { CashBalance } from '../types/trip';

vi.mock('../api/tripApi', () => ({
  tripApi: { setCashStart: vi.fn(), countCash: vi.fn(), deleteCashEntry: vi.fn() },
}));
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'food', name: 'Food', position: 2, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'other', name: 'Other', position: 8, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));

import { tripApi } from '../api/tripApi';
import { CashOnHandDrawer } from '../components/CashOnHandDrawer';

const sgd: CashBalance = {
  currency: 'SGD', balance: 212.4, start: { entryId: 's1', amount: 50, exchangeRate: 0.74, date: '2026-12-13' },
  history: [
    { date: '2026-12-13', label: 'Starting cash', amount: 50, transactionId: null, entryId: 's1' },
    { date: '2026-12-14', label: 'ATM withdrawal', amount: 200, transactionId: 'w1', entryId: null },
    { date: '2026-12-14', label: 'Hawker', amount: -37.6, transactionId: 'e1', entryId: null },
  ],
};
const usd: CashBalance = {
  currency: 'USD', balance: 40, start: { entryId: 's2', amount: 40, exchangeRate: null, date: '2026-12-10' },
  history: [{ date: '2026-12-10', label: 'Starting cash', amount: 40, transactionId: null, entryId: 's2' }],
};

function renderDrawer() {
  const onChanged = vi.fn();
  renderWithMantine(
    <CashOnHandDrawer opened tripId="trip-1" balances={[sgd, usd]} initialCurrency="SGD" onClose={vi.fn()} onChanged={onChanged} />,
  );
  return { onChanged };
}

describe('CashOnHandDrawer', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("shows the selected currency's balance and history", async () => {
    renderDrawer();
    expect(await screen.findByText('Balance SGD 212.40')).toBeTruthy();
    const history = screen.getByRole('table', { name: 'Cash history SGD' });
    expect(within(history).getAllByRole('row')).toHaveLength(3);
    expect(within(history).getByText('+SGD 200.00')).toBeTruthy();
    expect(within(history).getByText('-SGD 37.60')).toBeTruthy();
    expect(within(history).getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('radio', { name: 'USD' }));
    expect(await screen.findByText('Balance $40.00')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Cash history USD' })).toBeTruthy();
  });

  it('removes a starting or correction entry', async () => {
    (tripApi.deleteCashEntry as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    const { onChanged } = renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Starting cash' }));
    await waitFor(() => expect(tripApi.deleteCashEntry).toHaveBeenCalledWith('trip-1', 's1'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('edits the starting amount, prefilled from the current one', async () => {
    (tripApi.setCashStart as ReturnType<typeof vi.fn>).mockResolvedValue(sgd);
    const { onChanged } = renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Set starting amount…' }));
    const amount = screen.getByLabelText('Starting amount (SGD)') as HTMLInputElement;
    expect(amount.value).toBe('50');
    expect((screen.getByLabelText('Rate (USD per SGD)') as HTMLInputElement).value).toBe('0.74');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-12-13');
    fireEvent.change(amount, { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save starting amount' }));
    await waitFor(() => expect(tripApi.setCashStart).toHaveBeenCalledWith('trip-1', 'SGD', { amount: 100, exchangeRate: 0.74, date: '2026-12-13' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('records a shortfall when the count is lower than the balance', async () => {
    (tripApi.countCash as ReturnType<typeof vi.fn>).mockResolvedValue({
      balance: { ...sgd, balance: 200 }, createdTransactionId: 'x1', createdEntryId: null,
    });
    const { onChanged } = renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Count cash…' }));
    expect(screen.getByText('Leave empty to use Other')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Counted (SGD)'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save count' }));
    await waitFor(() => expect(tripApi.countCash).toHaveBeenCalledWith('trip-1', 'SGD', { counted: 200, date: '2026-12-15' }));
    expect(await screen.findByText('Recorded SGD 12.40 as Unrecorded cash spending')).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();
  });

  it('rejects a negative count', async () => {
    renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Count cash…' }));
    fireEvent.change(screen.getByLabelText('Counted (SGD)'), { target: { value: '-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save count' }));
    expect(await screen.findByText('Enter an amount of 0 or more')).toBeTruthy();
    expect(tripApi.countCash).not.toHaveBeenCalled();
  });

  it('picks the message from the server result, not from stale balances', async () => {
    (tripApi.countCash as ReturnType<typeof vi.fn>).mockResolvedValue({
      balance: { ...sgd, balance: 300, history: [...sgd.history, { date: '2026-12-15', label: 'Cash correction', amount: 87.6, transactionId: null, entryId: 'c1' }] },
      createdTransactionId: null, createdEntryId: 'c1',
    });
    renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Count cash…' }));
    fireEvent.change(screen.getByLabelText('Counted (SGD)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save count' }));
    expect(await screen.findByText('Added a correction of +SGD 87.60')).toBeTruthy();
    expect(screen.queryByText(/Unrecorded cash spending/)).toBeNull();
  });

  it('says the count matches when the server created nothing', async () => {
    (tripApi.countCash as ReturnType<typeof vi.fn>).mockResolvedValue({ balance: sgd, createdTransactionId: null, createdEntryId: null });
    renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Count cash…' }));
    fireEvent.change(screen.getByLabelText('Counted (SGD)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save count' }));
    expect(await screen.findByText('The count matches')).toBeTruthy();
  });

  it('clears alerts when the currency changes', async () => {
    (tripApi.countCash as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ balance: sgd, createdTransactionId: null, createdEntryId: null });
    renderDrawer();
    fireEvent.click(await screen.findByRole('button', { name: 'Count cash…' }));
    fireEvent.change(screen.getByLabelText('Counted (SGD)'), { target: { value: '-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save count' }));
    expect(await screen.findByText('Enter an amount of 0 or more')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'USD' }));
    await waitFor(() => expect(screen.queryByText('Enter an amount of 0 or more')).toBeNull());
    fireEvent.click(screen.getByRole('radio', { name: 'SGD' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Count cash…' }));
    fireEvent.change(screen.getByLabelText('Counted (SGD)'), { target: { value: '212.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save count' }));
    expect(await screen.findByText('The count matches')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'USD' }));
    await waitFor(() => expect(screen.queryByText('The count matches')).toBeNull());
  });
});
