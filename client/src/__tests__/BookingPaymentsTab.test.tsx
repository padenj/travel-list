/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { BookingPaymentsTab } from '../components/BookingPaymentsTab';
import { CAR_LABELS } from '../utils/bookingLabels';
import { activityBookingLabels } from '../utils/activityLabels';
import { Booking, TripElement } from '../types/trip';

vi.mock('../components/BookingTransactionList', () => ({
  BookingTransactionList: (props: { bookingId: string; addKind?: string }) => (
    <div>{`transactions for ${props.bookingId}${props.addKind === 'refund' ? ' (refund)' : ''}`}</div>
  ),
}));

function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'b1', tripId: 't1', confirmationNumber: 'H-1', advertisedPriceCash: 1612, advertisedPricePoints: null, loyaltyProgramId: null,
    notes: null, createdAt: '', updatedAt: '', elementIds: ['h1'], travelerIds: [],
    actualTotalCash: 1430, actualTotalPoints: 0, ...overrides,
  };
}

function renderTab(b: Booking | null, extra: Partial<React.ComponentProps<typeof BookingPaymentsTab>> = {}) {
  return renderWithMantine(
    <BookingPaymentsTab tripId="t1" booking={b} refreshKey={0} onChanged={() => {}} onCountChange={() => {}} onEditingChange={() => {}} {...extra} />,
  );
}

describe('BookingPaymentsTab', () => {
  afterEach(() => cleanup());

  it('summarises dues, paid and remaining', () => {
    renderTab(booking({ dueAtBookingCash: 1430, dueLaterCash: 182.4, dueLaterNotes: 'Resort fee' }));
    expect(screen.getByText('Due $1,612.40 · Paid $1,430.00')).toBeTruthy();
    expect(screen.getByText('Remaining $182.40 at check-in')).toBeTruthy();
    expect(screen.getByText('Resort fee')).toBeTruthy();
    expect(screen.getByText('transactions for b1')).toBeTruthy();
  });

  it('hints when no amounts are due', () => {
    renderTab(booking());
    expect(screen.getByText("Add amounts due on the Details tab to track what's remaining.")).toBeTruthy();
    expect(screen.getByText('transactions for b1')).toBeTruthy();
  });

  it('asks to save details when there is no booking', () => {
    renderTab(null);
    expect(screen.getByText('Save the stay details to start recording payments.')).toBeTruthy();
    expect(screen.queryByText(/transactions for/)).toBeNull();
  });

  it('cancelled booking: paid / refunded line and refunds by default', () => {
    renderTab(booking({ status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 1410, dueAtBookingCash: 1430 }));
    expect(screen.getByText('Paid $1,430.00 · Refunded $1,410.00 · Cancelled Jan 5, 2027')).toBeTruthy();
    expect(screen.queryByText(/Remaining/)).toBeNull();
    expect(screen.getByText('transactions for b1 (refund)')).toBeTruthy();
  });

  it('planned booking: no remaining amount', () => {
    renderTab(booking({ status: 'planned', dueAtBookingCash: 2000, actualTotalCash: 0 }));
    expect(screen.getByText('Planned · not booked yet')).toBeTruthy();
    expect(screen.queryByText(/Remaining/)).toBeNull();
  });

  it('shows the savings of a rebooked stay', () => {
    const old = booking({ id: 'b0', status: 'cancelled', cancelledAt: '2027-01-05', dueAtBookingCash: 500, actualTotalCash: 20, refundedCash: 480 });
    const current = booking({ id: 'b1', replacesBookingId: 'b0', dueAtBookingCash: 450, actualTotalCash: 450 });
    renderTab(current, { bookings: [old, current], elements: [] });
    expect(screen.getByText('Rebooked 1× · Saved $30.00 (fees $20.00)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Previous bookings (1)' })).toBeTruthy();
  });

  it('uses the car wording', () => {
    renderTab(booking({ dueAtBookingCash: 100, dueLaterCash: 280, actualTotalCash: 100 }), { labels: CAR_LABELS, noun: 'car rental' });
    expect(screen.getByText('Remaining $280.00 at pickup')).toBeTruthy();
    cleanup();
    renderTab(null, { labels: CAR_LABELS, noun: 'car rental' });
    expect(screen.getByText('Save the car rental details to start recording payments.')).toBeTruthy();
  });

  it('shows custom text when there is no booking', () => {
    renderTab(null, { emptyText: 'Save the activity to start recording payments.' });
    expect(screen.getByText('Save the activity to start recording payments.')).toBeTruthy();
  });

  it('uses the activity wording for what is due later', () => {
    const tour = { id: 'a1', elementType: 'activity', activityDetails: { kind: 'tour' } } as unknown as TripElement;
    renderTab(booking({ dueAtBookingCash: 100, dueLaterCash: 40, actualTotalCash: 100 }), { labels: activityBookingLabels(tour), noun: 'activity' });
    expect(screen.getByText('Remaining $40.00 at the tour')).toBeTruthy();
    cleanup();
    const ticket = { id: 'a2', elementType: 'activity', activityDetails: { kind: 'ticket' } } as unknown as TripElement;
    renderTab(booking({ dueAtBookingCash: 100, dueLaterCash: 40, actualTotalCash: 100 }), { labels: activityBookingLabels(ticket) });
    expect(screen.getByText('Remaining $40.00 at the venue')).toBeTruthy();
  });
});
