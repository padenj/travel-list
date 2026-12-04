import { describe, it, expect } from 'vitest';
import { Booking } from '../types/trip';
import { bookingReference, fareComparison, flightInfoFrom, flightInfoHasPoints, flightInfoWithoutPoints, flightInfoPayload, validateFlightInfo } from '../utils/flightBookingInfo';
import { JourneyGridValue } from '../utils/journeyPrices';

const booking = {
  bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', loyaltyProgramId: 'lp1',
  advertisedPriceCash: 725, advertisedPricePoints: null,
} as Booking;

const grid = (...cash: string[]): JourneyGridValue => ({
  perTraveler: false,
  journeys: cash.map((c, i) => ({ elementId: `f${i}`, price: { cash: c, points: '' }, travelers: {} })),
});

describe('flight booking info', () => {
  it('fills the draft from a booking and back', () => {
    const info = flightInfoFrom(booking);
    expect(info).toEqual({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', loyaltyProgram: { id: 'lp1' }, advertisedCash: '725', advertisedPoints: '',
    });
    expect(flightInfoPayload(info)).toEqual({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', loyaltyProgramId: 'lp1',
      advertisedPriceCash: 725, advertisedPricePoints: null,
    });
    expect(flightInfoPayload({ ...info, loyaltyProgram: { name: 'Rapid Rewards' } })).toMatchObject({ loyaltyProgramName: 'Rapid Rewards' });
    expect(flightInfoFrom(undefined).bookingSite).toBe('');
    expect(flightInfoFrom(undefined).loyaltyProgram).toBeNull();
  });

  it('sends no itinerary or confirmation number for a new planned booking', () => {
    expect(flightInfoPayload(flightInfoFrom(booking), { references: false })).toMatchObject({ siteItineraryNumber: null, confirmationNumber: null });
  });

  it('validates the advertised price', () => {
    expect(validateFlightInfo({ ...flightInfoFrom(booking), advertisedCash: '-1' })).toBe('Amounts must be 0 or more');
    expect(validateFlightInfo({ ...flightInfoFrom(booking), advertisedPoints: '1.5' })).toBe('Points must be a whole number, 0 or more');
    expect(validateFlightInfo(flightInfoFrom(booking))).toBeNull();
  });

  it('compares the per-person fare with the advertised price', () => {
    expect(fareComparison(grid('724.99'), '725')).toBe('Fare $724.99/person vs advertised $725.00 (-$0.01)');
    expect(fareComparison(grid('400', '350'), '725')).toBe('Fare $750.00/person vs advertised $725.00 (+$25.00)');
    expect(fareComparison(grid('725'), '725')).toBe('Fare $725.00/person vs advertised $725.00 (same)');
    expect(fareComparison(grid(''), '725')).toBe('');
    expect(fareComparison(grid('724.99'), '')).toBe('');
  });

  it('joins the site itinerary # and the airline confirmation #', () => {
    expect(bookingReference(booking)).toBe('7212345 / PRABC1');
    expect(bookingReference({ siteItineraryNumber: null, confirmationNumber: 'ABC123' })).toBe('ABC123');
    expect(bookingReference({ siteItineraryNumber: null, confirmationNumber: null })).toBe('');
  });
});

describe('flight info points', () => {
  it('detects and clears the advertised points', () => {
    const info = { ...flightInfoFrom(undefined), advertisedCash: '725', advertisedPoints: '750' };
    expect(flightInfoHasPoints(info)).toBe(true);
    expect(flightInfoHasPoints(flightInfoFrom(undefined))).toBe(false);
    expect(flightInfoWithoutPoints(info)).toMatchObject({ advertisedCash: '725', advertisedPoints: '' });
  });
});
