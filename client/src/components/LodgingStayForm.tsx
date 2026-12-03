import { useId } from 'react';
import { Chip, Group, SimpleGrid, TextInput, Textarea } from '@mantine/core';
import { PropertyAmenity, TripDestination } from '../types/trip';
import { StayDraft, addDays } from '../utils/stayDraft';
import { CHECK_IN_QUICK, CHECK_OUT_QUICK, PROPERTY_AMENITY_OPTIONS } from '../utils/lodging';
import { PointsControl } from '../utils/pointsToggle';
import { HourPicker } from './HourPicker';
import { ResponsiveSelect } from './ResponsiveSelect';
import { FormSection as Section, BookingSection, CancellationSection, PriceSection } from './BookingFields';

interface LodgingStayFormProps {
  draft: StayDraft;
  onChange: (draft: StayDraft) => void;
  destinations: TripDestination[];
  /** A stay being considered: no booking or cancellation fields, and only the quote part of the price. */
  planned?: boolean;
  /** Shared "Use points" state when a parent also shows a first payment. */
  pointsToggle?: PointsControl;
}

export function LodgingStayForm({ draft, onChange, destinations, planned = false, pointsToggle }: LodgingStayFormProps) {
  const uid = useId();
  const set = <K extends keyof StayDraft>(key: K, value: StayDraft[K]) => onChange({ ...draft, [key]: value });

  const setCheckIn = (value: string) => {
    const next = { ...draft, checkInDate: value };
    if (value && !draft.checkOutDate) next.checkOutDate = addDays(value, 1);
    onChange(next);
  };

  return (
    <>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        <div>
          <Section title="Hotel">
            <TextInput id={`${uid}-name`} label="Hotel name" value={draft.name} onChange={e => set('name', e.currentTarget.value)} />
            <Textarea id={`${uid}-address`} label="Address" autosize minRows={2} value={draft.address} onChange={e => set('address', e.currentTarget.value)} />
            <TextInput id={`${uid}-phone`} label="Phone" type="tel" value={draft.phone} onChange={e => set('phone', e.currentTarget.value)} />
            <TextInput id={`${uid}-website`} label="Website" type="url" value={draft.website} onChange={e => set('website', e.currentTarget.value)} />
            <TextInput id={`${uid}-in-date`} label="Check-in date" type="date" value={draft.checkInDate} onChange={e => setCheckIn(e.currentTarget.value)} />
            <HourPicker label="Check-in time" value={draft.checkInTime || null} onChange={v => set('checkInTime', v ?? '')} quick={CHECK_IN_QUICK} />
            <TextInput id={`${uid}-out-date`} label="Check-out date" type="date" value={draft.checkOutDate} onChange={e => set('checkOutDate', e.currentTarget.value)} />
            <HourPicker label="Check-out time" value={draft.checkOutTime || null} onChange={v => set('checkOutTime', v ?? '')} quick={CHECK_OUT_QUICK} />
            {destinations.length > 0 && (
              <ResponsiveSelect
                id={`${uid}-destination`}
                label="Destination"
                placeholder="None"
                clearable
                data={destinations.map(d => ({ value: d.id, label: d.name }))}
                value={draft.destinationId}
                onChange={value => set('destinationId', value)}
              />
            )}
          </Section>

          {!planned && <BookingSection draft={draft} onChange={onChange} />}
        </div>

        <div>
          <PriceSection draft={draft} onChange={onChange} planned={planned} pointsToggle={pointsToggle} />
          {!planned && <CancellationSection draft={draft} onChange={onChange} />}
        </div>
      </SimpleGrid>

      <Section title="Property amenities">
        <Chip.Group multiple value={draft.amenities} onChange={value => set('amenities', value as PropertyAmenity[])}>
          <Group gap={6}>
            {PROPERTY_AMENITY_OPTIONS.map(o => <Chip key={o.value} value={o.value} size="xs">{o.label}</Chip>)}
          </Group>
        </Chip.Group>
        <TextInput id={`${uid}-other`} label="Other amenities" value={draft.otherAmenities} onChange={e => set('otherAmenities', e.currentTarget.value)} />
      </Section>

      <Textarea id={`${uid}-notes`} mt="sm" label="Notes" autosize minRows={1} value={draft.notes} onChange={e => set('notes', e.currentTarget.value)} />
    </>
  );
}
