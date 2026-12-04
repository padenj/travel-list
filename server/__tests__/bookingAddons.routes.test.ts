// server/__tests__/bookingAddons.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

const PROTECTION = { label: 'Trip Protection Plus', priceCash: 68.44 };

describe('flight booking add-ons', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  async function family() {
    const flight = await t.flight('MNL → DEN');
    const people = [await t.traveler('Dad'), await t.traveler('Mom'), await t.traveler('Kid 1'), await t.traveler('Kid 2')];
    return { flight, people };
  }

  async function expediaBooking(extra: Record<string, unknown> = {}) {
    const { flight, people } = await family();
    const res = await t.post('/bookings', {
      elementIds: [flight], travelerIds: people,
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', advertisedPriceCash: 725,
      journeyPrices: [{ elementId: flight, priceCash: 724.99 }],
      addons: [{ label: ' Trip Protection Plus ', priceCash: 68.44 }],
      ...extra,
    });
    return { res, flight, people };
  }

  it('stores the booking site, references, advertised price and add-ons, and adds them for every traveler', async () => {
    const { res } = await expediaBooking();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', advertisedPriceCash: 725,
      addons: [PROTECTION], dueAtBookingCash: 3173.72,
    });
  });

  it('returns an empty add-on list for bookings without add-ons', async () => {
    const { flight, people } = await family();
    const res = await t.post('/bookings', { elementIds: [flight], travelerIds: people, journeyPrices: [{ elementId: flight, priceCash: 100 }] });
    expect(res.body.addons).toEqual([]);
    expect(res.body.dueAtBookingCash).toBe(400);
  });

  it('replaces add-ons on PATCH and keeps them when the request leaves them out', async () => {
    const { res } = await expediaBooking();
    const id = res.body.id;
    const kept = await t.patch(`/bookings/${id}`, { notes: 'Window seats' });
    expect(kept.body.addons).toEqual([PROTECTION]);
    const replaced = await t.patch(`/bookings/${id}`, { addons: [{ label: 'Bags', priceCash: 35 }, PROTECTION] });
    expect(replaced.status).toBe(200);
    expect(replaced.body.addons).toEqual([{ label: 'Bags', priceCash: 35 }, PROTECTION]);
    expect(replaced.body.dueAtBookingCash).toBe(3313.72);
    const cleared = await t.patch(`/bookings/${id}`, { addons: [] });
    expect(cleared.body.addons).toEqual([]);
    expect(cleared.body.dueAtBookingCash).toBe(2899.96);
  });

  it('re-derives dues with the new traveler count', async () => {
    const { res, people } = await expediaBooking();
    const updated = await t.patch(`/bookings/${res.body.id}`, { travelerIds: people.slice(0, 3) });
    expect(updated.body.dueAtBookingCash).toBe(2380.29);
  });

  it('counts add-ons on a booking without per-person prices', async () => {
    const { flight, people } = await family();
    const res = await t.post('/bookings', { elementIds: [flight], travelerIds: people.slice(0, 2), addons: [PROTECTION] });
    expect(res.status).toBe(201);
    expect(res.body.dueAtBookingCash).toBe(136.88);
  });

  it('records a first payment of the add-on-inclusive total', async () => {
    const { res } = await expediaBooking({ firstTransaction: { transactionDate: '2026-12-01' } });
    expect(res.status).toBe(201);
    expect(res.body.actualTotalCash).toBe(3173.72);
  });

  it('rejects invalid add-ons and add-ons on a stay', async () => {
    const { flight, people } = await family();
    const bad = await t.post('/bookings', { elementIds: [flight], travelerIds: people, addons: [{ label: '', priceCash: 5 }] });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Each add-on needs a name');
    const stay = await t.stay({ status: 'booked' });
    const stayBooking = await t.stayBooking(stay.body.id);
    const onStay = await t.patch(`/bookings/${stayBooking.id}`, { addons: [PROTECTION] });
    expect(onStay.status).toBe(400);
    expect(onStay.body.error).toBe('Add-ons are only for flight bookings');
  });

  it('deletes add-ons with the booking', async () => {
    const { res } = await expediaBooking();
    expect((await t.del(`/bookings/${res.body.id}`)).status).toBe(204);
    const { getDb } = await import('../db');
    const db = await getDb();
    expect(await db.get('SELECT COUNT(*) AS n FROM booking_addons')).toEqual({ n: 0 });
  });

  it('keeps typed dues when a booking without prices is created with an empty add-on list', async () => {
    const { flight, people } = await family();
    const res = await t.post('/bookings', { elementIds: [flight], travelerIds: people, dueAtBookingCash: 500, addons: [] });
    expect(res.status).toBe(201);
    expect(res.body.dueAtBookingCash).toBe(500);
  });

  it('keeps typed dues on an empty add-on PATCH, replaces them with add-ons, and re-derives when the last add-on is cleared', async () => {
    const { flight, people } = await family();
    const created = await t.post('/bookings', { elementIds: [flight], travelerIds: people, dueAtBookingCash: 500 });
    const id = created.body.id;
    const noop = await t.patch(`/bookings/${id}`, { addons: [] });
    expect(noop.status).toBe(200);
    expect(noop.body.dueAtBookingCash).toBe(500);
    const added = await t.patch(`/bookings/${id}`, { addons: [PROTECTION] });
    expect(added.body.dueAtBookingCash).toBe(273.76);
    const cleared = await t.patch(`/bookings/${id}`, { addons: [] });
    expect(cleared.body.dueAtBookingCash).toBeNull();
  });

  it('rejects add-on changes on a cancelled booking', async () => {
    const { res } = await expediaBooking();
    expect((await t.post(`/bookings/${res.body.id}/cancel`, { cancelledAt: '2027-01-05' })).status).toBe(200);
    const edited = await t.patch(`/bookings/${res.body.id}`, { addons: [PROTECTION] });
    expect(edited.status).toBe(400);
    expect(edited.body.error).toBe('A cancelled booking cannot be edited');
  });

  it('re-derives add-on dues when a traveler is removed from a booking without prices', async () => {
    const { flight, people } = await family();
    const created = await t.post('/bookings', { elementIds: [flight], travelerIds: people, addons: [PROTECTION] });
    expect(created.body.dueAtBookingCash).toBe(273.76);
    const removed = await t.del(`/bookings/${created.body.id}/travelers/${people[3]}`);
    expect(removed.status).toBeLessThan(300);
    const after = await t.get(`/bookings/${created.body.id}`);
    expect(after.body.dueAtBookingCash).toBe(205.32);
  });

  it('rebooks with add-ons and a first payment of the add-on-inclusive total', async () => {
    const { res, flight } = await expediaBooking();
    const rebooked = await t.post(`/bookings/${res.body.id}/rebook`, {
      cancel: { cancelledAt: '2026-12-02' },
      booking: {
        bookingSite: 'Expedia', journeyPrices: [{ elementId: flight, priceCash: 700 }], addons: [PROTECTION],
        firstTransaction: { transactionDate: '2026-12-02' },
      },
    });
    expect(rebooked.status).toBe(201);
    expect(rebooked.body).toMatchObject({ bookingSite: 'Expedia', addons: [PROTECTION], dueAtBookingCash: 3073.76, actualTotalCash: 3073.76 });
  });

  it('keeps a planned booking\'s add-ons when marking it as booked', async () => {
    const { res } = await expediaBooking({ status: 'planned', confirmationNumber: null });
    const booked = await t.post(`/bookings/${res.body.id}/book`, { confirmationNumber: 'PRABC1', firstTransaction: { transactionDate: '2026-12-02' } });
    expect(booked.status).toBe(200);
    expect(booked.body).toMatchObject({ status: 'booked', addons: [PROTECTION], actualTotalCash: 3173.72 });
  });

  it('pays the reduced total when marking booked while clearing the add-ons', async () => {
    const { res } = await expediaBooking({ status: 'planned', confirmationNumber: null });
    const booked = await t.post(`/bookings/${res.body.id}/book`, { addons: [], firstTransaction: { transactionDate: '2026-12-02' } });
    expect(booked.status).toBe(200);
    expect(booked.body).toMatchObject({ addons: [], dueAtBookingCash: 2899.96, actualTotalCash: 2899.96 });
  });

  it('rejects invalid add-ons when rebooking', async () => {
    const { res } = await expediaBooking();
    const bad = await t.post(`/bookings/${res.body.id}/rebook`, { cancel: { cancelledAt: '2026-12-02' }, booking: { addons: [{ label: 'Bags', priceCash: -5 }] } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Add-on amounts must be 0 or more');
  });
});
