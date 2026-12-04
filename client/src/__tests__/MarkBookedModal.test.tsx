/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { Booking, TripElement, TripParticipant } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { markBooked: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { tripApi } from '../api/tripApi';
import { MarkBookedModal } from '../components/MarkBookedModal';
import { todayLocal } from '../utils/priceEntry';

const people: TripParticipant[] = [{ id: 'dad', tripId: 'trip-1', displayName: 'Dad', createdAt: '' }];
const base = {
  tripId: 'trip-1', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null, notes: null, createdAt: '', updatedAt: '',
  status: 'planned' as const, actualTotalCash: 0, actualTotalPoints: 0,
};
const flight: TripElement = { id: 'out', tripId: 'trip-1', elementType: 'flight', name: 'MCI → SAN', sortPosition: 0, createdAt: '', updatedAt: '' };
const stay = {
  id: 'h1', tripId: 'trip-1', elementType: 'hotel', name: 'Casa', sortPosition: 0, createdAt: '', updatedAt: '',
  hotelDetails: { address: null, phone: null, website: null, checkInDate: '2027-03-01', checkInTime: null, checkOutDate: '2027-03-03', checkOutTime: null, destinationId: null },
} as TripElement;

function renderModal(booking: Booking, elements: TripElement[]) {
  const onBooked = vi.fn();
  renderWithMantine(<MarkBookedModal opened tripId="trip-1" booking={booking} elements={elements} participants={people} onClose={() => {}} onBooked={onBooked} />);
  return { onBooked };
}

describe('MarkBookedModal', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('books a planned flight with its estimated prices and records the payment', async () => {
    (tripApi.markBooked as any).mockResolvedValue({ id: 'b1', status: 'booked' });
    const { onBooked } = renderModal({
      ...base, id: 'b1', confirmationNumber: null, elementIds: ['out'], travelerIds: ['dad'],
      journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [] }],
    }, [flight]);
    expect(await screen.findByText('Mark as booked', { selector: 'h2' })).toBeTruthy();
    expect((screen.getByLabelText('MCI → SAN points') as HTMLInputElement).value).toBe('12000');
    fireEvent.change(screen.getByLabelText('Airline confirmation #'), { target: { value: 'NEW1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    await waitFor(() => expect(tripApi.markBooked).toHaveBeenCalledWith('trip-1', 'b1', {
      confirmationNumber: 'NEW1', loyaltyProgramId: null,
      bookingSite: null, siteItineraryNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
      journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 12000 }], addons: [],
      firstTransaction: { transactionDate: todayLocal(), paymentMethodId: null },
    }));
    await waitFor(() => expect(onBooked).toHaveBeenCalled());
  });

  it('books a planned stay with the booking fields shown and no payment when unticked', async () => {
    (tripApi.markBooked as any).mockResolvedValue({ id: 'b2', status: 'booked' });
    renderModal({ ...base, id: 'b2', confirmationNumber: null, elementIds: ['h1'], travelerIds: [], dueAtBookingCash: 500 }, [stay]);
    expect((await screen.findByLabelText('Due at booking (cash)') as HTMLInputElement).value).toBe('500');
    expect(screen.getByLabelText('Cancel by date')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Hotel confirmation #'), { target: { value: 'H-9' } });
    fireEvent.click(screen.getByLabelText('Also record payment'));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    await waitFor(() => expect(tripApi.markBooked).toHaveBeenCalled());
    const payload = (tripApi.markBooked as any).mock.calls[0][2];
    expect(payload).toMatchObject({ confirmationNumber: 'H-9', dueAtBookingCash: 500 });
    expect(payload).not.toHaveProperty('firstTransaction');
  });

  it('blocks a typed zero payment', async () => {
    renderModal({ ...base, id: 'b2', confirmationNumber: null, elementIds: ['h1'], travelerIds: [], dueAtBookingCash: 500 }, [stay]);
    fireEvent.change(await screen.findByLabelText('Amount (cash)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    expect((await screen.findAllByText('Enter a payment amount')).length).toBeGreaterThan(0);
    expect(tripApi.markBooked).not.toHaveBeenCalled();
  });

  it('allows booking a flight without a price', async () => {
    (tripApi.markBooked as any).mockResolvedValue({ id: 'b1', status: 'booked' });
    renderModal({ ...base, id: 'b1', confirmationNumber: null, elementIds: ['out'], travelerIds: ['dad'], journeyPrices: [] }, [flight]);
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as booked' }));
    await waitFor(() => expect(tripApi.markBooked).toHaveBeenCalled());
    expect((tripApi.markBooked as any).mock.calls[0][2]).not.toHaveProperty('firstTransaction');
  });

  it('blocks an invalid price and shows the error next to the button', async () => {
    renderModal({
      ...base, id: 'b1', confirmationNumber: null, elementIds: ['out'], travelerIds: ['dad'],
      journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 12000, travelerPrices: [] }],
    }, [flight]);
    fireEvent.change(await screen.findByLabelText('MCI → SAN points'), { target: { value: '-5' } });
    const button = screen.getByRole('button', { name: 'Mark as booked' });
    fireEvent.click(button);
    const alert = await screen.findByText('Points must be a whole number, 0 or more');
    expect(tripApi.markBooked).not.toHaveBeenCalled();
    expect(alert.closest('[role="alert"]')?.nextElementSibling?.contains(button)).toBe(true);
  });
});
