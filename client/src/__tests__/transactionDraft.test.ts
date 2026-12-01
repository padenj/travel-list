// client/src/__tests__/transactionDraft.test.ts
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_WITHDRAWAL_ITEM, draftFromTransaction, newTransactionDraft, setDraftKind, transactionDraftError, transactionPayload,
} from '../utils/transactionDraft';
import { clearForeign, hasForeignData, moneyError, moneyPayload } from '../utils/moneyDraft';
import { editTriad } from '../utils/transactionMath';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';

const withUsd = (d: ReturnType<typeof newTransactionDraft>, usd: string) => ({ ...d, money: { ...d.money, triad: editTriad(d.money.triad, 'usd', usd) } });

describe('transactionDraft', () => {
  it('starts an expense dated today and a withdrawal with its default item', () => {
    expect(newTransactionDraft('expense', '2026-09-29')).toMatchObject({ kind: 'expense', transactionDate: '2026-09-29', item: '' });
    expect(newTransactionDraft('withdrawal', '2026-09-29')).toMatchObject({ item: DEFAULT_WITHDRAWAL_ITEM, withdrawalMode: 'track' });
  });

  it('switches between expense and withdrawal, keeping a typed item', () => {
    const d = { ...newTransactionDraft('expense'), points: '500', loyaltyProgram: { id: 'lp1' } };
    const w = setDraftKind(d, 'withdrawal');
    expect(w).toMatchObject({ kind: 'withdrawal', item: DEFAULT_WITHDRAWAL_ITEM, points: '', loyaltyProgram: null });
    expect(setDraftKind(w, 'expense').item).toBe('');
    expect(setDraftKind({ ...d, item: 'Bank of Rome' }, 'withdrawal').item).toBe('Bank of Rome');
  });

  it('validates expenses', () => {
    const d = newTransactionDraft('expense');
    expect(transactionDraftError(d)).toBe('Enter an item or merchant');
    expect(transactionDraftError({ ...d, item: 'Lunch' })).toBe('Choose a category');
    const ok = { ...d, item: 'Lunch', categoryId: 'food' };
    expect(transactionDraftError(ok)).toBe('Please enter a cash or points amount');
    expect(transactionDraftError(withUsd(ok, '-1'))).toBe('Amounts must be 0 or more');
    expect(transactionDraftError({ ...ok, points: '1.5' })).toBe('Points must be a whole number');
    expect(transactionDraftError({ ...ok, points: '500' })).toBe('Choose the loyalty program for these points');
    expect(transactionDraftError({ ...ok, points: '500', loyaltyProgram: { name: 'Amex MR' } })).toBeNull();
    expect(transactionDraftError(withUsd(ok, '10'))).toBeNull();
  });

  it('validates withdrawals, refunds and the foreign triple', () => {
    const w = newTransactionDraft('withdrawal');
    expect(transactionDraftError(w)).toBe('Enter the amount withdrawn');
    expect(transactionDraftError(withUsd(w, '200'))).toBeNull();
    expect(transactionDraftError(withUsd(newTransactionDraft('refund'), '-5'))).toBe('Refund amounts must be 0 or more');
    expect(transactionDraftError(withUsd(newTransactionDraft('payment'), '-5'))).toBeNull();

    const e = withUsd({ ...newTransactionDraft('expense'), item: 'Lunch', categoryId: 'food' }, '13.53');
    expect(transactionDraftError({ ...e, money: { ...e.money, currency: 'EUR' } })).toBeNull();
    expect(transactionDraftError({ ...e, money: { ...e.money, currency: 'EUR', triad: { ...e.money.triad, foreign: '12.5' } } }))
      .toBe('Enter the currency, foreign amount and rate, or clear them');
    expect(transactionDraftError({ ...e, money: { ...e.money, fxFee: '-1' } })).toBe('Fees must be 0 or more');
  });

  it('builds an expense payload with picker values and foreign fields', () => {
    let d = { ...newTransactionDraft('expense', '2026-09-30'), item: ' Café ', categoryId: 'food', paymentMethod: { name: 'Visa 2002' }, notes: ' Lunch ' };
    d = { ...d, money: { ...d.money, currency: 'EUR', fxFee: '0.41', triad: editTriad(editTriad(d.money.triad, 'foreign', '12.50'), 'rate', '1.0824') } };
    expect(transactionPayload(d, false)).toEqual({
      kind: 'expense', item: 'Café', categoryId: 'food', transactionDate: '2026-09-30',
      amountCash: 13.53, amountPoints: 0, loyaltyProgramId: null, paymentMethodName: 'Visa 2002', notes: 'Lunch',
      foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41, otherFeesCash: 0, otherFeesLabel: null,
    });
  });

  it('builds withdrawal and booking payloads', () => {
    const w = withUsd({ ...newTransactionDraft('withdrawal', '2026-10-01'), withdrawalMode: 'spend' as const }, '200');
    expect(transactionPayload(w, false)).toMatchObject({ kind: 'withdrawal', item: DEFAULT_WITHDRAWAL_ITEM, withdrawalMode: 'spend', amountPoints: 0 });
    expect(transactionPayload(w, false)).not.toHaveProperty('categoryId');

    const p = { ...withUsd(newTransactionDraft('payment', '2026-10-01'), '50'), points: '1000' };
    const payload = transactionPayload(p, true);
    expect(payload).not.toHaveProperty('kind');
    expect(payload).not.toHaveProperty('item');
    expect(payload).not.toHaveProperty('loyaltyProgramId'); // the server uses the booking's program
    expect(payload).toMatchObject({ amountCash: 50, amountPoints: 1000, paymentMethodId: null });
  });

  it('round-trips a saved transaction and opens the foreign panel when it has foreign data or fees', () => {
    const saved = makeTransaction({
      amountCash: 13.53, amountPoints: 500, loyaltyProgramId: 'lp1', paymentMethodId: 'pm1', notes: 'n',
      foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41,
    });
    const d = draftFromTransaction(saved);
    expect(d).toMatchObject({ item: 'Lunch', categoryId: 'food', points: '500', loyaltyProgram: { id: 'lp1' }, paymentMethod: { id: 'pm1' } });
    expect(d.money).toMatchObject({ currency: 'EUR', fxFee: '0.41', open: true, triad: { usd: '13.53', foreign: '12.5', rate: '1.0824' } });
    expect(draftFromTransaction(makeTransaction()).money.open).toBe(false);
    expect(draftFromTransaction(makeBookingTransaction({ kind: 'refund', amountCash: 20 })).money.triad.usd).toBe('20');
  });

  it('clears foreign details but keeps the USD amount', () => {
    const d = draftFromTransaction(makeTransaction({ amountCash: 13.53, foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, otherFeesCash: 1 }));
    const cleared = clearForeign(d.money);
    expect(hasForeignData(cleared)).toBe(false);
    expect(cleared.triad.usd).toBe('13.53');
    expect(moneyError(cleared)).toBeNull();
    expect(moneyPayload(cleared)).toMatchObject({ amountCash: 13.53, foreignCurrency: null, fxFeeCash: 0, otherFeesCash: 0 });
  });

  describe('a currency without foreign amount or rate', () => {
    const base = () => draftFromTransaction(makeTransaction({ amountCash: 0, amountPoints: 0 })).money;

    it('is not an error and is not sent', () => {
      const m = { ...base(), currency: 'EUR', open: true };
      expect(moneyError(m)).toBeNull();
      expect(moneyPayload(m)).toMatchObject({ foreignCurrency: null, foreignAmount: null, exchangeRate: null });
    });

    it('keeps a lone fee and lets the draft save', () => {
      const m = { ...base(), currency: 'EUR', otherFees: '3', open: true };
      expect(moneyError(m)).toBeNull();
      expect(moneyPayload(m)).toMatchObject({ amountCash: 0, foreignCurrency: null, foreignAmount: null, exchangeRate: null, otherFeesCash: 3 });
      const w = { ...newTransactionDraft('withdrawal'), item: 'ATM', money: { ...m, triad: { ...m.triad, usd: '100' } } };
      expect(transactionDraftError(w)).toBeNull();
    });

    it('still errors when a foreign amount or rate is entered without the full set', () => {
      expect(moneyError({ ...base(), currency: 'EUR', triad: { ...base().triad, foreign: '12.5' } })).not.toBeNull();
      expect(moneyError({ ...base(), currency: 'EUR', triad: { ...base().triad, rate: '1.08' } })).not.toBeNull();
      expect(moneyError({ ...base(), currency: '', triad: { ...base().triad, foreign: '12.5', rate: '1.08' } })).not.toBeNull();
    });
  });
});
