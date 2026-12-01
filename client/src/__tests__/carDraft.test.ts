import { describe, it, expect } from 'vitest';
import {
  carDraftFromElement, carPayload, emptyCarDraft, isCarDraftDirty, setPrimaryDriver, toggleDriver, validateCarDraft,
  withPickupDate, withReturnSameAsPickup,
} from '../utils/carDraft';
import { Booking, CarRentalDetails, TripElement } from '../types/trip';

const details = (over: Partial<CarRentalDetails> = {}): CarRentalDetails => ({
  carClass: 'mystery', exampleModel: null,
  pickupDate: '2027-03-01', pickupTime: '10:30', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', pickupAddress: null, pickupPhone: null,
  returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: '09:00',
  returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
  actualMakeModel: 'Kia K5', actualColor: 'Gray', actualPlate: null, destinationId: 'd1',
  drivers: [{ participantId: 'p1', isPrimary: true }], ...over,
});
const car = (over: Partial<TripElement> = {}): TripElement => ({
  id: 'c1', tripId: 't1', elementType: 'car_rental', name: 'Hertz', notes: 'Gold aisle', sortPosition: 0, createdAt: '', updatedAt: '',
  carRentalDetails: details(), bookingId: 'b1', ...over,
});
const booking: Booking = {
  id: 'b1', tripId: 't1', confirmationNumber: 'R-1', advertisedPriceCash: 380, advertisedPricePoints: null, loyaltyProgramId: null, notes: null,
  createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, bookingSite: 'Expedia', dueLaterCash: 380,
};
const valid = () => ({ ...emptyCarDraft(), name: 'Hertz', pickupDate: '2027-03-01', returnDate: '2027-03-05' });

describe('carDraft', () => {
  it('round-trips an element and its booking', () => {
    const draft = carDraftFromElement(car(), booking);
    expect(draft).toMatchObject({
      name: 'Hertz', notes: 'Gold aisle', carClass: 'mystery', pickupTime: '10:30', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO',
      returnSameAsPickup: true, actualMakeModel: 'Kia K5', destinationId: 'd1', drivers: [{ participantId: 'p1', isPrimary: true }],
      bookingSite: 'Expedia', confirmationNumber: 'R-1', priceCash: '380',
    });
    const payload = carPayload(draft);
    expect(payload).toMatchObject({ elementType: 'car_rental', name: 'Hertz', notes: 'Gold aisle' });
    expect(payload.typeSpecificData).toEqual({
      carClass: 'mystery', exampleModel: null,
      pickupDate: '2027-03-01', pickupTime: '10:30', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', pickupAddress: null, pickupPhone: null,
      returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: '09:00',
      returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
      actualMakeModel: 'Kia K5', actualColor: 'Gray', actualPlate: null, destinationId: 'd1',
      drivers: [{ participantId: 'p1', isPrimary: true }],
    });
    expect(payload.booking).toMatchObject({ bookingSite: 'Expedia', confirmationNumber: 'R-1', dueLaterCash: 380 });
    expect(isCarDraftDirty(draft, carDraftFromElement(car(), booking))).toBe(false);
    expect(isCarDraftDirty(draft, { ...draft, name: 'Avis' })).toBe(true);
  });

  it('reads an element without details', () => {
    expect(carDraftFromElement(car({ carRentalDetails: null, notes: undefined }), null)).toEqual({ ...emptyCarDraft(), name: 'Hertz' });
  });

  it('uppercases airport codes and drops codes for non-airport ends', () => {
    const d = { ...valid(), pickupLocationType: 'shuttle' as const, pickupAirportCode: ' mco ', returnSameAsPickup: false,
      returnLocationType: 'non_airport' as const, returnAirportCode: 'TPA', returnAddress: '5 Beach Rd' };
    expect(carPayload(d).typeSpecificData).toMatchObject({
      pickupAirportCode: 'MCO', returnLocationType: 'non_airport', returnAirportCode: null, returnAddress: '5 Beach Rd',
    });
  });

  it('nulls the return location when returning to the pickup', () => {
    const d = { ...valid(), returnLocationType: 'on_airport' as const, returnAirportCode: 'TPA', returnAddress: 'x', returnPhone: '1' };
    expect(carPayload(d).typeSpecificData).toMatchObject({
      returnSameAsPickup: true, returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
    });
  });

  it('validates', () => {
    expect(validateCarDraft(valid())).toBeNull();
    expect(validateCarDraft({ ...valid(), name: ' ' })).toBe('Rental company is required');
    expect(validateCarDraft({ ...valid(), pickupDate: '' })).toBe('Pickup date is required');
    expect(validateCarDraft({ ...valid(), returnDate: '' })).toBe('Return date is required');
    expect(validateCarDraft({ ...valid(), returnDate: '2027-02-28' })).toBe('Return must be after pickup');
    expect(validateCarDraft({ ...valid(), returnDate: '2027-03-01', pickupTime: '10:00', returnTime: '09:00' })).toBe('Return must be after pickup');
    expect(validateCarDraft({ ...valid(), returnDate: '2027-03-01', pickupTime: '10:00', returnTime: '18:00' })).toBeNull();
    expect(validateCarDraft({ ...valid(), pickupLocationType: 'on_airport', pickupAirportCode: 'M1' })).toBe('Airport codes must be 3 or 4 letters');
    expect(validateCarDraft({ ...valid(), returnSameAsPickup: false, returnLocationType: 'shuttle', returnAirportCode: 'TOOLONG' }))
      .toBe('Airport codes must be 3 or 4 letters');
    expect(validateCarDraft({ ...valid(), drivers: [{ participantId: 'p1', isPrimary: true }, { participantId: 'p2', isPrimary: true }] }))
      .toBe('Only one primary driver');
    expect(validateCarDraft({ ...valid(), priceCash: '-1' })).toBe('Amounts must be 0 or more');
  });

  it('drops the booking fields when planned', () => {
    const payload = carPayload(carDraftFromElement(car(), booking), 'planned');
    expect(payload.booking).toMatchObject({ status: 'planned', bookingSite: null, confirmationNumber: null, advertisedPriceCash: 380 });
    expect(payload.booking).not.toHaveProperty('dueLaterCash');
  });
});

describe('draft edits', () => {
  it('defaults the return date to the day after pickup', () => {
    expect(withPickupDate(emptyCarDraft(), '2027-03-01')).toMatchObject({ pickupDate: '2027-03-01', returnDate: '2027-03-02' });
    expect(withPickupDate({ ...emptyCarDraft(), returnDate: '2027-03-09' }, '2027-03-01').returnDate).toBe('2027-03-09');
    expect(withPickupDate(emptyCarDraft(), '').returnDate).toBe('');
  });

  it('starts the return location empty for a one-way rental', () => {
    const d = { ...emptyCarDraft(), returnLocationType: 'on_airport' as const, returnAirportCode: 'TPA', returnAddress: 'x', returnPhone: '1' };
    expect(withReturnSameAsPickup(d, false)).toMatchObject({
      returnSameAsPickup: false, returnLocationType: null, returnAirportCode: '', returnAddress: '', returnPhone: '',
    });
    expect(withReturnSameAsPickup(d, true).returnSameAsPickup).toBe(true);
  });

  it('makes the first driver primary and keeps one primary', () => {
    let drivers = toggleDriver([], 'p1', true);
    expect(drivers).toEqual([{ participantId: 'p1', isPrimary: true }]);
    drivers = toggleDriver(drivers, 'p2', true);
    expect(drivers).toEqual([{ participantId: 'p1', isPrimary: true }, { participantId: 'p2', isPrimary: false }]);
    drivers = setPrimaryDriver(drivers, 'p2');
    expect(drivers).toEqual([{ participantId: 'p1', isPrimary: false }, { participantId: 'p2', isPrimary: true }]);
    drivers = toggleDriver(drivers, 'p2', false);
    expect(drivers).toEqual([{ participantId: 'p1', isPrimary: true }]);
    expect(toggleDriver(drivers, 'p1', true)).toBe(drivers);
  });
});
