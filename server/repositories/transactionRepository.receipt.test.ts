import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { TransactionRepository, TransactionInput } from './transactionRepository';
import { ExpenseCategoryRepository } from './expenseCategoryRepository';
import { PaymentMethodRepository } from './paymentMethodRepository';
import { BookingRepository } from './bookingRepository';

describe('TransactionRepository — receipt-first entry', () => {
  let repo: TransactionRepository;
  let familyId: string;
  let tripId: string;
  let food: string;
  let other: string;
  let visa: string;
  let cash: string;

  const expense = (extra: TransactionInput = {}) =>
    repo.addTripTransaction(tripId, { kind: 'expense', item: 'Hawker', categoryId: food, amountCash: 10, ...extra });
  const sgd = (amount: number, extra: TransactionInput = {}) =>
    expense({ amountCash: 0, foreignCurrency: 'SGD', foreignAmount: amount, ...extra });
  const withdrawal = (extra: TransactionInput = {}) =>
    repo.addTripTransaction(tripId, { kind: 'withdrawal', item: 'ATM withdrawal', paymentMethodId: visa, ...extra });
  const flag = async (sql: string) => (await getDb()).run(`UPDATE payment_methods SET ${sql} WHERE id = ?`, [visa]);

  beforeEach(async () => {
    const db = await getDb();
    repo = new TransactionRepository();
    familyId = uuidv4();
    tripId = uuidv4();
    await db.run(`INSERT INTO families (id, name, created_at, updated_at) VALUES (?, 'F', datetime('now'), datetime('now'))`, [familyId]);
    await db.run(
      `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
       VALUES (?, ?, 'T', '2026-12-10', '2026-12-20', datetime('now'), datetime('now'))`,
      [tripId, familyId]
    );
    const categories = await new ExpenseCategoryRepository().list(familyId);
    food = categories.find(c => c.name === 'Food')!.id;
    other = categories.find(c => c.name === 'Other')!.id;
    const methods = new PaymentMethodRepository();
    visa = (await methods.create(familyId, 'Visa')).id;
    cash = (await methods.list(familyId)).find(m => m.isCash)!.id;
  });

  afterEach(async () => { await closeDb(); });

  describe('estimated USD', () => {
    const rated = (amount: number, usd: number, date: string) =>
      sgd(amount, { amountCash: usd, exchangeRate: usd / amount, transactionDate: date });

    it('includes pending rows at the nearest entered rate but keeps them flagged', async () => {
      await rated(10, 7, '2026-12-10');
      await rated(10, 8, '2026-12-18');
      const t = await sgd(10, { transactionDate: '2026-12-17' });
      expect(t).toMatchObject({
        usdPending: true, needsAttention: true, estimatedRate: 0.8, estimatedRateSource: 'nearby', estimatedUsd: 8, cost: 8, amountCash: 0,
      });
    });

    it('falls back to the trip estimate, and stays at 0 without one', async () => {
      const t = await sgd(10);
      expect(t).toMatchObject({ estimatedUsd: null, estimatedRateSource: null, cost: 0 });
      await (await getDb()).run(`INSERT INTO trip_estimated_rates (trip_id, currency, rate) VALUES (?, 'SGD', 0.5)`, [tripId]);
      expect((await repo.getTransactionById(t.id))!).toMatchObject({ estimatedRate: 0.5, estimatedRateSource: 'trip', estimatedUsd: 5, cost: 5, needsAttention: true });
    });

    it('stops estimating once the real USD is entered', async () => {
      await (await getDb()).run(`INSERT INTO trip_estimated_rates (trip_id, currency, rate) VALUES (?, 'SGD', 0.5)`, [tripId]);
      const t = await sgd(10);
      expect(await repo.updateTransaction(t.id, { amountCash: 7, exchangeRate: 0.7 })).toMatchObject({
        estimatedUsd: null, estimatedRateSource: null, cost: 7, needsAttention: false,
      });
    });
  });

  describe('USD pending', () => {
    it('saves a foreign receipt without USD and flags it', async () => {
      expect(await sgd(18.4)).toMatchObject({
        amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4, exchangeRate: null, usdPending: true,
        pendingForeign: { currency: 'SGD', amount: 18.4 }, rateSource: null, needsAttention: true, needsAttentionManual: false, cost: 0,
      });
    });

    it('clears itself once the USD amount is entered', async () => {
      const t = await sgd(18.4);
      expect(await repo.updateTransaction(t.id, { amountCash: 13.72, exchangeRate: 0.745652 })).toMatchObject({
        usdPending: false, pendingForeign: null, rateSource: 'entered', needsAttention: false, cost: 13.72,
      });
    });

    it('keeps a manual flag until it is cleared', async () => {
      const t = await expense({ needsAttention: true });
      expect(t).toMatchObject({ needsAttention: true, needsAttentionManual: true });
      expect((await repo.updateTransaction(t.id, { notes: 'x' })).needsAttention).toBe(true);
      expect((await repo.updateTransaction(t.id, { needsAttention: false })).needsAttention).toBe(false);
      await expect(expense({ needsAttention: 'yes' })).rejects.toThrow('needsAttention must be true or false');
    });

    it('still requires USD on booking rows, which take no tips or ATM fees', async () => {
      const booking = (await new BookingRepository().createBooking(tripId, { elementIds: [], travelerIds: [] })).id;
      await expect(repo.addTransaction(booking, { amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 18.4 }))
        .rejects.toThrow('Transaction must have a non-zero amountCash or amountPoints');
      await expect(repo.addTransaction(booking, { amountCash: 5, includedTip: 1 })).rejects.toThrow('Booking transactions have no tips or ATM fees');
    });
  });

  describe('withdrawals', () => {
    it('are created tracking cash and keep their mode', async () => {
      const w = await withdrawal({ amountCash: 100 });
      expect(w.withdrawalMode).toBe('track');
      await expect(withdrawal({ amountCash: 100, withdrawalMode: 'spend' })).rejects.toThrow('New withdrawals always track cash');
      await expect(repo.updateTransaction(w.id, { withdrawalMode: 'spend' })).rejects.toThrow("Withdrawal mode can't change");
      expect((await repo.updateTransaction(w.id, { withdrawalMode: 'track', notes: 'ok' })).notes).toBe('ok');
    });

    it('price the ATM fee at the withdrawal rate and count it in the cost', async () => {
      // $152.71 charged for SGD 200 withdrawn + SGD 5 ATM fee → rate 0.744927.
      const w = await withdrawal({
        foreignCurrency: 'SGD', foreignAmount: 200, atmFeeForeign: 5, exchangeRate: 0.744927, amountCash: 148.99, bankFeeCash: 5,
      });
      expect(w).toMatchObject({ atmFeeForeign: 5, atmFeeCash: 3.72, bankFeeCash: 5, cost: 8.72, usdPending: false });
    });

    it('can be pending; the pending amount includes the ATM fee', async () => {
      const w = await withdrawal({ amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 200, atmFeeForeign: 5 });
      expect(w).toMatchObject({ usdPending: true, pendingForeign: { currency: 'SGD', amount: 205 }, atmFeeCash: null, cost: 0, needsAttention: true });
    });

    it('treat the ATM fee as USD on a USD withdrawal; expenses have none', async () => {
      expect(await withdrawal({ amountCash: 100, atmFeeForeign: 3 })).toMatchObject({ atmFeeCash: 3, cost: 3 });
      await expect(expense({ atmFeeForeign: 3 })).rejects.toThrow('Only a cash withdrawal has an ATM fee');
    });
  });

  describe('cash rate', () => {
    it('prices a Cash-paid foreign expense at the withdrawal rate', async () => {
      await withdrawal({ foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.745, amountCash: 149, transactionDate: '2026-12-14' });
      expect(await sgd(30, { paymentMethodId: cash, transactionDate: '2026-12-15' })).toMatchObject({
        amountCash: 22.35, exchangeRate: 0.745, rateSource: 'cash', usdPending: false, needsAttention: false, cost: 22.35,
      });
    });

    it('falls back to the starting cash rate, prefers any withdrawal, else stays pending', async () => {
      const early = await sgd(10, { paymentMethodId: cash, transactionDate: '2026-12-10' });
      expect(early.usdPending).toBe(true);
      await (await getDb()).run(
        `INSERT INTO trip_cash_entries (id, trip_id, currency, kind, amount, exchange_rate, entry_date) VALUES ('s1', ?, 'SGD', 'start', 50, 0.74, '2026-12-09')`,
        [tripId]
      );
      expect(await repo.getTransactionById(early.id)).toMatchObject({ exchangeRate: 0.74, amountCash: 7.4, rateSource: 'cash' });
      await withdrawal({ foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.75, amountCash: 150, transactionDate: '2026-12-12' });
      expect(await repo.getTransactionById(early.id)).toMatchObject({ exchangeRate: 0.75, amountCash: 7.5 });
    });

    it('lets a typed rate win and ignores other payment methods', async () => {
      await withdrawal({ foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.745, amountCash: 149, transactionDate: '2026-12-14' });
      expect(await sgd(30, { paymentMethodId: cash, exchangeRate: 0.8, amountCash: 24 })).toMatchObject({ exchangeRate: 0.8, rateSource: 'entered' });
      expect((await sgd(30, { paymentMethodId: visa })).usdPending).toBe(true);
    });

    it('goes back to pending when the payment method stops being Cash', async () => {
      await withdrawal({ foreignCurrency: 'SGD', foreignAmount: 200, exchangeRate: 0.745, amountCash: 149, transactionDate: '2026-12-14' });
      const t = await sgd(30, { paymentMethodId: cash, transactionDate: '2026-12-15' });
      expect(t.rateSource).toBe('cash');
      expect(await repo.updateTransaction(t.id, { paymentMethodId: visa })).toMatchObject({
        amountCash: 0, exchangeRate: null, rateSource: null, usdPending: true, needsAttention: true, estimatedRateSource: 'nearby', cost: 22.35,
      });
    });
  });

  describe('fee refunds', () => {
    it('defaults statuses from the payment method and leaves expected or refunded fees out of the cost', async () => {
      await flag('refunds_fx_fees = 1, refunds_atm_fees = 1');
      const t = await expense({ paymentMethodId: visa, fxFeeCash: 0.5, bankFeeCash: 2 });
      expect(t).toMatchObject({ fxFeeRefund: 'expected', bankFeeRefund: 'none', cost: 12, feesAwaitingRefund: { usd: 0.5, foreign: null } });
      expect(await repo.updateTransaction(t.id, { fxFeeRefund: 'refunded' }))
        .toMatchObject({ fxFeeRefund: 'refunded', cost: 12, feesAwaitingRefund: { usd: 0, foreign: null } });
      await expect(repo.updateTransaction(t.id, { bankFeeRefund: 'maybe' })).rejects.toThrow("Refund status must be 'none', 'expected' or 'refunded'");
    });

    it('defaults a fee added later and keeps a status the user set', async () => {
      await flag('refunds_bank_fees = 1');
      const t = await expense({ paymentMethodId: visa, bankFeeRefund: 'none' });
      expect(t.bankFeeRefund).toBe('none');
      expect((await repo.updateTransaction(t.id, { bankFeeCash: 5 })).bankFeeRefund).toBe('expected');
      expect((await repo.updateTransaction(t.id, { bankFeeRefund: 'none' })).bankFeeRefund).toBe('none');
      expect((await repo.updateTransaction(t.id, { bankFeeCash: 6 })).bankFeeRefund).toBe('none');
    });

    it('shows a pending ATM fee awaiting refund in its own currency', async () => {
      await flag('refunds_atm_fees = 1');
      const w = await withdrawal({ amountCash: 0, foreignCurrency: 'SGD', foreignAmount: 200, atmFeeForeign: 5 });
      expect(w.feesAwaitingRefund).toEqual({ usd: 0, foreign: { currency: 'SGD', amount: 5 } });
    });
  });

  describe('tips', () => {
    it('creates a separate-charge tip with its expense, linked both ways', async () => {
      const ride = await expense({ item: 'Grab', paymentMethodId: visa, transactionDate: '2026-12-14', tip: { amount: 2, paidWith: 'separate' } });
      const tip = (await repo.getTransactionsForTrip(tripId)).find(r => r.parentTransactionId === ride.id)!;
      expect(ride.tipTransactionId).toBe(tip.id);
      expect(tip).toMatchObject({
        kind: 'expense', item: 'Grab', label: 'Tip · Grab', categoryId: food, amountCash: 2, paymentMethodId: visa, transactionDate: '2026-12-14',
      });
    });

    it('pays a cash tip from Cash in the receipt currency', async () => {
      const meal = await sgd(40, { paymentMethodId: visa, tip: { amount: 4, paidWith: 'cash' } });
      expect(await repo.getTransactionById(meal.tipTransactionId!))
        .toMatchObject({ paymentMethodId: cash, foreignCurrency: 'SGD', foreignAmount: 4, usdPending: true });
    });

    it('adds a tip later, at most one, never on a tip', async () => {
      const ride = await expense({ item: 'Grab' });
      const tip = await repo.addTripTransaction(tripId, { kind: 'expense', parentTransactionId: ride.id, amountCash: 1.5 });
      expect(tip).toMatchObject({ label: 'Tip · Grab', categoryId: food });
      const addTip = (extra: TransactionInput) => repo.addTripTransaction(tripId, { kind: 'expense', amountCash: 1, ...extra });
      await expect(addTip({ parentTransactionId: ride.id })).rejects.toThrow('This expense already has a tip');
      await expect(addTip({ parentTransactionId: tip.id })).rejects.toThrow("A tip can't have its own tip");
      await expect(addTip({ parentTransactionId: ride.id, item: 'x' })).rejects.toThrow('A tip takes its name and category from its expense');
      await expect(repo.updateTransaction(tip.id, { categoryId: food })).rejects.toThrow('A tip takes its name and category from its expense');
      await expect(addTip({ parentTransactionId: 'nope' })).rejects.toThrow('Unknown expense for the tip');
    });

    it('follows its expense on rename and recategorise, and is deleted with it', async () => {
      const ride = await expense({ item: 'Grab', tip: { amount: 2, paidWith: 'separate' } });
      await repo.updateTransaction(ride.id, { item: 'Grab Car', categoryId: other });
      const tip = (await repo.getTransactionById(ride.tipTransactionId!))!;
      expect(tip).toMatchObject({ item: 'Grab Car', label: 'Tip · Grab Car', categoryId: other });
      await repo.deleteTransaction(tip.id);
      expect((await repo.getTransactionById(ride.id))!.tipTransactionId).toBeNull();
      const again = await repo.addTripTransaction(tripId, { kind: 'expense', parentTransactionId: ride.id, amountCash: 1 });
      await repo.deleteTransaction(ride.id);
      expect(await repo.getTransactionById(again.id)).toBeNull();
    });

    it('validates the nested tip and stores an included tip', async () => {
      await expect(expense({ tip: { amount: 0, paidWith: 'cash' } })).rejects.toThrow('Tip must be more than 0');
      await expect(expense({ tip: { amount: 1, paidWith: 'card' } })).rejects.toThrow("paidWith must be 'separate' or 'cash'");
      const t = await expense();
      await expect(repo.updateTransaction(t.id, { tip: { amount: 1, paidWith: 'cash' } })).rejects.toThrow('A tip can only be added with a new expense');
      expect((await expense({ includedTip: 2.5 })).includedTip).toBe(2.5);
    });

    it('saves nothing when the nested tip cannot be saved', async () => {
      const db = await getDb();
      await db.exec(`CREATE TRIGGER fail_tip BEFORE INSERT ON transactions WHEN NEW.parent_transaction_id IS NOT NULL
        BEGIN SELECT RAISE(ABORT, 'tip failed'); END`);
      await expect(expense({ item: 'Grab', tip: { amount: 2, paidWith: 'separate' } })).rejects.toThrow('tip failed');
      expect(await repo.getTransactionsForTrip(tripId)).toEqual([]);
    });
  });
});
