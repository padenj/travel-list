/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { LodgingDetailsTab } from '../components/LodgingDetailsTab';
import { tripApi } from '../api/tripApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import { Booking, TripElement } from '../types/trip';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    updateElement: vi.fn(), deleteElement: vi.fn(), dismissElement: vi.fn(), restoreElement: vi.fn(), duplicateElement: vi.fn(),
    uncancelBooking: vi.fn(), cancelBooking: vi.fn(), rebookBooking: vi.fn(), markBooked: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

const element: TripElement = {
  id: 'h1', tripId: 't1', elementType: 'hotel', name: 'Hyatt Ziva', sortPosition: 0, createdAt: '', updatedAt: '', notes: 'Ocean view',
  hotelDetails: { address: '1 Beach Rd, Cabo', phone: '+1 555', website: 'https://hyatt.com', checkInDate: '2027-03-01', checkInTime: '15:00',
    checkOutDate: '2027-03-05', checkOutTime: '11:00', destinationId: 'd1', destinationName: 'Cabo',
    amenities: ['pool'], otherAmenities: 'Swim-up bar' },
};

const booking: Booking = {
  id: 'b1', tripId: 't1', confirmationNumber: 'H-80000', advertisedPriceCash: 1612, advertisedPricePoints: null,
  loyaltyProgramId: 'lp1', loyaltyProgramName: 'World of Hyatt', notes: null, createdAt: '', updatedAt: '', elementIds: ['h1'], travelerIds: [], actualTotalCash: 1430, actualTotalPoints: 0,
  bookingSite: 'Expedia', siteItineraryNumber: '7231004', rateNotes: 'Pay now', advertisedRateCash: 403,
  dueAtBookingCash: 1430, dueLaterCash: 182.4, dueLaterNotes: 'Resort fee', refundability: 'nonrefundable',
  cancellationPolicy: 'No refunds', coupons: [{ id: 'c1', code: 'EXP10', savingsCash: 10, savingsPoints: null, notes: null }],
};

function renderTab(props: Partial<React.ComponentProps<typeof LodgingDetailsTab>> = {}) {
  return renderWithMantine(
    <LodgingDetailsTab tripId="t1" element={element} booking={booking} destinations={[]} onChanged={() => {}} onDeleted={() => {}}
      onEditingChange={() => {}} onDirtyChange={() => {}} {...props} />,
  );
}

describe('LodgingDetailsTab', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(paymentMethodApi.list).mockResolvedValue([]);
    vi.mocked(loyaltyProgramApi.list).mockResolvedValue([]);
  });
  afterEach(() => cleanup());

  it('shows details with links', () => {
    renderWithMantine(<LodgingDetailsTab tripId="t1" element={element} booking={booking} destinations={[]} onChanged={() => {}} onDeleted={() => {}} onEditingChange={() => {}} onDirtyChange={() => {}} />);
    expect(screen.getByRole('link', { name: 'Open in Maps' }).getAttribute('href'))
      .toBe('https://www.google.com/maps/search/?api=1&query=1%20Beach%20Rd%2C%20Cabo');
    expect(screen.getByRole('link', { name: '+1 555' }).getAttribute('href')).toBe('tel:+1 555');
    const site = screen.getByRole('link', { name: 'https://hyatt.com' });
    expect(site.getAttribute('target')).toBe('_blank');
    expect(screen.getByText(/Mar 1, 3:00 PM → Mar 5, 11:00 AM · 4 nights/)).toBeTruthy();
    expect(screen.getByText('Cabo')).toBeTruthy();
    expect(screen.getByText('Ocean view')).toBeTruthy();
  });

  it('edits and saves', async () => {
    vi.mocked(tripApi.updateElement).mockResolvedValue({} as any);
    const onChanged = vi.fn();
    const onEditingChange = vi.fn();
    renderWithMantine(<LodgingDetailsTab tripId="t1" element={element} booking={booking} destinations={[]} onChanged={onChanged} onDeleted={() => {}} onEditingChange={onEditingChange} onDirtyChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit stay' }));
    expect(onEditingChange).toHaveBeenLastCalledWith(true);
    const name = screen.getByLabelText('Hotel name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Hyatt');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(tripApi.updateElement).toHaveBeenCalledWith('t1', 'h1', expect.objectContaining({ name: 'Hyatt' }));
  });

  it('confirms before deleting', async () => {
    vi.mocked(tripApi.deleteElement).mockResolvedValue(undefined as any);
    const onDeleted = vi.fn();
    renderWithMantine(<LodgingDetailsTab tripId="t1" element={element} booking={booking} destinations={[]} onChanged={() => {}} onDeleted={onDeleted} onEditingChange={() => {}} onDirtyChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete stay' }));
    expect(screen.getByText('Delete this stay?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(tripApi.deleteElement).toHaveBeenCalledWith('t1', 'h1');
  });

  it('shows booking, price, payment, cancellation, amenities and coupons', () => {
    renderTab();
    expect(screen.getByText('Expedia 7231004 · Hotel H-80000')).toBeTruthy();
    expect(screen.getByText('Loyalty: World of Hyatt')).toBeTruthy();
    expect(screen.getByText('Quote $1,612 total · $403/nt · Pay now')).toBeTruthy();
    expect(screen.getByText('Total $1,612.40 · At booking $1,430.00 · At check-in $182.40 (Resort fee)')).toBeTruthy();
    expect(screen.getByText("What you'll pay")).toBeTruthy();
    expect(screen.getByText('Non-refundable')).toBeTruthy();
    expect(screen.getByText('No refunds')).toBeTruthy();
    expect(screen.getByText('Pool · Swim-up bar')).toBeTruthy();
    expect(screen.getByText('Coupons: EXP10 −$10.00')).toBeTruthy();
  });

  it('shows only the quote parts that are set', () => {
    renderTab({ booking: { ...booking, advertisedPriceCash: 747, advertisedRateCash: null, rateNotes: null } });
    expect(screen.getByText('Quote $747 total')).toBeTruthy();
    cleanup();
    renderTab({ booking: { ...booking, advertisedPriceCash: null, advertisedRateCash: null, rateNotes: '  ' } });
    expect(screen.queryByText(/^Quote/)).toBeNull();
  });

  it('renders without a booking', () => {
    renderTab({ booking: null });
    expect(screen.getByText(/Mar 1, 3:00 PM/)).toBeTruthy();
    expect(screen.queryByText(/At booking/)).toBeNull();
  });

  it('reports dirty only after a change', async () => {
    const onDirtyChange = vi.fn();
    renderTab({ onDirtyChange });
    await userEvent.click(screen.getByRole('button', { name: 'Edit stay' }));
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
    await userEvent.type(screen.getByLabelText('Hotel name'), ' X');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('saves the booking with the stay', async () => {
    vi.mocked(tripApi.updateElement).mockResolvedValue({} as any);
    renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'Edit stay' }));
    const due = screen.getByLabelText('Due at check-in (cash)');
    await userEvent.clear(due);
    await userEvent.type(due, '200');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.updateElement).mock.calls[0][2] as any;
    expect(payload).not.toHaveProperty('elementType');
    expect(payload.booking).toMatchObject({ dueAtBookingCash: 1430, dueLaterCash: 200, siteItineraryNumber: '7231004' });
    expect(payload.booking).not.toHaveProperty('payAt');
  });

  it('booked stay: Rebook, Cancel stay and Duplicate; no planned actions', async () => {
    renderTab();
    expect(screen.queryByText('Planned')).toBeNull();
    expect(screen.getByRole('button', { name: 'Rebook' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Not booking this' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel stay' }));
    expect(await screen.findByRole('dialog', { name: 'Cancel booking H-80000' })).toBeTruthy();
  });

  it('planned stay: Mark as booked, Not booking this and the planned edit form', async () => {
    vi.mocked(tripApi.dismissElement).mockResolvedValue({} as any);
    const onChanged = vi.fn();
    renderTab({ booking: { ...booking, status: 'planned', confirmationNumber: null }, onChanged });
    expect(screen.getByText('Planned')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark as booked' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rebook' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel stay' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Edit stay' }));
    expect(screen.queryByLabelText('Hotel confirmation #')).toBeNull();
    expect(screen.getByText('Quote')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await userEvent.click(screen.getByRole('button', { name: 'Not booking this' }));
    await waitFor(() => expect(tripApi.dismissElement).toHaveBeenCalledWith('t1', 'h1'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('planned stay: hides the stored dues, which the planned form cannot edit', () => {
    renderTab({ booking: { ...booking, status: 'planned', confirmationNumber: null } });
    expect(screen.queryByText('Estimated price')).toBeNull();
    expect(screen.queryByText("What you'll pay")).toBeNull();
    expect(screen.queryByText(/Resort fee/)).toBeNull();
  });

  it('booked stay: shows what you\'ll pay', () => {
    renderTab();
    expect(screen.getByText("What you'll pay")).toBeTruthy();
    expect(screen.getByText(/Resort fee/)).toBeTruthy();
  });

  it('cancelled stay: status line, Undo cancel, no edit', async () => {
    vi.mocked(tripApi.uncancelBooking).mockResolvedValue({} as any);
    const onChanged = vi.fn();
    renderTab({ booking: { ...booking, status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 1410 }, onChanged });
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(screen.getByText('Paid $1,430.00 · Refunded $1,410.00 · Cancelled Jan 5, 2027')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit stay' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rebook' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Undo cancel' }));
    await waitFor(() => expect(tripApi.uncancelBooking).toHaveBeenCalledWith('t1', 'b1'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('dismissed stay: Restore and Duplicate, no edit', async () => {
    vi.mocked(tripApi.restoreElement).mockResolvedValue({} as any);
    const copy = { ...element, id: 'h2' };
    vi.mocked(tripApi.duplicateElement).mockResolvedValue(copy);
    const onChanged = vi.fn();
    const onDuplicated = vi.fn();
    renderTab({ element: { ...element, dismissedAt: '2027-01-05' }, booking: { ...booking, status: 'planned' }, onChanged, onDuplicated });
    expect(screen.getByText('Not booking')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit stay' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(onDuplicated).toHaveBeenCalledWith(copy));
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(tripApi.restoreElement).toHaveBeenCalledWith('t1', 'h1'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('shows why an action failed', async () => {
    vi.mocked(tripApi.dismissElement).mockRejectedValue(new Error('A booked stay cannot be dismissed'));
    renderTab({ booking: { ...booking, status: 'planned' } });
    await userEvent.click(screen.getByRole('button', { name: 'Not booking this' }));
    expect(await screen.findByText('A booked stay cannot be dismissed')).toBeTruthy();
  });
});
