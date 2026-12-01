import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('activity bookings', () => {
  let t: TripApp;
  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });
  afterEach(async () => {
    await t.closeDb();
  });

  async function legacyActivity(): Promise<string> {
    const { TripElementRepository } = await import('../repositories/tripElementRepository');
    const el = await new TripElementRepository().createElement(t.tripId, {
      elementType: 'activity', name: 'Old', typeSpecificData: { startDate: '2027-01-01' },
    } as any);
    return el.id;
  }

  it('books one activity with no travelers', async () => {
    const id = await legacyActivity();
    const res = await t.post('/bookings', { elementIds: [id], confirmationNumber: 'R1' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ elementIds: [id], travelerIds: [], status: 'booked' });
  });

  it('accepts per-person prices for an activity booking', async () => {
    const id = await legacyActivity();
    const dad = await t.traveler('Dad');
    const res = await t.post('/bookings', { elementIds: [id], travelerIds: [dad], journeyPrices: [{ elementId: id, priceCash: 40 }] });
    expect(res.status).toBe(201);
    expect(res.body.dueAtBookingCash).toBe(40);
  });

  it('rejects a booking mixing an activity with a flight', async () => {
    const id = await legacyActivity();
    const flight = await t.flight();
    const dad = await t.traveler('Dad');
    const res = await t.post('/bookings', { elementIds: [id, flight], travelerIds: [dad] });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('A booking covers flights only, exactly one stay, exactly one car rental or exactly one activity');
  });

  it('rejects a second booking for the same activity', async () => {
    const res = await t.activity();
    const second = await t.post('/bookings', { elementIds: [res.body.id] });
    expect(second.status).toBe(400);
    expect(second.body.error).toBe('This activity already has a booking');
  });

  it('rejects repointing a booking at an activity that already has one', async () => {
    const first = await t.activity();
    const second = await t.activity();
    const booking = await t.stayBooking(first.body.id);
    const res = await t.patch(`/bookings/${booking.id}`, { elementIds: [second.body.id] });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('This activity already has a booking');
  });

  it('rejects adding a second activity to an activity booking', async () => {
    const res = await t.activity();
    const other = await legacyActivity();
    const link = await t.post(`/bookings/${res.body.bookingId}/elements`, { elementId: other });
    expect(link.status).toBe(400);
    expect(link.body.error).toBe('A booking covers flights only, exactly one stay, exactly one car rental or exactly one activity');
  });

  it('marks a planned activity booked with a first payment', async () => {
    const res = await t.activity({}, { status: 'planned', dueAtBookingCash: 120 });
    const book = await t.post(`/bookings/${res.body.bookingId}/book`, { firstTransaction: { transactionDate: '2026-12-01' } });
    expect(book.status).toBe(200);
    expect(book.body).toMatchObject({ status: 'booked', actualTotalCash: 120 });
  });

  it('allows clearing activity travelers through the lifecycle routes', async () => {
    const dad = await t.traveler('Dad');
    const res = await t.activity({}, { status: 'planned', travelerIds: [dad] });
    const book = await t.post(`/bookings/${res.body.bookingId}/book`, { travelerIds: [] });
    expect(book.status).toBe(200);
    expect(book.body.travelerIds).toEqual([]);
  });

  it('will not restore a cancelled booking when the activity has another one', async () => {
    const res = await t.activity();
    const first = res.body.bookingId;
    await t.post(`/bookings/${first}/cancel`, { cancelledAt: '2026-12-02' });
    expect((await t.post('/bookings', { elementIds: [res.body.id] })).status).toBe(201);
    const undo = await t.post(`/bookings/${first}/uncancel`);
    expect(undo.status).toBe(409);
    expect(undo.body.error).toBe('This activity already has a booking');
  });
});
