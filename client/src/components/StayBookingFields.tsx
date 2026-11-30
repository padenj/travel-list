import { ReactNode, useId } from 'react';
import { Autocomplete, Group, SegmentedControl, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { Refundability } from '../types/trip';
import { StayDraft } from '../utils/stayDraft';
import { BOOKING_SITES, REFUNDABILITY_OPTIONS } from '../utils/lodging';
import { HourPicker } from './HourPicker';
import { CouponsEditor } from './CouponsEditor';
import { PriceEntry } from './PriceEntry';

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <Text size="sm" fw={600} mt="sm" mb={4}>{title}</Text>
      <Stack gap="xs">{children}</Stack>
    </div>
  );
}

interface StaySectionProps {
  draft: StayDraft;
  onChange: (draft: StayDraft) => void;
}

function useSetter({ draft, onChange }: StaySectionProps) {
  return <K extends keyof StayDraft>(key: K, value: StayDraft[K]) => onChange({ ...draft, [key]: value });
}

export function StayBookingSection(props: StaySectionProps) {
  const { draft } = props;
  const uid = useId();
  const set = useSetter(props);
  return (
    <FormSection title="Booking">
      <Autocomplete id={`${uid}-site`} label="Booking site" data={BOOKING_SITES} value={draft.bookingSite} onChange={value => set('bookingSite', value)} />
      <TextInput id={`${uid}-itin`} label="Site itinerary #" value={draft.siteItineraryNumber} onChange={e => set('siteItineraryNumber', e.currentTarget.value)} />
      <TextInput id={`${uid}-conf`} label="Hotel confirmation #" value={draft.confirmationNumber} onChange={e => set('confirmationNumber', e.currentTarget.value)} />
      <TextInput id={`${uid}-loyalty`} label="Loyalty program" value={draft.loyaltyProgram} onChange={e => set('loyaltyProgram', e.currentTarget.value)} />
    </FormSection>
  );
}

// The quote as the booking site shows it, then what is actually paid. A planned stay shows only the quote.
export function StayPriceSection(props: StaySectionProps & { planned?: boolean }) {
  const { draft, planned = false } = props;
  const uid = useId();
  const set = useSetter(props);
  return (
    <FormSection title="Price">
      <Text size="sm" fw={600}>Quote</Text>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-cash`} label="Total (cash)" type="number" step="0.01" value={draft.priceCash} onChange={e => set('priceCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-points`} label="Total (points)" type="number" step="1" value={draft.pricePoints} onChange={e => set('pricePoints', e.currentTarget.value)} />
      </Group>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-rate-cash`} label="Nightly (cash)" type="number" step="0.01" value={draft.rateCash} onChange={e => set('rateCash', e.currentTarget.value)} />
        <TextInput id={`${uid}-rate-points`} label="Nightly (points)" type="number" step="1" value={draft.ratePoints} onChange={e => set('ratePoints', e.currentTarget.value)} />
      </Group>
      <Text size="xs" c="dimmed">Nightly is optional; shown as total ÷ nights when blank.</Text>
      <TextInput id={`${uid}-rate-notes`} label="Rate options" placeholder="e.g. Breakfast buffet +$18/nt · Fully refundable · Pay now"
        value={draft.rateNotes} onChange={e => set('rateNotes', e.currentTarget.value)} />
      <Text size="sm" fw={600} mt={4}>Coupons</Text>
      <CouponsEditor coupons={draft.coupons} onChange={coupons => set('coupons', coupons)} />
      {!planned && <PriceEntry value={draft.price} onChange={price => set('price', price)} />}
    </FormSection>
  );
}

export function StayCancellationSection(props: StaySectionProps) {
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
