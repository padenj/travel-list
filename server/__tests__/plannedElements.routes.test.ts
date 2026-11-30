import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('planned elements routes', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  describe('planned stays', () => {
    it('creates a stay with a planned booking', async () => {
      const res = await t.stay({ status: 'planned', dueAtBookingCash: 300 });
      expect(res.status).toBe(201);
      expect(await t.stayBooking(res.body.id)).toMatchObject({ status: 'planned', dueAtBookingCash: 300 });
    });

    it('rejects payments on planned stays and unknown statuses', async () => {
      const paid = await t.stay({ status: 'planned', dueAtBookingCash: 300 }, { firstTransaction: { transactionDate: '2027-01-01' } });
      expect(paid.status).toBe(400);
      expect(paid.body.error).toBe('Planned bookings cannot record a payment');
      const bad = await t.stay({ status: 'cancelled' });
      expect(bad.status).toBe(400);
      expect(bad.body.error).toBe("Status must be 'planned' or 'booked'");
    });

    it('blocks booking edits on a cancelled stay but allows stay edits', async () => {
      const stay = await t.stay({ confirmationNumber: 'H1' });
      const booking = await t.stayBooking(stay.body.id);
      await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      const edit = await t.put(`/elements/${stay.body.id}`, { booking: { confirmationNumber: 'H2' } });
      expect(edit.status).toBe(400);
      expect(edit.body.error).toBe('A cancelled booking cannot be edited');
      expect((await t.put(`/elements/${stay.body.id}`, { name: 'Casa Azul' })).status).toBe(200);
      expect((await t.get('/bookings')).body).toHaveLength(1);
    });
  });

  describe('dismiss and restore', () => {
    it('dismisses planned stays and flights without bookings, and restores them', async () => {
      const stay = await t.stay({ status: 'planned' });
      const dismissed = await t.post(`/elements/${stay.body.id}/dismiss`);
      expect(dismissed.status).toBe(200);
      expect(dismissed.body.dismissedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const restored = await t.post(`/elements/${stay.body.id}/restore`);
      expect(restored.status).toBe(200);
      expect(restored.body.dismissedAt).toBeNull();
      const flight = await t.flight();
      expect((await t.post(`/elements/${flight}/dismiss`)).status).toBe(200);
    });

    it('409 when the element has a booked booking', async () => {
      const stay = await t.stay({ confirmationNumber: 'H1' });
      const res = await t.post(`/elements/${stay.body.id}/dismiss`);
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Cancel the booking before marking this as not booking');
    });

    it('clears the dismissal when a cancelled stay is restored', async () => {
      const stay = await t.stay({ confirmationNumber: 'H1' });
      const booking = await t.stayBooking(stay.body.id);
      await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      expect((await t.post(`/elements/${stay.body.id}/dismiss`)).status).toBe(200);
      expect((await t.post(`/bookings/${booking.id}/uncancel`)).status).toBe(200);
      expect((await t.get(`/elements/${stay.body.id}`)).body.dismissedAt).toBeNull();
    });

    it('clears the dismissal when a booked booking is created for a dismissed flight', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      await t.post(`/elements/${flight}/dismiss`);
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], status: 'booked' });
      expect(created.status).toBe(201);
      expect((await t.get(`/elements/${flight}`)).body.dismissedAt).toBeNull();
    });

    it('keeps the dismissal when a planned booking is created', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      await t.post(`/elements/${flight}/dismiss`);
      await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], status: 'planned' });
      expect((await t.get(`/elements/${flight}`)).body.dismissedAt).toMatch(/^\d{4}-/);
    });

    it('404 for unknown elements', async () => {
      expect((await t.post('/elements/nope/dismiss')).status).toBe(404);
      expect((await t.post('/elements/nope/restore')).status).toBe(404);
    });
  });

  describe('duplicate', () => {
    it('copies the stay, rooms and price fields into a planned booking', async () => {
      const dad = await t.traveler('Dad');
      const stay = await t.post('/elements', {
        elementType: 'hotel', name: 'Casa', notes: 'Near beach',
        typeSpecificData: { checkInDate: '2027-01-01', checkOutDate: '2027-01-04', address: '1 Main', amenities: ['pool'] },
        booking: {
          confirmationNumber: 'H1', siteItineraryNumber: 'IT9', notes: 'Original confirmation X', bookingSite: 'Expedia', dueAtBookingCash: 300, dueLaterCash: 40,
          refundability: 'free', cancelBy: '2026-12-30', coupons: [{ code: 'SAVE', savingsCash: 10 }],
        },
        firstTransaction: { transactionDate: '2026-12-01' },
      });
      await t.post(`/elements/${stay.body.id}/rooms`, { roomType: 'suite', beds: [{ type: 'king', count: 1 }], travelerIds: [dad] });

      const res = await t.post(`/elements/${stay.body.id}/duplicate`);
      expect(res.status).toBe(201);
      expect(res.body.id).not.toBe(stay.body.id);
      expect(res.body).toMatchObject({ name: 'Casa', notes: 'Near beach' });
      expect(res.body.hotelDetails).toMatchObject({ checkInDate: '2027-01-01', checkOutDate: '2027-01-04', address: '1 Main', amenities: ['pool'] });
      expect(res.body.rooms).toHaveLength(1);
      expect(res.body.rooms[0]).toMatchObject({ roomType: 'suite', travelerIds: [dad] });

      const copy = await t.stayBooking(res.body.id);
      expect(copy).toMatchObject({
        status: 'planned', bookingSite: 'Expedia', dueAtBookingCash: 300, dueLaterCash: 40, refundability: 'free', cancelBy: '2026-12-30',
        confirmationNumber: null, siteItineraryNumber: null, notes: null, coupons: [], actualTotalCash: 0,
      });
    });

    it('400 for flights', async () => {
      const flight = await t.flight();
      const res = await t.post(`/elements/${flight}/duplicate`);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Only stays and car rentals can be duplicated');
    });
  });
});
