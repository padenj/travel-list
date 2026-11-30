import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Group, Text } from '@mantine/core';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CancelBookingModal } from './CancelBookingModal';
import { MarkBookedModal } from './MarkBookedModal';
import { RebookModal } from './RebookModal';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, elementStatus } from '../utils/elementStatus';
import { previousBookingLine } from '../utils/bookingChain';

interface ElementActionsProps {
  tripId: string;
  /** A stay or car rental. */
  element: TripElement;
  booking: Booking | null;
  participants: TripParticipant[];
  /** "stay" or "car rental": "Delete this stay?", "Failed to duplicate stay". */
  noun: string;
  /** "Cancel stay" or "Cancel rental". */
  cancelLabel: string;
  /** The parent's trash icon opens the inline delete confirmation. */
  confirmingDelete: boolean;
  onConfirmingDeleteChange: (confirming: boolean) => void;
  /** The parent shows errors inline; null clears them. */
  onError: (message: string | null) => void;
  /** True while the cancel, rebook or mark booked dialog is open. */
  onDialogChange: (open: boolean) => void;
  onChanged: () => Promise<void> | void;
  onDeleted: () => Promise<void> | void;
  onDuplicated?: (created: TripElement) => Promise<void> | void;
}

type Dialog = 'cancel' | 'rebook' | 'book' | null;

// The status badge, lifecycle buttons, delete confirmation and booking dialogs of a single-booking element.
export function ElementActions({
  tripId, element, booking, participants, noun, cancelLabel, confirmingDelete, onConfirmingDeleteChange, onError, onDialogChange,
  onChanged, onDeleted, onDuplicated,
}: ElementActionsProps) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const onDialogChangeRef = useRef(onDialogChange);
  onDialogChangeRef.current = onDialogChange;
  useEffect(() => {
    onDialogChangeRef.current(dialog !== null);
  }, [dialog]);

  const status = elementStatus(element, booking ? [booking] : []);
  const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

  const remove = async () => {
    try {
      setDeleting(true);
      onError(null);
      await tripApi.deleteElement(tripId, element.id);
      await onDeleted();
    } catch (err) {
      onConfirmingDeleteChange(false);
      onError(message(err, `Failed to delete ${noun}`));
    } finally {
      setDeleting(false);
    }
  };

  // Runs one lifecycle action, showing its error inline.
  const run = async (name: string, action: () => Promise<unknown>, fallback: string) => {
    try {
      setBusy(name);
      onError(null);
      onConfirmingDeleteChange(false);
      await action();
    } catch (err) {
      onError(message(err, fallback));
    } finally {
      setBusy(null);
    }
  };

  const dismiss = () => run('dismiss', async () => {
    await tripApi.dismissElement(tripId, element.id);
    await onChanged();
  }, `Failed to update ${noun}`);

  const restore = () => run('restore', async () => {
    await tripApi.restoreElement(tripId, element.id);
    await onChanged();
  }, `Failed to restore ${noun}`);

  const undoCancel = () => run('uncancel', async () => {
    if (!booking) return;
    await tripApi.uncancelBooking(tripId, booking.id);
    await onChanged();
  }, 'Failed to undo cancel');

  const duplicate = () => run('duplicate', async () => {
    const created = await tripApi.duplicateElement(tripId, element.id);
    await onDuplicated?.(created);
  }, `Failed to duplicate ${noun}`);

  const dialogDone = async () => {
    setDialog(null);
    await onChanged();
  };

  return (
    <>
      {status !== 'booked' && (
        <Group gap="xs">
          <Badge color={ELEMENT_STATUS_COLOR[status]} variant="light" tt="none">{ELEMENT_STATUS_LABEL[status]}</Badge>
          {status === 'cancelled' && booking && <Text size="sm" c="dimmed">{previousBookingLine(booking)}</Text>}
        </Group>
      )}

      <Group gap={4}>
        {status === 'planned' && booking && (
          <Button size="compact-xs" variant="light" onClick={() => setDialog('book')}>Mark as booked</Button>
        )}
        {status === 'planned' && (
          <Button size="compact-xs" variant="light" color="gray" onClick={dismiss} loading={busy === 'dismiss'}>Not booking this</Button>
        )}
        {status === 'booked' && booking && (
          <>
            <Button size="compact-xs" variant="light" onClick={() => setDialog('rebook')}>Rebook</Button>
            <Button size="compact-xs" variant="light" color="red" onClick={() => setDialog('cancel')}>{cancelLabel}</Button>
          </>
        )}
        {status === 'cancelled' && booking && (
          <Button size="compact-xs" variant="light" onClick={undoCancel} loading={busy === 'uncancel'}>Undo cancel</Button>
        )}
        {status === 'dismissed' && (
          <Button size="compact-xs" variant="light" onClick={restore} loading={busy === 'restore'}>Restore</Button>
        )}
        <Button size="compact-xs" variant="subtle" onClick={duplicate} loading={busy === 'duplicate'}>Duplicate</Button>
      </Group>

      {confirmingDelete && (
        <Group gap="xs">
          <Text size="sm">{`Delete this ${noun}?`}</Text>
          <Button size="compact-xs" color="red" onClick={remove} loading={deleting}>Confirm</Button>
          <Button size="compact-xs" variant="default" onClick={() => onConfirmingDeleteChange(false)}>Cancel</Button>
        </Group>
      )}

      {booking && dialog === 'cancel' && (
        <CancelBookingModal opened tripId={tripId} booking={booking} onClose={() => setDialog(null)} onCancelled={dialogDone} />
      )}
      {booking && dialog === 'rebook' && (
        <RebookModal
          opened tripId={tripId} booking={booking} elements={[element]} participants={participants}
          onClose={() => setDialog(null)} onRebooked={dialogDone}
        />
      )}
      {booking && dialog === 'book' && (
        <MarkBookedModal
          opened tripId={tripId} booking={booking} elements={[element]} participants={participants}
          onClose={() => setDialog(null)} onBooked={dialogDone}
        />
      )}
    </>
  );
}
