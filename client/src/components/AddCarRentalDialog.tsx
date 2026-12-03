import { useRef, useState } from 'react';
import { Alert, Button, Group, Modal, SegmentedControl, Stack } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { tripApi } from '../api/tripApi';
import { TripDestination, TripElement, TripParticipant } from '../types/trip';
import { CarRentalForm } from './CarRentalForm';
import { carPayload, emptyCarDraft, isCarDraftDirty, validateCarDraft } from '../utils/carDraft';
import { DiscardChangesModal } from './DiscardChangesModal';
import { FirstPaymentFields } from './FirstPaymentFields';
import {
  emptyFirstPayment, firstPaymentHasPoints, firstPaymentWithoutPoints, firstTransactionFor, toDues, validateFirstPayment,
} from '../utils/priceEntry';
import { usePointsToggle } from '../utils/pointsToggle';
import { bookingDraftHasPoints, bookingDraftWithoutPoints } from '../utils/bookingDraft';

type NewCarStatus = 'planned' | 'booked';

const STATUS_OPTIONS = [
  { label: 'Planned', value: 'planned' },
  { label: 'Booked', value: 'booked' },
];

interface AddCarRentalDialogProps {
  tripId: string;
  opened: boolean;
  destinations: TripDestination[];
  participants: TripParticipant[];
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  onClose: () => void;
  onCreated: (element: TripElement) => Promise<void> | void;
}

export function AddCarRentalDialog({
  tripId, opened, destinations, participants, onParticipantsChanged, onClose, onCreated,
}: AddCarRentalDialogProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState(emptyCarDraft);
  const [status, setStatus] = useState<NewCarStatus>('booked');
  const planned = status === 'planned';
  const [firstPayment, setFirstPayment] = useState(() => emptyFirstPayment());
  const initialFirstPayment = useRef(firstPayment);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const points = usePointsToggle({
    hasPoints: bookingDraftHasPoints(draft) || firstPaymentHasPoints(firstPayment),
    clear: () => {
      setDraft(bookingDraftWithoutPoints(draft));
      setFirstPayment(firstPaymentWithoutPoints(firstPayment));
    },
    resetKey: opened,
  });

  const reset = () => {
    setStatus('booked');
    setDraft(emptyCarDraft());
    const fresh = emptyFirstPayment();
    initialFirstPayment.current = fresh;
    setFirstPayment(fresh);
    setError(null);
  };

  const closeNow = () => {
    reset();
    setConfirmingDiscard(false);
    onClose();
  };

  const handleClose = () => {
    const paymentChanged = JSON.stringify(firstPayment) !== JSON.stringify(initialFirstPayment.current);
    if (isCarDraftDirty(emptyCarDraft(), draft) || paymentChanged) setConfirmingDiscard(true);
    else closeNow();
  };

  const save = async () => {
    const problem = validateCarDraft(draft, status) ?? (planned ? null : validateFirstPayment(firstPayment));
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const firstTransaction = planned ? undefined : firstTransactionFor(firstPayment, toDues(draft.price));
      const created = await tripApi.createElement(tripId, {
        ...(planned ? carPayload(draft, 'planned') : carPayload(draft)),
        ...(firstTransaction ? { firstTransaction } : {}),
      });
      reset();
      await onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add car rental');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal opened={opened} onClose={handleClose} title="Add car rental" size="lg" fullScreen={isMobile}>
        {error && <Alert color="red" mb="sm">{error}</Alert>}
        <SegmentedControl
          aria-label="Booking status" fullWidth size="xs" mb="sm" data={STATUS_OPTIONS}
          value={status} onChange={value => setStatus(value as NewCarStatus)}
        />
        <CarRentalForm
          tripId={tripId} draft={draft} onChange={setDraft} destinations={destinations}
          participants={participants} onParticipantsChanged={onParticipantsChanged} planned={planned}
          pointsToggle={points}
        />
        {!planned && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={toDues(draft.price)} showPoints={points.show} />
          </Stack>
        )}
        <Group mt="md" justify="flex-end">
          <Button variant="default" onClick={handleClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>Save car rental</Button>
        </Group>
      </Modal>
      <DiscardChangesModal opened={confirmingDiscard} onKeepEditing={() => setConfirmingDiscard(false)} onDiscard={closeNow} />
    </>
  );
}
