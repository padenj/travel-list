import { describe, it, expect } from 'vitest';
import { Booking, TripDestination, TripElement } from '../types/trip';
import { buildLodgingRows, lodgingTotals, stayBooking, stayPriceLabel } from '../utils/lodgingRows';

const now = new Date(2027, 1, 20, 12, 0);

function stay(id: string, over: Partial<TripElement> = {}, checkIn = '2027-03-01', checkOut = '2027-03-05'): TripElement {
  return {
    id, tripId: 't1', elementType: 'hotel', name: `Stay ${id}`, sortPosition: 0, createdAt: '', updatedAt: '',
    hotelDetails: { address: null, phone: null, website: null, checkInDate: checkIn, checkInTime: null, checkOutDate: checkOut, checkOutTime: null, destinationId: null },
    rooms: [], bookingId: `b-${id}`, ...over,
  };
}

function booking(elementId: string, over: Partial<Booking> = {}): Booking {
  return {
    id: `b-${elementId}`, tripId: 't1', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
    loyaltyProgramId: null, notes: null, createdAt: '', updatedAt: '', elementIds: [elementId], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, ...over,
  };
}

describe('stayBooking', () => {
  it('finds by bookingId, else the non-cancelled link, else the last cancelled one', () => {
    const b = booking('h1');
    expect(stayBooking(stay('h1'), [b])).toBe(b);
    expect(stayBooking(stay('h1', { bookingId: undefined }), [b])).toBe(b);
    expect(stayBooking(stay('h2'), [b])).toBeNull();

    const old = booking('h1', { id: 'b-old', status: 'cancelled' });
    const current = booking('h1', { id: 'b-new', replacesBookingId: 'b-old' });
    expect(stayBooking(stay('h1', { bookingId: undefined }), [old, current])).toBe(current);
    expect(stayBooking(stay('h1', { bookingId: undefined }), [old])).toBe(old);
  });
});

describe('buildLodgingRows', () => {
  it('builds price with nightly rate, confirm label, room count and remaining', () => {
    const el = stay('h1', { rooms: [{ id: 'r1', elementId: 'h1', position: 0, roomType: 'suite', beds: [], description: null, amenities: [], otherAmenities: null, travelerIds: [] }] });
    const b = booking('h1', {
      advertisedPriceCash: 1612, advertisedRateCash: 403, siteItineraryNumber: '7231004', confirmationNumber: 'H-88213',
      dueAtBookingCash: 1430, dueLaterCash: 182.4, actualTotalCash: 1430, refundability: 'free', cancelBy: '2027-02-27T18:00',
    });
    const [row] = buildLodgingRows([el], [b], [], now);
    expect(row).toMatchObject({
      priceLabel: '$1,612.40 total · $1,430.00 at booking · $182.40 at check-in ($403.10/nt)', paid: 'Paid $1,430.00',
      confirmation: '7231004 / H-88213', roomCount: 1,
      remaining: 'Remaining $182.40 at check-in', deadline: { state: 'soon' },
    });
    expect(row.dateLabel).toBe('Mar 1 → Mar 5 · 4 nts');
  });

  it('falls back to the quote, then paid, then a dash', () => {
    expect(buildLodgingRows([stay('h1')], [booking('h1', { advertisedPriceCash: 1612 })], [], now)[0].priceLabel).toBe('Quote $1,612 ($403/nt)');
    expect(buildLodgingRows([stay('h1')], [booking('h1', { actualTotalCash: 50 })], [], now)[0]).toMatchObject({ priceLabel: 'Paid $50.00', paid: null });
    expect(buildLodgingRows([stay('h1')], [], [], now)[0]).toMatchObject({ priceLabel: '—', confirmation: '—', remaining: null, deadline: null, paid: null });
  });

  it('shows what was paid on every row that has payments, any status', () => {
    const rows = buildLodgingRows(
      [stay('h1'), stay('h2'), stay('h3')],
      [
        booking('h1', { dueAtBookingCash: 746.58, dueLaterCash: 100, actualTotalCash: 500 }),
        booking('h2', { status: 'cancelled', dueAtBookingCash: 300, actualTotalCash: 20 }),
        booking('h3', { dueAtBookingCash: 300 }),
      ],
      [], now,
    );
    const byId = Object.fromEntries(rows.map(r => [r.id, r]));
    expect(byId.h1).toMatchObject({ paid: 'Paid $500.00', remaining: 'Remaining $346.58 (incl. $246.58 due at booking)' });
    expect(byId.h2.paid).toBe('Paid $20.00');
    expect(byId.h3.paid).toBeNull();
  });

  it('shows no remaining when paid in full or no dues', () => {
    expect(buildLodgingRows([stay('h1')], [booking('h1', { dueAtBookingCash: 100, actualTotalCash: 100 })], [], now)[0].remaining).toBeNull();
    expect(buildLodgingRows([stay('h1')], [booking('h1', { advertisedPriceCash: 100 })], [], now)[0].remaining).toBeNull();
  });

  it('uses only whichever confirmation numbers exist', () => {
    expect(buildLodgingRows([stay('h1')], [booking('h1', { confirmationNumber: 'H-1' })], [], now)[0].confirmation).toBe('H-1');
  });

  it('attaches the destination and sorts by check-in', () => {
    const dest: TripDestination = { id: 'd1', tripId: 't1', name: 'Cabo', color: 'teal', position: 0, packingListId: 'pl1', memberIds: [] };
    const a = stay('a', {}, '2027-03-05', '2027-03-06');
    const b = stay('b', { hotelDetails: { ...stay('b').hotelDetails!, destinationId: 'd1' } });
    const rows = buildLodgingRows([a, b], [], [dest], now);
    expect(rows.map(r => r.id)).toEqual(['b', 'a']);
    expect(rows[0].destination).toEqual({ name: 'Cabo', color: 'teal' });
  });
  it('adds the status; only booked stays get a deadline or remaining amount', () => {
    const due = { dueAtBookingCash: 100, dueLaterCash: 50, actualTotalCash: 100, refundability: 'free' as const, cancelBy: '2027-02-27T18:00' };
    const rows = buildLodgingRows(
      [stay('h1'), stay('h2'), stay('h3'), stay('h4', { dismissedAt: '2027-01-05' })],
      [booking('h1', due), booking('h2', { ...due, status: 'planned' }), booking('h3', { ...due, status: 'cancelled' }), booking('h4', { status: 'planned' })],
      [], now,
    );
    const byId = Object.fromEntries(rows.map(r => [r.id, r]));
    expect(byId.h1).toMatchObject({ status: 'booked', remaining: 'Remaining $50.00 at check-in', deadline: { state: 'soon' } });
    expect(byId.h2).toMatchObject({ status: 'planned', remaining: null, deadline: null });
    expect(byId.h3).toMatchObject({ status: 'cancelled', remaining: null, deadline: null });
    expect(byId.h4.status).toBe('dismissed');
  });
});

describe('stayPriceLabel', () => {
  const b = (over: Partial<Booking>) => booking('h1', over);

  it('labels the dues: total, the split, and per night for a cash-only total', () => {
    expect(stayPriceLabel(b({ dueAtBookingCash: 746.58, dueLaterCash: 100 }), 6))
      .toBe('$846.58 total · $746.58 at booking · $100.00 at check-in ($141.10/nt)');
    expect(stayPriceLabel(b({ dueAtBookingCash: 746.58 }), 6)).toBe('$746.58 total ($124.43/nt)');
    expect(stayPriceLabel(b({ dueLaterCash: 820.49, dueLaterNotes: 'PHP 52,275.00' }), 6)).toBe('$820.49 total · at check-in ($136.75/nt)');
    expect(stayPriceLabel(b({ dueAtBookingCash: 79.96, dueAtBookingPoints: 40000 }), 6)).toBe('40,000 pts + $79.96 total');
    expect(stayPriceLabel(b({ dueAtBookingCash: 746.58 }), null)).toBe('$746.58 total');
  });

  it('labels the quote when no due is set (or every due is 0)', () => {
    expect(stayPriceLabel(b({ advertisedPriceCash: 747, advertisedRateCash: 111 }), 6)).toBe('Quote $747 ($111/nt)');
    expect(stayPriceLabel(b({ advertisedPriceCash: 747 }), 6)).toBe('Quote $747 ($124.50/nt)');
    expect(stayPriceLabel(b({ advertisedRateCash: 111 }), 6)).toBe('Quote $111/nt');
    expect(stayPriceLabel(b({ advertisedPricePoints: 40000 }), 6)).toBe('Quote 40,000 pts');
    expect(stayPriceLabel(b({ advertisedPriceCash: 747, advertisedRateCash: 111, dueAtBookingCash: 0 }), 6)).toBe('Quote $747 ($111/nt)');
  });

  it('ignores the dues of a planned stay and labels its quote', () => {
    const dues = { dueAtBookingCash: 300, dueLaterCash: 100 };
    expect(stayPriceLabel(b({ status: 'planned', ...dues, advertisedPriceCash: 747, advertisedRateCash: 111 }), 6)).toBe('Quote $747 ($111/nt)');
    expect(stayPriceLabel(b({ status: 'planned', ...dues, advertisedPriceCash: 747 }), 6)).toBe('Quote $747 ($124.50/nt)');
    expect(stayPriceLabel(b({ status: 'planned', ...dues }), 6)).toBe('—');
    expect(stayPriceLabel(b({ status: 'planned', ...dues, actualTotalCash: 50 }), 6)).toBe('Paid $50.00');
  });

  it('falls back to what was paid, then a dash', () => {
    expect(stayPriceLabel(b({ actualTotalCash: 50 }), 6)).toBe('Paid $50.00');
    expect(stayPriceLabel(b({}), 6)).toBe('—');
    expect(stayPriceLabel(null, 6)).toBe('—');
  });
});

describe('lodgingTotals', () => {
  it('uses dues, else advertised, else paid, per stay', () => {
    const els = [stay('h1'), stay('h2'), stay('h3')];
    const bs = [
      booking('h1', { dueAtBookingCash: 100, dueLaterCash: 20, advertisedPriceCash: 999 }),
      booking('h2', { advertisedPriceCash: 300, advertisedPricePoints: 1000 }),
      booking('h3', { actualTotalCash: 50 }),
    ];
    expect(lodgingTotals(els, bs)).toEqual({
      cash: 470, points: 1000, label: '1,000 pts + $470.00', paidCash: 50, paidPoints: 0, paidLabel: '$50.00',
    });
  });

  it('counts booked stays only', () => {
    const els = [stay('h1'), stay('h2'), stay('h3')];
    const bs = [
      booking('h1', { dueAtBookingCash: 100 }),
      booking('h2', { dueAtBookingCash: 200, status: 'planned' }),
      booking('h3', { dueAtBookingCash: 300, status: 'cancelled', actualTotalCash: 20 }),
    ];
    expect(lodgingTotals(els, bs)).toEqual({
      cash: 100, points: 0, label: '$100.00', paidCash: 20, paidPoints: 0, paidLabel: '$20.00',
    });
  });

  it('sums what was paid over every stay booking, cancelled ones included, each once', () => {
    const flight: TripElement = { id: 'f1', tripId: 't1', elementType: 'flight', name: 'Out', sortPosition: 0, createdAt: '', updatedAt: '' };
    const els = [stay('h1'), stay('h2'), flight];
    const bs = [
      booking('h1', { id: 'b-old', status: 'cancelled', dueAtBookingCash: 800, actualTotalCash: 30 }),
      booking('h1', { replacesBookingId: 'b-old', dueAtBookingCash: 746.58, dueLaterCash: 100, actualTotalCash: 500 }),
      booking('h2', { status: 'planned', advertisedPriceCash: 747 }),
      booking('f1', { actualTotalCash: 999 }),
    ];
    expect(lodgingTotals(els, bs)).toMatchObject({ cash: 846.58, paidCash: 530, paidPoints: 0, paidLabel: '$530.00' });
  });
});
