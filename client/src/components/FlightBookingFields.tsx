import { useId } from 'react';
import { ActionIcon, Autocomplete, Button, Group, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { FLIGHT_BOOKING_SITES } from '../utils/bookingLabels';
import { AddonDraft } from '../utils/bookingAddons';
import { FlightBookingInfo } from '../utils/flightBookingInfo';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';

interface InfoProps {
  value: FlightBookingInfo;
  onChange: (value: FlightBookingInfo) => void;
}

// Booking site, its itinerary #, the airline's confirmation # and loyalty program. `planned` hides the two numbers.
export function FlightBookingSection({ value, onChange, planned = false }: InfoProps & { planned?: boolean }) {
  const uid = useId();
  const set = (patch: Partial<FlightBookingInfo>) => onChange({ ...value, ...patch });
  return (
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
      <Autocomplete id={`${uid}-site`} label="Booking site" data={FLIGHT_BOOKING_SITES} value={value.bookingSite}
        onChange={bookingSite => set({ bookingSite })} comboboxProps={{ keepMounted: false }} />
      {!planned && (
        <TextInput id={`${uid}-itin`} label="Site itinerary #" value={value.siteItineraryNumber}
          onChange={e => set({ siteItineraryNumber: e.currentTarget.value })} />
      )}
      {!planned && (
        <TextInput id={`${uid}-conf`} label="Airline confirmation #" value={value.confirmationNumber}
          onChange={e => set({ confirmationNumber: e.currentTarget.value })} />
      )}
      <LoyaltyProgramSelect value={value.loyaltyProgram} onChange={loyaltyProgram => set({ loyaltyProgram })} />
    </SimpleGrid>
  );
}

// What the booking site advertised per person, and how the fare entered below compares.
export function AdvertisedPriceFields({ value, onChange, comparison, showPoints = true }: InfoProps & { comparison: string; showPoints?: boolean }) {
  const set = (patch: Partial<FlightBookingInfo>) => onChange({ ...value, ...patch });
  return (
    <Stack gap={4}>
      <Text size="sm" fw={600}>Advertised per person</Text>
      <SimpleGrid cols={showPoints ? 2 : 1} spacing="xs">
        {showPoints && (
          <TextInput label="Points" aria-label="Advertised per person (points)" type="number" step="1" size="xs"
            value={value.advertisedPoints} onChange={e => set({ advertisedPoints: e.currentTarget.value })} />
        )}
        <TextInput label="Cash" aria-label="Advertised per person (cash)" type="number" step="0.01" size="xs"
          value={value.advertisedCash} onChange={e => set({ advertisedCash: e.currentTarget.value })} />
      </SimpleGrid>
      {comparison && <Text size="xs" c="dimmed">{comparison}</Text>}
    </Stack>
  );
}

// Named per-person extras (e.g. "Trip Protection Plus"), charged for every traveler.
export function BookingAddonsEditor({ value, onChange }: { value: AddonDraft[]; onChange: (value: AddonDraft[]) => void }) {
  const setRow = (index: number, patch: Partial<AddonDraft>) => onChange(value.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  return (
    <Stack gap={4}>
      <Text size="sm" fw={600}>Add-ons per person</Text>
      {value.map((d, i) => (
        <Group key={i} gap="xs" align="flex-end" wrap="nowrap">
          <TextInput style={{ flex: 2 }} size="xs" label="Name" aria-label={`Add-on ${i + 1} name`} placeholder="Trip protection"
            value={d.label} onChange={e => setRow(i, { label: e.currentTarget.value })} />
          <TextInput style={{ flex: 1 }} size="xs" label="Cash" aria-label={`Add-on ${i + 1} cash`} type="number" step="0.01"
            value={d.cash} onChange={e => setRow(i, { cash: e.currentTarget.value })} />
          <ActionIcon variant="subtle" color="red" aria-label={`Remove add-on ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      ))}
      <Button variant="light" size="compact-xs" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...value, { label: '', cash: '' }])}>
        + Add-on
      </Button>
    </Stack>
  );
}
