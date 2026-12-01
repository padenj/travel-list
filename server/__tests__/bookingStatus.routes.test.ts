import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('booking routes: status and journey prices', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  const cancelDirectly = async (id: string) => {
    const { BookingRepository } = await import('../repositories/bookingRepository');
    await new BookingRepository().setStatus(id, 'cancelled', '2027-01-05');
  };

  describe('POST /bookings', () => {
    it('creates planned bookings; defaults to booked', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const planned = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], status: 'planned' });
      expect(planned.status).toBe(201);
      expect(planned.body.status).toBe('planned');
      const other = await t.flight('G', '2027-01-02');
      expect((await t.post('/bookings', { elementIds: [other], travelerIds: [dad] })).body.status).toBe('booked');
    });

    it('rejects bad status and payments on planned bookings', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const bad = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], status: 'cancelled' });
      expect(bad.status).toBe(400);
      expect(bad.body.error).toBe("Status must be 'planned' or 'booked'");
      const paid = await t.post('/bookings', {
        elementIds: [flight], travelerIds: [dad], status: 'planned', dueAtBookingCash: 10, firstTransaction: { transactionDate: '2027-01-01' },
      });
      expect(paid.status).toBe(400);
      expect(paid.body.error).toBe('Planned bookings cannot record a payment');
    });

    it('stores journey prices and pays the first transaction from them', async () => {
      const [out, back] = [await t.flight('Out'), await t.flight('Back', '2027-01-08')];
      const [dad, kid] = [await t.traveler('Dad'), await t.traveler('Kid')];
      const res = await t.post('/bookings', {
        elementIds: [out, back], travelerIds: [dad, kid],
        journeyPrices: [
          { elementId: out, priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: kid, priceCash: 5.6, pricePoints: 0 }] },
          { elementId: back, priceCash: 5.6, pricePoints: 10500 },
        ],
        firstTransaction: { transactionDate: '2027-01-01' },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ dueAtBookingCash: 22.4, dueAtBookingPoints: 33000, actualTotalCash: 22.4, actualTotalPoints: 33000 });
      expect(res.body.journeyPrices).toHaveLength(2);
    });

    it('validates journey prices', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const stranger = await t.traveler('Stranger');
      const res = await t.post('/bookings', {
        elementIds: [flight], travelerIds: [dad],
        journeyPrices: [{ elementId: flight, priceCash: 1, travelerPrices: [{ participantId: stranger, priceCash: 0 }] }],
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Price is for a traveler who is not on this booking');
      const stay = await t.stay();
      const stayBooking = await t.stayBooking(stay.body.id);
      const onStay = await t.patch(`/bookings/${stayBooking.id}`, { journeyPrices: [] });
      expect(onStay.status).toBe(400);
      expect(onStay.body.error).toBe('Prices per person are only for flights and activities');
    });

    it('rejects journey prices for a flight that is not on the booking', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const other = await t.flight('G', '2027-01-02');
      const res = await t.post('/bookings', {
        elementIds: [flight], travelerIds: [dad], journeyPrices: [{ elementId: other, priceCash: 1 }],
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Price is for a flight that is not on this booking');
    });
  });

  describe('PATCH /bookings/:id', () => {
    it('updates journey prices and dues', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], journeyPrices: [{ elementId: flight, priceCash: 100 }] });
      const res = await t.patch(`/bookings/${created.body.id}`, { journeyPrices: [{ elementId: flight, priceCash: 80 }] });
      expect(res.status).toBe(200);
      expect(res.body.dueAtBookingCash).toBe(80);
    });

    it('rejects status changes', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad] });
      const res = await t.patch(`/bookings/${created.body.id}`, { status: 'booked' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Use the booking actions to change status');
    });

    it('only allows notes on cancelled bookings', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad] });
      await cancelDirectly(created.body.id);
      const notes = await t.patch(`/bookings/${created.body.id}`, { notes: 'Fee waived' });
      expect(notes.status).toBe(200);
      expect(notes.body.notes).toBe('Fee waived');
      const other = await t.patch(`/bookings/${created.body.id}`, { confirmationNumber: 'X' });
      expect(other.status).toBe(400);
      expect(other.body.error).toBe('A cancelled booking cannot be edited');
      const mom = await t.traveler('Mom');
      expect((await t.post(`/bookings/${created.body.id}/travelers`, { participantId: mom })).status).toBe(400);
      expect((await t.del(`/bookings/${created.body.id}/travelers/${dad}`)).status).toBe(400);
      const flight2 = await t.flight('G', '2027-01-02');
      expect((await t.post(`/bookings/${created.body.id}/elements`, { elementId: flight2 })).status).toBe(400);
      expect((await t.del(`/bookings/${created.body.id}/elements/${flight}`)).status).toBe(400);
    });

    it('recomputes dues when travelers and journey prices change together', async () => {
      const [flight, dad, mom] = [await t.flight(), await t.traveler('Dad'), await t.traveler('Mom')];
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], journeyPrices: [{ elementId: flight, priceCash: 100 }] });
      expect(created.body.dueAtBookingCash).toBe(100);
      const res = await t.patch(`/bookings/${created.body.id}`, {
        travelerIds: [dad, mom],
        journeyPrices: [{ elementId: flight, priceCash: 100, travelerPrices: [{ participantId: mom, priceCash: 60 }] }],
      });
      expect(res.status).toBe(200);
      expect(res.body.travelerIds.sort()).toEqual([dad, mom].sort());
      expect(res.body.dueAtBookingCash).toBe(160);
    });

    it('leaves legacy dues alone when only travelers change', async () => {
      const [flight, dad, mom] = [await t.flight(), await t.traveler('Dad'), await t.traveler('Mom')];
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], dueAtBookingCash: 250, dueAtBookingPoints: 1000 });
      expect(created.body.journeyPrices).toEqual([]);
      const res = await t.patch(`/bookings/${created.body.id}`, { travelerIds: [dad, mom] });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ dueAtBookingCash: 250, dueAtBookingPoints: 1000 });
      expect(res.body.travelerIds).toHaveLength(2);
    });

    it('still accepts transactions on a cancelled booking', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const created = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], dueAtBookingCash: 100 });
      await t.post(`/bookings/${created.body.id}/transactions`, { amountCash: 100, transactionDate: '2027-01-01' });
      await cancelDirectly(created.body.id);
      const res = await t.post(`/bookings/${created.body.id}/transactions`, { kind: 'refund', amountCash: 40, transactionDate: '2027-01-06' });
      expect(res.status).toBe(201);
      expect(res.body.kind).toBe('refund');
      expect(res.body.amountCash).toBe(40);
      expect((await t.get(`/bookings/${created.body.id}`)).body).toMatchObject({ refundedCash: 40, actualTotalCash: 60 });
    });
  });
});
