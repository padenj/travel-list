// client/src/utils/activityDraft.ts
import {
  ActivityBookingPayload, ActivityKind, ActivitySourceType, Booking, DurationUnit, ExpenseCategory, Refundability, TripElement,
} from '../types/trip';
import { PickerValue, loyaltyProgramPayload, pickerFromId } from './pickerValue';
import { DueAtBooking, PriceEntryValue, emptyPriceEntry, fromDues, priceEntryWithoutPoints, toDues, validatePriceEntry } from './priceEntry';
import { JourneyGridValue, gridDues, gridFromBooking, gridHasPoints, gridPayload, gridWithoutPoints, syncGrid, validateGrid } from './journeyPrices';
import { hasPoints } from './pointsToggle';

// Per-person prices are keyed by the activity; a new activity has no id yet, so the server maps this placeholder.
export const ACTIVITY_SELF = '__self__';

export type ActivityPricing = 'total' | 'perPerson';

export interface ActivityDraft {
  kind: ActivityKind;
  name: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  durationValue: string;
  durationUnit: DurationUnit;
  locationName: string;
  address: string;
  quantity: string;
  /** False while a ticket's quantity still follows the number of travelers. */
  quantityEdited: boolean;
  travelerIds: string[];
  sourceType: ActivitySourceType | null;
  bookingSite: string;
  website: string;
  confirmationNumber: string;
  siteItineraryNumber: string;
  loyaltyProgram: PickerValue;
  priceCash: string;
  pricePoints: string;
  rateNotes: string;
  pricing: ActivityPricing;
  /** One row (ACTIVITY_SELF); used when pricing is per person and travelers are set. */
  grid: JourneyGridValue;
  /** Due at booking (ignored when per person) and due at the activity. */
  price: PriceEntryValue;
  refundability: Refundability | null;
  cancelDate: string;
  cancelTime: string;
  cancellationPolicy: string;
  notes: string;
  categoryId: string | null;
  /** False while the category follows the kind's default (and isn't sent). */
  categoryEdited: boolean;
}

const defaultUnit = (kind: ActivityKind): DurationUnit => (kind === 'tour' ? 'days' : 'hours');
const str = (v: number | string | null | undefined) => (v == null ? '' : String(v));
const blank = (v: string) => v.trim() || null;
const numOrNull = (v: string) => (v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

export function emptyActivityDraft(kind: ActivityKind = 'ticket'): ActivityDraft {
  return {
    kind, name: '', startDate: '', startTime: '', endDate: '', endTime: '', durationValue: '', durationUnit: defaultUnit(kind),
    locationName: '', address: '', quantity: '', quantityEdited: false, travelerIds: [],
    sourceType: null, bookingSite: '', website: '', confirmationNumber: '', siteItineraryNumber: '',
    loyaltyProgram: null,
    priceCash: '', pricePoints: '', rateNotes: '', pricing: 'total',
    grid: syncGrid({ journeys: [], perTraveler: false }, [ACTIVITY_SELF], []),
    price: emptyPriceEntry(), refundability: null, cancelDate: '', cancelTime: '', cancellationPolicy: '', notes: '',
    categoryId: null, categoryEdited: false,
  };
}

export function draftFromActivity(element: TripElement, booking: Booking | null | undefined): ActivityDraft {
  const a = element.activityDetails;
  const b = booking ?? null;
  const kind = a?.kind ?? 'ticket';
  const travelerIds = b?.travelerIds ?? [];
  const fromBooking = gridFromBooking(b, [element.id], travelerIds);
  const cancelBy = b?.cancelBy ?? '';
  return {
    kind, name: element.name ?? '',
    startDate: a?.startDate ?? '', startTime: a?.startTime ?? '', endDate: a?.endDate ?? '', endTime: a?.endTime ?? '',
    durationValue: str(a?.durationValue), durationUnit: a?.durationUnit ?? defaultUnit(kind),
    locationName: a?.locationName ?? '', address: a?.address ?? '',
    quantity: str(a?.quantity), quantityEdited: true, travelerIds,
    sourceType: a?.sourceType ?? null, bookingSite: b?.bookingSite ?? '', website: a?.website ?? '',
    confirmationNumber: b?.confirmationNumber ?? '', siteItineraryNumber: b?.siteItineraryNumber ?? '',
    loyaltyProgram: pickerFromId(b?.loyaltyProgramId),
    priceCash: str(b?.advertisedPriceCash), pricePoints: str(b?.advertisedPricePoints), rateNotes: b?.rateNotes ?? '',
    pricing: (b?.journeyPrices?.length ?? 0) > 0 ? 'perPerson' : 'total',
    grid: { ...fromBooking, journeys: fromBooking.journeys.map(j => ({ ...j, elementId: ACTIVITY_SELF })) },
    price: b ? fromDues(b) : emptyPriceEntry(),
    refundability: b?.refundability ?? null,
    cancelDate: cancelBy.slice(0, 10), cancelTime: cancelBy.length > 10 ? cancelBy.slice(11, 16) : '',
    cancellationPolicy: b?.cancellationPolicy ?? '', notes: element.notes ?? '',
    categoryId: b?.categoryId ?? null, categoryEdited: Boolean(b),
  };
}

export function setActivityKind(draft: ActivityDraft, kind: ActivityKind): ActivityDraft {
  return { ...draft, kind, durationUnit: draft.durationValue.trim() ? draft.durationUnit : defaultUnit(kind) };
}

export function setActivityTravelers(draft: ActivityDraft, travelerIds: string[]): ActivityDraft {
  const next = { ...draft, travelerIds, grid: syncGrid(draft.grid, [ACTIVITY_SELF], travelerIds) };
  if (draft.kind === 'ticket' && !draft.quantityEdited) next.quantity = travelerIds.length ? String(travelerIds.length) : '';
  return next;
}

export function usesPerPerson(draft: ActivityDraft): boolean {
  return draft.pricing === 'perPerson' && draft.travelerIds.length > 0;
}

export function activityDues(draft: ActivityDraft): DueAtBooking {
  if (usesPerPerson(draft)) return gridDues(draft.grid, draft.travelerIds);
  const { dueAtBookingCash, dueAtBookingPoints } = toDues(draft.price);
  return { dueAtBookingCash, dueAtBookingPoints };
}

export function activityHasPoints(d: ActivityDraft): boolean {
  return hasPoints(d.pricePoints, d.price.atBookingPoints) || gridHasPoints(d.grid);
}

export function activityWithoutPoints(d: ActivityDraft): ActivityDraft {
  return { ...d, pricePoints: '', price: priceEntryWithoutPoints(d.price), grid: gridWithoutPoints(d.grid) };
}

// Same rules as the server (validateActivity). A planned activity hides "What you'll pay" and cancellation, so they aren't checked.
export function validateActivityDraft(draft: ActivityDraft, planned: boolean): string | null {
  if (!draft.name.trim()) return 'Title is required';
  if (!draft.startDate) return 'Start date is required';
  if (draft.endDate && draft.endDate < draft.startDate) return "End date can't be before the start date";
  if ((!draft.endDate || draft.endDate === draft.startDate) && draft.startTime && draft.endTime && draft.endTime < draft.startTime) {
    return "End time can't be before the start time";
  }
  if (draft.durationValue.trim()) {
    const n = Number(draft.durationValue);
    if (!Number.isFinite(n) || n <= 0) return 'Duration must be more than 0';
    if (draft.durationUnit === 'days' && !Number.isInteger(n)) return 'Days must be a whole number';
  }
  if (draft.quantity.trim()) {
    const n = Number(draft.quantity);
    if (!Number.isInteger(n) || n < 1) return 'Quantity must be a whole number, 1 or more';
  }
  if (draft.priceCash.trim() && !(Number(draft.priceCash) >= 0)) return 'Amounts must be 0 or more';
  if (draft.pricePoints.trim()) {
    const n = Number(draft.pricePoints);
    if (!Number.isInteger(n) || n < 0) return 'Points must be a whole number, 0 or more';
  }
  if (planned) return null;
  const priceError = (usesPerPerson(draft) ? validateGrid(draft.grid) : null) ?? validatePriceEntry(draft.price);
  if (priceError) return priceError;
  if (draft.cancelTime && !draft.cancelDate) return 'Add a cancel-by date for the time';
  return null;
}

export function isActivityDraftDirty(initial: ActivityDraft, current: ActivityDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}

// Element fields + booking fields; no status (the add dialog adds it, and PUT must not send it).
// A planned activity omits the dues and per-person prices.
export function activityPayload(draft: ActivityDraft, planned: boolean) {
  const booking: ActivityBookingPayload = {
    bookingSite: blank(draft.bookingSite),
    confirmationNumber: blank(draft.confirmationNumber),
    siteItineraryNumber: blank(draft.siteItineraryNumber),
    ...loyaltyProgramPayload(draft.loyaltyProgram),
    advertisedPriceCash: numOrNull(draft.priceCash),
    advertisedPricePoints: numOrNull(draft.pricePoints),
    rateNotes: blank(draft.rateNotes),
    refundability: draft.refundability,
    cancelBy: draft.cancelDate ? (draft.cancelTime ? `${draft.cancelDate}T${draft.cancelTime}` : draft.cancelDate) : null,
    cancellationPolicy: blank(draft.cancellationPolicy),
    travelerIds: draft.travelerIds,
    ...(draft.categoryEdited ? { categoryId: draft.categoryId } : {}),
  };
  if (!planned) {
    const dues = toDues(draft.price);
    if (usesPerPerson(draft)) {
      booking.dueLaterCash = dues.dueLaterCash;
      booking.dueLaterNotes = dues.dueLaterNotes;
      booking.journeyPrices = gridPayload(draft.grid);
    } else {
      Object.assign(booking, dues);
      booking.journeyPrices = [];
    }
  }
  return {
    elementType: 'activity' as const,
    name: draft.name.trim(),
    notes: blank(draft.notes),
    typeSpecificData: {
      kind: draft.kind,
      startDate: draft.startDate,
      startTime: blank(draft.startTime),
      endDate: blank(draft.endDate),
      endTime: blank(draft.endTime),
      durationValue: numOrNull(draft.durationValue),
      durationUnit: draft.durationValue.trim() ? draft.durationUnit : null,
      locationName: blank(draft.locationName),
      address: blank(draft.address),
      quantity: numOrNull(draft.quantity),
      sourceType: draft.sourceType,
      website: blank(draft.website),
    },
    booking,
  };
}

// Matches the server's defaults (ACTIVITY_DEFAULT_CATEGORY): by name among active custom categories.
const DEFAULT_CATEGORY_NAME: Record<ActivityKind, string> = {
  ticket: 'Tickets', tour: 'Activities / Entertainment', reservation: 'Food',
};

export function shownCategoryId(draft: ActivityDraft, categories: Pick<ExpenseCategory, 'id' | 'name' | 'systemKey' | 'archived'>[]): string | null {
  if (draft.categoryEdited) return draft.categoryId;
  const name = DEFAULT_CATEGORY_NAME[draft.kind].toLowerCase();
  return categories.find(c => !c.archived && !c.systemKey && c.name.toLowerCase() === name)?.id ?? null;
}
