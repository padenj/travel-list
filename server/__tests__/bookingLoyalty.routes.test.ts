// server/__tests__/bookingLoyalty.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('booking loyalty programs', () => {
  let t: TripApp;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });

  afterEach(async () => { await t.closeDb(); });

  const programs = async () => (await t.api.get('/loyalty-programs')).body.map((p: { name: string }) => p.name);

  it('creates a typed program and returns it on the booking', async () => {
    const res = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], loyaltyProgramName: 'Rapid Rewards',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ loyaltyProgramName: 'Rapid Rewards', categoryId: null });
    expect(res.body.loyaltyProgramId).toEqual(expect.any(String));
    expect(res.body).not.toHaveProperty('loyaltyProgram');
    expect(await programs()).toEqual(['Rapid Rewards']);
  });

  it('switches and clears the program on PATCH', async () => {
    const created = await t.post('/bookings', { elementIds: [await t.flight()], travelerIds: [await t.traveler()], loyaltyProgramName: 'A' });
    const b = (await t.api.post('/loyalty-programs', { name: 'B' })).body;
    expect((await t.patch(`/bookings/${created.body.id}`, { loyaltyProgramId: b.id })).body.loyaltyProgramName).toBe('B');
    expect((await t.patch(`/bookings/${created.body.id}`, { loyaltyProgramId: null })).body.loyaltyProgramId).toBeNull();
    expect((await t.patch(`/bookings/${created.body.id}`, { notes: 'x' })).body.loyaltyProgramId).toBeNull();
  });

  it('rejects unknown ids and both id and name', async () => {
    const base = { elementIds: [await t.flight()], travelerIds: [await t.traveler()] };
    const a = await t.post('/bookings', { ...base, loyaltyProgramId: 'nope' });
    expect(a).toMatchObject({ status: 400, body: { error: 'Unknown loyalty program' } });
    const b = await t.post('/bookings', { ...base, loyaltyProgramId: 'x', loyaltyProgramName: 'y' });
    expect(b).toMatchObject({ status: 400, body: { error: 'Send loyaltyProgramId or loyaltyProgramName, not both' } });
  });

  it('takes a program on a stay and gives its points payment that program', async () => {
    const stay = await t.stay(
      { loyaltyProgramName: 'World of Hyatt', dueAtBookingPoints: 20000 },
      { firstTransaction: { transactionDate: '2027-01-01' } },
    );
    expect(stay.status).toBe(201);
    const booking = await t.stayBooking(stay.body.id);
    expect(booking.loyaltyProgramName).toBe('World of Hyatt');
    const txns = (await t.get('/transactions')).body;
    expect(txns[0]).toMatchObject({ amountPoints: 20000, loyaltyProgramName: 'World of Hyatt' });
  });

  it('leaves no program behind when the booking fails', async () => {
    const res = await t.post('/bookings', {
      elementIds: [await t.flight()], travelerIds: [await t.traveler()], loyaltyProgramName: 'Ghost', dueAtBookingCash: 10,
      firstTransaction: { transactionDate: '2027-01-01', paymentMethodId: 'nope' },
    });
    expect(res.status).toBe(400);
    expect(await programs()).toEqual([]);
  });

  it('rejects a program from another family', async () => {
    const other = await t.otherFamilyAuth();
    const foreign = (await t.api.post('/loyalty-programs', { name: 'Theirs' }, other)).body;
    const res = await t.post('/bookings', { elementIds: [await t.flight()], travelerIds: [await t.traveler()], loyaltyProgramId: foreign.id });
    expect(res).toMatchObject({ status: 400, body: { error: 'Unknown loyalty program' } });
  });

  it.each([
    ['stay', (booking: Record<string, unknown>) => t.stay(booking)],
    ['car rental', (booking: Record<string, unknown>) => t.car(booking)],
  ])('duplicates a %s whose loyalty program is archived', async (_label, make) => {
    const created = await make({ loyaltyProgramName: 'Hyatt' });
    expect(created.status).toBe(201);
    const source = await t.stayBooking(created.body.id);
    const archived = await t.api.patch(`/loyalty-programs/${source.loyaltyProgramId}`, { archived: true });
    expect(archived.status).toBe(200);

    const copy = await t.post(`/elements/${created.body.id}/duplicate`);
    expect(copy.status).toBe(201);
    const copied = await t.stayBooking(copy.body.id);
    expect(copied.loyaltyProgramId).toBe(source.loyaltyProgramId);
    expect(copied.status).toBe('planned');
  });

  it('rebooks a booking whose loyalty program is archived', async () => {
    const created = await t.stay({ loyaltyProgramName: 'Hyatt' });
    expect(created.status).toBe(201);
    const old = await t.stayBooking(created.body.id);
    const archived = await t.api.patch(`/loyalty-programs/${old.loyaltyProgramId}`, { archived: true });
    expect(archived.status).toBe(200);

    const res = await t.post(`/bookings/${old.id}/rebook`, {
      cancel: { cancelledAt: '2027-01-05' },
      booking: { loyaltyProgramId: old.loyaltyProgramId },
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'booked', replacesBookingId: old.id, loyaltyProgramId: old.loyaltyProgramId });
  });
});
