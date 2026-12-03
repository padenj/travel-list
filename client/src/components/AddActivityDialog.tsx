// client/src/components/AddActivityDialog.tsx
import { useRef, useState } from 'react';
import { Alert, Button, Group, Modal, SegmentedControl, Stack } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { tripApi } from '../api/tripApi';
import { TripElement, TripParticipant } from '../types/trip';
import { ActivityForm } from './ActivityForm';
import { DiscardChangesModal } from './DiscardChangesModal';
import { FirstPaymentFields } from './FirstPaymentFields';
import {
  activityDues, activityHasPoints, activityPayload, activityWithoutPoints, emptyActivityDraft, isActivityDraftDirty, validateActivityDraft,
} from '../utils/activityDraft';
import { emptyFirstPayment, firstPaymentHasPoints, firstPaymentWithoutPoints, firstTransactionFor, validateFirstPayment } from '../utils/priceEntry';
import { usePointsToggle } from '../utils/pointsToggle';

type NewActivityStatus = 'planned' | 'booked';

const STATUS_OPTIONS = [
  { label: 'Planned', value: 'planned' },
  { label: 'Booked', value: 'booked' },
];

interface AddActivityDialogProps {
  tripId: string;
  opened: boolean;
  participants: TripParticipant[];
  onClose: () => void;
  onCreated: (element: TripElement) => Promise<void> | void;
}

export function AddActivityDialog({ tripId, opened, participants, onClose, onCreated }: AddActivityDialogProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [draft, setDraft] = useState(() => emptyActivityDraft('ticket'));
  const [formKey, setFormKey] = useState(0);
  const [status, setStatus] = useState<NewActivityStatus>('booked');
  const planned = status === 'planned';
  const [firstPayment, setFirstPayment] = useState(() => emptyFirstPayment());
  const initialFirstPayment = useRef(firstPayment);
  const points = usePointsToggle({
    hasPoints: activityHasPoints(draft) || firstPaymentHasPoints(firstPayment),
    clear: () => {
      setDraft(activityWithoutPoints(draft));
      setFirstPayment(firstPaymentWithoutPoints(firstPayment));
    },
    resetKey: opened,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const reset = () => {
    setStatus('booked');
    setDraft(emptyActivityDraft('ticket'));
    setFormKey(k => k + 1);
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
    if (isActivityDraftDirty(emptyActivityDraft(draft.kind), draft) || paymentChanged) setConfirmingDiscard(true);
    else closeNow();
  };

  const save = async () => {
    const problem = validateActivityDraft(draft, planned) ?? (planned ? null : validateFirstPayment(firstPayment));
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const payload = activityPayload(draft, planned);
      const firstTransaction = planned ? undefined : firstTransactionFor(firstPayment, activityDues(draft));
      const created = await tripApi.createElement(tripId, {
        ...payload,
        booking: { ...payload.booking, status },
        ...(firstTransaction ? { firstTransaction } : {}),
      });
      reset();
      await onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add activity');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal opened={opened} onClose={handleClose} title="Add activity" size="lg" fullScreen={isMobile}>
        {error && <Alert color="red" mb="sm">{error}</Alert>}
        <SegmentedControl
          aria-label="Booking status" fullWidth size="xs" mb="sm" data={STATUS_OPTIONS}
          value={status} onChange={value => setStatus(value as NewActivityStatus)}
        />
        <ActivityForm key={formKey} draft={draft} onChange={setDraft} participants={participants} planned={planned} pointsToggle={points} paymentShown={!planned} />
        {!planned && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={activityDues(draft)} showPoints={points.show} />
          </Stack>
        )}
        <Group mt="md" justify="flex-end">
          <Button variant="default" onClick={handleClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>Save activity</Button>
        </Group>
      </Modal>
      <DiscardChangesModal opened={confirmingDiscard} onKeepEditing={() => setConfirmingDiscard(false)} onDiscard={closeNow} />
    </>
  );
}
