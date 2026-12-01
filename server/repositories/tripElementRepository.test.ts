import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getDb, closeDb } from '../db';
import { TripElementRepository, TripElement, FlightLeg, HotelDetails, ActivityDetails } from './tripElementRepository';
import { v4 as uuidv4 } from 'uuid';

describe('TripElementRepository', () => {
  let repo: TripElementRepository;
  let tripId: string;
  let familyId: string;

  beforeEach(async () => {
    await getDb(); // Initialize database
    repo = new TripElementRepository();
    familyId = uuidv4();
    tripId = uuidv4();

    // Create test family and trip
    const db = await getDb();
    await db.run(
      'INSERT INTO families (id, name, created_at, updated_at) VALUES (?, ?, datetime("now"), datetime("now"))',
      [familyId, 'Test Family']
    );
    await db.run(
      `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [tripId, familyId, 'Test Trip', '2026-06-01', '2026-06-10']
    );
  });

  afterEach(async () => {
    await closeDb();
  });

  describe('createElement', () => {
    it('should create a flight element with legs', async () => {
      const legs = [
        {
          legOrder: 1,
          departureAirport: 'JFK',
          departureDatetime: '2026-06-01T08:00:00Z',
          arrivalAirport: 'LAX',
          arrivalDatetime: '2026-06-01T11:00:00Z',
          airline: 'Delta',
          flightNumber: 'DL123',
          seatNumbers: '12A',
          priceCash: 150,
          pricePoints: 5000,
          loyaltyProgram: 'SkyMiles',
          confirmationNumber: 'CONF123',
          checkPriceUrl: 'https://delta.com/check',
          layoverMinutesAfter: 120
        }
      ];

      const element = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight to LA',
        bookingReference: 'BOOK123',
        bookingUrl: 'https://booking.com/flight',
        priceCash: 150,
        pricePoints: 5000,
        loyaltyProgram: 'SkyMiles',
        totalCash: 150,
        totalPoints: 5000,
        notes: 'Early morning departure',
        sortPosition: 1,
        typeSpecificData: { legs }
      });

      expect(element.id).toBeTruthy();
      expect(element.tripId).toBe(tripId);
      expect(element.elementType).toBe('flight');
      expect(element.name).toBe('JFK → LAX');
      expect(element.bookingReference).toBe('BOOK123');
      expect(element.sortPosition).toBe(1);
      expect((element as any).legs).toHaveLength(1);
      expect((element as any).legs[0].flightNumber).toBe('DL123');
    });

    it('should create a hotel element with details', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'hotel',
        name: 'Grand Hotel',
        bookingReference: 'HO123',
        bookingUrl: 'https://booking.com/hotel',
        priceCash: 200,
        pricePoints: 3000,
        totalCash: 800,
        totalPoints: 12000,
        notes: 'Ocean view room',
        sortPosition: 2,
        typeSpecificData: {
          address: '123 Main St, LA',
          phone: '+1 555 0100',
          website: 'https://grand.example',
          checkInDate: '2026-06-01',
          checkInTime: '15:00',
          checkOutDate: '2026-06-05',
          checkOutTime: '11:00'
        }
      });

      expect(element.elementType).toBe('hotel');
      expect(element.name).toBe('Grand Hotel');
      expect((element as any).hotelDetails).toBeTruthy();
      expect((element as any).hotelDetails.address).toBe('123 Main St, LA');
      expect((element as any).hotelDetails.checkInDate).toBe('2026-06-01');
      expect((element as any).hotelDetails).toMatchObject({
        phone: '+1 555 0100', website: 'https://grand.example', checkInTime: '15:00', checkOutTime: '11:00',
      });
    });

    it('should create a car rental element with details', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'car_rental',
        name: 'Car Rental - Hertz',
        bookingReference: 'CAR123',
        bookingUrl: 'https://booking.com/car',
        priceCash: 50,
        pricePoints: 1000,
        totalCash: 300,
        totalPoints: 6000,
        sortPosition: 3,
        typeSpecificData: {
          carClass: 'midsize',
          pickupDate: '2026-06-01',
          pickupLocationType: 'on_airport',
          pickupAirportCode: 'LAX',
          returnDate: '2026-06-05',
        }
      });

      expect(element.elementType).toBe('car_rental');
      expect(element.name).toBe('Car Rental - Hertz');
      expect((element as any).carRentalDetails).toBeTruthy();
      expect((element as any).carRentalDetails).toMatchObject({ carClass: 'midsize', pickupAirportCode: 'LAX', returnSameAsPickup: true });
    });

    it('should create an activity element with details', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'activity',
        name: 'Disneyland',
        sortPosition: 4,
        typeSpecificData: {
          kind: 'ticket', locationName: 'Disneyland Park', startDate: '2026-06-02', startTime: '10:00', quantity: 2,
        },
      });

      expect(element.elementType).toBe('activity');
      expect(element.name).toBe('Disneyland');
      expect((element as any).activityDetails).toEqual({
        kind: 'ticket', locationName: 'Disneyland Park', address: null, startDate: '2026-06-02', startTime: '10:00',
        endDate: null, endTime: null, durationValue: null, durationUnit: null, quantity: 2, sourceType: null, website: null,
      });
      expect(element.bookingId).toBeNull();
    });

    it('should create element with no type-specific data', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'activity',
        name: 'Generic Activity',
        sortPosition: 5
      });

      expect(element.id).toBeTruthy();
      expect(element.elementType).toBe('activity');
    });

    it('should set default sort position to 0', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight',
      });

      expect(element.sortPosition).toBe(0);
    });
  });

  describe('getElementById', () => {
    it('should return a flight element hydrated with legs', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight',
        sortPosition: 1,
        typeSpecificData: {
          legs: [
            {
              legOrder: 1,
              departureAirport: 'JFK',
              departureDatetime: '2026-06-01T08:00:00Z',
              arrivalAirport: 'LAX',
              arrivalDatetime: '2026-06-01T11:00:00Z'
            }
          ]
        }
      });

      const retrieved = await repo.getElementById(created.id);

      expect(retrieved).toBeTruthy();
      expect(retrieved!.elementType).toBe('flight');
      expect((retrieved as any).legs).toHaveLength(1);
      expect((retrieved as any).legs[0].departureAirport).toBe('JFK');
    });

    it('should return a hotel element hydrated with details', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'hotel',
        name: 'Hotel',
        typeSpecificData: {
          address: '123 Main St',
          checkInDate: '2026-06-01',
          checkOutDate: '2026-06-05'
        }
      });

      const retrieved = await repo.getElementById(created.id);

      expect(retrieved).toBeTruthy();
      expect(retrieved!.elementType).toBe('hotel');
      expect((retrieved as any).hotelDetails.address).toBe('123 Main St');
    });

    it('should return null for non-existent element', async () => {
      const retrieved = await repo.getElementById(uuidv4());
      expect(retrieved).toBeNull();
    });

    it('should return null for soft-deleted element', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight'
      });

      await repo.deleteElement(created.id);
      const retrieved = await repo.getElementById(created.id);

      expect(retrieved).toBeNull();
    });
  });

  describe('getElementsByTrip', () => {
    it('should return all elements for a trip ordered by element_type and sort_position', async () => {
      await repo.createElement(tripId, {
        elementType: 'hotel',
        name: 'Hotel 2',
        sortPosition: 2
      });

      await repo.createElement(tripId, {
        elementType: 'activity',
        name: 'Activity 1',
        sortPosition: 1
      });

      await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight 1',
        sortPosition: 1
      });

      const elements = await repo.getElementsByTrip(tripId);

      expect(elements).toHaveLength(3);
      // Should be ordered by element_type, then sort_position
      expect(elements[0].elementType).toBe('activity');
      expect(elements[1].elementType).toBe('flight');
      expect(elements[2].elementType).toBe('hotel');
    });

    it('should exclude soft-deleted elements', async () => {
      const created1 = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight 1'
      });

      await repo.createElement(tripId, {
        elementType: 'hotel',
        name: 'Hotel 1'
      });

      await repo.deleteElement(created1.id);

      const elements = await repo.getElementsByTrip(tripId);

      expect(elements).toHaveLength(1);
      expect(elements[0].name).toBe('Hotel 1');
    });

    it('should return empty array for trip with no elements', async () => {
      const newTripId = uuidv4();
      const db = await getDb();
      await db.run(
        `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
        [newTripId, familyId, 'Empty Trip', '2026-07-01', '2026-07-10']
      );

      const elements = await repo.getElementsByTrip(newTripId);

      expect(elements).toEqual([]);
    });
  });

  describe('updateElement', () => {
    it('should update base element fields', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Original Name',
        sortPosition: 1
      });

      const updated = await repo.updateElement(created.id, {
        name: 'Updated Name',
        notes: 'New notes',
        sortPosition: 2
      });

      expect(updated.name).toBe('Updated Name');
      expect(updated.notes).toBe('New notes');
      expect(updated.sortPosition).toBe(2);
      expect(updated.elementType).toBe('flight');
    });

    it('should handle null values in updates', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight',
        notes: 'Initial notes'
      });

      const updated = await repo.updateElement(created.id, {
        notes: undefined
      });

      expect(updated.notes).toBeNull();
    });

    it('should not update non-mapped fields', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight'
      });

      const updated = await repo.updateElement(created.id, {
        name: 'New Name'
      });

      expect(updated.id).toBe(created.id);
      expect(updated.elementType).toBe('flight');
    });

    it('should update pricing fields', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight'
      });

      const updated = await repo.updateElement(created.id, {
        priceCash: 100,
        pricePoints: 2000,
        totalCash: 500,
        totalPoints: 10000
      });

      expect(updated.priceCash).toBe(100);
      expect(updated.pricePoints).toBe(2000);
      expect(updated.totalCash).toBe(500);
      expect(updated.totalPoints).toBe(10000);
    });

    it('should preserve falsy numeric values like 0', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight',
        priceCash: 100,
        pricePoints: 5000
      });

      const updated = await repo.updateElement(created.id, {
        priceCash: 0,
        pricePoints: 0
      });

      expect(updated.priceCash).toBe(0);
      expect(updated.pricePoints).toBe(0);
    });
  });

  describe('deleteElement', () => {
    it('should soft-delete an element', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight'
      });

      await repo.deleteElement(created.id);

      const retrieved = await repo.getElementById(created.id);
      expect(retrieved).toBeNull();
    });

    it('should not return soft-deleted elements in getElementsByTrip', async () => {
      const el1 = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight 1'
      });

      const el2 = await repo.createElement(tripId, {
        elementType: 'hotel',
        name: 'Hotel 1'
      });

      await repo.deleteElement(el1.id);

      const elements = await repo.getElementsByTrip(tripId);
      expect(elements).toHaveLength(1);
      expect(elements[0].id).toBe(el2.id);
    });

    it('should set deletedAt timestamp', async () => {
      const created = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Flight'
      });

      await repo.deleteElement(created.id);

      const db = await getDb();
      const row = await db.get(
        'SELECT deleted_at FROM trip_elements WHERE id = ?',
        [created.id]
      );

      expect(row.deleted_at).toBeTruthy();
      // Just verify the timestamp is a valid date string
      expect(typeof row.deleted_at).toBe('string');
      expect(row.deleted_at.length).toBeGreaterThan(0);
    });
  });

  describe('Flight elements with multiple legs', () => {
    it('should create flight with multiple legs and preserve order', async () => {
      const legs = [
        {
          legOrder: 1,
          departureAirport: 'JFK',
          departureDatetime: '2026-06-01T08:00:00Z',
          arrivalAirport: 'ORD',
          arrivalDatetime: '2026-06-01T10:00:00Z',
          flightNumber: 'AA100'
        },
        {
          legOrder: 2,
          departureAirport: 'ORD',
          departureDatetime: '2026-06-01T14:00:00Z',
          arrivalAirport: 'LAX',
          arrivalDatetime: '2026-06-01T16:00:00Z',
          flightNumber: 'AA200'
        }
      ];

      const element = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Multi-leg Flight',
        typeSpecificData: { legs }
      });

      const retrieved = await repo.getElementById(element.id);
      const retrievedLegs = (retrieved as any).legs;

      expect(retrievedLegs).toHaveLength(2);
      expect(retrievedLegs[0].legOrder).toBe(1);
      expect(retrievedLegs[0].arrivalAirport).toBe('ORD');
      expect(retrievedLegs[1].legOrder).toBe(2);
      expect(retrievedLegs[1].arrivalAirport).toBe('LAX');
    });
  });

  describe('Edge cases and type-specific data hydration', () => {
    it('should hydrate car rental with all optional fields', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'car_rental',
        name: 'Hertz',
        typeSpecificData: {
          carClass: 'suv_midsize',
          exampleModel: 'Ford Explorer or similar',
          pickupDate: '2026-06-01',
          pickupTime: '12:00',
          pickupLocationType: 'on_airport',
          pickupAirportCode: 'LAX',
          pickupAddress: '1 World Way',
          pickupPhone: '+1 310',
          returnSameAsPickup: false,
          returnDate: '2026-06-05',
          returnTime: '12:00',
          returnLocationType: 'shuttle',
          returnAirportCode: 'SFO',
          returnAddress: '780 McDonnell Rd',
          returnPhone: '+1 650',
          actualMakeModel: 'Ford Explorer',
          actualColor: 'White',
          actualPlate: 'ABC 123',
        }
      });

      const retrieved = await repo.getElementById(element.id);
      const details = (retrieved as any).carRentalDetails;

      expect(details).toMatchObject({
        carClass: 'suv_midsize', exampleModel: 'Ford Explorer or similar',
        pickupDate: '2026-06-01', pickupTime: '12:00', pickupLocationType: 'on_airport', pickupAirportCode: 'LAX',
        returnSameAsPickup: false, returnDate: '2026-06-05', returnLocationType: 'shuttle', returnAirportCode: 'SFO',
        actualMakeModel: 'Ford Explorer', actualColor: 'White', actualPlate: 'ABC 123', drivers: [],
      });
    });

    it('should hydrate activity with all optional fields', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'activity',
        name: 'Inca Trail',
        typeSpecificData: {
          kind: 'tour', locationName: 'Cusco pickup', address: '1 Plaza de Armas', startDate: '2027-05-10', startTime: '05:00',
          endDate: '2027-05-13', endTime: '14:00', durationValue: 4, durationUnit: 'days', quantity: 2,
          sourceType: 'website', website: 'https://tours.example',
        },
      });

      const details = (await repo.getElementById(element.id) as any).activityDetails;
      expect(details).toEqual({
        kind: 'tour', locationName: 'Cusco pickup', address: '1 Plaza de Armas', startDate: '2027-05-10', startTime: '05:00',
        endDate: '2027-05-13', endTime: '14:00', durationValue: 4, durationUnit: 'days', quantity: 2,
        sourceType: 'website', website: 'https://tours.example',
      });
    });

    it('reads legacy activity rows as tickets', async () => {
      const element = await repo.createElement(tripId, { elementType: 'activity', name: 'Old' });
      const db = await getDb();
      await db.run("UPDATE activity_element_details SET venue_name = 'Zoo', activity_date = '2026-01-02' WHERE element_id = ?", [element.id]);
      const details = (await repo.getElementById(element.id) as any).activityDetails;
      expect(details).toMatchObject({ kind: 'ticket', locationName: 'Zoo', startDate: '2026-01-02', startTime: null });
    });

    it('updates activity details partially and stores blanks as null', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'activity', name: 'Dinner',
        typeSpecificData: { kind: 'reservation', startDate: '2027-05-09', startTime: '20:00', locationName: 'Tegui' },
      });
      const updated = await repo.updateElement(element.id, { typeSpecificData: { startTime: '21:00', locationName: '  ', quantity: 4 } });
      expect((updated as any).activityDetails).toMatchObject({
        kind: 'reservation', startDate: '2027-05-09', startTime: '21:00', locationName: null, quantity: 4,
      });
    });
  });

  describe('getLegOwnership', () => {
    it('returns the element and trip id that own a leg', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Test Flight',
        typeSpecificData: {
          legs: [
            {
              legOrder: 1,
              departureAirport: 'DEN',
              departureDatetime: '2026-06-01T08:00:00Z',
              arrivalAirport: 'LAX',
              arrivalDatetime: '2026-06-01T11:00:00Z'
            }
          ]
        }
      });

      const legId = element.legs![0].id;
      const ownership = await repo.getLegOwnership(legId);

      expect(ownership).toEqual({ elementId: element.id, tripId });
    });

    it('returns null for a non-existent leg', async () => {
      const ownership = await repo.getLegOwnership('does-not-exist');
      expect(ownership).toBeNull();
    });
  });

  describe('syncLegs', () => {
    const baseLeg = {
      departureAirport: 'DEN', departureDatetime: '2026-11-10T08:00',
      arrivalAirport: 'DAL', arrivalDatetime: '2026-11-10T10:00',
      airline: 'WN', flightNumber: '100',
    };

    async function createFlight() {
      return repo.createElement(tripId, {
        elementType: 'flight',
        name: 'DEN → DAL',
        typeSpecificData: { legs: [{ legOrder: 1, ...baseLeg }] },
      });
    }

    it('renames the flight from the first origin and last destination', async () => {
      const element = await createFlight();
      await repo.syncLegs(element.id, [
        { id: (element as any).legs[0].id, ...baseLeg },
        { departureAirport: 'DAL', departureDatetime: '2026-11-10T12:15', arrivalAirport: 'SJD', arrivalDatetime: '2026-11-10T14:00' },
      ]);
      const reloaded = await repo.getElementById(element.id);
      expect(reloaded!.name).toBe('DEN → SJD');
    });

    it('keeps the existing name when an end airport is TBD', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'flight',
        name: 'Home',
        typeSpecificData: { legs: [{ legOrder: 1, flightDate: '2026-09-05', airline: 'WN', flightNumber: '721' }] },
      });
      expect(element.name).toBe('Home');
    });

    it('names a new flight from its legs when no name is given', async () => {
      const element = await repo.createElement(tripId, {
        elementType: 'flight',
        typeSpecificData: { legs: [{ legOrder: 1, ...baseLeg }] },
      });
      expect(element.name).toBe('DEN → DAL');
    });

    it('falls back to "Flight" for a new flight with no name and no derivable title', async () => {
      const element = await repo.createElement(tripId, { elementType: 'flight' });
      expect(element.name).toBe('Flight');
    });

    it('updates existing legs, adds new ones, and computes layover minutes', async () => {
      const element = await createFlight();
      const existingId = (element as any).legs[0].id;

      const legs = await repo.syncLegs(element.id, [
        { id: existingId, ...baseLeg, flightNumber: '101' },
        { departureAirport: 'dal', departureDatetime: '2026-11-10T12:15', arrivalAirport: 'sjd', arrivalDatetime: '2026-11-10T14:00', airline: 'WN', flightNumber: '200' },
      ]);

      expect(legs).toHaveLength(2);
      expect(legs[0].id).toBe(existingId);
      expect(legs[0].flightNumber).toBe('101');
      expect(legs[0].layoverMinutesAfter).toBe(135);
      expect(legs[1].departureAirport).toBe('DAL');
      expect(legs[1].arrivalAirport).toBe('SJD');
      expect(legs[1].legOrder).toBe(2);
      expect(legs[1].layoverMinutesAfter).toBeNull();
    });

    it('deletes legs that are not in the payload', async () => {
      const element = await createFlight();
      const legs = await repo.syncLegs(element.id, [
        { ...baseLeg },
      ]);
      expect(legs).toHaveLength(1);
      expect(legs[0].id).not.toBe((element as any).legs[0].id);
    });

    it('rejects a leg id that belongs to another element', async () => {
      const a = await createFlight();
      const b = await createFlight();
      await expect(
        repo.syncLegs(b.id, [{ id: (a as any).legs[0].id, ...baseLeg }])
      ).rejects.toThrow(/does not belong/i);
    });

    it('rejects blank airports, empty leg lists, and non-flight elements', async () => {
      const element = await createFlight();
      await expect(repo.syncLegs(element.id, [{ ...baseLeg, departureAirport: '  ' }])).rejects.toThrow(/airports/i);
      await expect(repo.syncLegs(element.id, [])).rejects.toThrow(/at least one leg/i);
      const hotel = await repo.createElement(tripId, { elementType: 'hotel', name: 'Hotel' });
      await expect(repo.syncLegs(hotel.id, [{ ...baseLeg }])).rejects.toThrow(/flight element/i);
    });

    it('rejects non-object legs and unparseable datetimes', async () => {
      const element = await createFlight();
      await expect(repo.syncLegs(element.id, [null as any])).rejects.toThrow(/object/i);
      await expect(repo.syncLegs(element.id, [{ ...baseLeg, departureDatetime: 'nope' }])).rejects.toThrow(/valid/i);
      await expect(repo.syncLegs(element.id, [{ ...baseLeg, arrivalDatetime: 'nope' }])).rejects.toThrow(/valid/i);
    });

    it('allows a leg whose local arrival is before its local departure', async () => {
      const element = await createFlight();
      const legs = await repo.syncLegs(element.id, [
        { ...baseLeg, departureAirport: 'SJD', arrivalAirport: 'DEN', departureDatetime: '2026-11-10T14:00', arrivalDatetime: '2026-11-10T13:00' },
      ]);
      expect(legs).toHaveLength(1);
    });

    it('rejects a leg that departs before the previous leg arrives', async () => {
      const element = await createFlight();
      await expect(
        repo.syncLegs(element.id, [
          { ...baseLeg },
          { ...baseLeg, departureAirport: 'DAL', arrivalAirport: 'SJD', departureDatetime: '2026-11-10T09:00', arrivalDatetime: '2026-11-10T12:00' },
        ])
      ).rejects.toThrow(/before the previous leg/i);
    });

    it('leaves existing legs intact when the payload fails', async () => {
      const element = await createFlight();
      const original = (element as any).legs;
      await expect(
        repo.syncLegs(element.id, [{ ...baseLeg, departureDatetime: 'bad' }])
      ).rejects.toThrow();
      const after = ((await repo.getElementById(element.id)) as any).legs;
      expect(after.map((l: any) => l.id)).toEqual(original.map((l: any) => l.id));
    });

    it('rolls back deletes and updates when a write fails midway', async () => {
      const element = await createFlight();
      const original = (element as any).legs;
      const db: any = await (repo as any).db;
      const realRun = db.run.bind(db);
      const spy = vi.spyOn(db, 'run').mockImplementation(async (sql: string, ...args: any[]) => {
        if (/^\s*INSERT INTO flight_legs/i.test(sql)) throw new Error('boom');
        return realRun(sql, ...args);
      });
      await expect(repo.syncLegs(element.id, [{ ...baseLeg }])).rejects.toThrow('boom');
      spy.mockRestore();
      const after = ((await repo.getElementById(element.id)) as any).legs;
      expect(after.map((l: any) => l.id)).toEqual(original.map((l: any) => l.id));
    });
  });

  describe('hotel elements', () => {
    it('creates and hydrates hotel details', async () => {
      const el = await repo.createElement(tripId, {
        elementType: 'hotel', name: 'Casa Azul', notes: 'Quiet floor',
        typeSpecificData: { address: '1 Beach Rd\nCabo', phone: '+52 1', website: 'https://casa.example',
          checkInDate: '2027-01-01', checkInTime: '15:00', checkOutDate: '2027-01-04', checkOutTime: '11:00' },
      });
      const got = await repo.getElementById(el.id);
      expect((got as any)?.hotelDetails).toMatchObject({
        address: '1 Beach Rd\nCabo', phone: '+52 1', website: 'https://casa.example',
        checkInDate: '2027-01-01', checkInTime: '15:00', checkOutDate: '2027-01-04', checkOutTime: '11:00',
        destinationId: null, destinationName: null,
      });
    });

    it('hydrates hotels in getElementsByTrip', async () => {
      await repo.createElement(tripId, {
        elementType: 'hotel', name: 'Casa',
        typeSpecificData: { checkInDate: '2027-01-01', checkOutDate: '2027-01-04' },
      });
      const list = await repo.getElementsByTrip(tripId);
      expect((list[0] as any).hotelDetails).toMatchObject({ checkInDate: '2027-01-01' });
    });

    it('partially updates hotel details, null clears a field', async () => {
      const el = await repo.createElement(tripId, {
        elementType: 'hotel', name: 'Casa',
        typeSpecificData: { checkInDate: '2027-01-01', checkOutDate: '2027-01-04', phone: '123' },
      });
      await repo.updateElement(el.id, { typeSpecificData: { checkOutTime: '10:00', phone: null } });
      const got = await repo.getElementById(el.id);
      expect((got as any)?.hotelDetails).toMatchObject({ checkInDate: '2027-01-01', checkOutTime: '10:00', phone: null });
    });

    it('inserts the details row if it is missing', async () => {
      const el = await repo.createElement(tripId, { elementType: 'hotel', name: 'Bare' });
      const db = await getDb();
      await db.run('DELETE FROM hotel_element_details WHERE element_id = ?', [el.id]);
      await repo.updateElement(el.id, { typeSpecificData: { checkInDate: '2027-02-01', checkOutDate: '2027-02-02' } });
      expect(((await repo.getElementById(el.id)) as any)?.hotelDetails).toMatchObject({ checkInDate: '2027-02-01' });
    });

    it('ignores a soft-deleted destination when hydrating', async () => {
      const db = await getDb();
      await db.run(`INSERT INTO packing_lists (id, family_id, name) VALUES ('pl1', ?, 'List')`, [familyId]);
      await db.run(
        `INSERT INTO trip_destinations (id, trip_id, name, color, position, packing_list_id) VALUES ('d1', ?, 'Cabo', 'blue', 0, 'pl1')`,
        [tripId]
      );
      const el = await repo.createElement(tripId, {
        elementType: 'hotel', name: 'Casa',
        typeSpecificData: { checkInDate: '2027-01-01', checkOutDate: '2027-01-02', destinationId: 'd1' },
      });
      expect(((await repo.getElementById(el.id)) as any)?.hotelDetails).toMatchObject({ destinationId: 'd1', destinationName: 'Cabo' });
      await db.run(`UPDATE trip_destinations SET deleted_at = CURRENT_TIMESTAMP WHERE id = 'd1'`);
      expect(((await repo.getElementById(el.id)) as any)?.hotelDetails).toMatchObject({ destinationId: null, destinationName: null });
    });
  });

  describe('hotel lodging hydration', () => {
    it('stores property amenities and returns empty rooms and null bookingId', async () => {
      const el = await repo.createElement(tripId, {
        elementType: 'hotel', name: 'Casa',
        typeSpecificData: { checkInDate: '2026-06-01', checkOutDate: '2026-06-03', amenities: ['pool', 'breakfast'], otherAmenities: 'EV' },
      });
      expect(el.hotelDetails).toMatchObject({ amenities: ['pool', 'breakfast'], otherAmenities: 'EV' });
      expect(el.rooms).toEqual([]);
      expect(el.bookingId).toBeNull();
    });

    it('updates amenities and hydrates rooms and bookingId', async () => {
      const el = await repo.createElement(tripId, {
        elementType: 'hotel', name: 'Casa', typeSpecificData: { checkInDate: '2026-06-01', checkOutDate: '2026-06-03' },
      });
      expect(el.hotelDetails!.amenities).toEqual([]);
      await repo.updateElement(el.id, { typeSpecificData: { amenities: ['gym'], otherAmenities: '' } });
      const { LodgingRoomRepository } = await import('./lodgingRoomRepository');
      const { BookingRepository } = await import('./bookingRepository');
      const room = await new LodgingRoomRepository().createRoom(el.id, { roomType: 'suite' });
      const booking = await new BookingRepository().createBooking(tripId, { elementIds: [el.id], travelerIds: [] });
      const got = await repo.getElementById(el.id);
      expect(got!.hotelDetails).toMatchObject({ amenities: ['gym'], otherAmenities: null });
      expect(got!.rooms!.map(r => r.id)).toEqual([room.id]);
      expect(got!.bookingId).toBe(booking.id);
    });

    it('does not add rooms or bookingId to flights', async () => {
      const el = await repo.createElement(tripId, { elementType: 'flight', name: 'SFO-JFK' });
      expect(el).not.toHaveProperty('rooms');
      expect(el).not.toHaveProperty('bookingId');
    });

    it('adds the active bookingId to activities', async () => {
      const el = await repo.createElement(tripId, { elementType: 'activity', name: 'Zip line', typeSpecificData: { startDate: '2027-01-01' } });
      const { BookingRepository } = await import('./bookingRepository');
      const booking = await new BookingRepository().createBooking(tripId, { elementIds: [el.id], travelerIds: [] });
      expect((await repo.getElementById(el.id))!.bookingId).toBe(booking.id);
    });
  });
});
