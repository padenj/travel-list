import { useEffect, useState } from 'react';
import { Alert, Button, Divider, Group, Modal, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CancelDraft, cancelDraftFor, cancelPayload, validateCancelDraft } from '../utils/cancelDraft';
import { NewBookingDraft, legacyTotalLabel, newBookingDraft, newBookingPayload, validateNewBooking } from '../utils/newBookingDraft';
import { CancelFields } from './CancelFields';
import { NewBookingFields } from './NewBookingFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface RebookModalProps {
  opened: boolean;
  tripId: string;
  booking: Booking;
  /** The booking's flights (or its stay or car); extra elements are ignored. */
  elements: TripElement[];
  participants: TripParticipant[];
  onClose: () => void;
  onRebooked: (created: Booking) => void;
}

// Cancel the current booking (with refund) and book the same flights, stay or car again, in one step.
export function RebookModal({ opened, tripId, booking, elements, participants, onClose, onRebooked }: RebookModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [cancel, setCancel] = useState<CancelDraft>(() => cancelDraftFor(booking));
  const [draft, setDraft] = useState<NewBookingDraft>(() => newBookingDraft(booking, elements, { fresh: true }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useReportNestedModal(opened);

  useEffect(() => {
    if (!opened) return;
    setCancel(cancelDraftFor(booking));
    setDraft(newBookingDraft(booking, elements, { fresh: true }));
    setError(null);
    // Only reset when (re)opened for a booking; `elements` changes identity on every parent render.
  }, [opened, booking.id]);

  const submit = async () => {
    const problem = validateCancelDraft(cancel, booking) ?? validateNewBooking(draft, { requirePrice: true });
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      onRebooked(await tripApi.rebookBooking(tripId, booking.id, { cancel: cancelPayload(cancel), booking: newBookingPayload(draft) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rebook');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={booking.confirmationNumber ? `Rebook ${booking.confirmationNumber}` : 'Rebook'}
      size="lg"
      zIndex={300}
      fullScreen={isMobile}
      centered={!isMobile}
    >
      <Text size="sm" fw={700} mb={4}>Cancel current booking</Text>
      <CancelFields booking={booking} value={cancel} onChange={setCancel} />
      <Divider my="md" />
      <Text size="sm" fw={700} mb={4}>New booking</Text>
      <NewBookingFields value={draft} onChange={setDraft} elements={elements} participants={participants} previous={booking.journeyPrices} previousTotal={legacyTotalLabel(booking)} />
      {error && <Alert color="red" mt="md">{error}</Alert>}
      <Group mt="md" justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>Back</Button>
        <Button onClick={submit} loading={saving}>Rebook</Button>
      </Group>
    </Modal>
  );
}
