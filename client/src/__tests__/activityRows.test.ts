import { describe, it, expect } from 'vitest';
import { ActivityDetails, Booking, TripElement, TripParticipant } from '../types/trip';
import {
  activityDuesLine, activityPriceLabel, activityTotals, activityWhenLabel, activityWhoLabel, buildActivityRows,
} from '../utils/activityRows';

const details = (over: Partial<ActivityDetails> = {}): ActivityDetails => ({
  kind: 'ticket', locationName: null, address: null, startDate: '2027-05-08', startTime: null, endDate: null, endTime: null,
  durationValue: null, durationUnit: null, quantity: null, sourceType: null, website: null, ...over,
});

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['a1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', ...over,
});

const activity = (id: string, name: string, over: Partial<ActivityDetails> = {}): TripElement => ({
  id, tripId: 't', elementType: 'activity', name, sortPosition: 0, createdAt: '', updatedAt: '', bookingId: `b-${id}`,
  activityDetails: details(over),
});

const people: TripParticipant[] = ['Dad', 'Mom', 'Ann', 'Ben'].map(n => ({ id: n.toLowerCase(), tripId: 't', displayName: n, createdAt: '' }));

describe('activityWhenLabel', () => {
  it.each([
    [{}, 'Sat, May 8'],
    [{ startTime: '19:30' }, 'Sat, May 8 · 7:30 PM'],
    [{ startTime: '10:00', endTime: '12:00' }, 'Sat, May 8 · 10:00 AM–12:00 PM'],
    [{ startTime: '10:00', endDate: '2027-05-08', endTime: '12:00' }, 'Sat, May 8 · 10:00 AM–12:00 PM'],
    [{ startDate: '2027-05-10', endDate: '2027-05-13' }, 'May 10 → May 13 · 4 days'],
    [{ startDate: '2027-05-10', startTime: '05:00', endDate: '2027-05-13', durationValue: 4, durationUnit: 'days' as const }, 'May 10 → May 13 · 4 days'],
    [{ startTime: '09:00', durationValue: 3, durationUnit: 'hours' as const }, 'Sat, May 8 · 9:00 AM · 3 hrs'],
    [{ startTime: '09:00', durationValue: 1, durationUnit: 'hours' as const }, 'Sat, May 8 · 9:00 AM · 1 hr'],
    [{ startDate: '2027-05-10', durationValue: 4, durationUnit: 'days' as const }, 'Mon, May 10 · 4 days'],
    [{ startDate: null }, ''],
  ])('%o → %s', (over, label) => {
    expect(activityWhenLabel(details(over))).toBe(label);
  });
});

describe('activityWhoLabel', () => {
  it.each([
    ['ticket', [], null, ''],
    ['ticket', ['dad', 'mom'], 2, 'Dad, Mom · 2 tickets'],
    ['ticket', ['dad'], 1, 'Dad · 1 ticket'],
    ['reservation', [], 4, 'party of 4'],
    ['tour', ['dad', 'mom', 'ann', 'ben'], 4, '4 travelers · 4 people'],
    ['tour', ['dad'], 1, 'Dad · 1 person'],
  ] as const)('%s %o %s', (kind, ids, quantity, label) => {
    expect(activityWhoLabel(kind, [...ids], people, quantity)).toBe(label);
  });
});

describe('activityPriceLabel', () => {
  it.each([
    ['per person', booking({ dueAtBookingCash: 1500, journeyPrices: [{ elementId: 'a1', priceCash: 750, pricePoints: null, travelerPrices: [] }] }), 'tour',
      '$1,500.00 total ($750.00/person)'],
    ['per person + later', booking({ dueAtBookingCash: 1500, dueLaterCash: 100, journeyPrices: [{ elementId: 'a1', priceCash: 750, pricePoints: null, travelerPrices: [] }] }), 'tour',
      '$1,600.00 total ($750.00/person) · $100.00 on tour'],
    ['both', booking({ dueAtBookingCash: 120, dueLaterCash: 60 }), 'ticket', '$180.00 total · $120.00 at booking · $60.00 at venue'],
    ['at booking', booking({ dueAtBookingCash: 120 }), 'ticket', '$120.00 total'],
    ['later only', booking({ dueLaterCash: 60 }), 'reservation', '$60.00 on arrival'],
    ['planned', booking({ status: 'planned', advertisedPriceCash: 120, dueAtBookingCash: 99 }), 'ticket', 'Quote $120'],
    ['quote', booking({ advertisedPriceCash: 120 }), 'ticket', 'Quote $120'],
    ['nothing', booking(), 'reservation', 'No prepayment'],
    ['planned nothing', booking({ status: 'planned' }), 'reservation', '—'],
  ] as const)('%s', (_name, b, kind, label) => {
    expect(activityPriceLabel(b, kind)).toBe(label);
  });

  it('shows a dash with no booking', () => {
    expect(activityPriceLabel(null, 'ticket')).toBe('—');
  });
});

describe('activityDuesLine', () => {
  it('names the later amount by kind', () => {
    expect(activityDuesLine(booking({ dueAtBookingCash: 120, dueLaterCash: 60, dueLaterNotes: 'Tips' }), 'tour'))
      .toBe('Total $180.00 · At booking $120.00 · Due on tour $60.00 (Tips)');
  });
});

describe('buildActivityRows and activityTotals', () => {
  const els = [
    activity('a1', 'Inca Trail', { kind: 'tour', startDate: '2027-05-10', locationName: 'Cusco', quantity: 2 }),
    activity('a2', 'Dinner', { kind: 'reservation', startDate: '2027-05-08', startTime: '20:00', quantity: 4 }),
    activity('a3', 'Museum', { startDate: '2027-05-08' }),
    { id: 'h1', tripId: 't', elementType: 'hotel', name: 'Hotel', sortPosition: 0, createdAt: '', updatedAt: '' } as TripElement,
  ];
  const bookings = [
    booking({
      id: 'b-a1', elementIds: ['a1'], travelerIds: ['dad', 'mom'], dueAtBookingCash: 1500, dueLaterCash: 100, actualTotalCash: 500,
      journeyPrices: [{ elementId: 'a1', priceCash: 750, pricePoints: null, travelerPrices: [] }], confirmationNumber: 'AE-1',
      refundability: 'partial', cancelBy: '2027-04-01',
    }),
    booking({ id: 'b-a2', elementIds: ['a2'], travelerIds: ['dad', 'mom'], dueAtBookingCash: 120, dueLaterCash: 60, actualTotalCash: 120 }),
    booking({ id: 'b-a3', elementIds: ['a3'], status: 'planned', advertisedPriceCash: 30 }),
  ];
  const now = new Date(2027, 0, 1);

  it('sorts by date, then time (no time first), then name, and fills the row', () => {
    const rows = buildActivityRows(els, bookings, people, now);
    expect(rows.map(r => r.name)).toEqual(['Museum', 'Dinner', 'Inca Trail']);
    const [museum, dinner, trek] = rows;
    expect(museum).toMatchObject({ status: 'planned', priceLabel: 'Quote $30', confirmation: '—', deadline: null });
    expect(dinner).toMatchObject({
      kind: 'reservation', whenLabel: 'Sat, May 8 · 8:00 PM', whoLabel: 'Dad, Mom · party of 4', paid: 'Paid $120.00',
      remaining: 'Remaining $60.00 on arrival',
    });
    expect(trek).toMatchObject({
      whenLabel: 'Mon, May 10', location: 'Cusco', confirmation: 'AE-1', priceLabel: '$1,600.00 total ($750.00/person) · $100.00 on tour',
      paid: 'Paid $500.00', remaining: 'Remaining $1,100.00 (incl. $1,000.00 due at booking)',
    });
    expect(trek.deadline?.state).toBe('ok');
  });

  it('totals booked activities and what was paid', () => {
    expect(activityTotals(els, bookings)).toMatchObject({ cash: 1780, label: '$1,780.00', paidLabel: '$620.00' });
  });
});
