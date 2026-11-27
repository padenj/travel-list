import { useEffect, useState } from 'react';
import { Alert, Button, Group, Modal } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Booking } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CancelDraft, cancelDraftFor, cancelPayload, validateCancelDraft } from '../utils/cancelDraft';
import { CancelFields } from './CancelFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface CancelBookingModalProps {
  opened: boolean;
  tripId: string;
  booking: Booking;
  onClose: () => void;
  onCancelled: (booking: Booking) => void;
}

export function CancelBookingModal({ opened, tripId, booking, onClose, onCancelled }: CancelBookingModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState<CancelDraft>(() => cancelDraftFor(booking));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useReportNestedModal(opened);

  useEffect(() => {
    if (opened) {
      setDraft(cancelDraftFor(booking));
      setError(null);
    }
  }, [opened, booking]);

  const submit = async () => {
    const problem = validateCancelDraft(draft, booking);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      onCancelled(await tripApi.cancelBooking(tripId, booking.id, cancelPayload(draft)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel booking');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={booking.confirmationNumber ? `Cancel booking ${booking.confirmationNumber}` : 'Cancel booking'}
      size="md"
      zIndex={300}
      fullScreen={isMobile}
      centered={!isMobile}
    >
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <CancelFields booking={booking} value={draft} onChange={setDraft} />
      <Group mt="md" justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>Back</Button>
        <Button color="red" onClick={submit} loading={saving}>Cancel booking</Button>
      </Group>
    </Modal>
  );
}
