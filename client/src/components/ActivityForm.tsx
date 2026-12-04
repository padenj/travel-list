// client/src/components/ActivityForm.tsx
import { useState } from 'react';
import { Button, Checkbox, Group, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { ActivityKind, ActivitySourceType, DurationUnit, ExpenseCategory, Refundability, TripParticipant } from '../types/trip';
import {
  ActivityDraft, ActivityPricing, activityHasPoints, activityWithoutPoints, setActivityKind, setActivityTravelers, shownCategoryId, usesPerPerson,
} from '../utils/activityDraft';
import {
  ACTIVITY_KIND_OPTIONS, ACTIVITY_SOURCE_OPTIONS, DUE_LATER_LABEL, DURATION_UNIT_OPTIONS, QUANTITY_LABEL, TITLE_PLACEHOLDER,
} from '../utils/activityLabels';
import { REFUNDABILITY_OPTIONS } from '../utils/lodging';
import { PriceEntryValue } from '../utils/priceEntry';
import { PointsControl, usePointsToggle } from '../utils/pointsToggle';
import { PointsToggle } from './PointsToggle';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { JourneyPriceGrid } from './JourneyPriceGrid';
import { ResponsiveSelect } from './ResponsiveSelect';

interface ActivityFormProps {
  draft: ActivityDraft;
  onChange: (draft: ActivityDraft) => void;
  /** The trip's travelers; new ones are added in the travelers strip. */
  participants: TripParticipant[];
  /** Planned activities only have a quote: no "What you'll pay" or cancellation. */
  planned: boolean;
  /** Shared "Use points" state when a parent also shows a first payment. */
  pointsToggle?: PointsControl;
  /** The parent shows a first payment, so "Use points" stays reachable while the price is hidden. */
  paymentShown?: boolean;
}

const PRICING_OPTIONS = [
  { label: 'One total', value: 'total' },
  { label: 'Per person', value: 'perPerson' },
];

function Heading({ children }: { children: string }) {
  return <Text size="xs" fw={700} c="dimmed" tt="uppercase" mt="xs">{children}</Text>;
}

function hasPrice(d: ActivityDraft): boolean {
  const p = d.price;
  const grid = d.grid.journeys.some(j => j.price.cash || j.price.points);
  return Boolean(d.priceCash || d.pricePoints || d.rateNotes || p.atBookingCash || p.atBookingPoints || p.atCheckInCash || grid);
}

export function ActivityForm({ draft, onChange, participants, planned, pointsToggle, paymentShown }: ActivityFormProps) {
  const [priceOpen, setPriceOpen] = useState(false);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const set = (patch: Partial<ActivityDraft>) => onChange({ ...draft, ...patch });
  const setPrice = (patch: Partial<PriceEntryValue>) => set({ price: { ...draft.price, ...patch } });
  const ownToggle = usePointsToggle({
    hasPoints: activityHasPoints(draft),
    clear: () => onChange(activityWithoutPoints(draft)),
  });
  const points = pointsToggle ?? ownToggle;
  const perPerson = usesPerPerson(draft);
  const selected = participants.filter(p => draft.travelerIds.includes(p.id));
  const priceHidden = draft.kind === 'reservation' && !priceOpen && !hasPrice(draft);
  const laterLabel = DUE_LATER_LABEL[draft.kind];

  const toggleTraveler = (id: string, on: boolean) => {
    const ids = participants.map(p => p.id).filter(pid => (pid === id ? on : draft.travelerIds.includes(pid)));
    onChange(setActivityTravelers(draft, ids));
  };

  return (
    <Stack gap="xs">
      <SegmentedControl
        aria-label="Kind" fullWidth size="xs" data={ACTIVITY_KIND_OPTIONS}
        value={draft.kind} onChange={v => onChange(setActivityKind(draft, v as ActivityKind))}
      />
      <TextInput label="Title" required placeholder={TITLE_PLACEHOLDER[draft.kind]} value={draft.name}
        onChange={e => set({ name: e.currentTarget.value })} />

      <Heading>When</Heading>
      <SimpleGrid cols={2} spacing="xs">
        <TextInput label="Start date" type="date" required value={draft.startDate} onChange={e => set({ startDate: e.currentTarget.value })} />
        <TextInput label="Start time" type="time" value={draft.startTime} onChange={e => set({ startTime: e.currentTarget.value })} />
        <TextInput label="End date" type="date" value={draft.endDate} onChange={e => set({ endDate: e.currentTarget.value })} />
        <TextInput label="End time" type="time" value={draft.endTime} onChange={e => set({ endTime: e.currentTarget.value })} />
      </SimpleGrid>
      <Group gap="xs" align="flex-end">
        <TextInput label="Duration" type="number" min={0} step="any" w={120} value={draft.durationValue}
          onChange={e => set({ durationValue: e.currentTarget.value })} />
        <SegmentedControl aria-label="Duration unit" size="xs" data={DURATION_UNIT_OPTIONS}
          value={draft.durationUnit} onChange={v => set({ durationUnit: v as DurationUnit })} />
      </Group>

      <Heading>Where</Heading>
      <TextInput label="Location" placeholder="Venue, restaurant or meeting point" value={draft.locationName}
        onChange={e => set({ locationName: e.currentTarget.value })} />
      <TextInput label="Address" value={draft.address} onChange={e => set({ address: e.currentTarget.value })} />

      <Heading>Who</Heading>
      {participants.length === 0 ? (
        <Text size="sm" c="dimmed">Add travelers to the trip to choose who's going.</Text>
      ) : (
        <Group gap="md">
          {participants.map(p => (
            <Checkbox key={p.id} label={p.displayName} checked={draft.travelerIds.includes(p.id)}
              onChange={e => toggleTraveler(p.id, e.currentTarget.checked)} />
          ))}
        </Group>
      )}
      <TextInput label={QUANTITY_LABEL[draft.kind]} type="number" min={1} step={1} w={140} value={draft.quantity}
        onChange={e => set({ quantity: e.currentTarget.value, quantityEdited: true })} />

      <Heading>Bought</Heading>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
        <ResponsiveSelect label="Source" placeholder="Choose" clearable data={ACTIVITY_SOURCE_OPTIONS} value={draft.sourceType}
          onChange={v => set({ sourceType: (v as ActivitySourceType | null) ?? null })} />
        <TextInput label="Seller" placeholder="Ticketmaster, Viator, box office…" value={draft.bookingSite}
          onChange={e => set({ bookingSite: e.currentTarget.value })} />
        <TextInput label="Website" value={draft.website} onChange={e => set({ website: e.currentTarget.value })} />
      </SimpleGrid>
      <SimpleGrid cols={2} spacing="xs">
        <TextInput label="Confirmation #" value={draft.confirmationNumber} onChange={e => set({ confirmationNumber: e.currentTarget.value })} />
        <TextInput label="Itinerary #" value={draft.siteItineraryNumber} onChange={e => set({ siteItineraryNumber: e.currentTarget.value })} />
      </SimpleGrid>
      <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={v => set({ loyaltyProgram: v })} />

      <Heading>Price</Heading>
      <ExpenseCategorySelect
        clearable value={shownCategoryId(draft, categories)} onLoaded={setCategories}
        onChange={id => set({ categoryId: id, categoryEdited: true })}
      />
      {draft.kind === 'reservation' && <Text size="xs" c="dimmed">Leave blank if you'll pay on the day.</Text>}
      {(!priceHidden || paymentShown) && <PointsToggle control={points} />}
      {priceHidden ? (
        <Group>
          <Button variant="subtle" size="compact-xs" onClick={() => setPriceOpen(true)}>Add a price</Button>
        </Group>
      ) : (
        <>
          <SimpleGrid cols={points.show ? 2 : 1} spacing="xs">
            <TextInput label="Quote total (cash)" type="number" step="0.01" value={draft.priceCash}
              onChange={e => set({ priceCash: e.currentTarget.value })} />
            {points.show && (
              <TextInput label="Quote total (points)" type="number" step="1" value={draft.pricePoints}
                onChange={e => set({ pricePoints: e.currentTarget.value })} />
            )}
          </SimpleGrid>
          <TextInput label="Price notes" placeholder="e.g. Section 104, row F" value={draft.rateNotes}
            onChange={e => set({ rateNotes: e.currentTarget.value })} />
          {!planned && (
            <>
              <Text size="sm" fw={600} mt="xs">What you'll pay</Text>
              {draft.travelerIds.length > 0 && (
                <SegmentedControl aria-label="Pricing" size="xs" data={PRICING_OPTIONS} value={draft.pricing}
                  onChange={v => set({ pricing: v as ActivityPricing })} />
              )}
              {perPerson ? (
                <JourneyPriceGrid value={draft.grid} onChange={grid => set({ grid })} flights={[]} travelers={selected}
                  rowLabel={() => 'Per person'} showPoints={points.show} />
              ) : (
                <SimpleGrid cols={points.show ? 2 : 1} spacing="xs">
                  <TextInput label="Due at booking (cash)" type="number" step="0.01" value={draft.price.atBookingCash}
                    onChange={e => setPrice({ atBookingCash: e.currentTarget.value })} />
                  {points.show && (
                    <TextInput label="Due at booking (points)" type="number" step="1" value={draft.price.atBookingPoints}
                      onChange={e => setPrice({ atBookingPoints: e.currentTarget.value })} />
                  )}
                </SimpleGrid>
              )}
              <SimpleGrid cols={2} spacing="xs">
                <TextInput label={`${laterLabel} (cash)`} type="number" step="0.01" value={draft.price.atCheckInCash}
                  onChange={e => setPrice({ atCheckInCash: e.currentTarget.value })} />
                <TextInput label={`${laterLabel} note`} placeholder="e.g. Tips not included" value={draft.price.checkInNotes}
                  onChange={e => setPrice({ checkInNotes: e.currentTarget.value })} />
              </SimpleGrid>
            </>
          )}
        </>
      )}

      {!planned && (
        <>
          <Heading>Cancellation</Heading>
          <ResponsiveSelect label="Refundability" placeholder="Choose" clearable data={REFUNDABILITY_OPTIONS} value={draft.refundability}
            onChange={v => set({ refundability: (v as Refundability | null) ?? null })} />
          <SimpleGrid cols={2} spacing="xs">
            <TextInput label="Cancel by date" type="date" value={draft.cancelDate} onChange={e => set({ cancelDate: e.currentTarget.value })} />
            <TextInput label="Cancel by time" type="time" value={draft.cancelTime} onChange={e => set({ cancelTime: e.currentTarget.value })} />
          </SimpleGrid>
          <Textarea label="Cancellation policy" autosize minRows={2} value={draft.cancellationPolicy}
            onChange={e => set({ cancellationPolicy: e.currentTarget.value })} />
        </>
      )}

      <Textarea label="Notes" autosize minRows={2} value={draft.notes} onChange={e => set({ notes: e.currentTarget.value })} />
    </Stack>
  );
}
