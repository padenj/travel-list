// client/src/__tests__/ActivityDetailsTab.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ActivityDetailsTab } from '../components/ActivityDetailsTab';
import { tripApi } from '../api/tripApi';
import { Booking, TripElement } from '../types/trip';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    updateElement: vi.fn(), markBooked: vi.fn(), deleteElement: vi.fn(), dismissElement: vi.fn(), restoreElement: vi.fn(),
    uncancelBooking: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/expenseCategoryApi', () => ({ expenseCategoryApi: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('../components/CancelBookingModal', () => ({
  CancelBookingModal: ({ booking, onCancelled }: { booking: Booking; onCancelled: (b: Booking) => void }) => (
    <button type="button" onClick={() => onCancelled(booking)}>mock confirm cancel</button>
  ),
}));

const people = [
  { id: 'dad', tripId: 't1', displayName: 'Dad', createdAt: '' },
  { id: 'mom', tripId: 't1', displayName: 'Mom', createdAt: '' },
];

const element: TripElement = {
  id: 'a1', tripId: 't1', elementType: 'activity', name: 'Hamilton', sortPosition: 0, createdAt: '', updatedAt: '', bookingId: 'b1',
  activityDetails: {
    kind: 'ticket', locationName: 'Richard Rodgers Theatre', address: '226 W 46th St', startDate: '2027-05-08', startTime: '19:30',
    endDate: null, endTime: null, durationValue: null, durationUnit: null, quantity: 2, sourceType: 'website', website: 'https://hamilton.example',
  },
};

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1', tripId: 't1', confirmationNumber: 'TM-1', advertisedPriceCash: 400, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['a1'], travelerIds: ['dad', 'mom'], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', bookingSite: 'Ticketmaster', rateNotes: 'Row F', dueAtBookingCash: 398, ...over,
});

function renderTab(b: Booking | null, onChanged = vi.fn()) {
  renderWithMantine(
    <ActivityDetailsTab tripId="t1" element={element} booking={b} participants={people} onChanged={onChanged} onDeleted={vi.fn()}
      onEditingChange={vi.fn()} onDirtyChange={vi.fn()} />,
  );
  return onChanged;
}

describe('ActivityDetailsTab', { timeout: 30000 }, () => {
  beforeEach(() => {
    for (const fn of Object.values(tripApi)) vi.mocked(fn as any).mockReset().mockResolvedValue({});
  });
  afterEach(() => cleanup());

  it('shows the activity and its booking', () => {
    renderTab(booking());
    expect(screen.getByText('Sat, May 8 · 7:30 PM')).toBeTruthy();
    expect(screen.getByText('Ticket')).toBeTruthy();
    expect(screen.getByText('Richard Rodgers Theatre')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open in Maps' })).toBeTruthy();
    expect(screen.getByText('Dad, Mom · 2 tickets')).toBeTruthy();
    expect(screen.getByText('Ticketmaster · Confirmation TM-1')).toBeTruthy();
    expect(screen.getByText('Source: Website')).toBeTruthy();
    expect(screen.getByText('Quote $400 · Row F')).toBeTruthy();
    expect(screen.getByText('Total $398.00 · At booking $398.00')).toBeTruthy();
  });

  it('edits and saves without sending a status', async () => {
    const onChanged = renderTab(booking());
    await userEvent.click(screen.getByRole('button', { name: 'Edit activity' }));
    const title = screen.getByRole('textbox', { name: /Title/ });
    await userEvent.clear(title);
    await userEvent.type(title, 'Hamilton (matinee)');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    const [tripId, id, payload] = vi.mocked(tripApi.updateElement).mock.calls[0];
    expect([tripId, id]).toEqual(['t1', 'a1']);
    expect(payload).toMatchObject({
      name: 'Hamilton (matinee)', typeSpecificData: { startTime: '19:30', quantity: 2 },
      booking: { travelerIds: ['dad', 'mom'], dueAtBookingCash: 398 },
    });
    expect(payload).not.toHaveProperty('elementType');
    expect(payload.booking).not.toHaveProperty('status');
  });

  it('marks a planned activity as booked', async () => {
    const onChanged = renderTab(booking({ status: 'planned', dueAtBookingCash: null }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    await userEvent.type(screen.getByLabelText('Due at booking (cash)'), '120');
    await userEvent.click(screen.getByLabelText('Also record payment'));
    await userEvent.click(screen.getByRole('button', { name: 'Save as booked' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(vi.mocked(tripApi.updateElement).mock.calls[0][2].booking).toMatchObject({ dueAtBookingCash: 120 });
    expect(tripApi.markBooked).toHaveBeenCalledWith('t1', 'b1', {});
  });

  it('dismisses a planned activity', async () => {
    renderTab(booking({ status: 'planned' }));
    await userEvent.click(screen.getByRole('button', { name: 'Not booking this' }));
    await waitFor(() => expect(tripApi.dismissElement).toHaveBeenCalledWith('t1', 'a1'));
  });

  it('cancels a booked activity and undoes a cancel', async () => {
    const onChanged = renderTab(booking());
    await userEvent.click(screen.getByRole('button', { name: 'Cancel activity' }));
    await userEvent.click(screen.getByRole('button', { name: 'mock confirm cancel' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    cleanup();
    renderTab(booking({ status: 'cancelled' }));
    expect(screen.queryByRole('button', { name: 'Edit activity' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Undo cancel' }));
    await waitFor(() => expect(tripApi.uncancelBooking).toHaveBeenCalledWith('t1', 'b1'));
  });

  it('deletes after confirming', async () => {
    renderTab(booking());
    await userEvent.click(screen.getByRole('button', { name: 'Delete activity' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(tripApi.deleteElement).toHaveBeenCalledWith('t1', 'a1'));
  });
  it('starts with "Use points" ticked when the activity already has points', async () => {
    renderTab(booking({ advertisedPricePoints: 5000 }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit activity' }));
    expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Quote total (points)') as HTMLInputElement).value).toBe('5000');
  });

  it('keeps points hidden when editing an activity without any', async () => {
    renderTab(booking());
    await userEvent.click(screen.getByRole('button', { name: 'Edit activity' }));
    expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByLabelText('Quote total (points)')).toBeNull();
  });

  it('clears the quote points when "Use points" is unticked', async () => {
    const onChanged = renderTab(booking({ advertisedPricePoints: 5000 }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit activity' }));
    await userEvent.click(screen.getByLabelText('Use points'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(vi.mocked(tripApi.updateElement).mock.calls[0][2].booking?.advertisedPricePoints ?? null).toBeNull();
  });

  it('sends no points, not even in the first payment, when marking booked after unticking "Use points"', async () => {
    const onChanged = renderTab(booking({ status: 'planned', dueAtBookingCash: null }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    await userEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(screen.getByLabelText('Due at booking (points)'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '100' } });
    expect((screen.getByLabelText('Amount (points)') as HTMLInputElement).value).toBe('5000');
    await userEvent.click(screen.getByLabelText('Use points'));
    await userEvent.click(screen.getByRole('button', { name: 'Save as booked' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(vi.mocked(tripApi.updateElement).mock.calls[0][2].booking?.dueAtBookingPoints ?? 0).toBe(0);
    const [, , body] = vi.mocked(tripApi.markBooked).mock.calls[0] as any[];
    expect(body.firstTransaction).toMatchObject({ amountCash: 100 });
    expect(body.firstTransaction.amountPoints ?? 0).toBe(0);
  });

  it('reaches payment points when marking a priceless reservation as booked', async () => {
    const reservation: TripElement = { ...element, activityDetails: { ...element.activityDetails!, kind: 'reservation' } };
    renderWithMantine(
      <ActivityDetailsTab tripId="t1" element={reservation} booking={booking({ status: 'planned', advertisedPriceCash: null, dueAtBookingCash: null, rateNotes: null })}
        participants={people} onChanged={vi.fn()} onDeleted={vi.fn()} onEditingChange={vi.fn()} onDirtyChange={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Mark as booked' }));
    expect(screen.getByRole('button', { name: 'Add a price' })).toBeTruthy();
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    await userEvent.click(screen.getByLabelText('Use points'));
    expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
  });
});
