/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { Booking, TripElement, TripParticipant } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { rebookBooking: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { tripApi } from '../api/tripApi';
import { RebookModal } from '../components/RebookModal';
import { todayLocal } from '../utils/priceEntry';

const today = todayLocal();
const people: TripParticipant[] = [
  { id: 'dad', tripId: 'trip-1', displayName: 'Dad', createdAt: '' },
  { id: 'mom', tripId: 'trip-1', displayName: 'Mom', createdAt: '' },
];
const base = {
  tripId: 'trip-1', advertisedPriceCash: null, advertisedPricePoints: null, notes: null, createdAt: '', updatedAt: '', status: 'booked' as const,
};
const flight: TripElement = { id: 'out', tripId: 'trip-1', elementType: 'flight', name: 'MCI → SAN', sortPosition: 0, createdAt: '', updatedAt: '' };
const flightBooking: Booking = {
  ...base, id: 'b1', confirmationNumber: 'ABC123', loyaltyProgramId: 'lp1', loyaltyProgramName: 'Rapid Rewards', elementIds: ['out'], travelerIds: ['dad', 'mom'],
  actualTotalCash: 11.2, actualTotalPoints: 30000,
  journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 15000, travelerPrices: [] }],
};
const stay = {
  id: 'h1', tripId: 'trip-1', elementType: 'hotel', name: 'Casa', sortPosition: 0, createdAt: '', updatedAt: '',
  hotelDetails: { address: null, phone: null, website: null, checkInDate: '2027-03-01', checkInTime: null, checkOutDate: '2027-03-03', checkOutTime: null, destinationId: null },
} as TripElement;
const stayBooking: Booking = {
  ...base, id: 'b2', confirmationNumber: 'H-1', loyaltyProgramId: null, elementIds: ['h1'], travelerIds: [],
  bookingSite: 'Expedia', siteItineraryNumber: 'IT-1', dueAtBookingCash: 500, actualTotalCash: 500, actualTotalPoints: 0,
};

function renderModal(booking: Booking, elements: TripElement[]) {
  const onRebooked = vi.fn();
  const onClose = vi.fn();
  renderWithMantine(
    <RebookModal opened tripId="trip-1" booking={booking} elements={elements} participants={people} onClose={onClose} onRebooked={onRebooked} />,
  );
  return { onRebooked, onClose };
}

describe('RebookModal', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('keeps the refund points box separate from the new booking "Use points" box', async () => {
    renderModal(flightBooking, [flight]);
    await screen.findByText('Rebook ABC123', { selector: 'h2' });
    const refundBox = screen.getByLabelText('Refund includes points') as HTMLInputElement;
    expect(refundBox.checked).toBe(true);
    fireEvent.click(refundBox);
    expect(screen.queryByLabelText('Refund (points)')).toBeNull();
    expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByLabelText('MCI → SAN points')).toBeTruthy();
  });

  it('hides points for a cash-only stay until "Use points" is ticked', async () => {
    renderModal(stayBooking, [stay]);
    await screen.findByText('Rebook H-1', { selector: 'h2' });
    expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    fireEvent.click(screen.getByLabelText('Use points'));
    expect(screen.getByLabelText('Due at booking (points)')).toBeTruthy();
    expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
  });

  it('unticking "Use points" clears stay points, including those copied into an edited first payment', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal(stayBooking, [stay]);
    await screen.findByText('Rebook H-1', { selector: 'h2' });
    fireEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(screen.getByLabelText('Due at booking (points)'), { target: { value: '8000' } });
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '300' } });
    expect((screen.getByLabelText('Amount (points)') as HTMLInputElement).value).toBe('8000');
    fireEvent.click(screen.getByLabelText('Use points'));
    expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
    fireEvent.click(screen.getByLabelText('Use points'));
    expect((screen.getByLabelText('Due at booking (points)') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Amount (points)') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByLabelText('Use points'));
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalled());
    const sent = (tripApi.rebookBooking as any).mock.calls[0][2].booking;
    expect(sent.dueAtBookingPoints).toBeFalsy();
    expect(sent.firstTransaction.amountCash).toBe(300);
    expect(sent.firstTransaction.amountPoints).toBeFalsy();
  });

  it('starts ticked for a flight that has points; unticking rebooks it cash only', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal(flightBooking, [flight]);
    const box = await screen.findByLabelText('Use points') as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(screen.queryByLabelText('MCI → SAN points')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalled());
    const sent = (tripApi.rebookBooking as any).mock.calls[0][2].booking;
    expect(sent.journeyPrices).toEqual([expect.objectContaining({ elementId: 'out', priceCash: 5.6 })]);
    expect(sent.journeyPrices[0].pricePoints).toBeFalsy();
  });

  it('unticking "Use points" clears flight points copied into an edited first payment', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal(flightBooking, [flight]);
    await screen.findByLabelText('Use points');
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '4' } });
    expect((screen.getByLabelText('Amount (points)') as HTMLInputElement).value).toBe('30000');
    fireEvent.click(screen.getByLabelText('Use points'));
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalled());
    const sent = (tripApi.rebookBooking as any).mock.calls[0][2].booking;
    expect(sent.firstTransaction.amountCash).toBe(4);
    expect(sent.firstTransaction.amountPoints).toBeFalsy();
  });

  it('rebooks a flight: cancels with a refund and books the same flights at the new price', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    const { onRebooked } = renderModal(flightBooking, [flight]);
    expect(await screen.findByText('Rebook ABC123', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Was 15,000 pts + $5.60/person')).toBeTruthy();
    expect((screen.getByLabelText('Airline confirmation #') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('MCI → SAN points') as HTMLInputElement).value).toBe('15000');
    fireEvent.change(screen.getByLabelText('Airline confirmation #'), { target: { value: 'NEW1' } });
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '12000' } });
    expect(screen.getByText('Total (2 travelers): 24,000 pts + $11.20')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalledWith('trip-1', 'b1', {
      cancel: { cancelledAt: today, refund: { amountCash: 11.2, amountPoints: 30000, transactionDate: today, paymentMethodId: null, notes: null } },
      booking: {
        confirmationNumber: 'NEW1', loyaltyProgramId: 'lp1',
        bookingSite: null, siteItineraryNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
        journeyPrices: [{ elementId: 'out', priceCash: 5.6, pricePoints: 12000 }], addons: [],
        firstTransaction: { transactionDate: today, paymentMethodId: null },
      },
    }));
    await waitFor(() => expect(onRebooked).toHaveBeenCalledWith({ id: 'b9' }));
  });

  it('copies the booking site, advertised price and add-ons, but not the itinerary #', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal({
      ...flightBooking, bookingSite: 'Expedia', siteItineraryNumber: '7212345', advertisedPriceCash: 725,
      addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }],
    }, [flight]);
    expect(((await screen.findByLabelText('Booking site')) as HTMLInputElement).value).toBe('Expedia');
    expect((screen.getByLabelText('Site itinerary #') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Add-on 1 name') as HTMLInputElement).value).toBe('Trip Protection Plus');
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalledWith('trip-1', flightBooking.id, expect.objectContaining({
      booking: expect.objectContaining({
        bookingSite: 'Expedia', siteItineraryNumber: null, advertisedPriceCash: 725,
        addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }],
      }),
    })));
  });

  it('rebooks a stay with blank confirmation and itinerary numbers and the copied price', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal(stayBooking, [stay]);
    expect((await screen.findByLabelText('Hotel confirmation #') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Site itinerary #') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Due at booking (cash)') as HTMLInputElement).value).toBe('500');
    fireEvent.change(screen.getByLabelText('Hotel confirmation #'), { target: { value: 'H-2' } });
    fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '450' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalledWith('trip-1', 'b2', {
      cancel: expect.objectContaining({ cancelledAt: today }),
      booking: expect.objectContaining({
        bookingSite: 'Expedia', siteItineraryNumber: null, confirmationNumber: 'H-2', dueAtBookingCash: 450,
        firstTransaction: { transactionDate: today, paymentMethodId: null },
      }),
    }));
  });

  it('records a different first payment for the new stay booking', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal(stayBooking, [stay]);
    expect((await screen.findByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('500');
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '300' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalledWith('trip-1', 'b2', {
      cancel: expect.objectContaining({ cancelledAt: today }),
      booking: expect.objectContaining({
        dueAtBookingCash: 500,
        firstTransaction: { transactionDate: today, paymentMethodId: null, amountCash: 300, amountPoints: 0 },
      }),
    }));
  });

  it('checks the refund before calling the server', async () => {
    renderModal(flightBooking, [flight]);
    fireEvent.change(await screen.findByLabelText('Refund (cash)'), { target: { value: '99' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    expect(await screen.findByText('Refund is more than was paid')).toBeTruthy();
    expect(tripApi.rebookBooking).not.toHaveBeenCalled();
  });

  it('shows server errors', async () => {
    (tripApi.rebookBooking as any).mockRejectedValue(new Error('This booking was already rebooked'));
    renderModal(flightBooking, [flight]);
    fireEvent.click(await screen.findByRole('button', { name: 'Rebook' }));
    expect(await screen.findByText('This booking was already rebooked')).toBeTruthy();
  });

  it('shows the stored total of a legacy flight booking and requires a new price', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    const legacy: Booking = { ...flightBooking, journeyPrices: [], dueAtBookingCash: 11.2, dueAtBookingPoints: 30000 };
    renderModal(legacy, [flight]);
    expect(await screen.findByText('Was 30,000 pts + $11.20 total')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    expect(await screen.findByText('Enter the new price')).toBeTruthy();
    expect(tripApi.rebookBooking).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '12000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalled());
  });

  it('does not show a stored total when per-person prices exist', async () => {
    renderModal({ ...flightBooking, dueAtBookingCash: 11.2, dueAtBookingPoints: 30000 }, [flight]);
    await screen.findByText('Rebook ABC123', { selector: 'h2' });
    expect(screen.queryByText(/total$/)).toBeNull();
  });

  it('blocks an invalid new price before calling the server', async () => {
    renderModal(flightBooking, [flight]);
    fireEvent.change(await screen.findByLabelText('MCI → SAN points'), { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    expect(await screen.findByText('Points must be a whole number, 0 or more')).toBeTruthy();
    expect(tripApi.rebookBooking).not.toHaveBeenCalled();
  });

  it('sends per-traveler prices', async () => {
    (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
    renderModal(flightBooking, [flight]);
    fireEvent.click(await screen.findByLabelText('Adjust per traveler'));
    fireEvent.change(screen.getByLabelText('Mom MCI → SAN points'), { target: { value: '9000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
    await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalled());
    const payload = (tripApi.rebookBooking as any).mock.calls[0][2];
    expect(payload.booking.journeyPrices).toEqual([
      { elementId: 'out', priceCash: 5.6, pricePoints: 15000, travelerPrices: [{ participantId: 'mom', priceCash: 5.6, pricePoints: 9000 }] },
    ]);
  });

  it('shows errors next to the Rebook button', async () => {
    renderModal(flightBooking, [flight]);
    fireEvent.change(await screen.findByLabelText('Refund (cash)'), { target: { value: '99' } });
    const button = screen.getByRole('button', { name: 'Rebook' });
    fireEvent.click(button);
    const alert = await screen.findByText('Refund is more than was paid');
    expect(alert.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(alert.closest('[role="alert"]')?.nextElementSibling?.contains(button)).toBe(true);
  });

  it('resets typed values when reopened', async () => {
    const props = { tripId: 'trip-1', booking: flightBooking, elements: [flight], participants: people, onClose: vi.fn(), onRebooked: vi.fn() };
    const { rerender } = renderWithMantine(<RebookModal opened {...props} />);
    fireEvent.change(await screen.findByLabelText('Airline confirmation #'), { target: { value: 'TYPED' } });
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '1' } });
    rerender(<MantineProvider env="test"><RebookModal opened={false} {...props} /></MantineProvider>);
    rerender(<MantineProvider env="test"><RebookModal opened {...props} /></MantineProvider>);
    await waitFor(() => expect((screen.getByLabelText('Airline confirmation #') as HTMLInputElement).value).toBe(''));
    expect((screen.getByLabelText('MCI → SAN points') as HTMLInputElement).value).toBe('15000');
  });
});
