import { describe, it, expect } from 'vitest';
import { cashBalances, cashEffect, CashEntry, CashRow } from './cashOnHand';

const row = (over: Partial<CashRow>): CashRow => ({
  id: 'r', kind: 'expense', label: 'Hawker', transactionDate: '2026-12-14', createdAt: '2026-12-14 10:00:00',
  paymentMethodIsCash: true, withdrawalMode: null, foreignCurrency: 'SGD', foreignAmount: 10, amountCash: 0, ...over,
});
const entry = (over: Partial<CashEntry>): CashEntry => ({
  id: 'e', currency: 'SGD', kind: 'start', amount: 50, exchangeRate: 0.74, entryDate: '2026-12-10', createdAt: '2026-12-10 09:00:00', ...over,
});

describe('cashEffect', () => {
  it('adds tracked withdrawals and cash refunds, subtracts cash spending', () => {
    expect(cashEffect(row({ kind: 'withdrawal', withdrawalMode: 'track', paymentMethodIsCash: false, foreignAmount: 200 })))
      .toEqual({ currency: 'SGD', amount: 200 });
    expect(cashEffect(row({ kind: 'withdrawal', withdrawalMode: 'spend', foreignAmount: 200 }))).toBeNull();
    expect(cashEffect(row({}))).toEqual({ currency: 'SGD', amount: -10 });
    expect(cashEffect(row({ paymentMethodIsCash: false }))).toBeNull();
    expect(cashEffect(row({ kind: 'payment', foreignCurrency: null, foreignAmount: null, amountCash: 40 }))).toEqual({ currency: 'USD', amount: -40 });
    expect(cashEffect(row({ kind: 'refund', foreignCurrency: null, foreignAmount: null, amountCash: 5 }))).toEqual({ currency: 'USD', amount: 5 });
  });
});

describe('cashBalances', () => {
  it('always lists USD', () => {
    expect(cashBalances([], [])).toEqual([{ currency: 'USD', balance: 0, start: null, history: [] }]);
  });

  it('sums each currency and orders its history by date, entries first', () => {
    const rows = [
      row({ id: 'w', kind: 'withdrawal', withdrawalMode: 'track', paymentMethodIsCash: false, label: 'ATM withdrawal', foreignAmount: 200, transactionDate: '2026-12-12' }),
      row({ id: 'x', foreignAmount: 30 }),
      row({ id: 'card', paymentMethodIsCash: false, foreignAmount: 5 }),
      row({ id: 'taxi', label: 'Taxi', foreignCurrency: null, foreignAmount: null, amountCash: 12 }),
      row({ id: 'thb', foreignCurrency: 'THB', foreignAmount: 100 }),
    ];
    const entries = [entry({}), entry({ id: 'c', kind: 'correction', amount: 3, exchangeRate: null, entryDate: '2026-12-14' })];
    const balances = cashBalances(rows, entries);
    expect(balances.map(b => [b.currency, b.balance])).toEqual([['SGD', 223], ['THB', -100], ['USD', -12]]);
    const sgd = balances[0];
    expect(sgd.start).toEqual({ entryId: 'e', amount: 50, exchangeRate: 0.74, date: '2026-12-10' });
    expect(sgd.history).toEqual([
      { date: '2026-12-10', label: 'Starting cash', amount: 50, transactionId: null, entryId: 'e' },
      { date: '2026-12-12', label: 'ATM withdrawal', amount: 200, transactionId: 'w', entryId: null },
      { date: '2026-12-14', label: 'Count correction', amount: 3, transactionId: null, entryId: 'c' },
      { date: '2026-12-14', label: 'Hawker', amount: -30, transactionId: 'x', entryId: null },
    ]);
  });
});
