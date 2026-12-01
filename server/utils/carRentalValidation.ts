export const CAR_CLASSES = [
  'economy', 'compact', 'midsize', 'standard', 'fullsize', 'premium', 'luxury',
  'suv_compact', 'suv_midsize', 'suv_standard', 'suv_fullsize', 'minivan', 'pickup', 'convertible', 'mystery', 'other',
] as const;

export const CAR_LOCATION_TYPES = ['on_airport', 'shuttle', 'non_airport'] as const;

export interface CarDates {
  pickupDate?: string | null;
  pickupTime?: string | null;
  returnDate?: string | null;
  returnTime?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const AIRPORT_RE = /^[A-Za-z]{3,4}$/;

const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const blank = (v: unknown) => v === undefined || v === null || v === '';

// Validates a car rental's own fields (name + typeSpecificData), not its booking.
// A partial update falls back to the stored dates (`existing`) for the fields it doesn't send.
export function validateCarRental(data: any, opts: { partial: boolean; existing?: CarDates }): string | null {
  const d = data ?? {};
  if (!opts.partial || has(d, 'name')) {
    if (typeof d.name !== 'string' || !d.name.trim()) return 'Rental company is required';
  }
  const pick = (key: keyof CarDates) => (has(d, key) ? d[key] : opts.partial ? opts.existing?.[key] : undefined);
  const pickupDate = pick('pickupDate');
  const returnDate = pick('returnDate');
  if (!pickupDate) return 'Pickup date is required';
  if (!returnDate) return 'Return date is required';
  if (typeof pickupDate !== 'string' || typeof returnDate !== 'string' || !DATE_RE.test(pickupDate) || !DATE_RE.test(returnDate)) {
    return 'Dates must be YYYY-MM-DD';
  }
  for (const key of ['pickupTime', 'returnTime']) {
    const v = d[key];
    if (!blank(v) && (typeof v !== 'string' || !TIME_RE.test(v))) return 'Times must be HH:mm';
  }
  const pickupTime = pick('pickupTime');
  const returnTime = pick('returnTime');
  if (returnDate < pickupDate) return 'Return must be after pickup';
  if (returnDate === pickupDate && pickupTime && returnTime && returnTime <= pickupTime) return 'Return must be after pickup';
  if (!blank(d.carClass) && !(CAR_CLASSES as readonly string[]).includes(d.carClass)) return 'Unknown car class';
  for (const key of ['pickupLocationType', 'returnLocationType']) {
    if (!blank(d[key]) && !(CAR_LOCATION_TYPES as readonly string[]).includes(d[key])) return 'Unknown location type';
  }
  for (const key of ['pickupAirportCode', 'returnAirportCode']) {
    const v = d[key];
    if (!blank(v) && (typeof v !== 'string' || !AIRPORT_RE.test(v.trim()))) return 'Airport codes must be 3 or 4 letters';
  }
  if (has(d, 'returnSameAsPickup') && typeof d.returnSameAsPickup !== 'boolean') return 'returnSameAsPickup must be true or false';
  return driversError(d.drivers);
}

// `drivers` is optional; when sent it is an array of { participantId, isPrimary? } with at most one primary.
export function driversError(drivers: unknown): string | null {
  if (drivers === undefined) return null;
  if (!Array.isArray(drivers)) return 'Drivers must be an array';
  const seen = new Set<string>();
  let primaries = 0;
  for (const driver of drivers) {
    if (!driver || typeof driver.participantId !== 'string' || !driver.participantId) return 'Each driver needs a participantId';
    if (driver.isPrimary !== undefined && typeof driver.isPrimary !== 'boolean') return 'isPrimary must be true or false';
    if (seen.has(driver.participantId)) return 'A driver can only be listed once';
    seen.add(driver.participantId);
    if (driver.isPrimary) primaries += 1;
  }
  return primaries > 1 ? 'Only one primary driver' : null;
}

export function driverIds(drivers: unknown): string[] {
  if (!Array.isArray(drivers)) return [];
  return drivers.map(d => d?.participantId).filter((id): id is string => typeof id === 'string');
}
