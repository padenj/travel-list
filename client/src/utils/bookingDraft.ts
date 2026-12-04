import { Booking, Refundability, StayBookingPayload } from '../types/trip';
import { PickerValue, loyaltyProgramPayload, pickerFromId } from './pickerValue';
import { PriceEntryValue, emptyPriceEntry, fromDues, priceEntryWithoutPoints, toDues, validatePriceEntry } from './priceEntry';
import { hasPoints } from './pointsToggle';

export interface CouponDraft { code: string; savingsCash: string; savingsPoints: string; notes: string }

// The booking half of a stay or car rental form: where it was booked, the quote, what you'll pay and cancellation.
export interface BookingDraft {
  bookingSite: string;
  siteItineraryNumber: string;
  confirmationNumber: string;
  loyaltyProgram: PickerValue;
  rateCash: string;
  ratePoints: string;
  priceCash: string;
  pricePoints: string;
  rateNotes: string;
  price: PriceEntryValue;
  refundability: Refundability | null;
  cancelDate: string;
  cancelTime: string;
  cancellationPolicy: string;
  coupons: CouponDraft[];
}

export function emptyBookingDraft(): BookingDraft {
  return {
    bookingSite: '', siteItineraryNumber: '', confirmationNumber: '', loyaltyProgram: null,
    rateCash: '', ratePoints: '', priceCash: '', pricePoints: '', rateNotes: '',
    price: emptyPriceEntry(),
    refundability: null, cancelDate: '', cancelTime: '', cancellationPolicy: '', coupons: [],
  };
}

export function bookingDraftHasPoints(d: BookingDraft): boolean {
  return hasPoints(d.ratePoints, d.pricePoints, d.price.atBookingPoints, ...d.coupons.map(c => c.savingsPoints));
}

export function bookingDraftWithoutPoints<D extends BookingDraft>(d: D): D {
  return {
    ...d,
    ratePoints: '',
    pricePoints: '',
    price: priceEntryWithoutPoints(d.price),
    coupons: d.coupons.map(c => ({ ...c, savingsPoints: '' })),
  };
}

const str = (v: number | string | null | undefined) => (v == null ? '' : String(v));

export function bookingDraftFrom(booking: Booking | null | undefined): BookingDraft {
  const b = booking ?? null;
  const cancelBy = b?.cancelBy ?? '';
  return {
    bookingSite: b?.bookingSite ?? '', siteItineraryNumber: b?.siteItineraryNumber ?? '',
    confirmationNumber: b?.confirmationNumber ?? '', loyaltyProgram: pickerFromId(b?.loyaltyProgramId),
    rateCash: str(b?.advertisedRateCash), ratePoints: str(b?.advertisedRatePoints),
    priceCash: str(b?.advertisedPriceCash), pricePoints: str(b?.advertisedPricePoints),
    rateNotes: b?.rateNotes ?? '',
    price: b ? fromDues(b) : emptyPriceEntry(),
    refundability: b?.refundability ?? null,
    cancelDate: cancelBy.slice(0, 10), cancelTime: cancelBy.length > 10 ? cancelBy.slice(11, 16) : '',
    cancellationPolicy: b?.cancellationPolicy ?? '',
    coupons: (b?.coupons ?? []).map(c => ({ code: c.code, savingsCash: str(c.savingsCash), savingsPoints: str(c.savingsPoints), notes: c.notes ?? '' })),
  };
}

function num(v: string): number | null | 'invalid' {
  if (!v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 'invalid';
}

const badPoints = (v: string) => {
  const n = num(v);
  return n === 'invalid' || (typeof n === 'number' && !Number.isInteger(n));
};

// A planned element hides "What you'll pay" and the cancellation fields, so they aren't validated.
export function validateBookingDraft(draft: BookingDraft, status?: 'planned' | 'booked'): string | null {
  for (const v of [draft.rateCash, draft.priceCash]) {
    if (num(v) === 'invalid') return 'Amounts must be 0 or more';
  }
  for (const v of [draft.ratePoints, draft.pricePoints]) {
    if (badPoints(v)) return 'Points must be a whole number, 0 or more';
  }
  if (status !== 'planned') {
    const priceProblem = validatePriceEntry(draft.price);
    if (priceProblem) return priceProblem;
  }
  if (status !== 'planned' && draft.cancelTime && !draft.cancelDate) return 'Add a cancel-by date for the time';
  for (const c of draft.coupons) {
    if (!c.code.trim()) return 'Coupon code is required';
    if (num(c.savingsCash) === 'invalid') return 'Coupon savings must be a number';
    if (badPoints(c.savingsPoints)) return 'Coupon points must be a whole number';
  }
  return null;
}

/** Trimmed text, or null when blank. */
export const textOrNull = (v: string) => (v.trim() ? v.trim() : null);
const numOrNull = (v: string) => { const n = num(v); return typeof n === 'number' ? n : null; };

// `status` is only sent when given; a planned element drops the fields its form hides.
export function bookingPayload(draft: BookingDraft, status?: 'planned' | 'booked'): StayBookingPayload {
  const booking: StayBookingPayload = {
    bookingSite: textOrNull(draft.bookingSite),
    siteItineraryNumber: textOrNull(draft.siteItineraryNumber),
    confirmationNumber: textOrNull(draft.confirmationNumber),
    ...loyaltyProgramPayload(draft.loyaltyProgram),
    advertisedRateCash: numOrNull(draft.rateCash),
    advertisedRatePoints: numOrNull(draft.ratePoints),
    advertisedPriceCash: numOrNull(draft.priceCash),
    advertisedPricePoints: numOrNull(draft.pricePoints),
    rateNotes: textOrNull(draft.rateNotes),
    ...toDues(draft.price),
    refundability: draft.refundability,
    cancelBy: draft.cancelDate ? (draft.cancelTime ? `${draft.cancelDate}T${draft.cancelTime}` : draft.cancelDate) : null,
    cancellationPolicy: textOrNull(draft.cancellationPolicy),
    coupons: draft.coupons.map(c => ({
      code: c.code.trim(), savingsCash: numOrNull(c.savingsCash), savingsPoints: numOrNull(c.savingsPoints), notes: textOrNull(c.notes),
    })),
  };
  if (status === 'planned') {
    Object.assign(booking, {
      bookingSite: null, siteItineraryNumber: null, confirmationNumber: null,
      refundability: null, cancelBy: null, cancellationPolicy: null,
    });
    booking.loyaltyProgramId = null;
    delete booking.loyaltyProgramName;
    // "What you'll pay" is not shown for a planned element; leave any stored dues untouched.
    delete booking.dueAtBookingCash;
    delete booking.dueAtBookingPoints;
    delete booking.dueLaterCash;
    delete booking.dueLaterNotes;
  }
  if (status) booking.status = status;
  return booking;
}
