import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('activity element routes', () => {
  let t: TripApp;
  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });
  afterEach(async () => {
    await t.closeDb();
  });

  it('creates a ticket with its details and a booked booking', async () => {
    const dad = await t.traveler('Dad');
    const mom = await t.traveler('Mom');
    const res = await t.activity(
      { startTime: '19:30', endTime: '22:00', locationName: 'Richard Rodgers Theatre', address: '226 W 46th St', quantity: 2,
        sourceType: 'website', website: 'https://hamilton.example' },
      { bookingSite: 'Ticketmaster', confirmationNumber: 'TM-1', travelerIds: [dad, mom], dueAtBookingCash: 398 },
      { notes: 'Row F' },
    );
    expect(res.status).toBe(201);
    expect(res.body.notes).toBe('Row F');
    expect(res.body.activityDetails).toEqual({
      kind: 'ticket', locationName: 'Richard Rodgers Theatre', address: '226 W 46th St', startDate: '2027-05-08', startTime: '19:30',
      endDate: null, endTime: '22:00', durationValue: null, durationUnit: null, quantity: 2, sourceType: 'website',
      website: 'https://hamilton.example',
    });
    const booking = await t.stayBooking(res.body.id);
    expect(res.body.bookingId).toBe(booking.id);
    expect(booking).toMatchObject({ status: 'booked', bookingSite: 'Ticketmaster', confirmationNumber: 'TM-1', dueAtBookingCash: 398 });
    expect([...booking.travelerIds].sort()).toEqual([dad, mom].sort());
    expect((await t.get(`/elements/${res.body.id}`)).body.activityDetails.kind).toBe('ticket');
  });

  it('creates a reservation with no price as a booked booking with nothing due', async () => {
    const res = await t.activity({ kind: 'reservation', startTime: '20:00', quantity: 4 }, { bookingSite: 'OpenTable' });
    expect(res.status).toBe(201);
    const booking = await t.stayBooking(res.body.id);
    expect(booking).toMatchObject({
      status: 'booked', travelerIds: [], dueAtBookingCash: null, dueAtBookingPoints: null, dueLaterCash: null, actualTotalCash: 0,
    });
  });

  it('creates a planned activity', async () => {
    const res = await t.activity({}, { status: 'planned', advertisedPriceCash: 120 });
    expect(res.status).toBe(201);
    expect(await t.stayBooking(res.body.id)).toMatchObject({ status: 'planned', advertisedPriceCash: 120 });
  });

  it('derives due at booking from per-person prices and keeps the amount due on the tour', async () => {
    const dad = await t.traveler('Dad');
    const mom = await t.traveler('Mom');
    const res = await t.activity(
      { kind: 'tour', startDate: '2027-05-10', endDate: '2027-05-13', durationValue: 4, durationUnit: 'days' },
      {
        travelerIds: [dad, mom],
        journeyPrices: [{ elementId: '__self__', priceCash: 750, travelerPrices: [{ participantId: mom, priceCash: 700 }] }],
        dueLaterCash: 100, dueLaterNotes: 'Porter tips',
      },
    );
    expect(res.status).toBe(201);
    const booking = await t.stayBooking(res.body.id);
    expect(booking).toMatchObject({ dueAtBookingCash: 1450, dueLaterCash: 100, dueLaterNotes: 'Porter tips' });
    expect(booking.journeyPrices).toEqual([{
      elementId: res.body.id, priceCash: 750, pricePoints: null,
      travelerPrices: [{ participantId: mom, priceCash: 700, pricePoints: null }],
    }]);
  });

  it('records a first payment from the per-person total', async () => {
    const dad = await t.traveler('Dad');
    const mom = await t.traveler('Mom');
    const res = await t.activity(
      {}, { travelerIds: [dad, mom], journeyPrices: [{ elementId: '__self__', priceCash: 60 }] },
      { firstTransaction: { transactionDate: '2026-12-01' } },
    );
    expect(res.status).toBe(201);
    expect(await t.stayBooking(res.body.id)).toMatchObject({ dueAtBookingCash: 120, actualTotalCash: 120 });
  });

  it('rejects a first payment on a planned activity', async () => {
    const res = await t.activity({}, { status: 'planned' }, { firstTransaction: { transactionDate: '2026-12-01' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Planned bookings cannot record a payment');
  });

  it.each([
    [{ kind: 'concert' }, 'Kind must be ticket, reservation or tour'],
    [{ startDate: undefined }, 'Start date is required'],
    [{ startDate: '05/08/2027' }, 'Start date must be YYYY-MM-DD'],
    [{ startTime: '7pm' }, 'Times must be HH:MM'],
    [{ endDate: '2027-05-07' }, "End date can't be before the start date"],
    [{ startTime: '20:00', endTime: '19:00' }, "End time can't be before the start time"],
    [{ durationValue: 0, durationUnit: 'hours' }, 'Duration must be more than 0'],
    [{ durationValue: 1.5, durationUnit: 'days' }, 'Days must be a whole number'],
    [{ durationValue: 2 }, 'Duration unit must be hours or days'],
    [{ quantity: 0 }, 'Quantity must be a whole number, 1 or more'],
    [{ sourceType: 'fax' }, 'Source must be direct, website, app, phone or other'],
  ])('rejects %o on create', async (patch, message) => {
    const res = await t.activity(patch);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
  });

  it('requires a name', async () => {
    const res = await t.activity({}, {}, { name: '' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Name is required');
  });

  it('rejects bad travelers', async () => {
    expect((await t.activity({}, { travelerIds: ['nope'] })).status).toBe(404);
    expect((await t.activity({}, { travelerIds: 'dad' })).body.error).toBe('travelerIds must be an array');
    const dad = await t.traveler('Dad');
    expect((await t.activity({}, { travelerIds: [dad, dad] })).body.error).toBe('travelerIds must not repeat');
  });

  it('updates details partially against the stored dates', async () => {
    const res = await t.activity({ endDate: '2027-05-09' });
    const bad = await t.put(`/elements/${res.body.id}`, { typeSpecificData: { startDate: '2027-05-10' } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("End date can't be before the start date");
    const ok = await t.put(`/elements/${res.body.id}`, { name: 'Hamilton (matinee)', typeSpecificData: { startTime: '14:00', quantity: 3 } });
    expect(ok.status).toBe(200);
    expect(ok.body.name).toBe('Hamilton (matinee)');
    expect(ok.body.activityDetails).toMatchObject({ startDate: '2027-05-08', endDate: '2027-05-09', startTime: '14:00', quantity: 3 });
    const blankName = await t.put(`/elements/${res.body.id}`, { name: ' ' });
    expect(blankName.body.error).toBe('Name is required');
  });

  it('updates travelers and per-person prices, then switches back to a single total', async () => {
    const dad = await t.traveler('Dad');
    const mom = await t.traveler('Mom');
    const res = await t.activity({}, { travelerIds: [dad], journeyPrices: [{ elementId: '__self__', priceCash: 750 }], dueLaterCash: 50 });
    const id = res.body.id;
    const more = await t.put(`/elements/${id}`, { booking: { travelerIds: [dad, mom], journeyPrices: [{ elementId: '__self__', priceCash: 750 }] } });
    expect(more.status).toBe(200);
    expect(await t.stayBooking(id)).toMatchObject({ dueAtBookingCash: 1500, dueLaterCash: 50 });
    const byId = await t.put(`/elements/${id}`, { booking: { journeyPrices: [{ elementId: id, priceCash: 700 }] } });
    expect(byId.status).toBe(200);
    expect(await t.stayBooking(id)).toMatchObject({ dueAtBookingCash: 1400 });
    const total = await t.put(`/elements/${id}`, { booking: { journeyPrices: [], dueAtBookingCash: 1300 } });
    expect(total.status).toBe(200);
    const booking = await t.stayBooking(id);
    expect(booking).toMatchObject({ dueAtBookingCash: 1300, dueLaterCash: 50, journeyPrices: [] });
  });

  it('rejects per-person prices for another element', async () => {
    const dad = await t.traveler('Dad');
    const flight = await t.flight();
    const res = await t.activity({}, { travelerIds: [dad], journeyPrices: [{ elementId: flight, priceCash: 1 }] });
    expect(res.status).toBe(400);
  });

  it('rejects status changes through PUT and edits to a cancelled booking', async () => {
    const res = await t.activity();
    const id = res.body.id;
    const status = await t.put(`/elements/${id}`, { booking: { status: 'planned' } });
    expect(status.status).toBe(400);
    expect(status.body.error).toBe('Use the booking actions to change status');
    await t.post(`/bookings/${res.body.bookingId}/cancel`, { cancelledAt: '2026-12-02' });
    const edit = await t.put(`/elements/${id}`, { booking: { confirmationNumber: 'X' } });
    expect(edit.status).toBe(400);
    expect(edit.body.error).toBe('A cancelled booking cannot be edited');
    expect((await t.put(`/elements/${id}`, { name: 'Still here' })).status).toBe(200);
  });

  it('creates the booking on the first booking update of an activity saved before bookings', async () => {
    const { TripElementRepository } = await import('../repositories/tripElementRepository');
    const el = await new TripElementRepository().createElement(t.tripId, {
      elementType: 'activity', name: 'Old', typeSpecificData: { startDate: '2027-01-01' },
    } as any);
    expect(el.bookingId).toBeNull();
    const res = await t.put(`/elements/${el.id}`, { booking: { confirmationNumber: 'X1' } });
    expect(res.status).toBe(200);
    expect(res.body.bookingId).toBeTruthy();
    expect(await t.stayBooking(el.id)).toMatchObject({ id: res.body.bookingId, confirmationNumber: 'X1', status: 'booked' });
  });
});
