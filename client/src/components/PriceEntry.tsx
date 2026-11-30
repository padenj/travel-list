import { useId } from 'react';
import { Group, Stack, Text, TextInput } from '@mantine/core';
import { PriceEntryValue, duesLine, toDues, validatePriceEntry } from '../utils/priceEntry';

interface PriceEntryProps {
  value: PriceEntryValue;
  onChange: (value: PriceEntryValue) => void;
  title?: string;
}

// "What you'll pay", as the site or hotel states it: due at booking and due at check-in. The total is their sum.
export function PriceEntry({ value, onChange, title = "What you'll pay" }: PriceEntryProps) {
  const uid = useId();
  const set = <K extends keyof PriceEntryValue>(key: K, next: PriceEntryValue[K]) => onChange({ ...value, [key]: next });
  const problem = validatePriceEntry(value);
  const preview = problem ? '' : duesLine(toDues(value), { withTotal: true });

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>{title}</Text>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-booking-cash`} label="Due at booking (cash)" type="number" step="0.01"
          value={value.atBookingCash} onChange={e => set('atBookingCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-booking-points`} label="Due at booking (points)" type="number" step="1"
          value={value.atBookingPoints} onChange={e => set('atBookingPoints', e.currentTarget.value)} />
      </Group>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-checkin-cash`} label="Due at check-in (cash)" type="number" step="0.01"
          value={value.atCheckInCash} onChange={e => set('atCheckInCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-checkin-notes`} label="Check-in note" placeholder="e.g. Resort fee $10/nt or PHP 52,275.00"
          value={value.checkInNotes} onChange={e => set('checkInNotes', e.currentTarget.value)} />
      </Group>
      {problem
        ? <Text size="xs" c="red">{problem}</Text>
        : preview && <Text size="xs" c="dimmed">{preview}</Text>}
    </Stack>
  );
}
