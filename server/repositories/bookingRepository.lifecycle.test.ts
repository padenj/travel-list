import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { BookingRepository, BookingConflictError } from './bookingRepository';
import { BookingTransactionRepository } from './bookingTransactionRepository';
import { TripParticipantRepository } from './tripParticipantRepository';

describe('BookingRepository: status, journey prices, refunds', () => {
  let repo: BookingRepository;
  let txns: BookingTransactionRepository;
  let tripId: string;
  let out: string;
  let back: string;
  let hotel: string;
  let dad: string;
  let mom: string;

  beforeEach(async () => {
    const db = await getDb();
    repo = new BookingRepository();
    txns = new BookingTransactionRepository();
    const familyId = uuidv4();
    tripId = uuidv4();
    [out, back, hotel] = [uuidv4(), uuidv4(), uuidv4()];
    await db.run(`INSERT INTO families (id, name) VALUES (?, 'Fam')`, [familyId]);
    await db.run(`INSERT INTO trips (id, family_id, name) VALUES (?, ?, 'Trip')`, [tripId, familyId]);
    for (const [id, type, name] of [[out, 'flight', 'Out'], [back, 'flight', 'Back'], [hotel, 'hotel', 'Casa']]) {
      await db.run(`INSERT INTO trip_elements (id, trip_id, element_type, name) VALUES (?, ?, ?, ?)`, [id, tripId, type, name]);
    }
    const participants = new TripParticipantRepository();
    dad = (await participants.createParticipant(tripId, { displayName: 'Dad' })).id;
    mom = (await participants.createParticipant(tripId, { displayName: 'Mom' })).id;
  });

  afterEach(async () => { await closeDb(); });

  it('new bookings are booked, unlinked, with no prices or refunds', async () => {
    const b = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] });
    expect(b).toMatchObject({
      status: 'booked', replacesBookingId: null, cancelledAt: null, journeyPrices: [], refundedCash: 0, refundedPoints: 0,
    });
  });

  it('creates planned bookings and rebook links', async () => {
    const first = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad], status: 'planned' });
    expect(first.status).toBe('planned');
    await repo.setStatus(first.id, 'cancelled', '2027-01-02');
    const second = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad], replacesBookingId: first.id });
    expect(second.replacesBookingId).toBe(first.id);
    expect(await repo.findReplacementId(first.id)).toBe(second.id);
    expect(await repo.findReplacementId(second.id)).toBeNull();
    expect((await repo.getBookingById(first.id))!).toMatchObject({ status: 'cancelled', cancelledAt: '2027-01-02' });
  });

  it('stores journey prices and recomputes dues from them', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out, back], travelerIds: [dad, mom], dueLaterCash: 99, payAt: 'checkin',
      journeyPrices: [
        { elementId: out, priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: mom, priceCash: 5.6, pricePoints: 0 }] },
        { elementId: back, priceCash: 5.6, pricePoints: 10500 },
      ],
    });
    expect(b.journeyPrices).toEqual([
      { elementId: out, priceCash: 5.6, pricePoints: 12000, travelerPrices: [{ participantId: mom, priceCash: 5.6, pricePoints: 0 }] },
      { elementId: back, priceCash: 5.6, pricePoints: 10500, travelerPrices: [] },
    ]);
    expect(b).toMatchObject({ dueAtBookingCash: 22.4, dueAtBookingPoints: 33000, dueLaterCash: null, payAt: 'booking' });
  });

  it('drops prices for removed travelers and journeys and recomputes dues', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out, back], travelerIds: [dad, mom],
      journeyPrices: [
        { elementId: out, priceCash: 10, travelerPrices: [{ participantId: mom, priceCash: 1 }] },
        { elementId: back, priceCash: 20 },
      ],
    });
    expect(b.dueAtBookingCash).toBe(10 + 1 + 20 + 20);
    const updated = await repo.updateBooking(b.id, { elementIds: [out], travelerIds: [dad] });
    expect(updated.journeyPrices).toEqual([{ elementId: out, priceCash: 10, pricePoints: null, travelerPrices: [] }]);
    expect(updated.dueAtBookingCash).toBe(10);
  });

  it('removeTraveler drops the traveler\'s prices and recomputes dues', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out], travelerIds: [dad, mom],
      journeyPrices: [{ elementId: out, priceCash: 10, travelerPrices: [{ participantId: mom, priceCash: 1 }] }],
    });
    await repo.removeTraveler(b.id, mom);
    const reloaded = (await repo.getBookingById(b.id))!;
    expect(reloaded.journeyPrices[0].travelerPrices).toEqual([]);
    expect(reloaded.dueAtBookingCash).toBe(10);
  });

  it('replaces journey prices on update', async () => {
    const b = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad], journeyPrices: [{ elementId: out, priceCash: 10 }] });
    const updated = await repo.updateBooking(b.id, { journeyPrices: [{ elementId: out, pricePoints: 5000 }] });
    expect(updated.journeyPrices).toEqual([{ elementId: out, priceCash: null, pricePoints: 5000, travelerPrices: [] }]);
    expect(updated).toMatchObject({ dueAtBookingCash: null, dueAtBookingPoints: 5000 });
  });

  it('keeps dues of bookings without journey prices when travelers change', async () => {
    const b = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad, mom], dueAtBookingCash: 300 });
    const updated = await repo.updateBooking(b.id, { travelerIds: [dad] });
    expect(updated.dueAtBookingCash).toBe(300);
  });

  it('reports net paid and refunded totals', async () => {
    const b = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] });
    await txns.addTransaction(b.id, { amountCash: 480, amountPoints: 15000 });
    await txns.addTransaction(b.id, { kind: 'refund', amountCash: 460.1, amountPoints: 15000 });
    const reloaded = (await repo.getBookingById(b.id))!;
    expect(reloaded).toMatchObject({ actualTotalCash: 19.9, actualTotalPoints: 0, refundedCash: 460.1, refundedPoints: 15000 });
  });

  it('ignores cancelled bookings in the traveler conflict check', async () => {
    const old = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] });
    await expect(repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] })).rejects.toBeInstanceOf(BookingConflictError);
    await repo.setStatus(old.id, 'cancelled', '2027-01-01');
    await expect(repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] })).resolves.toBeTruthy();
  });

  it('getBookingIdForElement returns the non-cancelled booking', async () => {
    const old = await repo.createBooking(tripId, { elementIds: [hotel], travelerIds: [] });
    await repo.setStatus(old.id, 'cancelled', '2027-01-01');
    expect(await repo.getBookingIdForElement(hotel)).toBeNull();
    const next = await repo.createBooking(tripId, { elementIds: [hotel], travelerIds: [] });
    expect(await repo.getBookingIdForElement(hotel)).toBe(next.id);
  });

  it('deleteBooking removes its prices', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out], travelerIds: [dad, mom],
      journeyPrices: [{ elementId: out, priceCash: 10, travelerPrices: [{ participantId: mom, priceCash: 1 }] }],
    });
    await repo.deleteBooking(b.id);
    const db = await getDb();
    expect((await db.get('SELECT COUNT(*) AS n FROM booking_journey_prices')).n).toBe(0);
    expect((await db.get('SELECT COUNT(*) AS n FROM booking_traveler_prices')).n).toBe(0);
  });

  it('addTraveler recomputes dues at the journey default price', async () => {
    const b = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad], journeyPrices: [{ elementId: out, priceCash: 100 }] });
    expect(b.dueAtBookingCash).toBe(100);
    await repo.addTraveler(b.id, mom);
    expect((await repo.getBookingById(b.id))!.dueAtBookingCash).toBe(200);
  });

  it('unlinkElement prunes that journey\'s price and recomputes dues', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out, back], travelerIds: [dad],
      journeyPrices: [{ elementId: out, priceCash: 100 }, { elementId: back, priceCash: 50 }],
    });
    expect(b.dueAtBookingCash).toBe(150);
    await repo.unlinkElement(b.id, back);
    const reloaded = (await repo.getBookingById(b.id))!;
    expect(reloaded.journeyPrices.map(j => j.elementId)).toEqual([out]);
    expect(reloaded.dueAtBookingCash).toBe(100);
    const db = await getDb();
    expect((await db.get('SELECT COUNT(*) AS n FROM booking_journey_prices WHERE element_id = ?', [back])).n).toBe(0);
  });

  it('soft-deleted flights no longer count toward dues', async () => {
    const b = await repo.createBooking(tripId, {
      elementIds: [out, back], travelerIds: [dad, mom],
      journeyPrices: [{ elementId: out, priceCash: 100 }, { elementId: back, priceCash: 100 }],
    });
    expect(b.dueAtBookingCash).toBe(400);
    const db = await getDb();
    await db.run(`UPDATE trip_elements SET deleted_at = datetime('now') WHERE id = ?`, [back]);
    await repo.removeTraveler(b.id, mom);
    await repo.addTraveler(b.id, mom);
    const reloaded = (await repo.getBookingById(b.id))!;
    expect(reloaded.journeyPrices.map(j => j.elementId)).toEqual([out]);
    expect(reloaded.dueAtBookingCash).toBe(200);
  });

  it('deleteBooking unlinks the booking that replaced it', async () => {
    const first = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad] });
    await repo.setStatus(first.id, 'cancelled', '2027-01-01');
    const second = await repo.createBooking(tripId, { elementIds: [out], travelerIds: [dad], replacesBookingId: first.id });
    await repo.deleteBooking(first.id);
    expect((await repo.getBookingById(second.id))!.replacesBookingId).toBeNull();
  });
});
