import { Box, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { JourneyPrice, TripElement, TripParticipant } from '../types/trip';
import { NewBookingDraft, newBookingDues } from '../utils/newBookingDraft';
import { CarDraft } from '../utils/carDraft';
import { CAR_LABELS } from '../utils/bookingLabels';
import { StayDraft } from '../utils/stayDraft';
import { sortFlightsByDate } from '../utils/bookingCoverage';
import { FirstPaymentFields } from './FirstPaymentFields';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { JourneyPriceGrid } from './JourneyPriceGrid';
import { BookingSection, CancellationSection, PriceSection } from './BookingFields';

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
  const payment = (
    <FirstPaymentFields value={value.first} onChange={first => onChange({ ...value, first })} dues={newBookingDues(value)} />
  );

  if (value.kind === 'stay') {
    const current = value;
    const setStay = (stay: StayDraft) => onChange({ ...current, stay });
    return (
      <Stack gap={0}>
        <BookingSection draft={current.stay} onChange={setStay} />
        <PriceSection draft={current.stay} onChange={setStay} />
        <CancellationSection draft={current.stay} onChange={setStay} />
        <Box mt="sm">{payment}</Box>
      </Stack>
    );
  }

  if (value.kind === 'car') {
    const current = value;
    const setCar = (car: CarDraft) => onChange({ ...current, car });
    return (
      <Stack gap={0}>
        <BookingSection draft={current.car} onChange={setCar} labels={CAR_LABELS} />
        <PriceSection draft={current.car} onChange={setCar} labels={CAR_LABELS} />
        <CancellationSection draft={current.car} onChange={setCar} labels={CAR_LABELS} />
        <Box mt="sm">{payment}</Box>
      </Stack>
    );
  }

  const current = value;
  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        <TextInput label="Confirmation number" value={current.confirmationNumber}
          onChange={e => onChange({ ...current, confirmationNumber: e.currentTarget.value })} />
        <LoyaltyProgramSelect value={current.loyaltyProgram} onChange={v => onChange({ ...current, loyaltyProgram: v })} />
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
