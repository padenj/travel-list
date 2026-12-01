// client/src/utils/activityLabels.ts
import { ActivityKind, ActivitySourceType, DurationUnit, TripElement } from '../types/trip';
import { BookingLabels, STAY_LABELS } from './bookingLabels';

export const ACTIVITY_KIND_OPTIONS: { value: ActivityKind; label: string }[] = [
  { value: 'ticket', label: 'Ticket' },
  { value: 'reservation', label: 'Reservation' },
  { value: 'tour', label: 'Tour' },
];

export const ACTIVITY_KIND_LABEL: Record<ActivityKind, string> = { ticket: 'Ticket', reservation: 'Reservation', tour: 'Tour' };

export const ACTIVITY_SOURCE_OPTIONS: { value: ActivitySourceType; label: string }[] = [
  { value: 'direct', label: 'Direct' },
  { value: 'website', label: 'Website' },
  { value: 'app', label: 'App' },
  { value: 'phone', label: 'Phone' },
  { value: 'other', label: 'Other' },
];

export const DURATION_UNIT_OPTIONS: { value: DurationUnit; label: string }[] = [
  { value: 'hours', label: 'Hours' },
  { value: 'days', label: 'Days' },
];

export const QUANTITY_LABEL: Record<ActivityKind, string> = { ticket: 'Tickets', reservation: 'Party size', tour: 'People' };

export const TITLE_PLACEHOLDER: Record<ActivityKind, string> = {
  ticket: 'e.g. Hamilton', reservation: 'e.g. Dinner at Tegui', tour: 'e.g. Inca Trail 4-day trek',
};

// "Due at the activity", by kind: form label and the short form used in price labels.
export const DUE_LATER_LABEL: Record<ActivityKind, string> = { ticket: 'Due at venue', reservation: 'Due on arrival', tour: 'Due on tour' };
export const DUE_LATER_SHORT: Record<ActivityKind, string> = { ticket: 'at venue', reservation: 'on arrival', tour: 'on tour' };

export function sourceLabel(value: ActivitySourceType | null | undefined): string {
  return ACTIVITY_SOURCE_OPTIONS.find(o => o.value === value)?.label ?? '';
}

// Payments tab wording: "Remaining $X at the venue". Only `later` differs from the stay wording there.
const DUE_LATER_AT: Record<ActivityKind, string> = { ticket: 'the venue', reservation: 'arrival', tour: 'the tour' };

export function activityBookingLabels(element: TripElement): BookingLabels {
  return { ...STAY_LABELS, later: DUE_LATER_AT[element.activityDetails?.kind ?? 'ticket'] };
}
