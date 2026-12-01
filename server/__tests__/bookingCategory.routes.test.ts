import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('booking categories', () => {
  let t: TripApp;
  let cat: (name: string) => string;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
    const list = (await t.api.get('/expense-categories?includeArchived=1')).body as Array<{ id: string; name: string }>;
    cat = (name: string) => list.find(c => c.name === name)!.id;
  });

  afterEach(async () => { await t.closeDb(); });

  const activityBooking = async (kind: string, booking: Record<string, unknown> = {}) => {
    const res = await t.activity({ kind }, booking);
    expect(res.status).toBe(201);
    return t.stayBooking(res.body.id);
  };

  it('defaults activity bookings by kind', async () => {
    expect((await activityBooking('ticket')).categoryId).toBe(cat('Tickets'));
    expect((await activityBooking('tour')).categoryId).toBe(cat('Activities / Entertainment'));
    expect((await activityBooking('reservation')).categoryId).toBe(cat('Food'));
  });

  it('leaves the category empty when the default was archived', async () => {
    await t.api.patch(`/expense-categories/${cat('Tickets')}`, { archived: true });
    expect((await activityBooking('ticket')).categoryId).toBeNull();
  });

  it('takes a chosen category and lets it change or clear', async () => {
    const booking = await activityBooking('ticket', { categoryId: cat('Gas') });
    expect(booking.categoryId).toBe(cat('Gas'));
    expect((await t.patch(`/bookings/${booking.id}`, { categoryId: cat('Food') })).body.categoryId).toBe(cat('Food'));
    expect((await t.patch(`/bookings/${booking.id}`, { notes: 'x' })).body.categoryId).toBe(cat('Food'));
    expect((await t.patch(`/bookings/${booking.id}`, { categoryId: null })).body.categoryId).toBeNull();
  });

  it('shows a cleared activity category as Uncategorized in the ledger', async () => {
    const res = await t.activity({}, { dueAtBookingCash: 40 }, { firstTransaction: { transactionDate: '2027-01-01' } });
    const booking = await t.stayBooking(res.body.id);
    await t.patch(`/bookings/${booking.id}`, { categoryId: null });
    expect((await t.get('/transactions')).body[0]).toMatchObject({ categoryId: null, categoryName: 'Uncategorized' });
  });

  it('rejects Cash withdrawal and unknown categories on activities', async () => {
    const a = await t.activity({}, { categoryId: cat('Cash withdrawal') });
    expect(a).toMatchObject({ status: 400, body: { error: 'Unknown category' } });
    const b = await t.activity({}, { categoryId: 'nope' });
    expect(b).toMatchObject({ status: 400, body: { error: 'Unknown category' } });
  });

  it('rejects a category on flights, stays and car rentals', async () => {
    const flight = await t.post('/bookings', { elementIds: [await t.flight()], travelerIds: [await t.traveler()], categoryId: cat('Food') });
    expect(flight).toMatchObject({ status: 400, body: { error: 'Category is set automatically for this booking' } });
    const stay = await t.stay({ categoryId: cat('Food') });
    expect(stay).toMatchObject({ status: 400, body: { error: 'Category is set automatically for this booking' } });
    const car = await t.car({ categoryId: cat('Food') });
    expect(car.status).toBe(400);
    const ok = await t.post('/bookings', { elementIds: [await t.flight('G')], travelerIds: [await t.traveler('Mom')] });
    expect(ok.body.categoryId).toBeNull();
  });

  it('keeps the category on a rebook', async () => {
    const booking = await activityBooking('ticket', { categoryId: cat('Gas') });
    const res = await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-06' }, booking: {} });
    expect(res.status).toBe(201);
    expect(res.body.categoryId).toBe(cat('Gas'));
  });

  it('keeps an archived category on a rebook when it is sent explicitly', async () => {
    const booking = await activityBooking('ticket', { categoryId: cat('Gas') });
    await t.api.patch(`/expense-categories/${cat('Gas')}`, { archived: true });
    const res = await t.post(`/bookings/${booking.id}/rebook`, {
      cancel: { cancelledAt: '2027-01-06' }, booking: { categoryId: cat('Gas') },
    });
    expect(res.status).toBe(201);
    expect(res.body.categoryId).toBe(cat('Gas'));
  });

  it('still rejects an archived category on a rebook that was not the replaced one', async () => {
    const booking = await activityBooking('ticket', { categoryId: cat('Gas') });
    await t.api.patch(`/expense-categories/${cat('Food')}`, { archived: true });
    const res = await t.post(`/bookings/${booking.id}/rebook`, {
      cancel: { cancelledAt: '2027-01-06' }, booking: { categoryId: cat('Food') },
    });
    expect(res).toMatchObject({ status: 400, body: { error: 'Unknown category' } });
  });

  it('clears the category when an activity booking is re-linked to a flight', async () => {
    const custom = (await t.api.post('/expense-categories', { name: 'Souvenirs' })).body.id;
    const booking = await activityBooking('ticket', { categoryId: custom });
    expect((await t.api.del(`/expense-categories/${custom}`)).status).toBe(409);
    const res = await t.patch(`/bookings/${booking.id}`, { elementIds: [await t.flight()], travelerIds: [await t.traveler()] });
    expect(res.status).toBe(200);
    expect(res.body.categoryId).toBeNull();
    expect((await t.get('/bookings')).body.find((b: { id: string }) => b.id === booking.id).categoryId).toBeNull();
    expect((await t.api.del(`/expense-categories/${custom}`)).status).toBe(204);
  });
});
