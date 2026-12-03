import { useId } from 'react';
import { Group, Stack, Text, TextInput } from '@mantine/core';
import { PriceEntryValue, duesLine, toDues, validatePriceEntry } from '../utils/priceEntry';
import { BookingLabels, STAY_LABELS, capitalize } from '../utils/bookingLabels';

interface PriceEntryProps {
  value: PriceEntryValue;
  onChange: (value: PriceEntryValue) => void;
  /** Stay wording by default; cars pass CAR_LABELS ("Due at pickup"). */
  labels?: BookingLabels;
  /** Hide the due-at-booking points ("Use points" off). */
  showPoints?: boolean;
}

// "What you'll pay", as the site, hotel or rental company states it: due at booking and due at check-in/pickup.
// The total is their sum.
export function PriceEntry({ value, onChange, labels = STAY_LABELS, showPoints = true }: PriceEntryProps) {
  const uid = useId();
  const set = <K extends keyof PriceEntryValue>(key: K, next: PriceEntryValue[K]) => onChange({ ...value, [key]: next });
  const problem = validatePriceEntry(value);
  const preview = problem ? '' : duesLine(toDues(value), { withTotal: true, later: labels.later });

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>What you'll pay</Text>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-booking-cash`} label="Due at booking (cash)" type="number" step="0.01"
          value={value.atBookingCash} onChange={e => set('atBookingCash', e.currentTarget.value)} />
        {showPoints && (
          <TextInput id={`${uid}-booking-points`} label="Due at booking (points)" type="number" step="1"
            value={value.atBookingPoints} onChange={e => set('atBookingPoints', e.currentTarget.value)} />
        )}
      </Group>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-checkin-cash`} label={`Due at ${labels.later} (cash)`} type="number" step="0.01"
          value={value.atCheckInCash} onChange={e => set('atCheckInCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-checkin-notes`} label={`${capitalize(labels.later)} note`} placeholder={labels.laterNotePlaceholder}
          value={value.checkInNotes} onChange={e => set('checkInNotes', e.currentTarget.value)} />
      </Group>
      {problem
        ? <Text size="xs" c="red">{problem}</Text>
        : preview && <Text size="xs" c="dimmed">{preview}</Text>}
    </Stack>
  );
}
