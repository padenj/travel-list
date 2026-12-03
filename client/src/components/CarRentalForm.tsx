import { useId, useRef, useState } from 'react';
import {
  Autocomplete, Button, Checkbox, Chip, Group, Radio, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea,
} from '@mantine/core';
import { CarClass, CarLocationType, TripDestination, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { CarDraft, setPrimaryDriver, toggleDriver, withPickupDate, withReturnSameAsPickup } from '../utils/carDraft';
import { CAR_CLASS_OPTIONS, CAR_LOCATION_TYPE_OPTIONS, RENTAL_COMPANIES } from '../utils/carRental';
import { PointsControl } from '../utils/pointsToggle';
import { CAR_LABELS } from '../utils/bookingLabels';
import { BookingSection, CancellationSection, FormSection as Section, PriceSection } from './BookingFields';
import { ResponsiveSelect } from './ResponsiveSelect';

interface CarRentalFormProps {
  tripId: string;
  draft: CarDraft;
  onChange: (draft: CarDraft) => void;
  destinations: TripDestination[];
  participants: TripParticipant[];
  /** Called after "+ New traveler" adds someone to the trip. */
  onParticipantsChanged: (participants: TripParticipant[]) => void;
  /** A car being considered: no booking or cancellation fields, and only the quote part of the price. */
  planned?: boolean;
  /** The car actually received; shown when editing, not when adding. */
  showActualCar?: boolean;
  /** Shared "Use points" state when a parent also shows a first payment. */
  pointsToggle?: PointsControl;
}

const LOCATION_OPTIONS = [...CAR_LOCATION_TYPE_OPTIONS, { value: '', label: 'Unset' }];

export function CarRentalForm({
  tripId, draft, onChange, destinations, participants, onParticipantsChanged, planned = false, showActualCar = false, pointsToggle,
}: CarRentalFormProps) {
  const uid = useId();
  const [newDriver, setNewDriver] = useState('');
  const [addingDriver, setAddingDriver] = useState(false);
  const [driverError, setDriverError] = useState<string | null>(null);
  const addingRef = useRef(false);
  // Latest props, so addDriver doesn't write back a snapshot taken before its request started.
  const draftRef = useRef(draft);
  const participantsRef = useRef(participants);
  draftRef.current = draft;
  participantsRef.current = participants;
  const set = <K extends keyof CarDraft>(key: K, value: CarDraft[K]) => onChange({ ...draft, [key]: value });

  // Adds a trip traveler (or reuses one with the same name) and checks them as a driver.
  const addDriver = async () => {
    const name = newDriver.trim();
    if (!name || addingRef.current) return;
    const existing = participants.find(p => p.displayName.trim().toLowerCase() === name.toLowerCase());
    addingRef.current = true;
    try {
      setAddingDriver(true);
      setDriverError(null);
      const person = existing ?? await tripApi.createParticipant(tripId, { displayName: name });
      if (!existing) onParticipantsChanged([...participantsRef.current, person]);
      onChange({ ...draftRef.current, drivers: toggleDriver(draftRef.current.drivers, person.id, true) });
      setNewDriver('');
    } catch (err) {
      setDriverError(err instanceof Error ? err.message : 'Failed to add traveler');
    } finally {
      addingRef.current = false;
      setAddingDriver(false);
    }
  };

  const location = (side: 'pickup' | 'return') => {
    const label = side === 'pickup' ? 'Pickup' : 'Return';
    const typeKey = `${side}LocationType` as const;
    const codeKey = `${side}AirportCode` as const;
    const addressKey = `${side}Address` as const;
    const phoneKey = `${side}Phone` as const;
    const type = draft[typeKey];
    return (
      <>
        <SegmentedControl
          aria-label={`${label} location`} fullWidth size="xs" data={LOCATION_OPTIONS}
          value={type ?? ''} onChange={value => set(typeKey, (value || null) as CarLocationType | null)}
        />
        {(type === 'on_airport' || type === 'shuttle') && (
          <TextInput id={`${uid}-${side}-airport`} label={`${label} airport`} placeholder="e.g. MCO" maxLength={4}
            value={draft[codeKey]} onChange={e => set(codeKey, e.currentTarget.value.toUpperCase())} />
        )}
        <Textarea id={`${uid}-${side}-address`} label={`${label} address`} autosize minRows={1}
          value={draft[addressKey]} onChange={e => set(addressKey, e.currentTarget.value)} />
        <TextInput id={`${uid}-${side}-phone`} label={`${label} phone`} type="tel"
          value={draft[phoneKey]} onChange={e => set(phoneKey, e.currentTarget.value)} />
      </>
    );
  };

  return (
    <>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        <div>
          <Section title="Car">
            <Autocomplete id={`${uid}-company`} label="Rental company" data={RENTAL_COMPANIES}
              value={draft.name} onChange={value => set('name', value)} />
            <div>
              <Text size="sm" fw={500} mb={4}>Car class</Text>
              <Chip.Group value={draft.carClass ?? ''} onChange={value => set('carClass', (value || null) as CarClass | null)}>
                <Group gap={6}>
                  {CAR_CLASS_OPTIONS.map(o => <Chip key={o.value} value={o.value} size="xs">{o.label}</Chip>)}
                </Group>
              </Chip.Group>
            </div>
            <TextInput id={`${uid}-model`} label="Example model" placeholder="e.g. Toyota Corolla or similar"
              value={draft.exampleModel} onChange={e => set('exampleModel', e.currentTarget.value)} />
            <div>
              <Text size="sm" fw={500} mb={4}>Drivers</Text>
              <Stack gap={4}>
                {participants.map(p => {
                  const driver = draft.drivers.find(d => d.participantId === p.id);
                  return (
                    <Group key={p.id} gap="md" wrap="nowrap">
                      <Checkbox label={p.displayName} checked={Boolean(driver)}
                        onChange={e => set('drivers', toggleDriver(draft.drivers, p.id, e.currentTarget.checked))} />
                      {driver && (
                        <Radio size="xs" label="Primary" aria-label={`Primary driver: ${p.displayName}`} checked={driver.isPrimary}
                          onChange={() => set('drivers', setPrimaryDriver(draft.drivers, p.id))} />
                      )}
                    </Group>
                  );
                })}
              </Stack>
              <Group gap="xs" mt="xs" align="flex-end" wrap="nowrap">
                <TextInput id={`${uid}-new-driver`} label="+ New traveler" placeholder="Name" style={{ flex: 1 }} value={newDriver}
                  onChange={e => setNewDriver(e.currentTarget.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void addDriver();
                    }
                  }} />
                <Button size="xs" variant="light" onClick={addDriver} loading={addingDriver} disabled={!newDriver.trim()}>Add driver</Button>
              </Group>
              {driverError && <Text size="xs" c="red" mt={4}>{driverError}</Text>}
            </div>
            {destinations.length > 0 && (
              <ResponsiveSelect
                id={`${uid}-destination`} label="Destination" placeholder="None" clearable
                data={destinations.map(d => ({ value: d.id, label: d.name }))}
                value={draft.destinationId} onChange={value => set('destinationId', value)}
              />
            )}
          </Section>

          <Section title="Pickup">
            <Group grow gap="xs" align="flex-start">
              <TextInput id={`${uid}-pickup-date`} label="Pickup date" type="date" value={draft.pickupDate}
                onChange={e => onChange(withPickupDate(draft, e.currentTarget.value))} />
              <TextInput id={`${uid}-pickup-time`} label="Pickup time" type="time" value={draft.pickupTime}
                onChange={e => set('pickupTime', e.currentTarget.value)} />
            </Group>
            {location('pickup')}
          </Section>

          <Section title="Return">
            <Group grow gap="xs" align="flex-start">
              <TextInput id={`${uid}-return-date`} label="Return date" type="date" value={draft.returnDate}
                onChange={e => set('returnDate', e.currentTarget.value)} />
              <TextInput id={`${uid}-return-time`} label="Return time" type="time" value={draft.returnTime}
                onChange={e => set('returnTime', e.currentTarget.value)} />
            </Group>
            <Checkbox label="Return to the same location" checked={draft.returnSameAsPickup}
              onChange={e => onChange(withReturnSameAsPickup(draft, e.currentTarget.checked))} />
            {!draft.returnSameAsPickup && location('return')}
          </Section>
        </div>

        <div>
          {!planned && <BookingSection draft={draft} onChange={onChange} labels={CAR_LABELS} />}
          <PriceSection draft={draft} onChange={onChange} labels={CAR_LABELS} planned={planned} pointsToggle={pointsToggle} />
          {!planned && <CancellationSection draft={draft} onChange={onChange} labels={CAR_LABELS} />}
          {showActualCar && (
            <Section title="Actual car">
              <TextInput id={`${uid}-actual-model`} label="Actual make and model" value={draft.actualMakeModel}
                onChange={e => set('actualMakeModel', e.currentTarget.value)} />
              <Group grow gap="xs" align="flex-start">
                <TextInput id={`${uid}-actual-color`} label="Color" value={draft.actualColor} onChange={e => set('actualColor', e.currentTarget.value)} />
                <TextInput id={`${uid}-actual-plate`} label="Plate" value={draft.actualPlate} onChange={e => set('actualPlate', e.currentTarget.value)} />
              </Group>
            </Section>
          )}
        </div>
      </SimpleGrid>

      <Textarea id={`${uid}-notes`} mt="sm" label="Notes" autosize minRows={1} value={draft.notes} onChange={e => set('notes', e.currentTarget.value)} />
    </>
  );
}
