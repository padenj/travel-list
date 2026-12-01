import { describe, it, expect } from 'vitest';
import { buildCarRows, carTotals } from '../utils/carRows';
import { Booking, CarRentalDetails, TripDestination, TripElement } from '../types/trip';

const now = new Date(2027, 1, 20, 12, 0);

const details = (over: Partial<CarRentalDetails> = {}): CarRentalDetails => ({
  carClass: 'midsize', exampleModel: null,
  pickupDate: '2027-03-01', pickupTime: null, pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', pickupAddress: null, pickupPhone: null,
  returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: null,
  returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
  actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, drivers: [], ...over,
});
const car = (id: string, name: string, over: Partial<CarRentalDetails> = {}, el: Partial<TripElement> = {}): TripElement => ({
  id, tripId: 't1', elementType: 'car_rental', name, sortPosition: 0, createdAt: '', updatedAt: '',
  carRentalDetails: details(over), bookingId: `b-${id}`, ...el,
});
const booking = (elementId: string, over: Partial<Booking> = {}): Booking => ({
  id: `b-${elementId}`, tripId: 't1', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
  loyaltyProgramId: null, notes: null, createdAt: '', updatedAt: '', elementIds: [elementId], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, ...over,
});
const orlando: TripDestination = { id: 'd1', tripId: 't1', name: 'Orlando', color: '#f00', position: 0, packingListId: 'l1', memberIds: [] };

describe('buildCarRows', () => {
  it('builds a booked car paid at pickup', () => {
    const el = car('c1', 'Hertz', { destinationId: 'd1' });
    const b = booking('c1', {
      siteItineraryNumber: '72', confirmationNumber: 'R-1', dueAtBookingCash: 350, dueLaterCash: 62, actualTotalCash: 350,
      refundability: 'free', cancelBy: '2027-02-27',
    });
    const [row] = buildCarRows([el], [b], [orlando], now);
    expect(row).toMatchObject({
      id: 'c1', name: 'Hertz · Midsize', dateLabel: 'Mar 1 → Mar 5 · 4 days', days: 4, locationLabel: 'MCO · On airport',
      priceLabel: '$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)',
      confirmation: '72 / R-1', status: 'booked', destination: { name: 'Orlando', color: '#f00' },
      paid: 'Paid $350.00', remaining: 'Remaining $62.00 at pickup',
    });
    expect(row.deadline).toEqual({ label: 'Free cancel until Feb 27', state: 'soon' });
  });

  it('shows the quote, a one-way shuttle route and a single day', () => {
    const el = car('c1', 'Fox', {
      carClass: null, pickupLocationType: 'shuttle', returnSameAsPickup: false, returnLocationType: 'on_airport', returnAirportCode: 'TPA',
      returnDate: '2027-03-02',
    });
    const [row] = buildCarRows([el], [booking('c1', { status: 'planned', advertisedPriceCash: 95 })], [], now);
    expect(row).toMatchObject({
      name: 'Fox', dateLabel: 'Mar 1 → Mar 2 · 1 day', locationLabel: 'MCO → TPA · Shuttle', priceLabel: 'Quote $95 ($95/day)',
      confirmation: '—', status: 'planned', deadline: null, paid: null, remaining: null,
    });
  });

  it('sorts by pickup date then name and skips other elements', () => {
    const rows = buildCarRows([
      car('c1', 'Sixt', { pickupDate: '2027-03-04', returnDate: '2027-03-06' }),
      car('c2', 'Avis'),
      car('c3', 'Alamo', { pickupDate: '2027-03-04', returnDate: '2027-03-06' }),
      { id: 'h1', tripId: 't1', elementType: 'hotel', name: 'Inn', sortPosition: 0, createdAt: '', updatedAt: '' },
    ], [], [], now);
    expect(rows.map(r => r.id)).toEqual(['c2', 'c3', 'c1']);
  });
});

describe('carTotals', () => {
  it('totals booked cars only', () => {
    const totals = carTotals(
      [car('c1', 'Hertz'), car('c2', 'Avis'), { id: 'h1', tripId: 't1', elementType: 'hotel', name: 'Inn', sortPosition: 0, createdAt: '', updatedAt: '', bookingId: 'b-h1' }],
      [
        booking('c1', { dueAtBookingCash: 350, dueLaterCash: 62, actualTotalCash: 350 }),
        booking('c2', { status: 'planned', advertisedPriceCash: 500 }),
        booking('h1', { advertisedPriceCash: 900 }),
      ],
    );
    expect(totals).toMatchObject({ cash: 412, label: '$412.00', paidCash: 350, paidLabel: '$350.00' });
  });
});
