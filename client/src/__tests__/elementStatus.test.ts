import { describe, it, expect } from 'vitest';
import { Booking, TripElement } from '../types/trip';
import { ELEMENT_STATUS_LABEL, bookingStatus, elementStatus, isArchived } from '../utils/elementStatus';

const el = (over: Partial<TripElement> = {}): TripElement => ({
  id: 'e1', tripId: 't', elementType: 'hotel', name: 'Casa', sortPosition: 0, createdAt: '', updatedAt: '', ...over,
});
const b = (status: Booking['status'], id = status ?? 'x'): Booking => ({
  id, tripId: 't', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['e1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, status,
});

describe('elementStatus', () => {
  it('treats a missing booking status as booked', () => {
    expect(bookingStatus(b(undefined))).toBe('booked');
  });

  it('dismissed wins, then booked, then planned, then cancelled', () => {
    expect(elementStatus(el({ dismissedAt: '2027-01-01' }), [b('booked')])).toBe('dismissed');
    expect(elementStatus(el(), [b('cancelled'), b('booked')])).toBe('booked');
    expect(elementStatus(el(), [b('planned')])).toBe('planned');
    expect(elementStatus(el(), [b('cancelled')])).toBe('cancelled');
  });

  it('elements without bookings are planned; other elements\' bookings are ignored', () => {
    expect(elementStatus(el(), [])).toBe('planned');
    expect(elementStatus(el(), [{ ...b('booked'), elementIds: ['other'] }])).toBe('planned');
  });

  it('flights are booked when any booking is booked', () => {
    expect(elementStatus(el({ elementType: 'flight' }), [b('cancelled', 'c'), b('booked', 'k')])).toBe('booked');
  });

  it('archives dismissed and cancelled elements', () => {
    expect(isArchived('dismissed')).toBe(true);
    expect(isArchived('cancelled')).toBe(true);
    expect(isArchived('planned')).toBe(false);
    expect(isArchived('booked')).toBe(false);
    expect(ELEMENT_STATUS_LABEL.dismissed).toBe('Not booking');
  });
});
