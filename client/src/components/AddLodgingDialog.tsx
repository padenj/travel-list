import { useRef, useState } from 'react';
import { Alert, Button, Group, Modal, SegmentedControl, Stack } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { tripApi } from '../api/tripApi';
import { TripDestination, TripElement } from '../types/trip';
import { LodgingStayForm } from './LodgingStayForm';
import { emptyStayDraft, isStayDraftDirty, stayPayload, validateStayDraft } from '../utils/stayDraft';
import { DiscardChangesModal } from './DiscardChangesModal';
import { FirstPaymentFields } from './FirstPaymentFields';
import {
  emptyFirstPayment, firstPaymentHasPoints, firstPaymentWithoutPoints, firstTransactionFor, toDues, validateFirstPayment,
} from '../utils/priceEntry';
import { usePointsToggle } from '../utils/pointsToggle';
import { bookingDraftHasPoints, bookingDraftWithoutPoints } from '../utils/bookingDraft';

type NewStayStatus = 'planned' | 'booked';

const STATUS_OPTIONS = [
  { label: 'Planned', value: 'planned' },
  { label: 'Booked', value: 'booked' },
];

interface AddLodgingDialogProps {
  tripId: string;
  opened: boolean;
  destinations: TripDestination[];
  onClose: () => void;
  onCreated: (element: TripElement) => Promise<void> | void;
}

export function AddLodgingDialog({ tripId, opened, destinations, onClose, onCreated }: AddLodgingDialogProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState(emptyStayDraft);
  const [status, setStatus] = useState<NewStayStatus>('booked');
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
    setDraft(emptyStayDraft());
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
    if (isStayDraftDirty(emptyStayDraft(), draft) || paymentChanged) setConfirmingDiscard(true);
    else closeNow();
  };

  const save = async () => {
    const problem = validateStayDraft(draft, status) ?? (planned ? null : validateFirstPayment(firstPayment));
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const firstTransaction = planned ? undefined : firstTransactionFor(firstPayment, toDues(draft.price));
      const created = await tripApi.createElement(tripId, {
        ...(planned ? stayPayload(draft, 'planned') : stayPayload(draft)),
        ...(firstTransaction ? { firstTransaction } : {}),
      });
      reset();
      await onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add lodging');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal opened={opened} onClose={handleClose} title="Add lodging" size="lg" fullScreen={isMobile}>
        {error && <Alert color="red" mb="sm">{error}</Alert>}
        <SegmentedControl
          aria-label="Booking status" fullWidth size="xs" mb="sm" data={STATUS_OPTIONS}
          value={status} onChange={value => setStatus(value as NewStayStatus)}
        />
        <LodgingStayForm draft={draft} onChange={setDraft} destinations={destinations} planned={planned} pointsToggle={points} />
        {!planned && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={toDues(draft.price)} showPoints={points.show} />
          </Stack>
        )}
        <Group mt="md" justify="flex-end">
          <Button variant="default" onClick={handleClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>Save stay</Button>
        </Group>
      </Modal>
      <DiscardChangesModal opened={confirmingDiscard} onKeepEditing={() => setConfirmingDiscard(false)} onDiscard={closeNow} />
    </>
  );
}
