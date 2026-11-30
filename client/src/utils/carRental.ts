import { CarClass, CarDriver, CarLocationType, CarRentalDetails, TripElement, TripParticipant } from '../types/trip';

export const CAR_CLASS_OPTIONS: { value: CarClass; label: string }[] = [
  { value: 'economy', label: 'Economy' },
  { value: 'compact', label: 'Compact' },
  { value: 'midsize', label: 'Midsize' },
  { value: 'standard', label: 'Standard' },
  { value: 'fullsize', label: 'Full size' },
  { value: 'premium', label: 'Premium' },
  { value: 'luxury', label: 'Luxury' },
  { value: 'suv_compact', label: 'Compact SUV' },
  { value: 'suv_midsize', label: 'Midsize SUV' },
  { value: 'suv_standard', label: 'Standard SUV' },
  { value: 'suv_fullsize', label: 'Full-size SUV' },
  { value: 'minivan', label: 'Minivan' },
  { value: 'pickup', label: 'Pickup' },
  { value: 'convertible', label: 'Convertible' },
  { value: 'mystery', label: "Agent's choice" },
  { value: 'other', label: 'Other' },
];

export const CAR_LOCATION_TYPE_OPTIONS: { value: CarLocationType; label: string }[] = [
  { value: 'on_airport', label: 'On airport' },
  { value: 'shuttle', label: 'Shuttle' },
  { value: 'non_airport', label: 'Not airport' },
];

export const RENTAL_COMPANIES = ['Alamo', 'Avis', 'Budget', 'Dollar', 'Enterprise', 'Hertz', 'National', 'Sixt', 'Thrifty', 'Fox', 'Payless', 'Turo'];

export function carClassLabel(value: CarClass | null | undefined): string {
  return CAR_CLASS_OPTIONS.find(o => o.value === value)?.label ?? '';
}

export function locationTypeLabel(value: CarLocationType | null | undefined): string {
  return CAR_LOCATION_TYPE_OPTIONS.find(o => o.value === value)?.label ?? '';
}

type RentalTimes = Pick<CarRentalDetails, 'pickupDate' | 'pickupTime' | 'returnDate' | 'returnTime'>;

const ymd = (v: string) => v.split('-').map(Number);
const hm = (v: string) => v.split(':').map(Number);

// Rental companies bill per started 24 hours: with both times, ceil(hours ÷ 24); otherwise the date difference.
// At least one day; null without both dates.
export function rentalDays(d: RentalTimes | null | undefined): number | null {
  if (!d?.pickupDate || !d.returnDate) return null;
  const [py, pm, pd] = ymd(d.pickupDate);
  const [ry, rm, rd] = ymd(d.returnDate);
  if (d.pickupTime && d.returnTime) {
    const [ph, pmin] = hm(d.pickupTime);
    const [rh, rmin] = hm(d.returnTime);
    const hours = (Date.UTC(ry, rm - 1, rd, rh, rmin) - Date.UTC(py, pm - 1, pd, ph, pmin)) / 3600000;
    return Number.isFinite(hours) ? Math.max(1, Math.ceil(hours / 24)) : null;
  }
  const days = Math.round((Date.UTC(ry, rm - 1, rd) - Date.UTC(py, pm - 1, pd)) / 86400000);
  return Number.isFinite(days) ? Math.max(1, days) : null;
}

const firstLine = (text: string | null | undefined) => text?.split('\n')[0].trim() ?? '';

// Where one end is: the airport code, else the address's first line.
function place(code: string | null | undefined, address: string | null | undefined): string {
  return code?.trim().toUpperCase() || firstLine(address);
}

// "MCO · On airport", "MCO · Shuttle", "12 Main St · Not airport".
export function locationLabel(type: CarLocationType | null | undefined, code: string | null | undefined, address: string | null | undefined): string {
  return [place(code, address), locationTypeLabel(type)].filter(Boolean).join(' · ');
}

// The row's location: the pickup when returning there, else "MCO → TPA" (plus " · Shuttle" for a shuttle pickup).
export function routeLabel(d: CarRentalDetails | null | undefined): string {
  if (!d) return '';
  if (d.returnSameAsPickup) return locationLabel(d.pickupLocationType, d.pickupAirportCode, d.pickupAddress);
  const from = place(d.pickupAirportCode, d.pickupAddress);
  const to = place(d.returnAirportCode, d.returnAddress);
  if (!from && !to) return '';
  return `${from || '—'} → ${to || '—'}${d.pickupLocationType === 'shuttle' ? ' · Shuttle' : ''}`;
}

// "Hertz · Midsize".
export function carTitle(element: Pick<TripElement, 'name' | 'carRentalDetails'>): string {
  return [element.name, carClassLabel(element.carRentalDetails?.carClass)].filter(Boolean).join(' · ');
}

// "Midsize · Toyota Corolla or similar".
export function carLine(d: CarRentalDetails | null | undefined): string {
  return [carClassLabel(d?.carClass), d?.exampleModel?.trim() ?? ''].filter(Boolean).join(' · ');
}

// "Silver Toyota Camry · ABC 1234".
export function actualCarLabel(d: CarRentalDetails | null | undefined): string {
  const car = [d?.actualColor?.trim(), d?.actualMakeModel?.trim()].filter(Boolean).join(' ');
  return [car, d?.actualPlate?.trim() ?? ''].filter(Boolean).join(' · ');
}

// "Jen (primary), Mike"; drivers no longer on the trip are skipped.
export function driversLabel(drivers: CarDriver[] | null | undefined, participants: TripParticipant[]): string {
  return (drivers ?? [])
    .map(d => {
      const name = participants.find(p => p.id === d.participantId)?.displayName;
      return name ? `${name}${d.isPrimary ? ' (primary)' : ''}` : '';
    })
    .filter(Boolean)
    .join(', ');
}
