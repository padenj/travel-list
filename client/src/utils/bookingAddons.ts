import { Booking, BookingAddon } from '../types/trip';
import { formatMoney } from './money';

/** One add-on row as typed: name and cash per person. */
export interface AddonDraft {
  label: string;
  cash: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const isBlank = (d: AddonDraft) => !d.label.trim() && !d.cash.trim();
const amount = (d: AddonDraft): number | null => {
  const n = Number(d.cash);
  return d.cash.trim() && Number.isFinite(n) && n >= 0 ? n : null;
};

export function addonDraftsFrom(addons: BookingAddon[] | null | undefined): AddonDraft[] {
  return (addons ?? []).map(a => ({ label: a.label, cash: String(a.priceCash) }));
}

// Blank rows are ignored (and dropped by `addonPayload`).
export function validateAddonDrafts(drafts: AddonDraft[]): string | null {
  for (const d of drafts) {
    if (isBlank(d)) continue;
    if (!d.label.trim()) return 'Each add-on needs a name';
    if (d.label.trim().length > 100) return 'Add-on names must be 100 characters or fewer';
    if (amount(d) === null) return 'Add-on amounts must be 0 or more';
  }
  return null;
}

// Assumes validateAddonDrafts returned null.
export function addonPayload(drafts: AddonDraft[]): BookingAddon[] {
  return drafts.filter(d => !isBlank(d)).map(d => ({ label: d.label.trim(), priceCash: Number(d.cash) }));
}

export function addonsPerPerson(drafts: AddonDraft[]): number {
  return round2(drafts.reduce((sum, d) => sum + round2(amount(d) ?? 0), 0));
}

// Mirrors the server: add-ons are added to the cash due for every traveler.
export function withAddonDues<T extends { dueAtBookingCash: number | null; dueAtBookingPoints: number | null }>(
  dues: T, drafts: AddonDraft[], travelerCount: number,
): T {
  if (drafts.every(isBlank)) return dues;
  return { ...dues, dueAtBookingCash: round2((dues.dueAtBookingCash ?? 0) + addonsPerPerson(drafts) * travelerCount) };
}

// "Trip Protection Plus $68.44/person" for each stored add-on.
export function addonLines(booking: Pick<Booking, 'addons'>): string[] {
  return (booking.addons ?? []).map(a => `${a.label} ${formatMoney(a.priceCash)}/person`);
}
