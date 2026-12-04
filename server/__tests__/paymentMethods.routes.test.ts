import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import type { seedFamilyTrip as SeedFamilyTrip } from '../test-utils/destinationFixtures';

describe('payment method routes', () => {
  let app: express.Application;
  let seed: Awaited<ReturnType<typeof SeedFamilyTrip>>;
  let auth: string;
  let closeDb: () => Promise<void>;

  beforeEach(async () => {
    vi.resetModules();
    const { default: routes } = await import('../routes');
    const { generateToken } = await import('../auth');
    const { seedFamilyTrip } = await import('../test-utils/destinationFixtures');
    ({ closeDb } = await import('../db'));
    app = express();
    app.use(express.json());
    app.use('/api', routes);
    seed = await seedFamilyTrip();
    const dadRow = await seed.db.get(`SELECT * FROM users WHERE id = ?`, [seed.dad]);
    auth = `Bearer ${generateToken(dadRow)}`;
  });

  afterEach(async () => { await closeDb(); });

  const pm = {
    list: (q = '') => request(app).get(`/api/payment-methods${q}`).set('Authorization', auth),
    create: (body: unknown) => request(app).post('/api/payment-methods').set('Authorization', auth).send(body as object),
    update: (id: string, body: unknown) => request(app).patch(`/api/payment-methods/${id}`).set('Authorization', auth).send(body as object),
    remove: (id: string) => request(app).delete(`/api/payment-methods/${id}`).set('Authorization', auth),
  };

  it('creates, lists sorted, and trims nicknames', async () => {
    const b = await pm.create({ nickname: '  Visa - 1234 ' });
    expect(b.status).toBe(201);
    expect(b.body).toMatchObject({ nickname: 'Visa - 1234', archived: false, isCash: false, transactionCount: 0 });
    await pm.create({ nickname: 'Amex - 9' });
    const list = await pm.list();
    expect(list.body.map((m: { nickname: string }) => m.nickname)).toEqual(['Amex - 9', 'Cash', 'Visa - 1234']);
  });

  it('rejects blank, long and duplicate (case-insensitive) nicknames', async () => {
    expect((await pm.create({ nickname: '  ' })).status).toBe(400);
    expect((await pm.create({ nickname: 'x'.repeat(61) })).status).toBe(400);
    await pm.create({ nickname: 'Visa' });
    const dup = await pm.create({ nickname: 'VISA' });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toBe('A payment method with that nickname already exists');
  });

  it('archives, hides archived by default, and allows reusing an archived nickname', async () => {
    const id = (await pm.create({ nickname: 'Visa' })).body.id;
    const archived = await pm.update(id, { archived: true });
    expect(archived.body.archived).toBe(true);
    expect((await pm.list()).body.map((m: { nickname: string }) => m.nickname)).toEqual(['Cash']);
    const all = await pm.list('?includeArchived=1');
    expect(all.body).toHaveLength(2);
    expect((await pm.create({ nickname: 'visa' })).status).toBe(201);
    expect((await pm.update(id, { archived: false })).status).toBe(409);
  });

  it('renames', async () => {
    const id = (await pm.create({ nickname: 'Visa' })).body.id;
    const res = await pm.update(id, { nickname: 'Visa - 4242' });
    expect(res.status).toBe(200);
    expect(res.body.nickname).toBe('Visa - 4242');
  });

  it('deletes unused methods and refuses used ones', async () => {
    const unused = (await pm.create({ nickname: 'Old' })).body.id;
    expect((await pm.remove(unused)).status).toBe(204);

    const used = (await pm.create({ nickname: 'Visa' })).body.id;
    const tripId = seed.tripId;
    const flight = await request(app).post(`/api/trips/${tripId}/elements`).set('Authorization', auth).send({
      elementType: 'flight', name: 'F',
      typeSpecificData: { legs: [{ departureAirport: 'SEA', arrivalAirport: 'SJD', departureDatetime: '2027-01-01T08:00:00Z', arrivalDatetime: '2027-01-01T12:00:00Z' }] },
    });
    const p = await request(app).post(`/api/trips/${tripId}/participants`).set('Authorization', auth).send({ displayName: 'Dad' });
    const booking = await request(app).post(`/api/trips/${tripId}/bookings`).set('Authorization', auth)
      .send({ elementIds: [flight.body.id], travelerIds: [p.body.id] });
    await request(app).post(`/api/trips/${tripId}/bookings/${booking.body.id}/transactions`).set('Authorization', auth)
      .send({ amountCash: 10, transactionDate: '2027-01-01', paymentMethodId: used });

    expect((await pm.list()).body.find((m: { id: string }) => m.id === used).transactionCount).toBe(1);
    const res = await pm.remove(used);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Payment method is used by 1 transaction. Archive it instead.');
  });

  it('cannot see or change another family\'s methods', async () => {
    const otherFamily = 'other-fam';
    await seed.db.run(`INSERT INTO families (id, name) VALUES (?, 'Other')`, [otherFamily]);
    await seed.db.run(`INSERT INTO payment_methods (id, family_id, nickname) VALUES ('pm-x', ?, 'Theirs')`, [otherFamily]);
    expect((await pm.list()).body.map((m: { nickname: string }) => m.nickname)).toEqual(['Cash']);
    expect((await pm.update('pm-x', { nickname: 'Mine' })).status).toBe(404);
    expect((await pm.remove('pm-x')).status).toBe(404);
  });

  it('requires auth', async () => {
    expect((await request(app).get('/api/payment-methods')).status).toBe(401);
  });

  async function flightBooking() {
    const tripId = seed.tripId;
    const flight = await request(app).post(`/api/trips/${tripId}/elements`).set('Authorization', auth).send({
      elementType: 'flight', name: 'F',
      typeSpecificData: { legs: [{ departureAirport: 'SEA', arrivalAirport: 'SJD', departureDatetime: '2027-01-01T08:00:00Z', arrivalDatetime: '2027-01-01T12:00:00Z' }] },
    });
    const p = await request(app).post(`/api/trips/${tripId}/participants`).set('Authorization', auth).send({ displayName: 'Dad' });
    const booking = await request(app).post(`/api/trips/${tripId}/bookings`).set('Authorization', auth)
      .send({ elementIds: [flight.body.id], travelerIds: [p.body.id] });
    return booking.body.id as string;
  }
  const txns = (bookingId: string) => `/api/trips/${seed.tripId}/bookings/${bookingId}/transactions`;

  it('records, returns and edits the payment method on transactions', async () => {
    const visa = (await pm.create({ nickname: 'Visa - 1234' })).body.id;
    const amex = (await pm.create({ nickname: 'Amex' })).body.id;
    const bookingId = await flightBooking();
    const created = await request(app).post(txns(bookingId)).set('Authorization', auth)
      .send({ amountCash: 50, transactionDate: '2027-01-01', paymentMethodId: visa });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ paymentMethodId: visa, paymentMethodNickname: 'Visa - 1234' });

    const edited = await request(app).patch(`${txns(bookingId)}/${created.body.id}`).set('Authorization', auth)
      .send({ amountCash: 55, notes: 'fixed', paymentMethodId: amex });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ amountCash: 55, notes: 'fixed', paymentMethodId: amex, paymentMethodNickname: 'Amex' });

    const cleared = await request(app).patch(`${txns(bookingId)}/${created.body.id}`).set('Authorization', auth).send({ paymentMethodId: null });
    expect(cleared.body).toMatchObject({ paymentMethodId: null, paymentMethodNickname: null });

    const list = await request(app).get(txns(bookingId)).set('Authorization', auth);
    expect(list.body[0]).toHaveProperty('paymentMethodNickname', null);
  });

  it('rejects unknown, foreign and newly-chosen archived methods; keeps an unchanged archived one', async () => {
    const bookingId = await flightBooking();
    const bad = await request(app).post(txns(bookingId)).set('Authorization', auth)
      .send({ amountCash: 5, paymentMethodId: 'nope' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Unknown payment method');

    await seed.db.run(`INSERT INTO families (id, name) VALUES ('fam-2', 'Other')`);
    await seed.db.run(`INSERT INTO payment_methods (id, family_id, nickname) VALUES ('pm-foreign', 'fam-2', 'Theirs')`);
    expect((await request(app).post(txns(bookingId)).set('Authorization', auth)
      .send({ amountCash: 5, paymentMethodId: 'pm-foreign' })).status).toBe(400);

    const visa = (await pm.create({ nickname: 'Visa' })).body.id;
    const t = (await request(app).post(txns(bookingId)).set('Authorization', auth)
      .send({ amountCash: 5, paymentMethodId: visa })).body.id;
    await pm.update(visa, { archived: true });
    const archivedNew = await request(app).post(txns(bookingId)).set('Authorization', auth).send({ amountCash: 5, paymentMethodId: visa });
    expect(archivedNew.status).toBe(400);
    expect(archivedNew.body.error).toBe('Payment method is archived');
    const keep = await request(app).patch(`${txns(bookingId)}/${t}`).set('Authorization', auth)
      .send({ notes: 'still visa', paymentMethodId: visa });
    expect(keep.status).toBe(200);
  });

  it('PATCH ignores unknown keys', async () => {
    const bookingId = await flightBooking();
    const t = (await request(app).post(txns(bookingId)).set('Authorization', auth).send({ amountCash: 5 })).body.id;
    const res = await request(app).patch(`${txns(bookingId)}/${t}`).set('Authorization', auth).send({ bookingId: 'x', notes: 'n' });
    expect(res.status).toBe(200);
    expect(res.body.bookingId).toBe(bookingId);
  });

  it('lists the family Cash method once, flagged isCash', async () => {
    const first = await pm.list();
    const cash = first.body.filter((m: { isCash: boolean }) => m.isCash);
    expect(cash).toEqual([expect.objectContaining({ nickname: 'Cash', isCash: true, archived: false })]);
    const again = await pm.list();
    expect(again.body.filter((m: { isCash: boolean }) => m.isCash).length).toBe(1);
  });

  it('flags an existing "cash" method instead of creating another', async () => {
    const own = await pm.create({ nickname: 'cash' });
    const list = await pm.list();
    expect(list.body.filter((m: { nickname: string }) => m.nickname.toLowerCase() === 'cash')).toEqual([
      expect.objectContaining({ id: own.body.id, isCash: true }),
    ]);
  });

  it("can't rename, archive or delete Cash", async () => {
    const cash = (await pm.list()).body.find((m: { isCash: boolean }) => m.isCash);
    for (const res of [await pm.update(cash.id, { nickname: 'Money' }), await pm.update(cash.id, { archived: true }), await pm.remove(cash.id)]) {
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("The Cash payment method can't be changed");
    }
  });
});
