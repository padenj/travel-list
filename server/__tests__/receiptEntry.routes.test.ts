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

  it('marks a transaction reconciled and back, keeping the first reconciled time', async () => {
    const created = await t.post('/transactions', { kind: 'expense', item: 'Lunch', categoryId: food, amountCash: 10 });
    expect(created.body.reconciled).toBe(false);
    const on = await t.patch(`/transactions/${created.body.id}`, { reconciled: true });
    expect(on.body).toMatchObject({ reconciled: true, amountCash: 10 });
    const again = await t.patch(`/transactions/${created.body.id}`, { notes: 'x' });
    expect(again.body.reconciled).toBe(true);
    const off = await t.patch(`/transactions/${created.body.id}`, { reconciled: false });
    expect(off.body.reconciled).toBe(false);
    expect((await t.patch(`/transactions/${created.body.id}`, { reconciled: 'yes' })).status).toBe(400);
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

describe('cash on hand', () => {
  const cashId = async () => (await t.api.get('/payment-methods')).body.find((m: Row) => m.isCash).id;

  it('tracks withdrawals and cash spending per currency', async () => {
    const visa = await t.paymentMethod('Visa');
    const cash = await cashId();
    await t.post('/transactions', {
      kind: 'withdrawal', item: 'ATM withdrawal', paymentMethodId: visa, foreignCurrency: 'SGD', foreignAmount: 200, amountCash: 149,
      exchangeRate: 0.745, transactionDate: '2027-03-01',
    });
    await t.post('/transactions', {
      kind: 'expense', item: 'Hawker', categoryId: food, paymentMethodId: cash, foreignCurrency: 'SGD', foreignAmount: 12.5, amountCash: 0,
      transactionDate: '2027-03-02',
    });
    await t.post('/transactions', { kind: 'expense', item: 'Taxi', categoryId: food, paymentMethodId: cash, amountCash: 20, transactionDate: '2027-03-02' });
    const res = await t.get('/cash');
    expect(res.status).toBe(200);
    expect(res.body.map((b: Row) => [b.currency, b.balance])).toEqual([['SGD', 187.5], ['USD', -20]]);
    expect(res.body[0].history.map((l: Row) => l.label)).toEqual(['ATM withdrawal', 'Hawker']);
  });

  it('sets and replaces the starting amount, and removes it', async () => {
    const first = await t.put('/cash/sgd/start', { amount: 50, exchangeRate: 0.74, date: '2027-03-01' });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ currency: 'SGD', balance: 50, start: { amount: 50, exchangeRate: 0.74, date: '2027-03-01' } });
    const second = await t.put('/cash/SGD/start', { amount: 80, date: '2027-03-01' });
    expect(second.body).toMatchObject({ balance: 80, start: { amount: 80, exchangeRate: null } });
    expect((await t.del(`/cash/entries/${second.body.start.entryId}`)).status).toBe(204);
    expect((await t.get('/cash')).body.map((b: Row) => b.currency)).toEqual(['USD']);
    expect((await t.del('/cash/entries/nope')).status).toBe(404);
    const bad = await t.put('/cash/dollars/start', { amount: 1, date: '2027-03-01' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Currency must be a 3-letter code');
  });

  it('records a shortfall as unrecorded spending and a surplus as a correction', async () => {
    await t.put('/cash/SGD/start', { amount: 100, exchangeRate: 0.74, date: '2027-03-01' });
    const short = await t.post('/cash/SGD/count', { counted: 90, date: '2027-03-03' });
    expect(short.status).toBe(200);
    expect(short.body).toMatchObject({ balance: { currency: 'SGD', balance: 90 }, createdEntryId: null });
    const spent = (await t.get('/transactions')).body.find((x: Row) => x.id === short.body.createdTransactionId);
    expect(spent).toMatchObject({
      item: 'Unrecorded cash spending', categoryName: 'Other', foreignAmount: 10, paymentMethodIsCash: true,
      exchangeRate: 0.74, amountCash: 7.4, rateSource: 'cash', transactionDate: '2027-03-03',
    });
    const over = await t.post('/cash/SGD/count', { counted: 95, date: '2027-03-04' });
    expect(over.body).toMatchObject({ balance: { balance: 95 }, createdTransactionId: null, createdEntryId: expect.any(String) });
    const same = await t.post('/cash/SGD/count', { counted: 95, date: '2027-03-04' });
    expect(same.body).toMatchObject({ createdTransactionId: null, createdEntryId: null });
  });

  it('asks for a category when the family has no active Other', async () => {
    await t.seed.db.run(`UPDATE expense_categories SET archived_at = datetime('now') WHERE lower(name) = 'other'`);
    await t.put('/cash/USD/start', { amount: 100, date: '2027-03-01' });
    const res = await t.post('/cash/USD/count', { counted: 60, date: '2027-03-02' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Choose a category for the unrecorded spending');
    const ok = await t.post('/cash/USD/count', { counted: 60, date: '2027-03-02', categoryId: food });
    expect(ok.body.balance.balance).toBe(60);
  });

  it("is closed to other families", async () => {
    const res = await t.api.get(`/trips/${t.tripId}/cash`, await t.otherFamilyAuth());
    expect(res.status).toBe(403);
  });
});

describe('GET /api/expense-vendors', () => {
  it('lists distinct vendors from manual expenses, newest first', async () => {
    const visa = await t.paymentMethod('Visa');
    const add = (body: Row) => t.post('/transactions', { kind: 'expense', categoryId: food, amountCash: 5, ...body });
    await add({ item: 'grab' });
    await add({ item: 'Hawker' });
    await add({ item: 'Grab ', paymentMethodId: visa, tip: { amount: 1, paidWith: 'separate' } });
    await t.post('/transactions', { kind: 'withdrawal', item: 'ATM withdrawal', amountCash: 100 });
    await t.post('/cash/USD/count', { counted: 90, date: '2027-03-01' });

    const res = await t.api.get('/expense-vendors');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { name: 'Grab', categoryId: food, paymentMethodId: visa, count: 2, lastUsedAt: expect.any(String) },
      { name: 'Hawker', categoryId: food, paymentMethodId: null, count: 1, lastUsedAt: expect.any(String) },
    ]);

    await t.seed.db.run(`UPDATE payment_methods SET archived_at = datetime('now') WHERE id = ?`, [visa]);
    expect((await t.api.get('/expense-vendors')).body[0].paymentMethodId).toBeNull();
    expect((await t.api.get('/expense-vendors', await t.otherFamilyAuth())).body).toEqual([]);
  });
});

describe('trip estimated rates', () => {
  it('sets, lists, applies and clears an estimated rate', async () => {
    const created = await t.post('/transactions', {
      kind: 'expense', item: 'Hawker', categoryId: food, foreignCurrency: 'SGD', foreignAmount: 10, amountCash: 0, transactionDate: '2027-03-02',
    });
    expect((await t.put('/estimated-rates/sgd', { rate: 0.75 })).body).toEqual([{ currency: 'SGD', rate: 0.75 }]);
    expect((await t.get('/estimated-rates')).body).toEqual([{ currency: 'SGD', rate: 0.75 }]);
    const rows = (await t.get('/transactions')).body;
    expect(rows[0]).toMatchObject({ id: created.body.id, estimatedUsd: 7.5, cost: 7.5, needsAttention: true });
    expect((await t.del('/estimated-rates/SGD')).status).toBe(204);
    expect((await t.get('/estimated-rates')).body).toEqual([]);
  });

  it('rejects a rate that is not positive', async () => {
    expect((await t.put('/estimated-rates/SGD', { rate: 0 })).status).toBe(400);
    expect((await t.put('/estimated-rates/SG', { rate: 1 })).status).toBe(400);
  });
});
