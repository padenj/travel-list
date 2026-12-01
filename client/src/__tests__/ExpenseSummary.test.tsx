// client/src/__tests__/ExpenseSummary.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, fireEvent, within } from '@testing-library/react';
import { renderWithMantine, setMobileViewport } from '../test-utils/renderWithMantine';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';
import { ExpenseSummary } from '../components/ExpenseSummary';
import type { ExpenseCategory } from '../types/trip';

const cat = (id: string, name: string, position: number): ExpenseCategory => ({
  id, name, position, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '',
});
const categories = [cat('lodging', 'Lodging', 1), cat('food', 'Food', 3), cat('cw', 'Cash withdrawal', 9)];

const rows = [
  makeBookingTransaction({ id: 'b1', amountCash: 149.66, cost: 149.66 }),
  makeBookingTransaction({ id: 'b2', amountCash: 0, amountPoints: 25000, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt', cost: 0 }),
  makeTransaction({ id: 'e1', amountCash: 41.71, cost: 41.71 }),
];
const withdrawal = makeTransaction({
  id: 'w1', kind: 'withdrawal', categoryId: 'cw', categoryName: 'Cash withdrawal', amountCash: 216.2,
  foreignCurrency: 'EUR', foreignAmount: 200, exchangeRate: 1.081, withdrawalMode: 'track', otherFeesCash: 5, cost: 5,
});
const cashLunch = makeTransaction({
  id: 'e2', amountCash: 32.43, foreignCurrency: 'EUR', foreignAmount: 30, exchangeRate: 1.081, cost: 32.43,
  paymentMethodId: 'cash', paymentMethodNickname: 'Cash', paymentMethodIsCash: true,
});

describe('ExpenseSummary', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  it('lists category totals and the grand total', () => {
    renderWithMantine(<ExpenseSummary rows={rows} categories={categories} />);
    const table = screen.getByRole('table', { name: 'Totals by category' });
    const lines = within(table).getAllByRole('row').map(r => r.textContent);
    expect(lines).toEqual(['CategoryAmount', 'Lodging$149.66', 'Food$41.71', 'Total$191.37']);
    expect(screen.getByText('Categories with $0 are hidden.')).toBeTruthy();
  });

  it('shows points per program', () => {
    renderWithMantine(<ExpenseSummary rows={rows} categories={categories} />);
    expect(screen.getByText('Points')).toBeTruthy();
    expect(screen.getByText('World of Hyatt')).toBeTruthy();
    expect(screen.getByText('25,000')).toBeTruthy();
  });

  it('shows cash on hand only with a tracked withdrawal', () => {
    renderWithMantine(<ExpenseSummary rows={rows} categories={categories} />);
    expect(screen.queryByText('Cash on hand')).toBeNull();
    cleanup();
    renderWithMantine(<ExpenseSummary rows={[...rows, withdrawal, cashLunch]} categories={categories} />);
    const eur = screen.getByLabelText('Cash on hand EUR');
    expect(within(eur).getByText('€200.00')).toBeTruthy();
    expect(within(eur).getByText('€30.00')).toBeTruthy();
    expect(within(eur).getByText('€170.00')).toBeTruthy();
    expect(within(eur).getByText('Unaccounted')).toBeTruthy();
  });

  it('is collapsed on mobile, showing the total and points chips', () => {
    setMobileViewport(true);
    renderWithMantine(<ExpenseSummary rows={rows} categories={categories} />);
    expect(screen.getByText('Total $191.37')).toBeTruthy();
    expect(screen.getByText('25,000 World of Hyatt')).toBeTruthy();
    expect((screen.getByText('25,000 World of Hyatt').closest('.mantine-Badge-root') as HTMLElement).style.textTransform).toBe('none');
    const toggle = screen.getByRole('button', { name: 'Summary' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('table', { name: 'Totals by category' })).toBeTruthy();
  });
});
