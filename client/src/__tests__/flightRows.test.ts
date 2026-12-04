import { describe, it, expect } from 'vitest';
import { Booking, FlightLeg, TripElement } from '../types/trip';
import { buildFlightRows, flightTotals, formatClock, formatPrice, formatRowDate } from '../utils/flightRows';

function leg(overrides: Partial<FlightLeg>): FlightLeg {
  return {
    id: 'leg',
    elementId: 'el',
    legOrder: 1,
    departureAirport: 'DEN',
    departureDatetime: '2026-08-29T09:00',
    arrivalAirport: 'SJD',
    arrivalDatetime: '2026-08-29T13:05',
    createdAt: '',
    updatedAt: '',
    ...overrides,
  } as FlightLeg;
}

function flight(id: string, name: string, legs: FlightLeg[], extra: Partial<TripElement> = {}): TripElement {
  return {
    id,
    tripId: 't',
    elementType: 'flight',
    name,
    sortPosition: 0,
    createdAt: '',
    updatedAt: '',
    legs,
    ...extra,
  } as TripElement;
}

function booking(id: string, elementIds: string[], extra: Partial<Booking> = {}): Booking {
  return {
    id,
    tripId: 't',
    confirmationNumber: null,
    advertisedPriceCash: null,
    advertisedPricePoints: null,
    loyaltyProgramId: null,
    notes: null,
    createdAt: '',
    updatedAt: '',
    elementIds,
    travelerIds: [],
    actualTotalCash: 0,
    actualTotalPoints: 0,
    ...extra,
  };
}

describe('flightRows formatting', () => {
  it('formats clock times', () => {
    expect(formatClock('2026-08-29T00:05')).toBe('12:05 AM');
    expect(formatClock('2026-08-29T09:00')).toBe('9:00 AM');
    expect(formatClock('2026-08-29T12:30')).toBe('12:30 PM');
    expect(formatClock('2026-08-29T19:35')).toBe('7:35 PM');
    expect(formatClock(undefined)).toBe('');
  });

  it('formats the row date with weekday', () => {
    expect(formatRowDate('2026-08-29T09:00')).toBe('Sat 8/29');
    expect(formatRowDate('')).toBe('');
  });

  it('formats cash, points, and both', () => {
    expect(formatPrice(5.6, 9000)).toBe('9,000 pts + $5.60');
    expect(formatPrice(undefined, 5000)).toBe('5,000 pts');
    expect(formatPrice(137, null)).toBe('$137.00');
    expect(formatPrice(null, null)).toBe('');
  });
});

describe('buildFlightRows', () => {
  const outbound = flight('el-1', 'DEN → PHX → SJD', [
    leg({ id: 'l2', legOrder: 2, departureAirport: 'PHX', departureDatetime: '2026-08-29T11:20', arrivalAirport: 'SJD', arrivalDatetime: '2026-08-29T13:05', airline: 'WN', flightNumber: '310' }),
    leg({ id: 'l1', legOrder: 1, departureAirport: 'DEN', departureDatetime: '2026-08-29T09:00', arrivalAirport: 'PHX', arrivalDatetime: '2026-08-29T10:10', airline: 'WN', flightNumber: '722', layoverMinutesAfter: 70 }),
  ]);
  const inbound = flight('el-2', 'SJD → DEN', [
    leg({ id: 'l3', departureAirport: 'SJD', departureDatetime: '2026-09-05T19:35', arrivalAirport: 'DEN', arrivalDatetime: '2026-09-06T00:10', airline: 'WN', flightNumber: '692' }),
  ]);

  it('builds sorted rows with ordered legs, layovers and day offsets', () => {
    const rows = buildFlightRows([inbound, outbound], []);
    expect(rows.map(r => r.id)).toEqual(['el-1', 'el-2']);
    expect(rows[0].dateLabel).toBe('Sat 8/29');
    expect(rows[0].legs).toEqual([
      { id: 'l1', label: 'WN722', route: 'DEN → PHX', times: '9:00 AM → 10:10 AM', layoverAfter: '1h 10m' },
      { id: 'l2', label: 'WN310', route: 'PHX → SJD', times: '11:20 AM → 1:05 PM', layoverAfter: null },
    ]);
    expect(rows[1].legs[0].times).toBe('7:35 PM → 12:10 AM +1');
  });

  it('marks an arrival on the previous calendar day', () => {
    const dateLine = flight('el-4', 'HND → HNL', [
      leg({ id: 'l4', departureAirport: 'HND', departureDatetime: '2026-12-22T00:05', arrivalAirport: 'HNL', arrivalDatetime: '2026-12-21T12:05' }),
    ]);
    expect(buildFlightRows([dateLine], [])[0].legs[0].times).toBe('12:05 AM → 12:05 PM -1');
  });

  it('sorts flights without legs last and shows no date', () => {
    const empty = flight('el-3', 'Home', []);
    const rows = buildFlightRows([empty, outbound], []);
    expect(rows.map(r => r.id)).toEqual(['el-1', 'el-3']);
    expect(rows[1].dateLabel).toBe('');
    expect(rows[1].legs).toEqual([]);
  });

  it('ignores non-flight elements', () => {
    const hotel = flight('el-h', 'Hotel', [], { elementType: 'hotel' });
    expect(buildFlightRows([hotel, outbound], []).map(r => r.id)).toEqual(['el-1']);
  });

  it('uses non-cancelled bookings for per-person price, confirmation and count', () => {
    const roundTrip = booking('b1', ['el-1', 'el-2'], {
      confirmationNumber: 'ABC123',
      journeyPrices: [
        { elementId: 'el-1', priceCash: 5.6, pricePoints: 14000, travelerPrices: [] },
        { elementId: 'el-2', priceCash: 5.6, pricePoints: 9000, travelerPrices: [] },
      ],
    });
    const solo = booking('b2', ['el-1'], {
      confirmationNumber: 'QRS456', journeyPrices: [{ elementId: 'el-1', priceCash: 5.6, pricePoints: null, travelerPrices: [] }],
    });
    const cancelled = booking('b3', ['el-1'], {
      confirmationNumber: 'OLD999', status: 'cancelled', journeyPrices: [{ elementId: 'el-1', priceCash: 900, pricePoints: null, travelerPrices: [] }],
    });
    const rows = buildFlightRows([outbound, inbound], [roundTrip, solo, cancelled]);
    expect(rows[0]).toMatchObject({ confirmation: 'ABC123, QRS456', priceLabel: '14,000 pts + $5.60 · $5.60', bookingCount: 2, status: 'booked' });
    expect(rows[1]).toMatchObject({ confirmation: 'ABC123', priceLabel: '9,000 pts + $5.60', bookingCount: 1 });
  });

  it('gives each row its element status; cancelled-only flights still show their bookings', () => {
    const planned = booking('b1', ['el-1'], { status: 'planned', journeyPrices: [{ elementId: 'el-1', priceCash: 120, pricePoints: null, travelerPrices: [] }] });
    const cancelled = booking('b2', ['el-2'], { status: 'cancelled', confirmationNumber: 'OLD1' });
    const dismissed = flight('el-5', 'Maybe', [], { dismissedAt: '2027-01-05' });
    const rows = buildFlightRows([outbound, inbound, dismissed], [planned, cancelled]);
    expect(rows.map(r => [r.id, r.status])).toEqual([['el-1', 'planned'], ['el-2', 'cancelled'], ['el-5', 'dismissed']]);
    expect(rows[0].priceLabel).toBe('$120.00');
    expect(rows[1]).toMatchObject({ confirmation: 'OLD1', bookingCount: 1 });
  });

  it('does not show the deprecated element-level booking reference', () => {
    const legacy = flight('el-4', 'Legacy', [leg({})], { bookingReference: 'LEGACY-REF' });
    expect(buildFlightRows([legacy], [])[0].confirmation).toBe('');
  });

  it('shows the site itinerary # before the airline confirmation', () => {
    const viaExpedia = booking('b5', ['el-1'], { confirmationNumber: 'PRABC1', siteItineraryNumber: '7212345' });
    expect(buildFlightRows([outbound], [viaExpedia])[0].confirmation).toBe('7212345 / PRABC1');
  });
});

describe('flightTotals', () => {
  const a = flight('el-1', 'A', []);
  const b = flight('el-2', 'B', []);

  it('sums booked bookings once each, from their dues', () => {
    const shared = booking('b1', ['el-1', 'el-2'], { dueAtBookingCash: 11.2, dueAtBookingPoints: 14000 });
    const other = booking('b2', ['el-2'], { dueAtBookingCash: 100, dueLaterCash: 20 });
    const unrelated = booking('b3', ['hotel-1'], { dueAtBookingCash: 999 });
    expect(flightTotals([a, b], [shared, other, unrelated])).toEqual({
      cash: 131.2, points: 14000, label: '14,000 pts + $131.20', paidCash: 0, paidPoints: 0, paidLabel: '',
    });
  });

  it('leaves out planned and cancelled bookings', () => {
    const planned = booking('b1', ['el-1'], { status: 'planned', dueAtBookingCash: 500 });
    const cancelled = booking('b2', ['el-1'], { status: 'cancelled', dueAtBookingCash: 480, actualTotalCash: 20 });
    const booked = booking('b3', ['el-1'], { status: 'booked', dueAtBookingCash: 420 });
    expect(flightTotals([a], [planned, cancelled, booked])).toMatchObject({ cash: 420, points: 0 });
  });

  it('returns an empty label when nothing is priced', () => {
    expect(flightTotals([a], []).label).toBe('');
    expect(flightTotals([a], [booking('b1', ['el-1'], { advertisedPriceCash: 100, travelerIds: ['p1'] })]).label).toBe('');
  });

  it('sums what was paid over every linked booking, any status, each once', () => {
    const shared = booking('b1', ['el-1', 'el-2'], { dueAtBookingCash: 11.2, dueAtBookingPoints: 14000, actualTotalCash: 11.2, actualTotalPoints: 14000 });
    const cancelled = booking('b2', ['el-2'], { status: 'cancelled', dueAtBookingCash: 480, actualTotalCash: 20 });
    const planned = booking('b3', ['el-1'], { status: 'planned', dueAtBookingCash: 500 });
    const hotel = booking('b4', ['hotel-1'], { actualTotalCash: 999 });
    expect(flightTotals([a, b], [shared, cancelled, planned, hotel])).toMatchObject({
      cash: 11.2, points: 14000, paidCash: 31.2, paidPoints: 14000, paidLabel: '14,000 pts + $31.20',
    });
    expect(flightTotals([a], []).paidLabel).toBe('');
  });
});
