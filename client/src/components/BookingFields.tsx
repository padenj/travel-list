import { ReactNode, useId } from 'react';
import { Autocomplete, Group, SegmentedControl, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { Refundability } from '../types/trip';
import { BookingDraft, bookingDraftHasPoints, bookingDraftWithoutPoints } from '../utils/bookingDraft';
import { PointsControl, usePointsToggle } from '../utils/pointsToggle';
import { REFUNDABILITY_OPTIONS } from '../utils/lodging';
import { BookingLabels, STAY_LABELS } from '../utils/bookingLabels';
import { HourPicker } from './HourPicker';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { CouponsEditor } from './CouponsEditor';
import { PriceEntry } from './PriceEntry';
import { PointsToggle } from './PointsToggle';

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <Text size="sm" fw={600} mt="sm" mb={4}>{title}</Text>
      <Stack gap="xs">{children}</Stack>
    </div>
  );
}

// Shared by stays and car rentals: `draft` is the whole form draft, these sections only touch its booking fields.
interface SectionProps<D extends BookingDraft> {
  draft: D;
  onChange: (draft: D) => void;
  /** Stay wording by default. */
  labels?: BookingLabels;
}

function useSetter<D extends BookingDraft>({ draft, onChange }: SectionProps<D>) {
  return <K extends keyof BookingDraft>(key: K, value: BookingDraft[K]) => onChange({ ...draft, [key]: value });
}

export function BookingSection<D extends BookingDraft>(props: SectionProps<D>) {
  const { draft, labels = STAY_LABELS } = props;
  const uid = useId();
  const set = useSetter(props);
  return (
    <FormSection title="Booking">
      <Autocomplete id={`${uid}-site`} label="Booking site" data={labels.sites} value={draft.bookingSite} onChange={value => set('bookingSite', value)} />
      <TextInput id={`${uid}-itin`} label="Site itinerary #" value={draft.siteItineraryNumber} onChange={e => set('siteItineraryNumber', e.currentTarget.value)} />
      <TextInput id={`${uid}-conf`} label={labels.confirmation} value={draft.confirmationNumber} onChange={e => set('confirmationNumber', e.currentTarget.value)} />
      <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={v => set('loyaltyProgram', v)} />
    </FormSection>
  );
}

// The quote as the booking site shows it, then what is actually paid. A planned element shows only the quote.
// Points inputs sit behind "Use points". A parent that also shows a first payment passes `pointsToggle` to share one checkbox.
export function PriceSection<D extends BookingDraft>(props: SectionProps<D> & { planned?: boolean; pointsToggle?: PointsControl }) {
  const { draft, planned = false, labels = STAY_LABELS } = props;
  const uid = useId();
  const set = useSetter(props);
  const ownToggle = usePointsToggle({
    hasPoints: bookingDraftHasPoints(draft),
    clear: () => props.onChange(bookingDraftWithoutPoints(draft)),
  });
  const points = props.pointsToggle ?? ownToggle;
  return (
    <FormSection title="Price">
      <PointsToggle control={points} />
      <Text size="sm" fw={600}>Quote</Text>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-cash`} label="Total (cash)" type="number" step="0.01" value={draft.priceCash} onChange={e => set('priceCash', e.currentTarget.value)} />
        {points.show && (
          <TextInput id={`${uid}-points`} label="Total (points)" type="number" step="1" value={draft.pricePoints} onChange={e => set('pricePoints', e.currentTarget.value)} />
        )}
      </Group>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-rate-cash`} label={`${labels.rateUnit} (cash)`} type="number" step="0.01" value={draft.rateCash} onChange={e => set('rateCash', e.currentTarget.value)} />
        {points.show && (
          <TextInput id={`${uid}-rate-points`} label={`${labels.rateUnit} (points)`} type="number" step="1" value={draft.ratePoints} onChange={e => set('ratePoints', e.currentTarget.value)} />
        )}
      </Group>
      <Text size="xs" c="dimmed">{labels.rateHelp}</Text>
      <TextInput id={`${uid}-rate-notes`} label="Rate options" placeholder={labels.rateNotesPlaceholder}
        value={draft.rateNotes} onChange={e => set('rateNotes', e.currentTarget.value)} />
      <Text size="sm" fw={600} mt={4}>Coupons</Text>
      <CouponsEditor coupons={draft.coupons} onChange={coupons => set('coupons', coupons)} showPoints={points.show} />
      {!planned && <PriceEntry value={draft.price} onChange={price => set('price', price)} labels={labels} showPoints={points.show} />}
    </FormSection>
  );
}

export function CancellationSection<D extends BookingDraft>(props: SectionProps<D>) {
  const { draft } = props;
  const uid = useId();
  const set = useSetter(props);
  return (
    <FormSection title="Cancellation">
      <SegmentedControl
        aria-label="Refundability"
        fullWidth
        size="xs"
        data={[...REFUNDABILITY_OPTIONS, { value: '', label: 'Unset' }]}
        value={draft.refundability ?? ''}
        onChange={value => set('refundability', (value || null) as Refundability | null)}
      />
      <TextInput id={`${uid}-cancel-date`} label="Cancel by date" type="date" value={draft.cancelDate} onChange={e => set('cancelDate', e.currentTarget.value)} />
      <HourPicker label="Cancel by time" value={draft.cancelTime || null} onChange={v => set('cancelTime', v ?? '')} quick={[]} />
      <Textarea id={`${uid}-policy`} label="Policy" autosize minRows={1} value={draft.cancellationPolicy} onChange={e => set('cancellationPolicy', e.currentTarget.value)} />
    </FormSection>
  );
}
