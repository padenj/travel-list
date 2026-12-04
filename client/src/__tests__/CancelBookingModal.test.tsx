/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { Booking } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { cancelBooking: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { tripApi } from '../api/tripApi';
import { CancelBookingModal } from '../components/CancelBookingModal';
import { todayLocal } from '../utils/priceEntry';

const booking: Booking = {
  id: 'b1', tripId: 'trip-1', confirmationNumber: 'ABC123', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['e1'], travelerIds: [], actualTotalCash: 480, actualTotalPoints: 0, status: 'booked',
};

function renderModal(extra: Partial<React.ComponentProps<typeof CancelBookingModal>> = {}) {
  const onClose = vi.fn();
  const onCancelled = vi.fn();
  renderWithMantine(<CancelBookingModal opened tripId="trip-1" booking={booking} onClose={onClose} onCancelled={onCancelled} {...extra} />);
  return { onClose, onCancelled };
}

describe('CancelBookingModal', () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it('pre-fills a full refund and shows the fee line', async () => {
    renderModal();
    expect(await screen.findByText('Cancel booking ABC123', { selector: 'h2' })).toBeTruthy();
    expect((screen.getByLabelText('Cancellation date') as HTMLInputElement).value).toBe(todayLocal());
    expect((screen.getByLabelText('Refund (cash)') as HTMLInputElement).value).toBe('480');
    expect(screen.getByText('Paid $480.00 · Refund $480.00 · Fee $0.00')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Refund (cash)'), { target: { value: '460' } });
    expect(screen.getByText('Paid $480.00 · Refund $460.00 · Fee $20.00')).toBeTruthy();
  });

  it('cancels with the refund', async () => {
    (tripApi.cancelBooking as any).mockResolvedValue({ ...booking, status: 'cancelled' });
    const { onCancelled } = renderModal();
    fireEvent.change(await screen.findByLabelText('Cancellation date'), { target: { value: '2027-01-05' } });
    fireEvent.change(screen.getByLabelText('Refund (cash)'), { target: { value: '460' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Fee $20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(tripApi.cancelBooking).toHaveBeenCalledWith('trip-1', 'b1', {
      cancelledAt: '2027-01-05',
      refund: { amountCash: 460, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: null, notes: 'Fee $20' },
    }));
    await waitFor(() => expect(onCancelled).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' })));
  });

  it('hides the refund points unless the booking was paid in points', async () => {
    renderModal();
    await screen.findByText('Cancel booking ABC123', { selector: 'h2' });
    expect(screen.queryByLabelText('Refund (points)')).toBeNull();
    fireEvent.click(screen.getByLabelText('Refund includes points'));
    expect(screen.getByLabelText('Refund (points)')).toBeTruthy();
  });

  it('starts ticked, with the points pre-filled, when points were paid', async () => {
    renderModal({ booking: { ...booking, actualTotalPoints: 9000 } });
    await screen.findByText('Cancel booking ABC123', { selector: 'h2' });
    expect((screen.getByLabelText('Refund includes points') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Refund (points)') as HTMLInputElement).value).toBe('9000');
  });

  it('unticking clears the refund points and cancels with cash only', async () => {
    (tripApi.cancelBooking as any).mockResolvedValue({ ...booking, status: 'cancelled' });
    renderModal({ booking: { ...booking, actualTotalPoints: 9000 } });
    fireEvent.click(await screen.findByLabelText('Refund includes points'));
    expect(screen.queryByLabelText('Refund (points)')).toBeNull();
    expect(screen.getByText('Paid 9,000 pts + $480.00 · Refund $480.00 · Fee 9,000 pts')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(tripApi.cancelBooking).toHaveBeenCalledWith('trip-1', 'b1', {
      cancelledAt: todayLocal(),
      refund: { amountCash: 480, amountPoints: 0, transactionDate: todayLocal(), paymentMethodId: null, notes: null },
    }));
  });

  it('shows no points box when there is no refund', async () => {
    renderModal({ booking: { ...booking, actualTotalPoints: 9000 } });
    fireEvent.click(await screen.findByLabelText('No refund yet'));
    expect(screen.queryByLabelText('Refund includes points')).toBeNull();
    expect(screen.queryByLabelText('Refund (points)')).toBeNull();
  });

  it('"No refund yet" hides the refund fields and sends no refund', async () => {
    (tripApi.cancelBooking as any).mockResolvedValue({ ...booking, status: 'cancelled' });
    renderModal();
    fireEvent.click(await screen.findByLabelText('No refund yet'));
    expect(screen.queryByLabelText('Refund (cash)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(tripApi.cancelBooking).toHaveBeenCalledWith('trip-1', 'b1', { cancelledAt: todayLocal(), refund: null }));
  });

  it('blocks a refund larger than what was paid', async () => {
    renderModal();
    fireEvent.change(await screen.findByLabelText('Refund (cash)'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByText('Refund is more than was paid')).toBeTruthy();
    expect(tripApi.cancelBooking).not.toHaveBeenCalled();
  });

  it('shows API errors and Back closes', async () => {
    (tripApi.cancelBooking as any).mockRejectedValue(new Error('Only booked bookings can be cancelled'));
    const { onClose } = renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByText('Only booked bookings can be cancelled')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onClose).toHaveBeenCalled();
  });
});
