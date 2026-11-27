import { Box, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { JourneyPrice, TripElement, TripParticipant } from '../types/trip';
import { NewBookingDraft, newBookingDueLabel } from '../utils/newBookingDraft';
import { StayDraft } from '../utils/stayDraft';
import { sortFlightsByDate } from '../utils/bookingCoverage';
import { FirstPaymentFields } from './FirstPaymentFields';
import { JourneyPriceGrid } from './JourneyPriceGrid';
import { StayBookingSection, StayCancellationSection, StayPriceSection } from './StayBookingFields';

interface NewBookingFieldsProps {
  value: NewBookingDraft;
  onChange: (value: NewBookingDraft) => void;
  elements: TripElement[];
  participants: TripParticipant[];
  /** Per-person prices on the booking being replaced. */
  previous?: JourneyPrice[];
  /** Total of a replaced booking that has no per-person prices, e.g. "$420.00". */
  previousTotal?: string;
}

export function NewBookingFields({ value, onChange, elements, participants, previous, previousTotal }: NewBookingFieldsProps) {
  const dueLabel = newBookingDueLabel(value);
  const payment = dueLabel
    ? <FirstPaymentFields value={value.first} onChange={first => onChange({ ...value, first })} amountLabel={dueLabel} />
    : null;

  if (value.kind === 'stay') {
    const current = value;
    const setStay = (stay: StayDraft) => onChange({ ...current, stay });
    return (
      <Stack gap={0}>
        <StayBookingSection draft={current.stay} onChange={setStay} />
        <StayPriceSection draft={current.stay} onChange={setStay} />
        <StayCancellationSection draft={current.stay} onChange={setStay} />
        {payment && <Box mt="sm">{payment}</Box>}
      </Stack>
    );
  }

  const current = value;
  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        <TextInput label="Confirmation number" value={current.confirmationNumber}
          onChange={e => onChange({ ...current, confirmationNumber: e.currentTarget.value })} />
        <TextInput label="Loyalty program" value={current.loyaltyProgram}
          onChange={e => onChange({ ...current, loyaltyProgram: e.currentTarget.value })} />
      </SimpleGrid>
      {previousTotal && <Text size="xs" c="dimmed">{`Was ${previousTotal} total`}</Text>}
      <JourneyPriceGrid
        value={current.grid}
        onChange={grid => onChange({ ...current, grid })}
        flights={sortFlightsByDate(elements)}
        travelers={participants.filter(p => current.travelerIds.includes(p.id))}
        previous={previous}
      />
      {payment}
    </Stack>
  );
}
