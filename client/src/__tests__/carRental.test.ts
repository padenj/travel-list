import { describe, it, expect } from 'vitest';
import {
  CAR_CLASS_OPTIONS, CAR_LOCATION_TYPE_OPTIONS, RENTAL_COMPANIES, actualCarLabel, carClassLabel, carLine, carTitle,
  driversLabel, locationLabel, rentalDays, routeLabel,
} from '../utils/carRental';
import { CarRentalDetails, TripElement, TripParticipant } from '../types/trip';

function carDetails(over: Partial<CarRentalDetails> = {}): CarRentalDetails {
  return {
    carClass: null, exampleModel: null,
    pickupDate: '2027-03-01', pickupTime: null, pickupLocationType: null, pickupAirportCode: null, pickupAddress: null, pickupPhone: null,
    returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: null,
    returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
    actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, drivers: [], ...over,
  };
}

const person = (id: string, displayName: string): TripParticipant => ({ id, tripId: 't1', displayName, createdAt: '' });

describe('options', () => {
  it('lists the classes, location types and companies', () => {
    expect(CAR_CLASS_OPTIONS.map(o => o.label)).toEqual([
      'Economy', 'Compact', 'Midsize', 'Standard', 'Full size', 'Premium', 'Luxury',
      'Compact SUV', 'Midsize SUV', 'Standard SUV', 'Full-size SUV', 'Minivan', 'Pickup', 'Convertible', "Agent's choice", 'Other',
    ]);
    expect(CAR_LOCATION_TYPE_OPTIONS).toEqual([
      { value: 'on_airport', label: 'On airport' }, { value: 'shuttle', label: 'Shuttle' }, { value: 'non_airport', label: 'Not airport' },
    ]);
    expect(RENTAL_COMPANIES).toEqual(['Alamo', 'Avis', 'Budget', 'Dollar', 'Enterprise', 'Hertz', 'National', 'Sixt', 'Thrifty', 'Fox', 'Payless', 'Turo']);
    expect(carClassLabel('mystery')).toBe("Agent's choice");
    expect(carClassLabel(null)).toBe('');
  });
});

describe('rentalDays', () => {
  it('counts started 24-hour periods when both times are set', () => {
    expect(rentalDays(carDetails({ pickupTime: '10:30', returnTime: '09:00' }))).toBe(4);
    expect(rentalDays(carDetails({ pickupTime: '10:30', returnTime: '11:00' }))).toBe(5);
  });

  it('uses the date difference otherwise, at least one day', () => {
    expect(rentalDays(carDetails())).toBe(4);
    expect(rentalDays(carDetails({ returnDate: '2027-03-01' }))).toBe(1);
    expect(rentalDays(carDetails({ returnDate: '2027-03-01', pickupTime: '08:00', returnTime: '17:00' }))).toBe(1);
    expect(rentalDays(carDetails({ returnDate: null }))).toBeNull();
    expect(rentalDays(null)).toBeNull();
  });
});

describe('location labels', () => {
  it('describes one end', () => {
    expect(locationLabel('on_airport', 'MCO', null)).toBe('MCO · On airport');
    expect(locationLabel('shuttle', 'mco', null)).toBe('MCO · Shuttle');
    expect(locationLabel('non_airport', null, '12 Main St\nOrlando, FL')).toBe('12 Main St · Not airport');
    expect(locationLabel('non_airport', null, null)).toBe('Not airport');
    expect(locationLabel(null, null, null)).toBe('');
  });

  it('describes the route', () => {
    expect(routeLabel(carDetails({ pickupLocationType: 'on_airport', pickupAirportCode: 'MCO' }))).toBe('MCO · On airport');
    const oneWay = carDetails({
      pickupLocationType: 'shuttle', pickupAirportCode: 'MCO', returnSameAsPickup: false, returnLocationType: 'on_airport', returnAirportCode: 'TPA',
    });
    expect(routeLabel(oneWay)).toBe('MCO → TPA · Shuttle');
    expect(routeLabel(carDetails({ returnSameAsPickup: false, pickupAirportCode: 'MCO', returnAddress: '5 Beach Rd' }))).toBe('MCO → 5 Beach Rd');
    expect(routeLabel(carDetails())).toBe('');
    expect(routeLabel(null)).toBe('');
  });
});

describe('car text', () => {
  it('builds the title, car line, actual car and drivers', () => {
    const element = { name: 'Hertz', carRentalDetails: carDetails({ carClass: 'midsize', exampleModel: 'Toyota Corolla or similar' }) } as TripElement;
    expect(carTitle(element)).toBe('Hertz · Midsize');
    expect(carTitle({ name: 'Hertz', carRentalDetails: null } as TripElement)).toBe('Hertz');
    expect(carLine(element.carRentalDetails)).toBe('Midsize · Toyota Corolla or similar');
    expect(actualCarLabel(carDetails({ actualMakeModel: 'Toyota Camry', actualColor: 'Silver', actualPlate: 'ABC 1234' }))).toBe('Silver Toyota Camry · ABC 1234');
    expect(actualCarLabel(carDetails())).toBe('');
    const people = [person('p1', 'Jen'), person('p2', 'Mike')];
    expect(driversLabel([{ participantId: 'p2', isPrimary: false }, { participantId: 'p1', isPrimary: true }, { participantId: 'gone', isPrimary: false }], people))
      .toBe('Mike, Jen (primary)');
    expect(driversLabel([], people)).toBe('');
  });
});
