// Per-person extras on a flight booking (e.g. "Trip Protection Plus" $68.44/person), charged for every traveler.
export interface BookingAddon { label: string; priceCash: number }
export interface Dues { dueAtBookingCash: number | null; dueAtBookingPoints: number | null }

export const MAX_ADDONS = 20;
const MAX_LABEL = 100;
const round2 = (n: number) => Math.round(n * 100) / 100;

export function addonsError(value: unknown, kind: string): string | null {
  if (kind !== 'flight') return 'Add-ons are only for flight bookings';
  if (!Array.isArray(value)) return 'addons must be an array';
  if (value.length > MAX_ADDONS) return `At most ${MAX_ADDONS} add-ons`;
  for (const a of value) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return 'addons must be an array of objects';
    const label = typeof a.label === 'string' ? a.label.trim() : '';
    if (!label || label.length > MAX_LABEL) return 'Each add-on needs a name';
    if (typeof a.priceCash !== 'number' || !Number.isFinite(a.priceCash) || a.priceCash < 0) return 'Add-on amounts must be 0 or more';
  }
  return null;
}

// Call after `addonsError` returned null.
export function normalizeAddons(value: BookingAddon[]): BookingAddon[] {
  return value.map(a => ({ label: a.label.trim(), priceCash: round2(a.priceCash) }));
}

// Adds every traveler's add-ons to the cash due; points are unchanged. Without add-ons `dues` is returned as is.
export function withAddonDues<T extends Dues>(dues: T, addons: BookingAddon[], travelerCount: number): T {
  if (addons.length === 0) return dues;
  const perPerson = addons.reduce((sum, a) => sum + a.priceCash, 0);
  return { ...dues, dueAtBookingCash: round2((dues.dueAtBookingCash ?? 0) + perPerson * travelerCount) };
}
