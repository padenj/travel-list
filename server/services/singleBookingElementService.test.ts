import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { SingleBookingElementService } from './singleBookingElementService';
import { BookingRepository } from '../repositories/bookingRepository';
import { TripParticipantRepository } from '../repositories/tripParticipantRepository';
import { BookingTransactionRepository } from '../repositories/bookingTransactionRepository';

describe('SingleBookingElementService', () => {
  let service: SingleBookingElementService;
  let bookings: BookingRepository;
  let tripId: string;
  const stay = { name: 'Casa', notes: null, typeSpecificData: { checkInDate: '2027-01-01', checkOutDate: '2027-01-04' } };

  beforeEach(async () => {
    const db = await getDb();
    service = new SingleBookingElementService();
    bookings = new BookingRepository();
    const familyId = uuidv4();
    tripId = uuidv4();
    await db.run(`INSERT INTO families (id, name, created_at, updated_at) VALUES (?, 'F', datetime('now'), datetime('now'))`, [familyId]);
    await db.run(
      `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
       VALUES (?, ?, 'T', '2027-01-01', '2027-01-10', datetime('now'), datetime('now'))`, [tripId, familyId]);
  });

  afterEach(async () => {
    await closeDb();
  });

  it('creates the stay and its booking together', async () => {
    const el = await service.create(tripId, 'hotel', {
      ...stay, booking: { bookingSite: 'expedia', siteItineraryNumber: '7301', dueLaterCash: 182.4, coupons: [{ code: 'A' }] },
    });
    expect(el.elementType).toBe('hotel');
    expect(el.bookingId).toBeTruthy();
    const b = await bookings.getBookingById(el.bookingId!);
    expect(b).toMatchObject({ bookingSite: 'expedia', siteItineraryNumber: '7301', dueLaterCash: 182.4, travelerIds: [], elementIds: [el.id] });
    expect(b!.coupons.map(c => c.code)).toEqual(['A']);
  });

  it('creates an empty booking when none is given', async () => {
    const el = await service.create(tripId, 'hotel', stay);
    expect(el.bookingId).toBeTruthy();
  });

  it('rolls back the element when the booking insert fails', async () => {
    const db = await getDb();
    const before = (await db.get<{ n: number }>(`SELECT COUNT(*) n FROM trip_elements WHERE trip_id = ?`, [tripId]))!.n;
    await expect(service.create(tripId, 'hotel', { ...stay, booking: { coupons: [{ code: null as any }] } })).rejects.toThrow();
    expect(await db.get(`SELECT COUNT(*) n FROM trip_elements WHERE trip_id = ?`, [tripId])).toEqual({ n: before });
  });

  it('updates element fields and booking fields together', async () => {
    const el = await service.create(tripId, 'hotel', stay);
    const updated = await service.update(tripId, el.id, {
      name: 'Casa Roja', typeSpecificData: { amenities: ['pool'] }, booking: { confirmationNumber: 'H-1', refundability: 'free' },
    });
    expect(updated.name).toBe('Casa Roja');
    expect(updated.hotelDetails!.amenities).toEqual(['pool']);
    expect(await bookings.getBookingById(el.bookingId!)).toMatchObject({ confirmationNumber: 'H-1', refundability: 'free' });
  });

  it('creates the booking on update when the stay has none', async () => {
    const el = await service.create(tripId, 'hotel', stay);
    await bookings.deleteBooking(el.bookingId!);
    const updated = await service.update(tripId, el.id, { booking: { bookingSite: 'direct' } });
    expect(updated.bookingId).toBeTruthy();
    expect(updated.bookingId).not.toBe(el.bookingId);
    expect((await bookings.getBookingById(updated.bookingId!))!.bookingSite).toBe('direct');
  });

  describe('car rentals', () => {
    const car = {
      name: 'Hertz', notes: 'Bring the car seat',
      typeSpecificData: {
        carClass: 'midsize', exampleModel: 'Toyota Camry', pickupDate: '2027-01-01', pickupTime: '10:30',
        returnDate: '2027-01-04', returnTime: '09:00', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO',
        actualMakeModel: 'Nissan Altima', actualColor: 'Silver', actualPlate: 'ABC 1234',
      },
    };

    it('creates the car and its booking together', async () => {
      const jen = (await new TripParticipantRepository().createParticipant(tripId, { displayName: 'Jen' })).id;
      const el = await service.create(tripId, 'car_rental', {
        ...car, typeSpecificData: { ...car.typeSpecificData, drivers: [{ participantId: jen, isPrimary: true }] },
        booking: { bookingSite: 'expedia', dueLaterCash: 380 },
      });
      expect(el).toMatchObject({ elementType: 'car_rental', name: 'Hertz' });
      expect(el.carRentalDetails).toMatchObject({ carClass: 'midsize', pickupAirportCode: 'MCO', drivers: [{ participantId: jen, isPrimary: true }] });
      expect(await bookings.getBookingById(el.bookingId!)).toMatchObject({ bookingSite: 'expedia', dueLaterCash: 380, travelerIds: [], elementIds: [el.id] });
    });

    it('rolls back the car and its details when the booking insert fails', async () => {
      const db = await getDb();
      const count = async (sql: string, params: unknown[] = []) => (await db.get<{ n: number }>(sql, params))!.n;
      const elementsSql = `SELECT COUNT(*) n FROM trip_elements WHERE trip_id = ?`;
      const detailsSql = `SELECT COUNT(*) n FROM car_rental_element_details`;
      const before = { elements: await count(elementsSql, [tripId]), details: await count(detailsSql) };
      await expect(service.create(tripId, 'car_rental', { ...car, booking: { coupons: [{ code: null as any }] } })).rejects.toThrow();
      expect({ elements: await count(elementsSql, [tripId]), details: await count(detailsSql) }).toEqual(before);
    });

    it('updates car fields and booking fields together', async () => {
      const el = await service.create(tripId, 'car_rental', car);
      const updated = await service.update(tripId, el.id, { typeSpecificData: { exampleModel: 'Kia K5' }, booking: { confirmationNumber: 'R-1' } });
      expect(updated.carRentalDetails).toMatchObject({ exampleModel: 'Kia K5', carClass: 'midsize' });
      expect(await bookings.getBookingById(updated.bookingId!)).toMatchObject({ confirmationNumber: 'R-1' });
    });

    it('duplicates as a planned car without the actual car, payments or confirmation', async () => {
      const jen = (await new TripParticipantRepository().createParticipant(tripId, { displayName: 'Jen' })).id;
      const el = await service.create(tripId, 'car_rental', {
        ...car, typeSpecificData: { ...car.typeSpecificData, drivers: [{ participantId: jen, isPrimary: true }] },
        booking: { bookingSite: 'expedia', confirmationNumber: 'R-1', dueAtBookingCash: 100, dueLaterCash: 280 },
        firstTransaction: { transactionDate: '2026-12-01', paymentMethodId: null, amountCash: 100, amountPoints: 0 },
      });
      const copy = await service.duplicate(tripId, el.id);
      expect(copy.id).not.toBe(el.id);
      expect(copy).toMatchObject({ elementType: 'car_rental', name: 'Hertz', notes: 'Bring the car seat' });
      expect(copy.carRentalDetails).toMatchObject({
        carClass: 'midsize', exampleModel: 'Toyota Camry', pickupAirportCode: 'MCO',
        actualMakeModel: null, actualColor: null, actualPlate: null, drivers: [{ participantId: jen, isPrimary: true }],
      });
      const b = await bookings.getBookingById(copy.bookingId!);
      expect(b).toMatchObject({ status: 'planned', bookingSite: 'expedia', dueAtBookingCash: 100, dueLaterCash: 280, confirmationNumber: null });
      expect(await new BookingTransactionRepository().getTransactionsForBooking(copy.bookingId!)).toEqual([]);
    });

    it('refuses to duplicate other element types', async () => {
      const db = await getDb();
      await db.run(
        `INSERT INTO trip_elements (id, trip_id, element_type, name, sort_position, created_at, updated_at)
         VALUES ('f1', ?, 'flight', 'Flight', 0, datetime('now'), datetime('now'))`, [tripId]);
      await expect(service.duplicate(tripId, 'f1')).rejects.toThrow('Element not found');
    });
  });
});
