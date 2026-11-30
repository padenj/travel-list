import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { closeDb } from '../db';
import { seedFamilyTrip } from '../test-utils/destinationFixtures';
import { TripElementRepository } from './tripElementRepository';
import { BookingRepository } from './bookingRepository';

describe('TripElementRepository: dismissed and stay booking', () => {
  let tripId: string;
  let elements: TripElementRepository;
  let bookings: BookingRepository;

  beforeEach(async () => {
    ({ tripId } = await seedFamilyTrip());
    elements = new TripElementRepository();
    bookings = new BookingRepository();
  });
  afterEach(async () => { await closeDb(); });

  const stay = () => elements.createElement(tripId, {
    elementType: 'hotel', name: 'Casa', typeSpecificData: { checkInDate: '2027-03-01', checkOutDate: '2027-03-03' },
  });

  it('sets and clears dismissedAt', async () => {
    const el = await stay();
    expect(el.dismissedAt).toBeNull();
    await elements.setDismissedAt(el.id, '2027-01-05');
    expect((await elements.getElementById(el.id))!.dismissedAt).toBe('2027-01-05');
    expect((await elements.getElementsByTrip(tripId))[0].dismissedAt).toBe('2027-01-05');
    await elements.setDismissedAt(el.id, null);
    expect((await elements.getElementById(el.id))!.dismissedAt).toBeNull();
  });

  it('bookingId prefers the active booking, else the latest cancelled one', async () => {
    const el = await stay();
    const first = await bookings.createBooking(tripId, { elementIds: [el.id], travelerIds: [] });
    await bookings.setStatus(first.id, 'cancelled', '2027-01-01');
    const second = await bookings.createBooking(tripId, { elementIds: [el.id], travelerIds: [] });
    expect((await elements.getElementById(el.id))!.bookingId).toBe(second.id);
    await bookings.setStatus(second.id, 'cancelled', '2027-01-02');
    expect((await elements.getElementById(el.id))!.bookingId).toBe(second.id);
  });

  it('with several non-cancelled bookings, bookingId matches getBookingIdForElement', async () => {
    const el = await stay();
    await bookings.createBooking(tripId, { elementIds: [el.id], travelerIds: [] });
    await bookings.createBooking(tripId, { elementIds: [el.id], travelerIds: [] });
    const expected = await bookings.getBookingIdForElement(el.id);
    expect(expected).not.toBeNull();
    expect((await elements.getElementById(el.id))!.bookingId).toBe(expected);
  });
});
