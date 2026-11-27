import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('booking lifecycle routes', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  async function paidFlight() {
    const [flight, dad] = [await t.flight(), await t.traveler()];
    const res = await t.post('/bookings', {
      confirmationNumber: 'OLD1', elementIds: [flight], travelerIds: [dad],
      journeyPrices: [{ elementId: flight, priceCash: 480 }], firstTransaction: { transactionDate: '2027-01-01' },
    });
    return { flight, dad, booking: res.body };
  }

  // Planned stays can't be created over the API yet, so flip the status directly.
  async function plannedStay(booking: Record<string, unknown>) {
    const stay = await t.stay(booking);
    const created = await t.stayBooking(stay.body.id);
    const { BookingRepository } = await import('../repositories/bookingRepository');
    await new BookingRepository().setStatus(created.id, 'planned');
    return { stay, planned: await t.stayBooking(stay.body.id) };
  }

  describe('POST /bookings/:id/cancel', () => {
    it('cancels with a refund to a payment method', async () => {
      const { booking } = await paidFlight();
      const method = await t.paymentMethod();
      const res = await t.post(`/bookings/${booking.id}/cancel`, {
        cancelledAt: '2027-01-05', refund: { amountCash: 460, paymentMethodId: method, notes: 'Fee $20' },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 460 });
      const txns = await t.get(`/bookings/${booking.id}/transactions`);
      expect(txns.body.find((x: any) => x.kind === 'refund')).toMatchObject({ amountCash: 460, paymentMethodNickname: 'Visa - 1234' });
    });

    it('rejects bad input, unknown methods, over-refunds and non-booked bookings', async () => {
      const { booking } = await paidFlight();
      expect((await t.post(`/bookings/${booking.id}/cancel`, {})).body.error).toBe('Cancellation date must be YYYY-MM-DD');
      const method = await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05', refund: { amountCash: 1, paymentMethodId: 'nope' } });
      expect(method.status).toBe(400);
      expect(method.body.error).toBe('Unknown payment method');
      const over = await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05', refund: { amountCash: 500 } });
      expect(over.status).toBe(400);
      expect(over.body.error).toBe('Refund is more than was paid');
      await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      const again = await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      expect(again.status).toBe(400);
      expect((await t.post('/bookings/nope/cancel', { cancelledAt: '2027-01-05' })).status).toBe(404);
    });
  });

  describe('POST /bookings/:id/uncancel', () => {
    it('restores, and 409s once rebooked', async () => {
      const { booking } = await paidFlight();
      await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      const restored = await t.post(`/bookings/${booking.id}/uncancel`);
      expect(restored.status).toBe(200);
      expect(restored.body.status).toBe('booked');
      await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-06' }, booking: {} });
      expect((await t.post(`/bookings/${booking.id}/uncancel`)).status).toBe(409);
    });

    it('409s on a traveler conflict', async () => {
      const { booking, flight, dad } = await paidFlight();
      await t.post(`/bookings/${booking.id}/cancel`, { cancelledAt: '2027-01-05' });
      await t.post('/bookings', { elementIds: [flight], travelerIds: [dad] });
      expect((await t.post(`/bookings/${booking.id}/uncancel`)).status).toBe(409);
    });
  });

  describe('POST /bookings/:id/rebook', () => {
    it('rebooks a flight with new prices and a first payment', async () => {
      const { booking, flight, dad } = await paidFlight();
      const res = await t.post(`/bookings/${booking.id}/rebook`, {
        cancel: { cancelledAt: '2027-01-05', refund: { amountCash: 480 } },
        booking: {
          confirmationNumber: 'NEW1', journeyPrices: [{ elementId: flight, priceCash: 420 }],
          firstTransaction: { transactionDate: '2027-01-05' },
        },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        status: 'booked', replacesBookingId: booking.id, confirmationNumber: 'NEW1',
        elementIds: [flight], travelerIds: [dad], actualTotalCash: 420,
      });
      expect((await t.get(`/bookings/${booking.id}`)).body).toMatchObject({ status: 'cancelled', actualTotalCash: 0 });
    });

    it('rebooks a stay with stay fields', async () => {
      const stay = await t.stay({ confirmationNumber: 'H1', dueAtBookingCash: 300, refundability: 'free', cancelBy: '2027-01-01' });
      const old = await t.stayBooking(stay.body.id);
      const res = await t.post(`/bookings/${old.id}/rebook`, {
        cancel: { cancelledAt: '2027-01-05' },
        booking: { confirmationNumber: 'H2', dueAtBookingCash: 250 },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ elementIds: [stay.body.id], travelerIds: [], dueAtBookingCash: 250 });
      expect((await t.get(`/elements/${stay.body.id}`)).body.bookingId).toBe(res.body.id);
    });

    it('validates both parts and rolls back', async () => {
      const { booking, flight } = await paidFlight();
      const stranger = await t.traveler('Stranger');
      const badCancel = await t.post(`/bookings/${booking.id}/rebook`, { cancel: {}, booking: {} });
      expect(badCancel.body.error).toBe('Cancellation date must be YYYY-MM-DD');
      const badPrices = await t.post(`/bookings/${booking.id}/rebook`, {
        cancel: { cancelledAt: '2027-01-05' },
        booking: { journeyPrices: [{ elementId: flight, travelerPrices: [{ participantId: stranger, priceCash: 1 }] }] },
      });
      expect(badPrices.status).toBe(400);
      const nothingDue = await t.post(`/bookings/${booking.id}/rebook`, {
        cancel: { cancelledAt: '2027-01-05' }, booking: { firstTransaction: { transactionDate: '2027-01-05' } },
      });
      expect(nothingDue.status).toBe(400);
      expect(nothingDue.body.error).toBe('Nothing is due at booking');
      const noTravelers = await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-05' }, booking: { travelerIds: [] } });
      expect(noTravelers.status).toBe(400);
      expect(noTravelers.body.error).toBe('At least one travelerId is required');
      expect((await t.get(`/bookings/${booking.id}`)).body.status).toBe('booked');
    });

    it('409 when already rebooked', async () => {
      const { booking } = await paidFlight();
      await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-05' }, booking: {} });
      const again = await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-05' }, booking: {} });
      expect(again.status).toBe(409);
    });
  });

  describe('POST /bookings/:id/book', () => {
    it('marks a planned stay booked with a payment', async () => {
      const { planned } = await plannedStay({ dueAtBookingCash: 300 });
      expect(planned.status).toBe('planned');
      const res = await t.post(`/bookings/${planned.id}/book`, {
        confirmationNumber: 'H1', dueAtBookingCash: 280, firstTransaction: { transactionDate: '2027-01-05' },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'booked', confirmationNumber: 'H1', actualTotalCash: 280 });
    });

    it('pays from the existing dues when the body has none', async () => {
      const { planned } = await plannedStay({ dueAtBookingCash: 300 });
      const res = await t.post(`/bookings/${planned.id}/book`, { firstTransaction: { transactionDate: '2027-01-05' } });
      expect(res.body.actualTotalCash).toBe(300);
    });

    it('marks a planned flight booked with journey prices', async () => {
      const [flight, dad] = [await t.flight(), await t.traveler()];
      const planned = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], status: 'planned' });
      const res = await t.post(`/bookings/${planned.body.id}/book`, {
        confirmationNumber: 'F1', journeyPrices: [{ elementId: flight, priceCash: 99 }], firstTransaction: { transactionDate: '2027-01-05' },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'booked', dueAtBookingCash: 99, actualTotalCash: 99 });
    });

    it('400 unless planned', async () => {
      const { booking } = await paidFlight();
      const res = await t.post(`/bookings/${booking.id}/book`, {});
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Only planned bookings can be marked as booked');
    });
  });

  describe('trip scoping', () => {
    it('404s for a booking that belongs to another trip', async () => {
      const { TripRepository } = await import('../repositories/tripRepository');
      const { BookingRepository } = await import('../repositories/bookingRepository');
      const other = await new TripRepository().createTrip(t.seed.familyId, { name: 'Other', startDate: '2027-05-01', endDate: '2027-05-08' });
      const foreign = await new BookingRepository().createBooking(other.id, { elementIds: [], travelerIds: [] } as any);
      const body = { cancelledAt: '2027-01-05' };
      expect((await t.post(`/bookings/${foreign.id}/cancel`, body)).status).toBe(404);
      expect((await t.post(`/bookings/${foreign.id}/uncancel`)).status).toBe(404);
      expect((await t.post(`/bookings/${foreign.id}/rebook`, { cancel: body, booking: {} })).status).toBe(404);
      expect((await t.post(`/bookings/${foreign.id}/book`, {})).status).toBe(404);
    });
  });

  describe('uncancel on a stay', () => {
    it('409s when the stay already has another active booking', async () => {
      const stay = await t.stay({ confirmationNumber: 'H1', dueAtBookingCash: 100 });
      const old = await t.stayBooking(stay.body.id);
      await t.post(`/bookings/${old.id}/cancel`, { cancelledAt: '2027-01-05' });
      const { BookingRepository } = await import('../repositories/bookingRepository');
      await new BookingRepository().createBooking(t.tripId, { elementIds: [stay.body.id], travelerIds: [] } as any);
      const res = await t.post(`/bookings/${old.id}/uncancel`);
      expect(res.status).toBe(409);
      expect((await t.get(`/bookings/${old.id}`)).body.status).toBe('cancelled');
    });
  });

  describe('first payment matches the booking dues', () => {
    async function plannedFlight(travelerCount: number) {
      const flight = await t.flight();
      const travelers = [await t.traveler('A'), await t.traveler('B')].slice(0, travelerCount);
      const planned = await t.post('/bookings', {
        elementIds: [flight], travelerIds: travelers, status: 'planned', journeyPrices: [{ elementId: flight, priceCash: 100 }],
      });
      return { flight, travelers, planned: planned.body };
    }

    it('/book with fewer travelers charges the recomputed dues', async () => {
      const { travelers, planned } = await plannedFlight(2);
      expect(planned.dueAtBookingCash).toBe(200);
      const res = await t.post(`/bookings/${planned.id}/book`, { travelerIds: [travelers[0]], firstTransaction: { transactionDate: '2027-01-05' } });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ dueAtBookingCash: 100, actualTotalCash: 100 });
    });

    it('/book with new prices and fewer travelers charges the new dues', async () => {
      const { flight, travelers, planned } = await plannedFlight(2);
      const res = await t.post(`/bookings/${planned.id}/book`, {
        travelerIds: [travelers[0]], journeyPrices: [{ elementId: flight, priceCash: 80 }], firstTransaction: { transactionDate: '2027-01-05' },
      });
      expect(res.body).toMatchObject({ dueAtBookingCash: 80, actualTotalCash: 80 });
    });

    it('/book merges a single due field over the current dues', async () => {
      const { planned } = await (async () => {
        const stay = await t.stay({ dueAtBookingCash: 300, dueAtBookingPoints: 5000 });
        const created = await t.stayBooking(stay.body.id);
        const { BookingRepository } = await import('../repositories/bookingRepository');
        await new BookingRepository().setStatus(created.id, 'planned');
        return { planned: created };
      })();
      const res = await t.post(`/bookings/${planned.id}/book`, { dueAtBookingCash: 280, firstTransaction: { transactionDate: '2027-01-05' } });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ dueAtBookingCash: 280, dueAtBookingPoints: 5000, actualTotalCash: 280, actualTotalPoints: 5000 });
    });

    it('/rebook with fewer travelers and prices charges the new dues', async () => {
      const { booking, flight, dad } = await paidFlight();
      const mom = await t.traveler('Mom');
      expect((await t.post(`/bookings/${booking.id}/travelers`, { participantId: mom })).body.travelerIds).toHaveLength(2);
      const res = await t.post(`/bookings/${booking.id}/rebook`, {
        cancel: { cancelledAt: '2027-01-05' },
        booking: { travelerIds: [dad], journeyPrices: [{ elementId: flight, priceCash: 90 }], firstTransaction: { transactionDate: '2027-01-05' } },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ dueAtBookingCash: 90, actualTotalCash: 90 });
    });
  });

  describe('travelerIds validation', () => {
    it('400s on duplicate or non-string ids in rebook and book', async () => {
      const { booking, dad } = await paidFlight();
      const dup = await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-05' }, booking: { travelerIds: [dad, dad] } });
      expect(dup.status).toBe(400);
      expect((await t.post(`/bookings/${booking.id}/rebook`, { cancel: { cancelledAt: '2027-01-05' }, booking: { travelerIds: [5] } })).status).toBe(400);
      expect((await t.get(`/bookings/${booking.id}`)).body.status).toBe('booked');
      const planned = await t.post('/bookings', { elementIds: [await t.flight('G', '2027-02-01')], travelerIds: [dad], status: 'planned' });
      expect((await t.post(`/bookings/${planned.body.id}/book`, { travelerIds: [dad, dad] })).status).toBe(400);
    });
  });
});
