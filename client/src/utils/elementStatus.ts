import { Booking, BookingStatus, TripElement } from '../types/trip';

export type ElementStatus = 'planned' | 'booked' | 'cancelled' | 'dismissed';

export const ELEMENT_STATUS_LABEL: Record<ElementStatus, string> = {
  planned: 'Planned',
  booked: 'Booked',
  cancelled: 'Cancelled',
  dismissed: 'Not booking',
};

export const ELEMENT_STATUS_COLOR: Record<ElementStatus, string> = {
  planned: 'yellow',
  booked: 'green',
  cancelled: 'gray',
  dismissed: 'gray',
};

export function bookingStatus(booking: Booking): BookingStatus {
  return booking.status ?? 'booked';
}

// Dismissed elements are "Not booking"; otherwise the best status among the element's bookings.
// Elements with no bookings are planned (e.g. a flight added before booking it).
export function elementStatus(element: TripElement, bookings: Booking[]): ElementStatus {
  if (element.dismissedAt) return 'dismissed';
  const statuses = bookings.filter(b => b.elementIds.includes(element.id)).map(bookingStatus);
  if (statuses.includes('booked')) return 'booked';
  if (statuses.includes('planned') || statuses.length === 0) return 'planned';
  return 'cancelled';
}

export function isArchived(status: ElementStatus): boolean {
  return status === 'dismissed' || status === 'cancelled';
}
