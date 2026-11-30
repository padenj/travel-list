import { Booking, CarClass, CarDriver, CarLocationType, TripElement } from '../types/trip';
import {
  BookingDraft, bookingDraftFrom, bookingPayload, emptyBookingDraft, textOrNull, validateBookingDraft,
} from './bookingDraft';
import { addDays } from './stayDraft';

export interface CarDraft extends BookingDraft {
  name: string;
  notes: string;
  carClass: CarClass | null;
  exampleModel: string;
  pickupDate: string;
  pickupTime: string;
  pickupLocationType: CarLocationType | null;
  pickupAirportCode: string;
  pickupAddress: string;
  pickupPhone: string;
  returnSameAsPickup: boolean;
  returnDate: string;
  returnTime: string;
  returnLocationType: CarLocationType | null;
  returnAirportCode: string;
  returnAddress: string;
  returnPhone: string;
  actualMakeModel: string;
  actualColor: string;
  actualPlate: string;
  destinationId: string | null;
  drivers: CarDriver[];
}

export function emptyCarDraft(): CarDraft {
  return {
    name: '', notes: '', carClass: null, exampleModel: '',
    pickupDate: '', pickupTime: '', pickupLocationType: null, pickupAirportCode: '', pickupAddress: '', pickupPhone: '',
    returnSameAsPickup: true, returnDate: '', returnTime: '',
    returnLocationType: null, returnAirportCode: '', returnAddress: '', returnPhone: '',
    actualMakeModel: '', actualColor: '', actualPlate: '', destinationId: null, drivers: [],
    ...emptyBookingDraft(),
  };
}

export function carDraftFromElement(element: TripElement, booking: Booking | null | undefined): CarDraft {
  const c = element.carRentalDetails;
  return {
    name: element.name ?? '', notes: element.notes ?? '',
    carClass: c?.carClass ?? null, exampleModel: c?.exampleModel ?? '',
    pickupDate: c?.pickupDate ?? '', pickupTime: c?.pickupTime ?? '',
    pickupLocationType: c?.pickupLocationType ?? null, pickupAirportCode: c?.pickupAirportCode ?? '',
    pickupAddress: c?.pickupAddress ?? '', pickupPhone: c?.pickupPhone ?? '',
    returnSameAsPickup: c?.returnSameAsPickup ?? true,
    returnDate: c?.returnDate ?? '', returnTime: c?.returnTime ?? '',
    returnLocationType: c?.returnLocationType ?? null, returnAirportCode: c?.returnAirportCode ?? '',
    returnAddress: c?.returnAddress ?? '', returnPhone: c?.returnPhone ?? '',
    actualMakeModel: c?.actualMakeModel ?? '', actualColor: c?.actualColor ?? '', actualPlate: c?.actualPlate ?? '',
    destinationId: c?.destinationId ?? null,
    drivers: (c?.drivers ?? []).map(d => ({ participantId: d.participantId, isPrimary: d.isPrimary })),
    ...bookingDraftFrom(booking),
  };
}

export function isCarDraftDirty(initial: CarDraft, current: CarDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}

// Picking the pickup date fills an empty return date with the next day.
export function withPickupDate(draft: CarDraft, pickupDate: string): CarDraft {
  const returnDate = !draft.returnDate && DATE_RE.test(pickupDate) ? addDays(pickupDate, 1) : draft.returnDate;
  return { ...draft, pickupDate, returnDate };
}

// Unchecking "Return to the same location" starts the return location empty.
export function withReturnSameAsPickup(draft: CarDraft, same: boolean): CarDraft {
  return same
    ? { ...draft, returnSameAsPickup: true }
    : { ...draft, returnSameAsPickup: false, returnLocationType: null, returnAirportCode: '', returnAddress: '', returnPhone: '' };
}

// Checking the first driver makes them primary; unchecking the primary passes it to the next driver.
export function toggleDriver(drivers: CarDriver[], participantId: string, checked: boolean): CarDriver[] {
  const has = drivers.some(d => d.participantId === participantId);
  if (checked) {
    if (has) return drivers;
    return [...drivers, { participantId, isPrimary: !drivers.some(d => d.isPrimary) }];
  }
  const rest = drivers.filter(d => d.participantId !== participantId);
  if (rest.length > 0 && !rest.some(d => d.isPrimary)) return rest.map((d, i) => ({ ...d, isPrimary: i === 0 }));
  return rest;
}

export function setPrimaryDriver(drivers: CarDriver[], participantId: string): CarDriver[] {
  return drivers.map(d => ({ ...d, isPrimary: d.participantId === participantId }));
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const AIRPORT_RE = /^[A-Za-z]{3,4}$/;

const hasAirport = (type: CarLocationType | null) => type === 'on_airport' || type === 'shuttle';

// Mirrors server/utils/carRentalValidation.ts. A planned car hides the cancellation fields and "What you'll pay".
export function validateCarDraft(draft: CarDraft, status?: 'planned' | 'booked'): string | null {
  if (!draft.name.trim()) return 'Rental company is required';
  if (!draft.pickupDate) return 'Pickup date is required';
  if (!draft.returnDate) return 'Return date is required';
  if (!DATE_RE.test(draft.pickupDate) || !DATE_RE.test(draft.returnDate)) return 'Dates must be YYYY-MM-DD';
  if (draft.returnDate < draft.pickupDate) return 'Return must be after pickup';
  if (draft.returnDate === draft.pickupDate && draft.pickupTime && draft.returnTime && draft.returnTime <= draft.pickupTime) {
    return 'Return must be after pickup';
  }
  const codes = [hasAirport(draft.pickupLocationType) ? draft.pickupAirportCode : ''];
  if (!draft.returnSameAsPickup && hasAirport(draft.returnLocationType)) codes.push(draft.returnAirportCode);
  for (const value of codes) {
    if (value.trim() && !AIRPORT_RE.test(value.trim())) return 'Airport codes must be 3 or 4 letters';
  }
  if (draft.drivers.filter(d => d.isPrimary).length > 1) return 'Only one primary driver';
  return validateBookingDraft(draft, status);
}

const airportCode = (type: CarLocationType | null, value: string) => (hasAirport(type) && value.trim() ? value.trim().toUpperCase() : null);

// `status` is only sent when given; a planned car drops the fields its form hides.
export function carPayload(draft: CarDraft, status?: 'planned' | 'booked') {
  const same = draft.returnSameAsPickup;
  return {
    elementType: 'car_rental' as const,
    name: draft.name.trim(),
    notes: textOrNull(draft.notes),
    typeSpecificData: {
      carClass: draft.carClass,
      exampleModel: textOrNull(draft.exampleModel),
      pickupDate: draft.pickupDate,
      pickupTime: textOrNull(draft.pickupTime),
      pickupLocationType: draft.pickupLocationType,
      pickupAirportCode: airportCode(draft.pickupLocationType, draft.pickupAirportCode),
      pickupAddress: textOrNull(draft.pickupAddress),
      pickupPhone: textOrNull(draft.pickupPhone),
      returnSameAsPickup: same,
      returnDate: draft.returnDate,
      returnTime: textOrNull(draft.returnTime),
      returnLocationType: same ? null : draft.returnLocationType,
      returnAirportCode: same ? null : airportCode(draft.returnLocationType, draft.returnAirportCode),
      returnAddress: same ? null : textOrNull(draft.returnAddress),
      returnPhone: same ? null : textOrNull(draft.returnPhone),
      actualMakeModel: textOrNull(draft.actualMakeModel),
      actualColor: textOrNull(draft.actualColor),
      actualPlate: textOrNull(draft.actualPlate),
      destinationId: draft.destinationId || null,
      drivers: draft.drivers.map(d => ({ participantId: d.participantId, isPrimary: d.isPrimary })),
    },
    booking: bookingPayload(draft, status),
  };
}
