import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { TripElementRepository } from './tripElementRepository';
import { TripParticipantRepository } from './tripParticipantRepository';

describe('car rental details', () => {
  let elements: TripElementRepository;
  let tripId: string;
  let jen: string;
  let mike: string;

  beforeEach(async () => {
    const db = await getDb();
    elements = new TripElementRepository();
    const familyId = uuidv4();
    tripId = uuidv4();
    await db.run(`INSERT INTO families (id, name, created_at, updated_at) VALUES (?, 'F', datetime('now'), datetime('now'))`, [familyId]);
    await db.run(
      `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
       VALUES (?, ?, 'T', '2027-03-01', '2027-03-10', datetime('now'), datetime('now'))`, [tripId, familyId]);
    const participants = new TripParticipantRepository();
    jen = (await participants.createParticipant(tripId, { displayName: 'Jen' })).id;
    mike = (await participants.createParticipant(tripId, { displayName: 'Mike' })).id;
  });

  afterEach(async () => {
    await closeDb();
  });

  const create = (data: Record<string, unknown>) =>
    elements.createElement(tripId, { elementType: 'car_rental', name: 'Hertz', typeSpecificData: data });

  it('stores and reads every car field, trimmed, with uppercase airport codes', async () => {
    const car = await create({
      carClass: 'mystery', exampleModel: ' Toyota Corolla ', pickupDate: '2027-03-01', pickupTime: '10:30',
      pickupLocationType: 'on_airport', pickupAirportCode: 'mco', pickupAddress: '1 Airport Blvd', pickupPhone: ' ',
      returnDate: '2027-03-05', returnTime: '09:00', returnLocationType: 'shuttle', returnAirportCode: 'tpa',
      drivers: [{ participantId: mike, isPrimary: false }, { participantId: jen, isPrimary: true }],
    });
    expect(car.carRentalDetails).toEqual({
      carClass: 'mystery', exampleModel: 'Toyota Corolla', pickupDate: '2027-03-01', pickupTime: '10:30',
      pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', pickupAddress: '1 Airport Blvd', pickupPhone: null,
      returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: '09:00',
      returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
      actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, destinationName: null,
      drivers: [{ participantId: mike, isPrimary: false }, { participantId: jen, isPrimary: true }],
    });
    expect(car.bookingId).toBeNull();
  });

  it('creates an empty details row when no data is sent', async () => {
    const car = await elements.createElement(tripId, { elementType: 'car_rental', name: 'Avis' });
    expect(car.carRentalDetails).toMatchObject({ pickupDate: null, returnSameAsPickup: true, drivers: [] });
  });

  it('updates only the fields sent and keeps a one-way return', async () => {
    const car = await create({ pickupDate: '2027-03-01', returnDate: '2027-03-05', drivers: [{ participantId: jen, isPrimary: true }] });
    const oneWay = await elements.updateElement(car.id, {
      typeSpecificData: { returnSameAsPickup: false, returnLocationType: 'non_airport', returnAddress: '9 Main St', actualPlate: 'abc 123' },
    } as any);
    expect(oneWay.carRentalDetails).toMatchObject({
      pickupDate: '2027-03-01', returnSameAsPickup: false, returnLocationType: 'non_airport', returnAddress: '9 Main St',
      actualPlate: 'abc 123', drivers: [{ participantId: jen, isPrimary: true }],
    });
    const back = await elements.updateElement(car.id, { typeSpecificData: { returnSameAsPickup: true, drivers: [] } } as any);
    expect(back.carRentalDetails).toMatchObject({ returnSameAsPickup: true, returnLocationType: null, returnAddress: null, drivers: [] });
  });

  it('drops a driver when the traveler is deleted', async () => {
    const car = await create({ pickupDate: '2027-03-01', returnDate: '2027-03-05', drivers: [{ participantId: jen, isPrimary: true }, { participantId: mike }] });
    await new TripParticipantRepository().deleteParticipant(mike);
    expect((await elements.getElementById(car.id))!.carRentalDetails!.drivers).toEqual([{ participantId: jen, isPrimary: true }]);
  });
});
