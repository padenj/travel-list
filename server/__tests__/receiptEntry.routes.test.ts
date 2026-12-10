// server/__tests__/receiptEntry.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

type Row = Record<string, any>;

let t: TripApp;
let food: string;

beforeEach(async () => {
  vi.resetModules();
  t = await makeTripApp();
  food = (await t.api.get('/expense-categories')).body.find((c: Row) => c.name === 'Food').id;
});

afterEach(async () => { await t.closeDb(); });

describe('receipt-first transactions', () => {
  it('saves a receipt without USD and reconciles it later', async () => {
    const created = await t.post('/transactions', {
      kind: 'expense', item: 'Hawker', categoryId: food, foreignCurrency: 'sgd', foreignAmount: 18.4, amountCash: 0, transactionDate: '2027-03-02',
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      foreignCurrency: 'SGD', usdPending: true, needsAttention: true, pendingForeign: { currency: 'SGD', amount: 18.4 },
    });
    const fixed = await t.patch(`/transactions/${created.body.id}`, { amountCash: 13.72, exchangeRate: 0.745652, fxFeeCash: 0.41 });
    expect(fixed.status).toBe(200);
    expect(fixed.body).toMatchObject({ usdPending: false, needsAttention: false, cost: 14.13 });
  });

  it('creates an expense with its tip and deletes them together', async () => {
    const visa = await t.paymentMethod('Visa');
    const ride = await t.post('/transactions', {
      kind: 'expense', item: 'Grab', categoryId: food, amountCash: 12, paymentMethodId: visa, tip: { amount: 2, paidWith: 'separate' },
    });
    expect(ride.status).toBe(201);
    const rows = (await t.get('/transactions')).body;
    expect(rows.map((r: Row) => r.label)).toEqual(['Grab', 'Tip · Grab']);
    expect(rows[1]).toMatchObject({ parentTransactionId: ride.body.id, amountCash: 2, paymentMethodId: visa });
    expect((await t.del(`/transactions/${ride.body.id}`)).status).toBe(204);
    expect((await t.get('/transactions')).body).toEqual([]);
  });

  it('rejects tips and ATM fees on booking rows', async () => {
    await t.stay({ dueAtBookingCash: 300 }, { firstTransaction: { transactionDate: '2027-03-01' } });
    const pay = (await t.get('/transactions')).body[0];
    const res = await t.patch(`/transactions/${pay.id}`, { includedTip: 5 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Booking transactions have no tips or ATM fees');
  });
});

describe('payment method refund settings', () => {
  it('creates, lists and updates the refund flags', async () => {
    const created = await t.api.post('/payment-methods', { nickname: 'Schwab', refundsAtmFees: true });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ refundsFxFees: false, refundsAtmFees: true, refundsBankFees: false });
    const patched = await t.api.patch(`/payment-methods/${created.body.id}`, { refundsFxFees: true });
    expect(patched.body).toMatchObject({ nickname: 'Schwab', refundsFxFees: true, refundsAtmFees: true, refundsBankFees: false });
    const listed = (await t.api.get('/payment-methods')).body.find((m: Row) => m.id === created.body.id);
    expect(listed).toMatchObject({ refundsFxFees: true, refundsAtmFees: true });
    const bad = await t.api.patch(`/payment-methods/${created.body.id}`, { refundsBankFees: 'yes' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Refund settings must be true or false');
  });

  it('keeps the Cash method without refunds', async () => {
    const cash = (await t.api.get('/payment-methods')).body.find((m: Row) => m.isCash);
    expect(cash).toMatchObject({ refundsFxFees: false, refundsAtmFees: false, refundsBankFees: false });
    const res = await t.api.patch(`/payment-methods/${cash.id}`, { refundsAtmFees: true });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("The Cash payment method can't be changed");
  });

  it('clears the refund flags when a method named Cash is adopted as the Cash method', async () => {
    const created = await t.api.post('/payment-methods', { nickname: 'Cash', refundsAtmFees: true });
    expect(created.body.refundsAtmFees).toBe(true);
    const listed = (await t.api.get('/payment-methods')).body.filter((m: Row) => m.isCash);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: created.body.id, refundsFxFees: false, refundsAtmFees: false, refundsBankFees: false });
  });

  it('rejects non-boolean flags on create without creating a row', async () => {
    const res = await t.api.post('/payment-methods', { nickname: 'Amex', refundsFxFees: 'yes' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Refund settings must be true or false');
    const names = (await t.api.get('/payment-methods')).body.map((m: Row) => m.nickname);
    expect(names).not.toContain('Amex');
  });
});

describe('trip default currency', () => {
  it('saves, uppercases and clears it', async () => {
    expect((await t.get('')).body.defaultCurrency).toBeNull();
    const saved = await t.put('', { defaultCurrency: 'sgd' });
    expect(saved.status).toBe(200);
    expect(saved.body.defaultCurrency).toBe('SGD');
    expect((await t.get('')).body.defaultCurrency).toBe('SGD');
    expect((await t.put('', { defaultCurrency: null })).body.defaultCurrency).toBeNull();
    const bad = await t.put('', { defaultCurrency: 'dollars' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('defaultCurrency must be a 3-letter currency code');
  });
});
