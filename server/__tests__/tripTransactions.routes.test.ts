// server/__tests__/tripTransactions.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('/api/trips/:tripId/transactions', () => {
  let t: TripApp;
  let food: string;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
    food = (await t.api.get('/expense-categories')).body.find((c: { name: string }) => c.name === 'Food').id;
  });

  afterEach(async () => { await t.closeDb(); });

  it('adds, lists, edits and deletes a manual expense', async () => {
    const created = await t.post('/transactions', {
      kind: 'expense', item: 'Tacos', categoryId: food, amountCash: 12.5, transactionDate: '2027-03-02', paymentMethodName: 'Visa',
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ label: 'Tacos', categoryName: 'Food', cost: 12.5, paymentMethodNickname: 'Visa' });

    const edited = await t.patch(`/transactions/${created.body.id}`, { amountCash: 13, notes: 'tip' });
    expect(edited.body).toMatchObject({ amountCash: 13, notes: 'tip', item: 'Tacos' });

    expect((await t.get('/transactions')).body.map((x: { id: string }) => x.id)).toEqual([created.body.id]);
    expect((await t.del(`/transactions/${created.body.id}`)).status).toBe(204);
    expect((await t.get('/transactions')).body).toEqual([]);
  });

  it('includes booking payments, labelled and categorised by the booking', async () => {
    const stay = await t.stay({ dueAtBookingCash: 300 }, { firstTransaction: { transactionDate: '2027-03-01' } });
    const rows = (await t.get('/transactions')).body;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'payment', label: 'Casa', categoryName: 'Lodging', categorySource: 'booking', elementId: stay.body.id, cost: 300 });

    const res = await t.patch(`/transactions/${rows[0].id}`, { item: 'Hotel' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Booking transactions take their name and category from the booking');
    expect((await t.patch(`/transactions/${rows[0].id}`, { notes: 'deposit' })).body.notes).toBe('deposit');
    const category = await t.patch(`/transactions/${rows[0].id}`, { categoryId: food });
    expect(category.status).toBe(400);
    expect(category.body.error).toBe('Category is set automatically for this booking');
  });

  it("changes an activity booking's category from its payment", async () => {
    await t.activity({}, { dueAtBookingCash: 40 }, { firstTransaction: { transactionDate: '2027-01-01' } });
    const [row] = (await t.get('/transactions')).body;
    expect(row).toMatchObject({ categorySource: 'booking', categoryEditable: true });
    const res = await t.patch(`/transactions/${row.id}`, { categoryId: food });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ categoryId: food, categoryName: 'Food' });
  });

  it('only creates expenses and withdrawals', async () => {
    const res = await t.post('/transactions', { kind: 'payment', item: 'X', categoryId: food, amountCash: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("kind must be 'expense' or 'withdrawal'");
  });

  it('rejects categories and payment methods from another family', async () => {
    const other = await t.otherFamilyAuth();
    const theirFood = (await t.api.get('/expense-categories', other)).body.find((c: { name: string }) => c.name === 'Food').id;
    const theirCard = (await t.api.post('/payment-methods', { nickname: 'Theirs' }, other)).body.id;
    const a = await t.post('/transactions', { kind: 'expense', item: 'X', categoryId: theirFood, amountCash: 1 });
    expect(a.body.error).toBe('Unknown category');
    const b = await t.post('/transactions', { kind: 'expense', item: 'X', categoryId: food, amountCash: 1, paymentMethodId: theirCard });
    expect(b.body.error).toBe('Unknown payment method');
    expect((await t.api.get(`/trips/${t.tripId}/transactions`, other)).status).toBe(403);
  });

  it('returns 404 for a transaction on another trip', async () => {
    const { TripRepository } = await import('../repositories/tripRepository');
    const { TransactionRepository } = await import('../repositories/transactionRepository');
    const otherTrip = await new TripRepository().createTrip(t.seed.familyId, { name: 'Other', startDate: '2027-05-01', endDate: '2027-05-02' });
    const theirs = await new TransactionRepository().addTripTransaction(otherTrip.id, { kind: 'expense', item: 'X', categoryId: food, amountCash: 1 });
    expect((await t.patch(`/transactions/${theirs.id}`, { amountCash: 2 })).status).toBe(404);
    expect((await t.del(`/transactions/${theirs.id}`)).status).toBe(404);
  });

  it('accepts the new fields on booking transaction routes', async () => {
    const stay = await t.stay({ dueAtBookingCash: 300 });
    const booking = await t.stayBooking(stay.body.id);
    const res = await t.post(`/bookings/${booking.id}/transactions`, {
      amountCash: 108.24, foreignCurrency: 'EUR', foreignAmount: 100, exchangeRate: 1.0824, fxFeeCash: 3.25,
      amountPoints: 5000, loyaltyProgramName: 'World of Hyatt',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ foreignCurrency: 'EUR', cost: 111.49, loyaltyProgramName: 'World of Hyatt' });
  });
});
