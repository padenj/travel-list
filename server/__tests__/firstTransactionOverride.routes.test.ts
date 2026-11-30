import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('first payment amount override', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  const date = '2027-01-05';
  const txns = async (bookingId: string) => (await t.get(`/bookings/${bookingId}/transactions`)).body;

  it('stay create records the override instead of the due at booking', async () => {
    const res = await t.stay({ dueAtBookingCash: 746.58, dueLaterCash: 100 }, { firstTransaction: { transactionDate: date, amountCash: 500 } });
    expect(res.status).toBe(201);
    const b = await t.stayBooking(res.body.id);
    expect(b).toMatchObject({ dueAtBookingCash: 746.58, dueLaterCash: 100, actualTotalCash: 500 });
    expect(await txns(b.id)).toEqual([expect.objectContaining({ amountCash: 500, amountPoints: 0, transactionDate: date })]);
  });

  it('stay create can record a payment when nothing is due at booking', async () => {
    const res = await t.stay({ dueLaterCash: 820.49 }, { firstTransaction: { transactionDate: date, amountCash: 100 } });
    expect(res.status).toBe(201);
    expect((await t.stayBooking(res.body.id)).actualTotalCash).toBe(100);
  });

  it('flight booking create records the override', async () => {
    const [flight, dad] = [await t.flight(), await t.traveler()];
    const res = await t.post('/bookings', {
      elementIds: [flight], travelerIds: [dad], journeyPrices: [{ elementId: flight, priceCash: 420 }],
      firstTransaction: { transactionDate: date, amountCash: 400, amountPoints: 5000 },
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ dueAtBookingCash: 420, actualTotalCash: 400, actualTotalPoints: 5000 });
  });

  it('mark booked records the override', async () => {
    const stay = await t.stay({ status: 'planned', dueAtBookingCash: 300 });
    const planned = await t.stayBooking(stay.body.id);
    const res = await t.post(`/bookings/${planned.id}/book`, { firstTransaction: { transactionDate: date, amountCash: 150 } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'booked', dueAtBookingCash: 300, actualTotalCash: 150 });
  });

  it('rebook records the override on the new booking', async () => {
    const stay = await t.stay({ confirmationNumber: 'H1', dueAtBookingCash: 300 });
    const old = await t.stayBooking(stay.body.id);
    const res = await t.post(`/bookings/${old.id}/rebook`, {
      cancel: { cancelledAt: date },
      booking: { confirmationNumber: 'H2', dueAtBookingCash: 250, firstTransaction: { transactionDate: date, amountCash: 260 } },
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ dueAtBookingCash: 250, actualTotalCash: 260 });
  });

  it('400s on bad override amounts and creates nothing', async () => {
    const bad = async (extra: Record<string, unknown>) =>
      (await t.stay({ dueAtBookingCash: 10 }, { firstTransaction: { transactionDate: date, ...extra } })).body.error;
    expect(await bad({ amountCash: -5 })).toBe('Payment amount must be 0 or more');
    expect(await bad({ amountPoints: 2.5 })).toBe('Payment points must be a whole number, 0 or more');
    expect(await bad({ amountCash: 0, amountPoints: 0 })).toBe('Enter a payment amount');
    expect((await t.get('/bookings')).body).toHaveLength(0);
  });

  it('planned bookings still reject a first transaction', async () => {
    const res = await t.stay({ status: 'planned' }, { firstTransaction: { transactionDate: date, amountCash: 50 } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Planned bookings cannot record a payment');
  });
});
