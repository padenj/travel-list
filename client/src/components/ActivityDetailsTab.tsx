// client/src/components/ActivityDetailsTab.tsx
import { NeedsAttentionCheckbox } from './NeedsAttentionCheckbox';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Anchor, Badge, Button, Group, Stack, Text } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { ActivityForm } from './ActivityForm';
import { CancelBookingModal } from './CancelBookingModal';
import { FirstPaymentFields } from './FirstPaymentFields';
import {
  ActivityDraft, activityDues, activityHasPoints, activityPayload, activityWithoutPoints, draftFromActivity, isActivityDraftDirty,
  validateActivityDraft,
} from '../utils/activityDraft';
import { activityDuesLine, activityWhenLabel, activityWhoLabel } from '../utils/activityRows';
import { ACTIVITY_KIND_LABEL, sourceLabel } from '../utils/activityLabels';
import { cancelDeadlineState, cancelLabel, formatQuotePrice } from '../utils/lodging';
import { emptyFirstPayment, firstPaymentHasPoints, firstPaymentWithoutPoints, firstTransactionFor, validateFirstPayment } from '../utils/priceEntry';
import { usePointsToggle } from '../utils/pointsToggle';
import { formatPrice } from '../utils/flightRows';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, elementStatus, isArchived } from '../utils/elementStatus';
import { previousBookingLine } from '../utils/bookingChain';

interface ActivityDetailsTabProps {
  tripId: string;
  element: TripElement;
  /** The activity's active booking, or its last cancelled one (see `singleBooking`). */
  booking: Booking | null;
  participants: TripParticipant[];
  onChanged: () => Promise<void> | void;
  onDeleted: () => Promise<void> | void;
  onEditingChange: (editing: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
}

// 'book' is Mark as booked: the full form plus "Also record payment".
type Mode = 'edit' | 'book';

const DEADLINE_COLOR = { ok: 'green', soon: 'orange', passed: 'dimmed', none: undefined } as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase">{title}</Text>
      {children}
    </div>
  );
}

function bookingLine(b: Booking): string {
  return [
    [b.bookingSite, b.siteItineraryNumber].filter(Boolean).join(' '),
    b.confirmationNumber ? `Confirmation ${b.confirmationNumber}` : '',
  ].filter(Boolean).join(' · ');
}

function quoteLine(b: Booking): string {
  const total = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const notes = b.rateNotes?.trim() ?? '';
  return [total ? `Quote ${total}` : '', notes].filter(Boolean).join(' · ');
}

// "$750.00/person · Mom $700.00"
function perPersonLine(b: Booking, participants: TripParticipant[]): string {
  const j = b.journeyPrices?.[0];
  if (!j) return '';
  const each = formatPrice(j.priceCash, j.pricePoints);
  const overrides = j.travelerPrices.map(t => {
    const name = participants.find(p => p.id === t.participantId)?.displayName ?? 'Traveler';
    return `${name} ${formatPrice(t.priceCash, t.pricePoints) || '$0.00'}`;
  });
  return [each ? `${each}/person` : '', ...overrides].filter(Boolean).join(' · ');
}

export function ActivityDetailsTab({
  tripId, element, booking, participants, onChanged, onDeleted, onEditingChange, onDirtyChange,
}: ActivityDetailsTabProps) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [draft, setDraft] = useState<ActivityDraft | null>(null);
  const [initialDraft, setInitialDraft] = useState<ActivityDraft | null>(null);
  const [firstPayment, setFirstPayment] = useState(() => emptyFirstPayment());
  const points = usePointsToggle({
    hasPoints: Boolean(draft && activityHasPoints(draft)) || firstPaymentHasPoints(firstPayment),
    clear: () => {
      if (draft) setDraft(activityWithoutPoints(draft));
      setFirstPayment(firstPaymentWithoutPoints(firstPayment));
    },
    resetKey: draft === null,
  });
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const status = elementStatus(element, booking ? [booking] : []);
  const archived = isArchived(status);
  const editing = draft !== null || cancelling;
  const dirty = Boolean(draft && initialDraft && isActivityDraftDirty(initialDraft, draft));
  useEffect(() => {
    onEditingChangeRef.current(editing);
  }, [editing]);
  useEffect(() => {
    onDirtyChangeRef.current(dirty);
  }, [dirty]);
  useEffect(() => () => {
    onEditingChangeRef.current(false);
    onDirtyChangeRef.current(false);
  }, []);

  const a = element.activityDetails;
  const kind = a?.kind ?? 'ticket';
  const plannedForm = mode === 'edit' && status === 'planned';

  const startEdit = (next: Mode) => {
    const start = draftFromActivity(element, booking);
    setConfirmingDelete(false);
    setError(null);
    setFirstPayment(emptyFirstPayment());
    setInitialDraft(start);
    setDraft(start);
    setMode(next);
  };

  const stopEdit = () => {
    setDraft(null);
    setInitialDraft(null);
    setMode(null);
    setError(null);
  };

  const save = async () => {
    if (!draft || !mode) return;
    const problem = validateActivityDraft(draft, plannedForm) ?? (mode === 'book' ? validateFirstPayment(firstPayment) : null);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const { elementType: _type, ...payload } = activityPayload(draft, plannedForm);
      await tripApi.updateElement(tripId, element.id, payload);
      if (mode === 'book' && booking) {
        const firstTransaction = firstTransactionFor(firstPayment, activityDues(draft));
        await tripApi.markBooked(tripId, booking.id, firstTransaction ? { firstTransaction } : {});
      }
      stopEdit();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save activity');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      setDeleting(true);
      setError(null);
      await tripApi.deleteElement(tripId, element.id);
      await onDeleted();
    } catch (err) {
      setConfirmingDelete(false);
      setError(err instanceof Error ? err.message : 'Failed to delete activity');
    } finally {
      setDeleting(false);
    }
  };

  // Runs one lifecycle action, showing its error inline.
  const run = async (name: string, action: () => Promise<unknown>, fallback: string) => {
    try {
      setBusy(name);
      setError(null);
      setConfirmingDelete(false);
      await action();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(null);
    }
  };

  const dismiss = () => run('dismiss', () => tripApi.dismissElement(tripId, element.id), 'Failed to update activity');
  const restore = () => run('restore', () => tripApi.restoreElement(tripId, element.id), 'Failed to restore activity');
  const undoCancel = () => run('uncancel', async () => {
    if (booking) await tripApi.uncancelBooking(tripId, booking.id);
  }, 'Failed to undo cancel');

  if (draft) {
    return (
      <Stack gap={0}>
        {error && <Alert color="red" mb="xs">{error}</Alert>}
        <ActivityForm draft={draft} onChange={setDraft} participants={participants} planned={plannedForm} pointsToggle={points} paymentShown={mode === 'book'} />
        {mode === 'book' && (
          <Stack mt="sm">
            <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={activityDues(draft)} showPoints={points.show} />
          </Stack>
        )}
        <Group mt="sm" justify="flex-end">
          <Button variant="default" size="xs" onClick={stopEdit}>Cancel</Button>
          <Button size="xs" onClick={save} loading={saving}>{mode === 'book' ? 'Save as booked' : 'Save'}</Button>
        </Group>
      </Stack>
    );
  }

  const when = activityWhenLabel(a);
  const who = activityWhoLabel(kind, booking?.travelerIds ?? [], participants, a?.quantity);
  const refs = booking ? bookingLine(booking) : '';
  const source = sourceLabel(a?.sourceType);
  const quote = booking ? quoteLine(booking) : '';
  const perPerson = booking ? perPersonLine(booking, participants) : '';
  const payment = booking ? activityDuesLine(booking, kind) : '';
  const cancel = cancelLabel(booking);
  const deadline = status === 'booked' ? cancelDeadlineState(booking?.cancelBy ?? null) : 'none';

  return (
    <Stack gap="sm">
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Text fw={600}>{when || 'No date'}</Text>
        <Group gap={2} wrap="nowrap">
          {!archived && (
            <ActionIcon variant="subtle" size="lg" aria-label="Edit activity" onClick={() => startEdit('edit')}>
              <IconPencil size={16} />
            </ActionIcon>
          )}
          <ActionIcon variant="subtle" color="red" size="lg" aria-label="Delete activity" onClick={() => setConfirmingDelete(true)}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      </Group>

      <Group gap="xs">
        <Badge variant="light" color="grape" tt="none">{ACTIVITY_KIND_LABEL[kind]}</Badge>
        {status !== 'booked' && (
          <Badge color={ELEMENT_STATUS_COLOR[status]} variant="light" tt="none">{ELEMENT_STATUS_LABEL[status]}</Badge>
        )}
        {status === 'cancelled' && booking && <Text size="sm" c="dimmed">{previousBookingLine(booking)}</Text>}
      </Group>

      <Group gap={4}>
        {status === 'planned' && booking && (
          <Button size="compact-xs" variant="light" onClick={() => startEdit('book')}>Mark as booked</Button>
        )}
        {status === 'planned' && (
          <Button size="compact-xs" variant="light" color="gray" onClick={dismiss} loading={busy === 'dismiss'}>Not booking this</Button>
        )}
        {status === 'booked' && booking && (
          <Button size="compact-xs" variant="light" color="red" onClick={() => setCancelling(true)}>Cancel activity</Button>
        )}
        {status === 'cancelled' && booking && (
          <Button size="compact-xs" variant="light" onClick={undoCancel} loading={busy === 'uncancel'}>Undo cancel</Button>
        )}
        {status === 'dismissed' && (
          <Button size="compact-xs" variant="light" onClick={restore} loading={busy === 'restore'}>Restore</Button>
        )}
      </Group>

      {confirmingDelete && (
        <Group gap="xs">
          <Text size="sm">Delete this activity?</Text>
          <Button size="compact-xs" color="red" onClick={remove} loading={deleting}>Confirm</Button>
          <Button size="compact-xs" variant="default" onClick={() => setConfirmingDelete(false)}>Cancel</Button>
        </Group>
      )}

      <Stack gap={4}>
        {a?.locationName && <Text size="sm">{a.locationName}</Text>}
        {a?.address && (
          <div>
            <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{a.address}</Text>
            <Anchor size="sm" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.address)}`} target="_blank" rel="noopener noreferrer">
              Open in Maps
            </Anchor>
          </div>
        )}
        {a?.website && (
          <Anchor size="sm" href={a.website} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>{a.website}</Anchor>
        )}
      </Stack>

      {who && <Section title="Who"><Text size="sm">{who}</Text></Section>}
      {(refs || source) && (
        <Section title="Booking">
          {refs && <Text size="sm">{refs}</Text>}
          {source && <Text size="sm">{`Source: ${source}`}</Text>}
        </Section>
      )}
      {(quote || perPerson) && (
        <Section title="Price">
          {quote && <Text size="sm">{quote}</Text>}
          {perPerson && status !== 'planned' && <Text size="sm">{perPerson}</Text>}
        </Section>
      )}
      {payment && status !== 'planned' && <Section title="What you'll pay"><Text size="sm">{payment}</Text></Section>}
      {(cancel || booking?.cancellationPolicy) && (
        <Section title="Cancellation">
          {cancel && (
            <Text size="sm" c={DEADLINE_COLOR[deadline]} td={deadline === 'passed' ? 'line-through' : undefined}>{cancel}</Text>
          )}
          {booking?.cancellationPolicy && <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-line' }}>{booking.cancellationPolicy}</Text>}
        </Section>
      )}
      {element.notes && <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{element.notes}</Text>}
      <NeedsAttentionCheckbox tripId={tripId} element={element} onChanged={onChanged} />

      {booking && cancelling && (
        <CancelBookingModal
          opened tripId={tripId} booking={booking} onClose={() => setCancelling(false)}
          onCancelled={async () => {
            setCancelling(false);
            await onChanged();
          }}
        />
      )}
    </Stack>
  );
}
