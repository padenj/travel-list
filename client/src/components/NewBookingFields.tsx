import { Box, Stack, Text } from '@mantine/core';
import { JourneyPrice, TripElement, TripParticipant } from '../types/trip';
import { NewBookingDraft, newBookingDues, newBookingHasPoints, newBookingWithoutPoints } from '../utils/newBookingDraft';
import { CarDraft } from '../utils/carDraft';
import { CAR_LABELS } from '../utils/bookingLabels';
import { StayDraft } from '../utils/stayDraft';
import { sortFlightsByDate } from '../utils/bookingCoverage';
import { FirstPaymentFields } from './FirstPaymentFields';
import { JourneyPriceGrid } from './JourneyPriceGrid';
import { AdvertisedPriceFields, BookingAddonsEditor, FlightBookingSection } from './FlightBookingFields';
import { addonsPerPerson } from '../utils/bookingAddons';
import { fareComparison } from '../utils/flightBookingInfo';
import { BookingSection, CancellationSection, PriceSection } from './BookingFields';
import { PointsToggle } from './PointsToggle';
import { usePointsToggle } from '../utils/pointsToggle';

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
  const points = usePointsToggle({
    hasPoints: newBookingHasPoints(value),
    clear: () => onChange(newBookingWithoutPoints(value)),
  });
  const payment = (
    <FirstPaymentFields value={value.first} onChange={first => onChange({ ...value, first })} dues={newBookingDues(value)}
      showPoints={points.show} />
  );

  if (value.kind === 'stay') {
    const current = value;
    const setStay = (stay: StayDraft) => onChange({ ...current, stay });
    return (
      <Stack gap={0}>
        <BookingSection draft={current.stay} onChange={setStay} />
        <PriceSection draft={current.stay} onChange={setStay} pointsToggle={points} />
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
        <PriceSection draft={current.car} onChange={setCar} labels={CAR_LABELS} pointsToggle={points} />
        <CancellationSection draft={current.car} onChange={setCar} labels={CAR_LABELS} />
        <Box mt="sm">{payment}</Box>
      </Stack>
    );
  }

  const current = value;
  return (
    <Stack gap="xs">
      <FlightBookingSection value={current.info} onChange={info => onChange({ ...current, info })} />
      {previousTotal && <Text size="xs" c="dimmed">{`Was ${previousTotal} total`}</Text>}
      <PointsToggle control={points} />
      <AdvertisedPriceFields value={current.info} onChange={info => onChange({ ...current, info })} showPoints={points.show}
        comparison={fareComparison(current.grid, current.info.advertisedCash)} />
      <JourneyPriceGrid
        value={current.grid}
        onChange={grid => onChange({ ...current, grid })}
        showPoints={points.show}
        flights={sortFlightsByDate(elements)}
        travelers={participants.filter(p => current.travelerIds.includes(p.id))}
        previous={previous}
        addonsPerPerson={addonsPerPerson(current.addons)}
        extras={<BookingAddonsEditor value={current.addons} onChange={addons => onChange({ ...current, addons })} />}
      />
      {payment}
    </Stack>
  );
}
