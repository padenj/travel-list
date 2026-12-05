import { ReactNode, useEffect, useRef, useState } from 'react';
import { NeedsAttentionCheckbox } from './NeedsAttentionCheckbox';
import { ActionIcon, Alert, Anchor, Button, Group, Stack, Text } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { Booking, CarLocationType, TripDestination, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CarRentalForm } from './CarRentalForm';
import { ElementActions } from './ElementActions';
import { CarDraft, carDraftFromElement, carPayload, isCarDraftDirty, validateCarDraft } from '../utils/carDraft';
import { actualCarLabel, carLine, driversLabel, locationLabel, rentalDays } from '../utils/carRental';
import { cancelDeadlineState, cancelLabel, couponsLabel, formatQuotePrice, formatTime } from '../utils/lodging';
import { duesLine } from '../utils/priceEntry';
import { shortDate } from '../utils/bookingRows';
import { CAR_LABELS } from '../utils/bookingLabels';
import { elementStatus, isArchived } from '../utils/elementStatus';

interface CarDetailsTabProps {
  tripId: string;
  element: TripElement;
  /** The car's active booking, or its last cancelled one (see `singleBooking`). */
  booking: Booking | null;
  destinations: TripDestination[];
  participants: TripParticipant[];
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  onChanged: () => Promise<void> | void;
  onDeleted: () => Promise<void> | void;
  onDuplicated?: (created: TripElement) => Promise<void> | void;
  onEditingChange: (editing: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
}

const DEADLINE_COLOR = { ok: 'green', soon: 'orange', passed: 'dimmed', none: undefined } as const;

// "Mon, Mar 1 · 10:30 AM".
function whenLabel(ymd: string | null | undefined, time: string | null | undefined): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const t = formatTime(time);
  return t ? `${date} · ${t}` : date;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase">{title}</Text>
      {children}
    </div>
  );
}

function Location({ type, code, address, phone }: {
  type: CarLocationType | null; code: string | null; address: string | null; phone: string | null;
}) {
  const label = locationLabel(type, code, null);
  return (
    <>
      {label && <Text size="sm">{label}</Text>}
      {address && (
        <div>
          <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{address}</Text>
          <Anchor size="sm" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noopener noreferrer">
            Open in Maps
          </Anchor>
        </div>
      )}
      {phone && <div><Anchor size="sm" href={`tel:${phone}`}>{phone}</Anchor></div>}
    </>
  );
}

function bookingLine(b: Booking): string {
  return [
    [b.bookingSite, b.siteItineraryNumber].filter(Boolean).join(' '),
    b.confirmationNumber ? `${CAR_LABELS.confirmationShort} ${b.confirmationNumber}` : '',
  ].filter(Boolean).join(' · ');
}

// "Quote $380 total · $95/day · <rate options>"; '' when no quote part is set.
function priceLine(b: Booking): string {
  const total = formatQuotePrice(b.advertisedPriceCash, b.advertisedPricePoints);
  const daily = formatQuotePrice(b.advertisedRateCash, b.advertisedRatePoints);
  const parts = [total ? `${total} total` : '', daily ? `${daily}${CAR_LABELS.rateSuffix}` : '', b.rateNotes?.trim() ?? ''].filter(Boolean);
  return parts.length ? `Quote ${parts.join(' · ')}` : '';
}

export function CarDetailsTab({
  tripId, element, booking, destinations, participants, onParticipantsChanged, onChanged, onDeleted, onDuplicated,
  onEditingChange, onDirtyChange,
}: CarDetailsTabProps) {
  const [draft, setDraft] = useState<CarDraft | null>(null);
  const [initialDraft, setInitialDraft] = useState<CarDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const status = elementStatus(element, booking ? [booking] : []);
  const archived = isArchived(status);
  const editing = draft !== null || dialogOpen;
  const dirty = Boolean(draft && initialDraft && isCarDraftDirty(initialDraft, draft));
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

  const c = element.carRentalDetails ?? null;

  const startEdit = () => {
    const start = carDraftFromElement(element, booking);
    setConfirmingDelete(false);
    setError(null);
    setInitialDraft(start);
    setDraft(start);
  };

  const stopEdit = () => {
    setDraft(null);
    setInitialDraft(null);
    setError(null);
  };

  const save = async () => {
    if (!draft) return;
    const problem = validateCarDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const { elementType: _type, ...payload } = carPayload(draft);
      await tripApi.updateElement(tripId, element.id, payload);
      stopEdit();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save car rental');
    } finally {
      setSaving(false);
    }
  };

  if (draft) {
    return (
      <Stack gap={0}>
        {error && <Alert color="red" mb="xs">{error}</Alert>}
        <CarRentalForm
          tripId={tripId} draft={draft} onChange={setDraft} destinations={destinations}
          participants={participants} onParticipantsChanged={onParticipantsChanged} planned={status === 'planned'} showActualCar
        />
        <Group mt="sm" justify="flex-end">
          <Button variant="default" size="xs" onClick={stopEdit}>Cancel</Button>
          <Button size="xs" onClick={save} loading={saving}>Save</Button>
        </Group>
      </Stack>
    );
  }

  const days = rentalDays(c);
  const range = c?.pickupDate && c?.returnDate ? `${shortDate(c.pickupDate)} → ${shortDate(c.returnDate)}` : '';
  const car = carLine(c);
  const drivers = driversLabel(c?.drivers, participants);
  const destinationName = c?.destinationName ?? destinations.find(d => d.id === c?.destinationId)?.name ?? null;
  const actual = actualCarLabel(c);
  const refs = booking ? bookingLine(booking) : '';
  const price = booking ? priceLine(booking) : '';
  const payment = booking ? duesLine(booking, { withTotal: true, later: CAR_LABELS.later }) : '';
  const cancel = cancelLabel(booking);
  const deadline = status === 'booked' ? cancelDeadlineState(booking?.cancelBy ?? null) : 'none';
  const coupons = couponsLabel(booking?.coupons);

  return (
    <Stack gap="sm">
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Text fw={600}>{range}{days ? ` · ${days} day${days === 1 ? '' : 's'}` : ''}</Text>
        <Group gap={2} wrap="nowrap">
          {!archived && (
            <ActionIcon variant="subtle" size="lg" aria-label="Edit car rental" onClick={startEdit}>
              <IconPencil size={16} />
            </ActionIcon>
          )}
          <ActionIcon variant="subtle" color="red" size="lg" aria-label="Delete car rental" onClick={() => setConfirmingDelete(true)}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      </Group>

      <ElementActions
        tripId={tripId} element={element} booking={booking} participants={participants} noun="car rental" cancelLabel="Cancel rental"
        confirmingDelete={confirmingDelete} onConfirmingDeleteChange={setConfirmingDelete} onError={setError} onDialogChange={setDialogOpen}
        onChanged={onChanged} onDeleted={onDeleted} onDuplicated={onDuplicated}
      />

      {(car || drivers || destinationName) && (
        <Section title="Car">
          {car && <Text size="sm">{car}</Text>}
          {drivers && <Text size="sm">{`Drivers: ${drivers}`}</Text>}
          {destinationName && <Text size="sm"><Text span c="dimmed">Destination: </Text>{destinationName}</Text>}
        </Section>
      )}
      {c && (
        <Section title="Pickup">
          {c.pickupDate && <Text size="sm">{whenLabel(c.pickupDate, c.pickupTime)}</Text>}
          <Location type={c.pickupLocationType} code={c.pickupAirportCode} address={c.pickupAddress} phone={c.pickupPhone} />
        </Section>
      )}
      {c && (
        <Section title="Return">
          {c.returnDate && <Text size="sm">{whenLabel(c.returnDate, c.returnTime)}</Text>}
          {c.returnSameAsPickup
            ? <Text size="sm" c="dimmed">Same location</Text>
            : <Location type={c.returnLocationType} code={c.returnAirportCode} address={c.returnAddress} phone={c.returnPhone} />}
        </Section>
      )}
      {actual && <Section title="Actual car"><Text size="sm">{actual}</Text></Section>}

      {(refs || booking?.loyaltyProgramName) && (
        <Section title="Booking">
          {refs && <Text size="sm">{refs}</Text>}
          {booking?.loyaltyProgramName && <Text size="sm">{`Loyalty: ${booking.loyaltyProgramName}`}</Text>}
        </Section>
      )}
      {price && <Section title="Price"><Text size="sm">{price}</Text></Section>}
      {payment && status !== 'planned' && <Section title="What you'll pay"><Text size="sm">{payment}</Text></Section>}
      {(cancel || booking?.cancellationPolicy) && (
        <Section title="Cancellation">
          {cancel && (
            <Text size="sm" c={DEADLINE_COLOR[deadline]} td={deadline === 'passed' ? 'line-through' : undefined}>{cancel}</Text>
          )}
          {booking?.cancellationPolicy && <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-line' }}>{booking.cancellationPolicy}</Text>}
        </Section>
      )}
      {coupons && <Text size="sm">{coupons}</Text>}
      {element.notes && <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{element.notes}</Text>}
      <NeedsAttentionCheckbox tripId={tripId} element={element} onChanged={onChanged} />
    </Stack>
  );
}
