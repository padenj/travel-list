import { useEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Group, Paper, Stack, Text, Textarea } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { BookingForm } from './BookingForm';
import { BookingHistory } from './BookingHistory';
import { BookingTransactionList } from './BookingTransactionList';
import { CancelBookingModal } from './CancelBookingModal';
import { MarkBookedModal } from './MarkBookedModal';
import { RebookModal } from './RebookModal';
import { bookingMoneyLine } from '../utils/bookingSummary';
import { paymentSummary } from '../utils/lodging';
import { flightDateLabel, sortFlightsByDate } from '../utils/bookingCoverage';
import { formatLegLine } from '../utils/flightLegs';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, bookingStatus } from '../utils/elementStatus';
import { previousBookingLine } from '../utils/bookingChain';
import { journeyPriceLines } from '../utils/journeyPrices';
import { bookingReference } from '../utils/flightBookingInfo';
import { addonLines } from '../utils/bookingAddons';

interface BookingBlockProps {
  tripId: string;
  booking: Booking;
  bookings: Booking[];
  elements: TripElement[];
  participants: TripParticipant[];
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  refreshKey: number;
  onChanged: () => Promise<void> | void;
  onEditingChange: (editing: boolean) => void;
  actionsDisabled?: boolean;
}

type Dialog = 'cancel' | 'rebook' | 'book' | null;

export function BookingBlock({
  tripId, booking, bookings, elements, participants, onParticipantsChanged, refreshKey, onChanged, onEditingChange, actionsDisabled,
}: BookingBlockProps) {
  const [editing, setEditing] = useState(false);
  // Cancelled bookings only allow editing notes.
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [transactionFormOpen, setTransactionFormOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [transactionCount, setTransactionCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;

  const status = bookingStatus(booking);
  const anyEditing = editing || transactionFormOpen || dialog !== null || notesDraft !== null;
  useEffect(() => {
    onEditingChangeRef.current(anyEditing);
  }, [anyEditing]);
  useEffect(() => () => onEditingChangeRef.current(false), []);

  const remove = async () => {
    try {
      setDeleting(true);
      setError(null);
      await tripApi.deleteBooking(tripId, booking.id);
      await onChanged();
    } catch (err) {
      setConfirmingDelete(false);
      setError(err instanceof Error ? err.message : 'Failed to delete booking');
    } finally {
      setDeleting(false);
    }
  };

  const undoCancel = async () => {
    try {
      setUndoing(true);
      setError(null);
      await tripApi.uncancelBooking(tripId, booking.id);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to undo cancel');
    } finally {
      setUndoing(false);
    }
  };

  const saveNotes = async () => {
    if (notesDraft === null) return;
    try {
      setSavingNotes(true);
      setError(null);
      await tripApi.updateBooking(tripId, booking.id, { notes: notesDraft.trim() || null });
      setNotesDraft(null);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save notes');
    } finally {
      setSavingNotes(false);
    }
  };

  const dialogDone = async () => {
    setDialog(null);
    await onChanged();
  };

  if (editing) {
    return (
      <BookingForm
        tripId={tripId}
        elements={elements}
        participants={participants}
        bookings={bookings}
        booking={booking}
        onParticipantsChanged={onParticipantsChanged}
        onSaved={async () => {
          setEditing(false);
          await onChanged();
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  const conf = bookingReference(booking);
  const covered = sortFlightsByDate(elements.filter(e => booking.elementIds.includes(e.id)));
  const travelerNames = booking.travelerIds.map(id => participants.find(p => p.id === id)?.displayName ?? 'Unknown traveler');
  const deletePrompt = `Delete ${conf ? `booking ${conf}` : 'this booking'}${
    transactionCount > 0 ? ` and its ${transactionCount} transaction${transactionCount === 1 ? '' : 's'}` : ''
  }?`;
  const summary = status === 'booked' ? paymentSummary(booking) : null;

  return (
    <Paper withBorder p="xs" mt="xs">
      {error && <Alert color="red" mb="xs">{error}</Alert>}
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
        <Group gap="xs">
          {booking.bookingSite && <Text c="dimmed" size="sm">{booking.bookingSite}</Text>}
          <Text fw={700}>{conf || 'No confirmation number'}</Text>
          {status !== 'booked' && (
            <Badge color={ELEMENT_STATUS_COLOR[status]} variant="light" size="sm">{ELEMENT_STATUS_LABEL[status]}</Badge>
          )}
          {travelerNames.map((name, index) => (
            <Badge key={`${name}-${index}`} variant="outline" tt="none" size="sm">{name}</Badge>
          ))}
        </Group>
        <Group gap={2} wrap="nowrap">
          <ActionIcon
            variant="subtle"
            size="lg"
            aria-label="Edit booking"
            disabled={actionsDisabled}
            onClick={() => {
              setConfirmingDelete(false);
              setError(null);
              if (status === 'cancelled') setNotesDraft(booking.notes ?? '');
              else setEditing(true);
            }}
          >
            <IconPencil size={16} />
          </ActionIcon>
          <ActionIcon variant="subtle" color="red" size="lg" aria-label="Delete booking" disabled={actionsDisabled} onClick={() => setConfirmingDelete(true)}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      </Group>

      <Group gap={4} mt={4}>
        {status === 'booked' && (
          <>
            <Button size="compact-xs" variant="light" disabled={actionsDisabled} onClick={() => setDialog('rebook')}>Rebook</Button>
            <Button size="compact-xs" variant="light" color="red" disabled={actionsDisabled} onClick={() => setDialog('cancel')}>Cancel booking</Button>
          </>
        )}
        {status === 'planned' && (
          <Button size="compact-xs" variant="light" disabled={actionsDisabled} onClick={() => setDialog('book')}>Mark as booked</Button>
        )}
        {status === 'cancelled' && (
          <Button size="compact-xs" variant="light" loading={undoing} disabled={actionsDisabled} onClick={undoCancel}>Undo cancel</Button>
        )}
      </Group>

      {confirmingDelete && (
        <Group gap="xs" mt={4}>
          <Text size="sm">{deletePrompt}</Text>
          <Button size="compact-xs" color="red" onClick={remove} loading={deleting}>Confirm</Button>
          <Button size="compact-xs" variant="default" onClick={() => setConfirmingDelete(false)}>Cancel</Button>
        </Group>
      )}

      {notesDraft !== null && (
        <Stack gap={4} mt={4}>
          <Textarea label="Booking notes" autosize minRows={2} value={notesDraft} onChange={e => setNotesDraft(e.currentTarget.value)} />
          <Group gap="xs" justify="flex-end">
            <Button size="compact-xs" variant="default" onClick={() => setNotesDraft(null)}>Cancel</Button>
            <Button size="compact-xs" onClick={saveNotes} loading={savingNotes}>Save notes</Button>
          </Group>
        </Stack>
      )}

      {journeyPriceLines(booking, elements).map(line => <Text key={line.elementId} size="sm">{line.text}</Text>)}
      {addonLines(booking).map(line => <Text key={line} size="sm">{line}</Text>)}
      <Text size="sm" c="dimmed">{status === 'cancelled' ? previousBookingLine(booking) : bookingMoneyLine(booking)}</Text>
      {summary && (summary.remainingCash > 0 || summary.remainingPoints > 0) && <Text size="sm" fw={600}>{summary.label}</Text>}
      <BookingHistory tripId={tripId} booking={booking} bookings={bookings} elements={elements} refreshKey={refreshKey} onChanged={onChanged} />

      {covered.length > 0 && (
        <>
          <Text size="xs" c="dimmed" mt={2}>
            {`Covers: ${covered.map(f => (flightDateLabel(f) ? `${f.name} (${flightDateLabel(f)})` : f.name)).join(' · ')}`}
          </Text>
          <Stack gap={0} pl="sm" mt={2}>
            {covered.flatMap(f => f.legs ?? []).map(leg => (
              <Text key={leg.id} size="xs">{formatLegLine(leg)}</Text>
            ))}
          </Stack>
        </>
      )}

      <BookingTransactionList
        tripId={tripId}
        bookingId={booking.id}
        addKind={status === 'cancelled' ? 'refund' : 'payment'}
        refreshKey={refreshKey}
        onChanged={onChanged}
        onCountChange={setTransactionCount}
        onEditingChange={setTransactionFormOpen}
      />

      {dialog === 'cancel' && (
        <CancelBookingModal opened tripId={tripId} booking={booking} onClose={() => setDialog(null)} onCancelled={dialogDone} />
      )}
      {dialog === 'rebook' && (
        <RebookModal
          opened tripId={tripId} booking={booking} elements={elements} participants={participants}
          onClose={() => setDialog(null)} onRebooked={dialogDone}
        />
      )}
      {dialog === 'book' && (
        <MarkBookedModal
          opened tripId={tripId} booking={booking} elements={elements} participants={participants}
          onClose={() => setDialog(null)} onBooked={dialogDone}
        />
      )}
    </Paper>
  );
}
