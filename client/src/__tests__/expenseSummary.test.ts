import { describe, it, expect } from 'vitest';
import { byCategory, cashOnHand, filterRows, NO_PAYMENT_METHOD, pointsByProgram, sortRows, UNCATEGORIZED } from '../utils/expenseSummary';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';
import type { ExpenseCategory } from '../types/trip';

const cat = (id: string, name: string, position: number): ExpenseCategory => ({
  id, name, position, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '',
});
const categories = [cat('flight', 'Flight', 0), cat('lodging', 'Lodging', 1), cat('food', 'Food', 3), cat('gifts', 'Gifts', 4)];

describe('byCategory', () => {
  it('sums cost in position order with Uncategorized last and $0 lines left out', () => {
    const rows = [
      makeTransaction({ id: 'a', categoryId: 'food', categoryName: 'Food', cost: 12.5 }),
      makeTransaction({ id: 'b', categoryId: null, categoryName: 'Uncategorized', cost: 40 }),
      makeBookingTransaction({ id: 'c', cost: 300 }),
      makeTransaction({ id: 'd', categoryId: 'food', categoryName: 'Food', cost: 7.25 }),
      makeBookingTransaction({ id: 'e', kind: 'refund', categoryId: 'flight', categoryName: 'Flight', amountCash: 50, cost: -50 }),
      makeBookingTransaction({ id: 'f', categoryId: 'flight', categoryName: 'Flight', amountCash: 50, cost: 50 }),
      makeTransaction({ id: 'g', categoryId: 'gifts', categoryName: 'Gifts', amountCash: 0, amountPoints: 100, cost: 0 }),
    ];
    expect(byCategory(rows, categories)).toEqual({
      lines: [
        { id: 'lodging', name: 'Lodging', total: 300 },
        { id: 'food', name: 'Food', total: 19.75 },
        { id: UNCATEGORIZED, name: 'Uncategorized', total: 40 },
      ],
      total: 359.75,
    });
  });

  it('keeps a category missing from the list, named from the row, before Uncategorized', () => {
    const rows = [
      makeTransaction({ id: 'a', categoryId: null, categoryName: 'Uncategorized', cost: 1 }),
      makeTransaction({ id: 'b', categoryId: 'old', categoryName: 'Souvenirs', cost: 2 }),
      makeTransaction({ id: 'c', categoryId: 'food', categoryName: 'Food', cost: 3 }),
    ];
    expect(byCategory(rows, categories).lines.map(l => l.name)).toEqual(['Food', 'Souvenirs', 'Uncategorized']);
  });

  it('is empty for no rows', () => {
    expect(byCategory([], categories)).toEqual({ lines: [], total: 0 });
  });
});

describe('pointsByProgram', () => {
  it('totals per program, never across programs; refunds subtract; unknown last', () => {
    const rows = [
      makeBookingTransaction({ id: 'a', amountPoints: 25000, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt' }),
      makeTransaction({ id: 'b', amountPoints: 4000, loyaltyProgramId: 'aa', loyaltyProgramName: 'AAdvantage' }),
      makeBookingTransaction({ id: 'c', kind: 'refund', amountPoints: 5000, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt' }),
      makeBookingTransaction({ id: 'd', amountPoints: 700, loyaltyProgramId: null, loyaltyProgramName: null }),
      makeTransaction({ id: 'e', amountPoints: 0 }),
    ];
    expect(pointsByProgram(rows)).toEqual([
      { programId: 'aa', name: 'AAdvantage', points: 4000 },
      { programId: 'hy', name: 'World of Hyatt', points: 20000 },
      { programId: null, name: 'Unknown program', points: 700 },
    ]);
  });

  it('leaves out programs that net to zero', () => {
    const rows = [
      makeBookingTransaction({ id: 'a', amountPoints: 100, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt' }),
      makeBookingTransaction({ id: 'b', kind: 'refund', amountPoints: 100, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt' }),
    ];
    expect(pointsByProgram(rows)).toEqual([]);
  });
});

describe('cashOnHand', () => {
  const cash = { paymentMethodId: 'cash', paymentMethodNickname: 'Cash', paymentMethodIsCash: true };
  const eur = (amount: number, usd: number) => ({ foreignCurrency: 'EUR', foreignAmount: amount, exchangeRate: round(usd / amount), amountCash: usd });
  const round = (n: number) => Math.round(n * 1e6) / 1e6;

  it('compares tracked withdrawals with cash purchases per currency', () => {
    const rows = [
      makeTransaction({ id: 'w1', kind: 'withdrawal', withdrawalMode: 'track', categoryId: 'cw', ...eur(200, 216.48), otherFeesCash: 5, cost: 5 }),
      makeTransaction({ id: 'w2', kind: 'withdrawal', withdrawalMode: 'spend', ...eur(100, 108.24), cost: 108.24 }),
      makeTransaction({ id: 'x1', ...cash, ...eur(12.5, 13.53), cost: 13.53 }),
      makeTransaction({ id: 'x2', ...cash, ...eur(30, 32.47), cost: 32.47 }),
      makeTransaction({ id: 'x3', ...eur(50, 54.12), cost: 54.12 }),
      makeTransaction({ id: 'w3', kind: 'withdrawal', withdrawalMode: 'track', amountCash: 100, cost: 0 }),
      makeTransaction({ id: 'x4', ...cash, amountCash: 20, cost: 20 }),
      makeBookingTransaction({ id: 'r1', kind: 'refund', ...cash, amountCash: 5, cost: -5 }),
    ];
    expect(cashOnHand(rows)).toEqual([
      { currency: 'USD', withdrawn: 100, spent: 15, unaccounted: 85 },
      { currency: 'EUR', withdrawn: 200, spent: 42.5, unaccounted: 157.5 },
    ]);
  });

  it('is empty without a tracked withdrawal', () => {
    const rows = [
      makeTransaction({ id: 'w', kind: 'withdrawal', withdrawalMode: 'spend', amountCash: 100, cost: 100 }),
      makeTransaction({ id: 'x', ...cash, amountCash: 20, cost: 20 }),
    ];
    expect(cashOnHand(rows)).toEqual([]);
  });
});

describe('filterRows', () => {
  const rows = [
    makeTransaction({ id: 'a', categoryId: 'food', paymentMethodId: 'pm1' }),
    makeTransaction({ id: 'b', categoryId: null, paymentMethodId: null }),
    makeTransaction({ id: 'c', categoryId: 'gifts', paymentMethodId: 'pm2' }),
  ];
  const ids = (list: { id: string }[]) => list.map(r => r.id);

  it('passes everything with no filters', () => {
    expect(ids(filterRows(rows, { categoryIds: [], paymentMethodId: null }))).toEqual(['a', 'b', 'c']);
  });

  it('filters by categories, including Uncategorized', () => {
    expect(ids(filterRows(rows, { categoryIds: ['food', UNCATEGORIZED], paymentMethodId: null }))).toEqual(['a', 'b']);
  });

  it('filters by payment method, including none', () => {
    expect(ids(filterRows(rows, { categoryIds: [], paymentMethodId: 'pm2' }))).toEqual(['c']);
    expect(ids(filterRows(rows, { categoryIds: [], paymentMethodId: NO_PAYMENT_METHOD }))).toEqual(['b']);
  });
});

describe('sortRows', () => {
  const rows = [
    makeTransaction({ id: 'a', transactionDate: '2026-09-29', cost: 10 }),
    makeTransaction({ id: 'b', transactionDate: '2026-09-28', cost: 30 }),
    makeTransaction({ id: 'c', transactionDate: '2026-09-29', cost: 20 }),
  ];
  const ids = (list: { id: string }[]) => list.map(r => r.id);

  it('sorts by date both ways, keeping server order on ties', () => {
    expect(ids(sortRows(rows, 'date-asc'))).toEqual(['b', 'a', 'c']);
    expect(ids(sortRows(rows, 'date-desc'))).toEqual(['a', 'c', 'b']);
  });

  it('sorts by amount, largest first', () => {
    expect(ids(sortRows(rows, 'amount-desc'))).toEqual(['b', 'c', 'a']);
  });

  it('does not mutate the input', () => {
    sortRows(rows, 'amount-desc');
    expect(ids(rows)).toEqual(['a', 'b', 'c']);
  });
});
