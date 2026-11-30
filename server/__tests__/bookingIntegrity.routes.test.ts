import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('booking data integrity routes', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  const dismissedAt = async (id: string) => (await t.get(`/elements/${id}`)).body.dismissedAt;

  async function dismissedBackAndBooking(status: 'booked' | 'planned') {
    const [out, back, dad] = [await t.flight('Out'), await t.flight('Back', '2027-01-08'), await t.traveler()];
    expect((await t.post(`/elements/${back}/dismiss`)).status).toBe(200);
    const created = await t.post('/bookings', { elementIds: [out], travelerIds: [dad], status });
    expect(created.status).toBe(201);
    return { out, back, dad, bookingId: created.body.id as string };
  }

  describe('dismissals when adding flights to a booking', () => {
    it('clears the dismissal when PATCH adds a dismissed flight to a booked booking', async () => {
      const { out, back, bookingId } = await dismissedBackAndBooking('booked');
      expect((await t.patch(`/bookings/${bookingId}`, { elementIds: [out, back] })).status).toBe(200);
      expect(await dismissedAt(back)).toBeNull();
    });

    it('clears the dismissal when a dismissed flight is linked to a booked booking', async () => {
      const { back, bookingId } = await dismissedBackAndBooking('booked');
      expect((await t.post(`/bookings/${bookingId}/elements`, { elementId: back })).status).toBe(200);
      expect(await dismissedAt(back)).toBeNull();
    });

    it('keeps the dismissal when the booking is planned', async () => {
      const { out, back, bookingId } = await dismissedBackAndBooking('planned');
      await t.patch(`/bookings/${bookingId}`, { elementIds: [out, back] });
      expect(await dismissedAt(back)).toMatch(/^\d{4}-/);
      await t.patch(`/bookings/${bookingId}`, { elementIds: [out] });
      await t.post(`/bookings/${bookingId}/elements`, { elementId: back });
      expect(await dismissedAt(back)).toMatch(/^\d{4}-/);
    });
  });

  describe('dues when a flight is deleted', () => {
    const priced = async () => {
      const [out, back, dad] = [await t.flight('Out'), await t.flight('Back', '2027-01-08'), await t.traveler()];
      const created = await t.post('/bookings', {
        elementIds: [out, back], travelerIds: [dad],
        journeyPrices: [{ elementId: out, priceCash: 100 }, { elementId: back, priceCash: 150 }],
      });
      expect(created.status).toBe(201);
      return { out, back, bookingId: created.body.id as string };
    };

    it('recomputes dues from the remaining flights', async () => {
      const { back, bookingId } = await priced();
      expect((await t.get('/bookings')).body[0].dueAtBookingCash).toBe(250);
      expect((await t.del(`/elements/${back}`)).status).toBe(204);
      const booking = (await t.get('/bookings')).body.find((b: { id: string }) => b.id === bookingId);
      expect(booking.dueAtBookingCash).toBe(100);
    });

    it('keeps the stored dues of a legacy booking without price rows', async () => {
      const [out, back, dad] = [await t.flight('Out'), await t.flight('Back', '2027-01-08'), await t.traveler()];
      const created = await t.post('/bookings', { elementIds: [out, back], travelerIds: [dad], dueAtBookingCash: 300 });
      expect(created.status).toBe(201);
      expect((await t.del(`/elements/${back}`)).status).toBe(204);
      const booking = (await t.get('/bookings')).body.find((b: { id: string }) => b.id === created.body.id);
      expect(booking.dueAtBookingCash).toBe(300);
    });
  });
});
