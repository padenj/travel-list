import { Booking, PropertyAmenity, TripElement } from '../types/trip';
import {
  BookingDraft, bookingDraftFrom, bookingPayload, emptyBookingDraft, textOrNull as blank, validateBookingDraft,
} from './bookingDraft';

export type { CouponDraft } from './bookingDraft';

export interface StayDraft extends BookingDraft {
  name: string;
  address: string;
  phone: string;
  website: string;
  checkInDate: string;
  checkInTime: string;
  checkOutDate: string;
  checkOutTime: string;
  destinationId: string | null;
  amenities: PropertyAmenity[];
  otherAmenities: string;
  notes: string;
}

export function emptyStayDraft(): StayDraft {
  return {
    name: '', address: '', phone: '', website: '', checkInDate: '', checkInTime: '', checkOutDate: '', checkOutTime: '',
    destinationId: null, amenities: [], otherAmenities: '', notes: '',
    ...emptyBookingDraft(),
  };
}

export function stayDraftFromElement(element: TripElement, booking: Booking | null | undefined): StayDraft {
  const h = element.hotelDetails;
  return {
    name: element.name ?? '', notes: element.notes ?? '',
    address: h?.address ?? '', phone: h?.phone ?? '', website: h?.website ?? '',
    checkInDate: h?.checkInDate ?? '', checkInTime: h?.checkInTime ?? '',
    checkOutDate: h?.checkOutDate ?? '', checkOutTime: h?.checkOutTime ?? '',
    destinationId: h?.destinationId ?? null,
    amenities: h?.amenities ?? [], otherAmenities: h?.otherAmenities ?? '',
    ...bookingDraftFrom(booking),
  };
}

export function isStayDraftDirty(initial: StayDraft, current: StayDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// A planned stay hides the cancellation fields and "What you'll pay", so they aren't validated.
export function validateStayDraft(draft: StayDraft, status?: 'planned' | 'booked'): string | null {
  if (!draft.name.trim()) return 'Hotel name is required';
  if (!draft.checkInDate) return 'Check-in date is required';
  if (!draft.checkOutDate) return 'Check-out date is required';
  if (!DATE_RE.test(draft.checkInDate) || !DATE_RE.test(draft.checkOutDate)) return 'Dates must be YYYY-MM-DD';
  if (draft.checkOutDate <= draft.checkInDate) return 'Check-out must be after check-in';
  return validateBookingDraft(draft, status);
}

// `status` is only sent when given; a planned stay drops the fields its form hides.
export function stayPayload(draft: StayDraft, status?: 'planned' | 'booked') {
  return {
    elementType: 'hotel' as const,
    name: draft.name.trim(),
    notes: blank(draft.notes),
    typeSpecificData: {
      address: blank(draft.address), phone: blank(draft.phone), website: blank(draft.website),
      checkInDate: draft.checkInDate, checkInTime: blank(draft.checkInTime),
      checkOutDate: draft.checkOutDate, checkOutTime: blank(draft.checkOutTime),
      destinationId: draft.destinationId || null,
      amenities: draft.amenities, otherAmenities: blank(draft.otherAmenities),
    },
    booking: bookingPayload(draft, status),
  };
}
