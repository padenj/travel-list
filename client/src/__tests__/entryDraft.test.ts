import { describe, it, expect } from 'vitest';
import {
  EntryDraft, applyRefundDefaults, editStatement, entryDraftError, entryDraftFromTransaction, entryPayload, isUsdPending,
  newEntryDraft, newTipDraft, setEntryAmount, setEntryAtmFee, setEntryCurrency, setEntryKind, setRefund,
} from '../utils/entryDraft';
import { makeTransaction } from '../test-utils/transactions';
import type { PaymentMethod } from '../types/trip';

const DAY = '2026-12-14';
const sgdLunch = (): EntryDraft => ({
  ...newEntryDraft('expense', 'SGD', DAY), item: 'Hawker', categoryId: 'food', amount: '18.40', paymentMethod: { id: 'visa' },
});
const method = (flags: Partial<PaymentMethod> = {}): PaymentMethod => ({
  id: 'visa', nickname: 'Visa', archived: false, isCash: false, transactionCount: 0, createdAt: '', updatedAt: '', ...flags,
});

describe('newEntryDraft / newTipDraft', () => {
  it('starts in the given currency with nothing on the statement side', () => {
    expect(newEntryDraft('expense', 'SGD', DAY)).toMatchObject({
      kind: 'expense', currency: 'SGD', transactionDate: DAY, item: '', tipMode: 'included', usdSource: null,
      refunds: { fx: 'none', atm: 'none', bank: 'none' }, withdrawalMode: 'track', statementOpen: false,
    });
    expect(newEntryDraft('withdrawal', 'SGD', DAY).item).toBe('ATM withdrawal');
  });

  it('starts a tip from its expense', () => {
    const parent = makeTransaction({ id: 'p', item: 'Grab', foreignCurrency: 'SGD', foreignAmount: 20, paymentMethodId: 'visa', transactionDate: DAY });
    expect(newTipDraft(parent)).toMatchObject({
      kind: 'expense', parentId: 'p', item: 'Grab', categoryId: 'food', currency: 'SGD', paymentMethod: { id: 'visa' }, transactionDate: DAY,
    });
  });
});

describe('statement side', () => {
  it('derives the rate from Charged (USD) and back', () => {
    const byUsd = editStatement(sgdLunch(), 'usd', '13.72');
    expect(byUsd).toMatchObject({ chargedUsd: '13.72', rate: '0.745652', usdSource: 'usd' });
    const byRate = editStatement(sgdLunch(), 'rate', '0.7457');
    expect(byRate).toMatchObject({ chargedUsd: '13.72', rate: '0.7457', usdSource: 'rate' });
    expect(editStatement(byRate, 'rate', '')).toMatchObject({ chargedUsd: '', rate: '', usdSource: null });
  });

  it('re-derives when the amount changes', () => {
    const d = editStatement(sgdLunch(), 'rate', '0.75');
    expect(setEntryAmount(d, '20').chargedUsd).toBe('15.00');
    const u = editStatement(sgdLunch(), 'usd', '15');
    expect(setEntryAmount(u, '20').rate).toBe('0.75');
  });

  it('prices a withdrawal on the amount plus the ATM fee', () => {
    const w = { ...newEntryDraft('withdrawal', 'SGD', DAY), amount: '200' };
    const d = editStatement(setEntryAtmFee(w, '5'), 'usd', '152.87');
    expect(d.rate).toBe('0.745707');
    expect(entryPayload(d, false)).toMatchObject({ amountCash: 149.14, exchangeRate: 0.745707, foreignAmount: 200, atmFeeForeign: 5 });
  });

  it('keeps the typed USD for a withdrawal in a low-value currency', () => {
    const w = setEntryAtmFee({ ...newEntryDraft('withdrawal', 'IDR', DAY), amount: '2000000' }, '50000');
    const d = editStatement(w, 'usd', '79.00');
    expect(d.rate).toBe('0.000039');
    expect(entryPayload(d, false)).toMatchObject({ amountCash: 77.07, exchangeRate: 0.000039, foreignAmount: 2000000, atmFeeForeign: 50000 });
    const byRate = editStatement(w, 'rate', '0.000039');
    expect(entryPayload(byRate, false)).toMatchObject({ amountCash: 78, exchangeRate: 0.000039 });
  });

  it('clears the statement side when the currency changes', () => {
    const d = editStatement(sgdLunch(), 'usd', '13.72');
    expect(setEntryCurrency(d, 'THB')).toMatchObject({ currency: 'THB', chargedUsd: '', rate: '', usdSource: null });
  });

  it('is pending while a foreign amount has no rate', () => {
    expect(isUsdPending(sgdLunch())).toBe(true);
    expect(isUsdPending(editStatement(sgdLunch(), 'usd', '13.72'))).toBe(false);
    expect(isUsdPending({ ...sgdLunch(), currency: 'USD' })).toBe(false);
    expect(isUsdPending({ ...sgdLunch(), amount: '' })).toBe(false);
  });
});

describe('setEntryKind', () => {
  it('swaps the default item and drops fields the other kind lacks', () => {
    const d = { ...newEntryDraft('expense', 'SGD', DAY), points: '500', loyaltyProgram: { id: 'lp' }, tipAmount: '3' };
    const w = setEntryKind(d, 'withdrawal');
    expect(w).toMatchObject({ kind: 'withdrawal', item: 'ATM withdrawal', points: '', loyaltyProgram: null, tipAmount: '' });
    expect(setEntryKind({ ...w, atmFee: '5' }, 'expense')).toMatchObject({ item: '', atmFee: '' });
    expect(setEntryKind({ ...d, item: 'DBS' }, 'withdrawal').item).toBe('DBS');
  });
});

describe('refund defaults', () => {
  it('follow the payment method until the user changes a select', () => {
    const d = applyRefundDefaults(sgdLunch(), method({ refundsFxFees: true, refundsAtmFees: true }));
    expect(d.refunds).toEqual({ fx: 'expected', atm: 'expected', bank: 'none' });
    const touched = setRefund(d, 'fx', 'none');
    expect(applyRefundDefaults(touched, method({ refundsFxFees: true, refundsBankFees: true })).refunds)
      .toEqual({ fx: 'none', atm: 'none', bank: 'expected' });
    expect(applyRefundDefaults(touched, null).refunds).toEqual({ fx: 'none', atm: 'none', bank: 'none' });
  });
});

describe('refund defaults on an existing row', () => {
  const stored = (over = {}) => makeTransaction({
    foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: 0.745652, amountCash: 13.72, rateSource: 'entered', paymentMethodId: 'visa', ...over,
  });

  it('keep stored statuses when the payment method changes', () => {
    const d = entryDraftFromTransaction(stored({ fxFeeCash: 0.41, fxFeeRefund: 'refunded', bankFeeCash: 0.5, bankFeeRefund: 'none' }));
    expect(applyRefundDefaults(d, method({ refundsFxFees: false, refundsBankFees: true })).refunds)
      .toEqual({ fx: 'refunded', atm: 'none', bank: 'none' });
    expect(applyRefundDefaults(d, method({ refundsFxFees: true })).refunds.fx).toBe('refunded');
  });

  it('keep a stored status on a fee that has none', () => {
    const d = entryDraftFromTransaction(stored({ fxFeeCash: 0.41, fxFeeRefund: 'none' }));
    expect(applyRefundDefaults(d, method({ refundsFxFees: true })).refunds.fx).toBe('none');
  });

  it('still default a fee that was 0 and is still untouched', () => {
    const d = entryDraftFromTransaction(stored());
    expect(applyRefundDefaults(d, method({ refundsFxFees: true })).refunds.fx).toBe('expected');
  });
});

describe('entryDraftError', () => {
  it('blocks only what can never be reconciled later', () => {
    const empty = newEntryDraft('expense', 'SGD', DAY);
    expect(entryDraftError(empty)).toBe('Enter the vendor');
    expect(entryDraftError({ ...empty, item: 'Hawker' })).toBe('Choose a category');
    expect(entryDraftError({ ...empty, item: 'Hawker', categoryId: 'food' })).toBe('Enter the amount');
    expect(entryDraftError(sgdLunch())).toBeNull();
    expect(entryDraftError({ ...sgdLunch(), amount: '-1' })).toBe('Amounts must be 0 or more');
    expect(entryDraftError({ ...sgdLunch(), tipAmount: '-1' })).toBe('Amounts must be 0 or more');
    expect(entryDraftError({ ...sgdLunch(), fxFee: '-1' })).toBe('Fees must be 0 or more');
    expect(entryDraftError({ ...sgdLunch(), points: '1.5' })).toBe('Points must be a whole number');
    expect(entryDraftError({ ...sgdLunch(), points: '500' })).toBe('Choose the loyalty program for these points');
  });

  it('checks withdrawals and tips', () => {
    const w = newEntryDraft('withdrawal', 'SGD', DAY);
    expect(entryDraftError(w)).toBe('Enter the amount withdrawn');
    expect(entryDraftError({ ...w, item: ' ' })).toBe('Enter a description');
    expect(entryDraftError({ ...w, amount: '200', atmFee: '-5' })).toBe('Fees must be 0 or more');
    const tip = { ...newEntryDraft('expense', 'SGD', DAY), parentId: 'p' };
    expect(entryDraftError(tip)).toBe('Enter the amount');
    expect(entryDraftError({ ...tip, amount: '3' })).toBeNull();
  });
});

describe('entryPayload', () => {
  it('saves a foreign expense with USD pending', () => {
    expect(entryPayload(sgdLunch(), false)).toEqual({
      kind: 'expense', transactionDate: DAY, amountCash: 0, amountPoints: 0, loyaltyProgramId: null, paymentMethodId: 'visa', notes: null,
      foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null,
      fxFeeCash: 0, bankFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null, fxFeeRefund: 'none', bankFeeRefund: 'none', needsAttention: false, reconciled: false,
      item: 'Hawker', categoryId: 'food', includedTip: null,
    });
  });

  it('saves a USD expense and a reconciled foreign one', () => {
    expect(entryPayload({ ...sgdLunch(), currency: 'USD', amount: '12.5' }, false))
      .toMatchObject({ amountCash: 12.5, foreignCurrency: null, foreignAmount: null, exchangeRate: null });
    const d = { ...editStatement(sgdLunch(), 'usd', '13.72'), fxFee: '0.41', refunds: { fx: 'expected' as const, atm: 'none' as const, bank: 'none' as const } };
    expect(entryPayload(d, false)).toMatchObject({ amountCash: 13.72, exchangeRate: 0.745652, fxFeeCash: 0.41, fxFeeRefund: 'expected' });
  });

  it('sends the tip by mode on create, and only the included tip on edit', () => {
    const d = { ...sgdLunch(), tipAmount: '3' };
    expect(entryPayload(d, false)).toMatchObject({ includedTip: 3 });
    expect(entryPayload(d, false)).not.toHaveProperty('tip');
    expect(entryPayload({ ...d, tipMode: 'separate' }, false)).toMatchObject({ includedTip: null, tip: { amount: 3, paidWith: 'separate' } });
    expect(entryPayload({ ...d, tipMode: 'cash' }, false)).toMatchObject({ tip: { amount: 3, paidWith: 'cash' } });
    const edit = entryPayload({ ...d, tipMode: 'separate' }, true);
    expect(edit).toMatchObject({ includedTip: 3 });
    expect(edit).not.toHaveProperty('tip');
    expect(edit).not.toHaveProperty('kind');
  });

  it('creates a tip with its parent and never sends item or category for it', () => {
    const tip = { ...newEntryDraft('expense', 'SGD', DAY), parentId: 'p', item: 'Grab', categoryId: 'food', amount: '3' };
    const created = entryPayload(tip, false);
    expect(created).toMatchObject({ kind: 'expense', parentTransactionId: 'p', foreignAmount: 3 });
    expect(created).not.toHaveProperty('item');
    expect(created).not.toHaveProperty('categoryId');
    expect(entryPayload(tip, true)).not.toHaveProperty('parentTransactionId');
  });

  it('saves a withdrawal without sending a mode', () => {
    const w = { ...newEntryDraft('withdrawal', 'SGD', DAY), amount: '200', atmFee: '5', refunds: { fx: 'none' as const, atm: 'expected' as const, bank: 'none' as const } };
    const p = entryPayload(w, false);
    expect(p).toMatchObject({
      kind: 'withdrawal', item: 'ATM withdrawal', amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: null,
      atmFeeForeign: 5, atmFeeRefund: 'expected',
    });
    expect(p).not.toHaveProperty('withdrawalMode');
    expect(p).not.toHaveProperty('categoryId');
  });

  it('sends the manual needs-attention flag', () => {
    expect(entryPayload({ ...sgdLunch(), needsAttention: true }, true)).toMatchObject({ needsAttention: true });
  });
});

describe('entryDraftFromTransaction', () => {
  it('reads a reconciled foreign expense and opens the statement', () => {
    const t = makeTransaction({
      item: 'Hawker', foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: 0.745652, amountCash: 13.72, rateSource: 'entered',
      includedTip: 2, fxFeeCash: 0.41, fxFeeRefund: 'expected', needsAttentionManual: true, paymentMethodId: 'visa',
    });
    expect(entryDraftFromTransaction(t)).toMatchObject({
      kind: 'expense', item: 'Hawker', currency: 'SGD', amount: '18.4', tipAmount: '2', chargedUsd: '13.72', rate: '0.745652',
      usdSource: 'usd', fxFee: '0.41', refunds: { fx: 'expected', atm: 'none', bank: 'none' }, needsAttention: true, statementOpen: true,
      paymentMethod: { id: 'visa' },
    });
  });

  it('leaves a cash-rate row and a pending row unpriced', () => {
    const cash = makeTransaction({ foreignCurrency: 'SGD', foreignAmount: 30, exchangeRate: 0.745, amountCash: 22.35, rateSource: 'cash' });
    expect(entryDraftFromTransaction(cash)).toMatchObject({ amount: '30', chargedUsd: '', rate: '', usdSource: null, statementOpen: false });
    const pending = makeTransaction({ foreignCurrency: 'SGD', foreignAmount: 18.4, amountCash: 0, usdPending: true });
    expect(entryDraftFromTransaction(pending)).toMatchObject({ amount: '18.4', rate: '' });
  });

  it('reads a withdrawal, deriving its charge from the stored USD', () => {
    const w = makeTransaction({
      kind: 'withdrawal', item: 'ATM withdrawal', withdrawalMode: 'spend', foreignCurrency: 'SGD', foreignAmount: 200, atmFeeForeign: 5,
      exchangeRate: 0.7457, amountCash: 149.14, rateSource: 'entered',
    });
    expect(entryDraftFromTransaction(w)).toMatchObject({
      kind: 'withdrawal', amount: '200', atmFee: '5', rate: '0.7457', chargedUsd: '152.87', usdSource: 'usd', withdrawalMode: 'spend',
    });
  });

  it('reads a USD row and a tip row', () => {
    expect(entryDraftFromTransaction(makeTransaction())).toMatchObject({ currency: 'USD', amount: '10', statementOpen: false });
    expect(entryDraftFromTransaction(makeTransaction({ parentTransactionId: 'p' })).parentId).toBe('p');
  });
});

describe('edit round-trip', () => {
  it('reproduces a reconciled foreign expense', () => {
    const t = makeTransaction({
      item: 'Hawker', categoryId: 'food', foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: 0.745652, amountCash: 13.72,
      rateSource: 'entered', paymentMethodId: 'visa',
    });
    expect(entryPayload(entryDraftFromTransaction(t), true)).toMatchObject({ amountCash: 13.72, exchangeRate: 0.745652, foreignAmount: 18.4 });
  });

  it('reproduces a low-value-currency withdrawal and shows the charged USD', () => {
    const t = makeTransaction({
      kind: 'withdrawal', item: 'ATM withdrawal', withdrawalMode: 'track', foreignCurrency: 'IDR', foreignAmount: 2000000, atmFeeForeign: 50000,
      exchangeRate: 0.000039, amountCash: 77.07, rateSource: 'entered',
    });
    const d = entryDraftFromTransaction(t);
    expect(d).toMatchObject({ chargedUsd: '79.00', rate: '0.000039', usdSource: 'usd' });
    expect(entryPayload(d, true)).toMatchObject({ amountCash: 77.07, exchangeRate: 0.000039, foreignAmount: 2000000, atmFeeForeign: 50000 });
  });
});
