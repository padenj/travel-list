import { ReactNode } from 'react';
import { Stack, Text } from '@mantine/core';
import { Booking, TripElement } from '../types/trip';
import { BookingTransactionList } from './BookingTransactionList';
import { BookingHistory } from './BookingHistory';
import { paymentSummary } from '../utils/lodging';
import { formatPrice } from '../utils/flightRows';
import { bookingStatus } from '../utils/elementStatus';
import { previousBookingLine } from '../utils/bookingChain';
import { BookingLabels, STAY_LABELS } from '../utils/bookingLabels';

interface BookingPaymentsTabProps {
  tripId: string;
  booking: Booking | null;
  /** The whole trip's bookings, for the rebook history. */
  bookings?: Booking[];
  elements?: TripElement[];
  refreshKey: number;
  onChanged: () => void;
  onCountChange: (count: number) => void;
  onEditingChange: (editing: boolean) => void;
  /** Stay wording by default ("Remaining $X at check-in"). */
  labels?: BookingLabels;
  /** "stay", "car rental" or "activity". */
  noun?: string;
  /** Shown when there is no booking yet; defaults to "Save the {noun} details to start recording payments." */
  emptyText?: string;
}

export function BookingPaymentsTab({
  tripId, booking, bookings = [], elements = [], refreshKey, onChanged, onCountChange, onEditingChange,
  labels = STAY_LABELS, noun = 'stay', emptyText,
}: BookingPaymentsTabProps) {
  if (!booking) {
    return <Text size="sm" c="dimmed">{emptyText ?? `Save the ${noun} details to start recording payments.`}</Text>;
  }

  const status = bookingStatus(booking);
  const summary = status === 'booked' ? paymentSummary(booking, labels.later) : null;

  let header: ReactNode;
  if (status === 'cancelled') {
    header = <Text size="sm" c="dimmed">{previousBookingLine(booking)}</Text>;
  } else if (status === 'planned') {
    header = <Text size="sm" c="dimmed">Planned · not booked yet</Text>;
  } else if (summary) {
    header = (
      <div>
        <Text size="sm" c="dimmed">
          {`Due ${formatPrice(summary.dueCash, summary.duePoints) || '$0.00'} · Paid ${formatPrice(summary.paidCash, summary.paidPoints) || '$0.00'}`}
        </Text>
        <Text fw={700}>{summary.label}</Text>
        {booking.dueLaterNotes && <Text size="sm" c="dimmed">{booking.dueLaterNotes}</Text>}
      </div>
    );
  } else {
    header = <Text size="sm" c="dimmed">Add amounts due on the Details tab to track what's remaining.</Text>;
  }

  return (
    <Stack gap="xs">
      {header}
      <BookingHistory tripId={tripId} booking={booking} bookings={bookings} elements={elements} refreshKey={refreshKey} onChanged={onChanged} />
      <BookingTransactionList
        tripId={tripId}
        bookingId={booking.id}
        addKind={status === 'cancelled' ? 'refund' : 'payment'}
        refreshKey={refreshKey}
        onChanged={onChanged}
        onCountChange={onCountChange}
        onEditingChange={onEditingChange}
      />
    </Stack>
  );
}
