import { useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, Group, Paper, SegmentedControl, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { FirstPaymentFields } from './FirstPaymentFields';
import { PointsToggle } from './PointsToggle';
import { JourneyPriceGrid } from './JourneyPriceGrid';
import { AdvertisedPriceFields, BookingAddonsEditor, FlightBookingSection } from './FlightBookingFields';
import { emptyFirstPayment, firstPaymentHasPoints, firstPaymentWithoutPoints, firstTransactionFor, validateFirstPayment } from '../utils/priceEntry';
import { formatPrice } from '../utils/flightRows';
import { bookingTotal } from '../utils/bookingChain';
import { JourneyGridValue, gridDues, gridFromBooking, gridHasPoints, gridPayload, gridWithoutPoints, mergeGrid, syncGrid, validateGrid } from '../utils/journeyPrices';
import { AddonDraft, addonDraftsFrom, addonPayload, addonsPerPerson, validateAddonDrafts, withAddonDues } from '../utils/bookingAddons';
import { fareComparison, flightInfoFrom, flightInfoHasPoints, flightInfoPayload, flightInfoWithoutPoints, validateFlightInfo } from '../utils/flightBookingInfo';
import { usePointsToggle } from '../utils/pointsToggle';
import { bookedTravelers, bookingLabel, flightOptionLabel, sortFlightsByDate } from '../utils/bookingCoverage';

interface BookingFormProps {
  tripId: string;
  elements: TripElement[];
  participants: TripParticipant[];
  bookings: Booking[];
  booking?: Booking;
  defaultElementId?: string;
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}

type CreateStatus = 'planned' | 'booked';

const STATUS_OPTIONS = [
  { label: 'Planned', value: 'planned' },
  { label: 'Booked', value: 'booked' },
];

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter(x => x !== id) : [...list, id];
}

// Edit mode when `booking` is given; otherwise creates a booking pre-checked for `defaultElementId`.
export function BookingForm({
  tripId, elements, participants, bookings, booking, defaultElementId, onParticipantsChanged, onSaved, onCancel,
}: BookingFormProps) {
  const flights = useMemo(() => sortFlightsByDate(elements), [elements]);
  const [status, setStatus] = useState<CreateStatus>('booked');
  const planned = booking ? booking.status === 'planned' : status === 'planned';
  const [info, setInfo] = useState(() => flightInfoFrom(booking));
  const [addons, setAddons] = useState<AddonDraft[]>(() => addonDraftsFrom(booking?.addons));
  const [grid, setGrid] = useState<JourneyGridValue>(() => gridFromBooking(booking, booking?.elementIds ?? [], booking?.travelerIds ?? []));
  const [firstPayment, setFirstPayment] = useState(() => emptyFirstPayment());
  const points = usePointsToggle({
    hasPoints: gridHasPoints(grid) || flightInfoHasPoints(info) || firstPaymentHasPoints(firstPayment),
    clear: () => {
      setGrid(gridWithoutPoints(grid));
      setInfo(flightInfoWithoutPoints(info));
      setFirstPayment(firstPaymentWithoutPoints(firstPayment));
    },
  });
  const [notes, setNotes] = useState(booking?.notes ?? '');
  const [elementIds, setElementIds] = useState<string[]>(() => {
    const initial = booking ? booking.elementIds : defaultElementId ? [defaultElementId] : [];
    // Defensive: drop ids for flights that no longer exist (e.g. soft-deleted) so a stale
    // id with no checkbox can't silently be resubmitted on save.
    return initial.filter(id => flights.some(f => f.id === id));
  });
  const [travelerIds, setTravelerIds] = useState<string[]>(() => {
    if (booking) return booking.travelerIds;
    const taken = bookedTravelers(bookings, defaultElementId ? [defaultElementId] : []);
    return participants.filter(p => !taken.has(p.id)).map(p => p.id);
  });
  const [newTravelerName, setNewTravelerName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const taken = bookedTravelers(bookings, elementIds, booking?.id);
  // The grid shows the ticked flights (in date order) and travelers; values for unticked ones stay in `grid`.
  const journeyIds = flights.filter(f => elementIds.includes(f.id)).map(f => f.id);
  const priced = syncGrid(grid, journeyIds, travelerIds);
  const extraTravelers = newTravelerName.trim() ? 1 : 0;
  const dueIds = [...travelerIds, ...(extraTravelers ? ['__new'] : [])];
  const dues = withAddonDues(gridDues(priced, dueIds), addons, dueIds.length);
  const storedTotal = booking && !(booking.journeyPrices?.length) ? bookingTotal(booking) : null;
  const storedTotalLabel = storedTotal ? formatPrice(storedTotal.cash, storedTotal.points) : '';
  const offerPayment = !booking && !planned;

  const save = async () => {
    if (elementIds.length === 0) {
      setError('Select at least one flight');
      return;
    }
    if (travelerIds.length === 0 && !newTravelerName.trim()) {
      setError('Select or add at least one traveler');
      return;
    }
    const priceProblem = validateGrid(priced) ?? validateFlightInfo(info) ?? validateAddonDrafts(addons)
      ?? (offerPayment ? validateFirstPayment(firstPayment) : null);
    if (priceProblem) {
      setError(priceProblem);
      return;
    }
    // Older bookings may have totals but no per-person prices; don't wipe them by saving an empty grid.
    const pricesEntered = dues.dueAtBookingCash != null || dues.dueAtBookingPoints != null;
    const addonList = addonPayload(addons);
    const sendPrices = !booking || pricesEntered || (booking.journeyPrices?.length ?? 0) > 0 || (booking.addons?.length ?? 0) > 0;
    try {
      setSaving(true);
      setError(null);
      const ids = [...travelerIds];
      if (newTravelerName.trim()) {
        const created = await tripApi.createParticipant(tripId, { displayName: newTravelerName.trim() });
        onParticipantsChanged([...participants, created]);
        // Keep the new traveler selected and clear the name so a retry doesn't create them twice.
        setTravelerIds(prev => [...prev, created.id]);
        setNewTravelerName('');
        ids.push(created.id);
      }
      const payload = {
        ...flightInfoPayload(info, { references: !(planned && !booking) }),
        notes: notes.trim() || null,
        ...(sendPrices ? { journeyPrices: gridPayload(priced), addons: addonList } : {}),
        elementIds,
        travelerIds: ids,
      };
      if (booking) {
        await tripApi.updateBooking(tripId, booking.id, payload);
      } else {
        const firstTransaction = offerPayment ? firstTransactionFor(firstPayment, dues) : undefined;
        await tripApi.createBooking(tripId, { ...payload, status, ...(firstTransaction ? { firstTransaction } : {}) });
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save booking');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper withBorder p="sm" mt="xs">
      {error && <Alert color="red" mb="xs">{error}</Alert>}
      {!booking && (
        <SegmentedControl
          aria-label="Booking status" fullWidth size="xs" mb="xs" data={STATUS_OPTIONS}
          value={status} onChange={v => setStatus(v as CreateStatus)}
        />
      )}
      <FlightBookingSection value={info} onChange={setInfo} planned={planned} />
      <Textarea mt="xs" label="Notes" autosize minRows={1} value={notes} onChange={e => setNotes(e.currentTarget.value)} />

      <Text size="sm" fw={600} mt="sm">Flights</Text>
      <Stack gap={6} mt={4}>
        {flights.map(flight => (
          <Checkbox
            key={flight.id}
            label={flightOptionLabel(flight)}
            checked={elementIds.includes(flight.id)}
            onChange={() => setElementIds(prev => toggle(prev, flight.id))}
          />
        ))}
      </Stack>

      <Text size="sm" fw={600} mt="sm">Travelers</Text>
      <Group gap="sm" mt={4}>
        {participants.map(p => {
          const other = taken.get(p.id);
          const checked = travelerIds.includes(p.id);
          return (
            <Checkbox
              key={p.id}
              label={other ? `${p.displayName} (on ${bookingLabel(other)})` : p.displayName}
              checked={checked}
              disabled={Boolean(other) && !checked}
              onChange={() => setTravelerIds(prev => toggle(prev, p.id))}
            />
          );
        })}
      </Group>
      <TextInput
        mt="xs"
        label="+ New traveler"
        placeholder="Name of traveler not yet on the trip"
        value={newTravelerName}
        onChange={e => setNewTravelerName(e.currentTarget.value)}
      />

      <Box mt="sm">
        <PointsToggle control={points} />
      </Box>
      <Box mt="sm">
        <AdvertisedPriceFields value={info} onChange={setInfo} comparison={fareComparison(priced, info.advertisedCash)} showPoints={points.show} />
      </Box>
      <Box mt="sm">
        <JourneyPriceGrid
          value={priced}
          onChange={next => setGrid(mergeGrid(grid, next))}
          flights={flights}
          travelers={participants.filter(p => travelerIds.includes(p.id))}
          extraTravelers={extraTravelers}
          addonsPerPerson={addonsPerPerson(addons)}
          extras={<BookingAddonsEditor value={addons} onChange={setAddons} />}
          showPoints={points.show}
        />
      </Box>
      {storedTotalLabel && (
        <Text size="xs" c="dimmed" mt="xs">
          Current total {storedTotalLabel} (entered as a total). Entering per-person prices or add-ons replaces it.
        </Text>
      )}
      {offerPayment && (
        <Box mt="xs">
          <FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={dues} showPoints={points.show} />
        </Box>
      )}

      <Group mt="sm" justify="flex-end">
        <Button variant="default" size="xs" onClick={onCancel}>Cancel</Button>
        <Button size="xs" onClick={save} loading={saving}>Save booking</Button>
      </Group>
    </Paper>
  );
}
