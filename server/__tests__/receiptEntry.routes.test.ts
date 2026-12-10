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
