import { useEffect, useState } from 'react';
import { Alert, Button, Group, Modal } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { NewBookingDraft, newBookingDraft, newBookingPayload, validateNewBooking } from '../utils/newBookingDraft';
import { NewBookingFields } from './NewBookingFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface MarkBookedModalProps {
  opened: boolean;
  tripId: string;
  booking: Booking;
  elements: TripElement[];
  participants: TripParticipant[];
  onClose: () => void;
  onBooked: (booking: Booking) => void;
}

// Turns a planned booking into a real one, pre-filled with the estimate.
export function MarkBookedModal({ opened, tripId, booking, elements, participants, onClose, onBooked }: MarkBookedModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState<NewBookingDraft>(() => newBookingDraft(booking, elements, { fresh: false }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useReportNestedModal(opened);

  useEffect(() => {
    if (!opened) return;
    setDraft(newBookingDraft(booking, elements, { fresh: false }));
    setError(null);
  }, [opened, booking.id]);

  const submit = async () => {
    const problem = validateNewBooking(draft);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      onBooked(await tripApi.markBooked(tripId, booking.id, newBookingPayload(draft)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark as booked');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Mark as booked" size="lg" zIndex={300} fullScreen={isMobile} centered={!isMobile}>
      <NewBookingFields value={draft} onChange={setDraft} elements={elements} participants={participants} />
      {error && <Alert color="red" mt="md">{error}</Alert>}
      <Group mt="md" justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>Back</Button>
        <Button onClick={submit} loading={saving}>Mark as booked</Button>
      </Group>
    </Modal>
  );
}
