import { ReactNode } from 'react';
import { Box, Checkbox, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { JourneyPrice, TripElement, TripParticipant } from '../types/trip';
import { flightOptionLabel } from '../utils/bookingCoverage';
import { formatPrice } from '../utils/flightRows';
import {
  JourneyGridValue, PriceDraft, gridTotals, setJourneyDefault, setPerTraveler, setTravelerPrice,
} from '../utils/journeyPrices';

interface JourneyPriceGridProps {
  value: JourneyGridValue;
  onChange: (value: JourneyGridValue) => void;
  /** Used for row labels. */
  flights: TripElement[];
  /** Selected travelers, in display order. */
  travelers: TripParticipant[];
  /** Travelers typed in but not created yet; they pay the journey default. */
  extraTravelers?: number;
  /** Prices on the booking being replaced ("Was …/person"). */
  previous?: JourneyPrice[];
  /** Row label for an element; defaults to the flight's label. */
  rowLabel?: (elementId: string) => string;
  /** Cash per traveler added to the total (flight add-ons). */
  addonsPerPerson?: number;
  /** Rendered above the total line (e.g. the add-ons editor). */
  extras?: ReactNode;
  /** Hide the points inputs ("Use points" off). */
  showPoints?: boolean;
}

function PriceInputs({ label, value, onChange, showPoints }: { label: string; value: PriceDraft; onChange: (v: PriceDraft) => void; showPoints: boolean }) {
  return (
    <SimpleGrid cols={showPoints ? 2 : 1} spacing="xs">
      {showPoints && (
        <TextInput
          label="Points" aria-label={`${label} points`} type="number" step="1" size="xs"
          value={value.points} onChange={e => onChange({ ...value, points: e.currentTarget.value })}
        />
      )}
      <TextInput
        label="Cash" aria-label={`${label} cash`} type="number" step="0.01" size="xs"
        value={value.cash} onChange={e => onChange({ ...value, cash: e.currentTarget.value })}
      />
    </SimpleGrid>
  );
}

function wasText(j: JourneyPrice): string {
  const base = formatPrice(j.priceCash, j.pricePoints);
  if (!j.travelerPrices.length) return base && `Was ${base}/person`;
  return base ? `Was ${base}/person (varies)` : 'Was: varies by traveler';
}

// "Price per person": one row per ticked flight; optionally one row per traveler under each.
export function JourneyPriceGrid({ value, onChange, flights, travelers, extraTravelers = 0, previous, rowLabel, addonsPerPerson = 0, extras, showPoints = true }: JourneyPriceGridProps) {
  const ids = travelers.map(t => t.id);
  const countIds = [...ids, ...Array.from({ length: extraTravelers }, (_, i) => `__new${i}`)];
  const base = gridTotals(value, countIds);
  const n = countIds.length;
  const totalLabel = formatPrice(Math.round((base.cash + addonsPerPerson * n) * 100) / 100, base.points);

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>Price per person</Text>
      {value.journeys.length === 0 && <Text size="sm" c="dimmed">Tick a flight to enter its price</Text>}
      {value.journeys.map(row => {
        const flight = flights.find(f => f.id === row.elementId);
        const label = rowLabel ? rowLabel(row.elementId) : flight ? flightOptionLabel(flight) : 'Flight';
        const was = previous?.find(p => p.elementId === row.elementId);
        const wasLabel = was ? wasText(was) : '';
        return (
          <Box key={row.elementId}>
            <Text size="sm">{label}</Text>
            {wasLabel && <Text size="xs" c="dimmed">{wasLabel}</Text>}
            <PriceInputs label={label} showPoints={showPoints} value={row.price} onChange={p => onChange(setJourneyDefault(value, row.elementId, p))} />
            {value.perTraveler && travelers.map(t => (
              <Box key={t.id} pl="md" mt={4}>
                <Text size="xs" c="dimmed">{t.displayName}</Text>
                <PriceInputs
                  label={`${t.displayName} ${label}`}
                  showPoints={showPoints}
                  value={row.travelers[t.id] ?? row.price}
                  onChange={p => onChange(setTravelerPrice(value, row.elementId, t.id, p))}
                />
              </Box>
            ))}
          </Box>
        );
      })}
      <Checkbox
        label="Adjust per traveler"
        checked={value.perTraveler}
        disabled={travelers.length === 0}
        onChange={e => onChange(setPerTraveler(value, e.currentTarget.checked))}
      />
      {extras}
      <Text size="sm">{`Total (${n} traveler${n === 1 ? '' : 's'}): ${totalLabel || '$0.00'}`}</Text>
    </Stack>
  );
}
