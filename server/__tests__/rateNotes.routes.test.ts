import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('booking rateNotes', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  it('saves trimmed rate options on stay create and returns them', async () => {
    const stay = await t.stay({ rateNotes: '  Breakfast buffet +$18/nt · Pay now  ' });
    expect(stay.status).toBe(201);
    const b = await t.stayBooking(stay.body.id);
    expect(b.rateNotes).toBe('Breakfast buffet +$18/nt · Pay now');
    expect((await t.get(`/bookings/${b.id}`)).body.rateNotes).toBe('Breakfast buffet +$18/nt · Pay now');
  });

  it('defaults to null, updates through the stay and clears blank values', async () => {
    const stay = await t.stay({});
    expect((await t.stayBooking(stay.body.id)).rateNotes).toBeNull();
    expect((await t.put(`/elements/${stay.body.id}`, { booking: { rateNotes: 'Fully refundable' } })).status).toBe(200);
    expect((await t.stayBooking(stay.body.id)).rateNotes).toBe('Fully refundable');
    await t.put(`/elements/${stay.body.id}`, { booking: { rateNotes: '   ' } });
    expect((await t.stayBooking(stay.body.id)).rateNotes).toBeNull();
  });

  it('is a booking field on POST and PATCH /bookings', async () => {
    const [flight, dad] = [await t.flight(), await t.traveler()];
    const res = await t.post('/bookings', { elementIds: [flight], travelerIds: [dad], rateNotes: ' Basic economy ' });
    expect(res.status).toBe(201);
    expect(res.body.rateNotes).toBe('Basic economy');
    const patched = await t.patch(`/bookings/${res.body.id}`, { rateNotes: null });
    expect(patched.status).toBe(200);
    expect(patched.body.rateNotes).toBeNull();
  });

  it('keeps the rate options when a stay is duplicated', async () => {
    const stay = await t.stay({ rateNotes: 'Pay now' });
    const copy = await t.post(`/elements/${stay.body.id}/duplicate`);
    expect(copy.status).toBe(201);
    expect((await t.stayBooking(copy.body.id)).rateNotes).toBe('Pay now');
  });

  it('rejects non-text rate options', async () => {
    const res = await t.stay({ rateNotes: 5 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Rate options must be text');
    expect((await t.get('/bookings')).body).toHaveLength(0);
  });
});
