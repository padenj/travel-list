// server/__tests__/paymentMethodNames.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('payment method names on booking writes', () => {
  let t: TripApp;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });

  afterEach(async () => { await t.closeDb(); });

  const nicknames = async () =>
    (await request(t.app).get('/api/payment-methods').set('Authorization', t.auth)).body.map((m: { nickname: string }) => m.nickname);

  it('creates a payment method typed on the first payment', async () => {
    const ok = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], dueAtBookingCash: 100,
      firstTransaction: { transactionDate: '2027-01-01', paymentMethodName: 'Chase Sapphire' },
    });
    expect(ok.status).toBe(201);
    const txns = await t.get(`/bookings/${ok.body.id}/transactions`);
    expect(txns.body[0].paymentMethodNickname).toBe('Chase Sapphire');
    expect(await nicknames()).toContain('Chase Sapphire');
  });

  it('creates nothing when the request is rejected', async () => {
    const bad = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], dueAtBookingCash: 100,
      firstTransaction: { transactionDate: '2027-01-01', paymentMethodName: 'Amex Gold', amountCash: -1 },
    });
    expect(bad.status).toBe(400);
    expect(await nicknames()).not.toContain('Amex Gold');
  });

  it('rolls back a typed payment method when a later step of a rebook fails', async () => {
    const booking = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], dueAtBookingCash: 100,
      firstTransaction: { transactionDate: '2027-01-01' },
    });
    expect(booking.status).toBe(201);
    const res = await t.post(`/bookings/${booking.body.id}/rebook`, {
      cancel: { cancelledAt: '2027-01-02', refund: { amountCash: 40, paymentMethodName: 'Amex Gold' } },
      booking: { dueAtBookingCash: 80, firstTransaction: { transactionDate: '2027-01-02', paymentMethodId: 'nope' } },
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Unknown payment method');
    expect(await nicknames()).not.toContain('Amex Gold');
    expect((await t.get(`/bookings/${booking.body.id}`)).body.status).toBe('booked');
  });

  it('rejects an unknown payment method id with 400', async () => {
    const res = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], dueAtBookingCash: 100,
      firstTransaction: { transactionDate: '2027-01-01', paymentMethodId: 'nope' },
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Unknown payment method');
  });

  it('takes a typed payment method on a cancellation refund', async () => {
    const booking = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], dueAtBookingCash: 100,
      firstTransaction: { transactionDate: '2027-01-01' },
    });
    const res = await t.post(`/bookings/${booking.body.id}/cancel`, {
      cancelledAt: '2027-01-02', refund: { amountCash: 40, paymentMethodName: 'Store credit' },
    });
    expect(res.status).toBe(200);
    const txns = await t.get(`/bookings/${booking.body.id}/transactions`);
    expect(txns.body.find((x: { kind: string }) => x.kind === 'refund').paymentMethodNickname).toBe('Store credit');
  });
});
