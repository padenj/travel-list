/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { Booking, TripElement } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { markBooked: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { tripApi } from '../api/tripApi';
import { MarkBookedModal } from '../components/MarkBookedModal';
import { newBookingDraft, newBookingPayload, validateNewBooking } from '../utils/newBookingDraft';

const car = {
  id: 'c1', tripId: 'trip-1', elementType: 'car_rental', name: 'Fox', sortPosition: 0, createdAt: '', updatedAt: '',
  carRentalDetails: {
    carClass: 'compact', exampleModel: null, pickupDate: '2027-03-01', pickupTime: null, pickupLocationType: 'shuttle', pickupAirportCode: 'MCO',
    pickupAddress: null, pickupPhone: null, returnSameAsPickup: true, returnDate: '2027-03-04', returnTime: null,
    returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
    actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, drivers: [],
  },
} as TripElement;
const planned: Booking = {
  id: 'b1', tripId: 'trip-1', confirmationNumber: 'OLD', advertisedPriceCash: 285, advertisedPricePoints: null, loyaltyProgramId: null, notes: null,
  createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0, status: 'planned',
  siteItineraryNumber: '72',
};

describe('new booking draft for a car', () => {
  it('uses the car draft, blanking the numbers when rebooking', () => {
    const kept = newBookingDraft(planned, [car], { fresh: false });
    expect(kept.kind).toBe('car');
    if (kept.kind !== 'car') return;
    expect(kept.car).toMatchObject({ name: 'Fox', priceCash: '285', confirmationNumber: 'OLD', siteItineraryNumber: '72' });
    const fresh = newBookingDraft(planned, [car], { fresh: true });
    if (fresh.kind !== 'car') throw new Error('expected a car draft');
    expect(fresh.car).toMatchObject({ confirmationNumber: '', siteItineraryNumber: '' });
    expect(validateNewBooking({ ...fresh, car: { ...fresh.car, priceCash: '-1' } })).toBe('Amounts must be 0 or more');
    const payload = newBookingPayload({ ...kept, car: { ...kept.car, price: { ...kept.car.price, atCheckInCash: '285' } } });
    expect(payload).toMatchObject({ confirmationNumber: 'OLD', advertisedPriceCash: 285, dueLaterCash: 285 });
    expect(payload).not.toHaveProperty('firstTransaction');
  });
});

describe('MarkBookedModal for a car', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('shows the car booking wording and sends the booking', async () => {
    vi.mocked(tripApi.markBooked).mockResolvedValue({ id: 'b1', status: 'booked' } as Booking);
    renderWithMantine(
      <MarkBookedModal opened tripId="trip-1" booking={planned} elements={[car]} participants={[]} onClose={() => {}} onBooked={() => {}} />,
    );
    expect(await screen.findByLabelText('Rental confirmation #')).toBeTruthy();
    expect(screen.getByLabelText('Daily (cash)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Rental confirmation #'), { target: { value: 'R-9' } });
    fireEvent.change(screen.getByLabelText('Due at pickup (cash)'), { target: { value: '285' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    await waitFor(() => expect(tripApi.markBooked).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.markBooked).mock.calls[0][2];
    expect(payload).toMatchObject({ confirmationNumber: 'R-9', dueLaterCash: 285, advertisedPriceCash: 285 });
    expect(payload).not.toHaveProperty('firstTransaction');
  });
});
