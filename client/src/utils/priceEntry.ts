import { BookingMoneyFields, FirstTransactionPayload } from '../types/trip';
import { dueTotals } from './dues';
import { formatPrice } from './flightRows';
import { formatMoney } from './money';

// "What you'll pay", typed the way the site or hotel states it. The total is due at booking + due at check-in.
export interface PriceEntryValue {
  atBookingCash: string;
  atBookingPoints: string;
  atCheckInCash: string;
  checkInNotes: string;
}

export interface Dues {
  dueAtBookingCash: number | null;
  dueAtBookingPoints: number | null;
  dueLaterCash: number | null;
  dueLaterNotes: string | null;
}

export function emptyPriceEntry(): PriceEntryValue {
  return { atBookingCash: '', atBookingPoints: '', atCheckInCash: '', checkInNotes: '' };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const str = (n: number | null | undefined) => (n == null ? '' : String(n));

function parse(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const cash = (v: string) => {
  const n = parse(v);
  return n == null ? null : round2(n);
};

// Blank → null; no amount is derived from another.
export function toDues(v: PriceEntryValue): Dues {
  return {
    dueAtBookingCash: cash(v.atBookingCash),
    dueAtBookingPoints: parse(v.atBookingPoints),
    dueLaterCash: cash(v.atCheckInCash),
    dueLaterNotes: v.checkInNotes.trim() || null,
  };
}

export function fromDues(b: BookingMoneyFields): PriceEntryValue {
  return {
    atBookingCash: str(b.dueAtBookingCash),
    atBookingPoints: str(b.dueAtBookingPoints),
    atCheckInCash: str(b.dueLaterCash),
    checkInNotes: b.dueLaterNotes ?? '',
  };
}

export function validatePriceEntry(v: PriceEntryValue): string | null {
  for (const s of [v.atBookingCash, v.atCheckInCash]) {
    if (s.trim()) {
      const n = Number(s);
      if (!Number.isFinite(n) || n < 0) return 'Amounts must be 0 or more';
    }
  }
  if (v.atBookingPoints.trim()) {
    const n = Number(v.atBookingPoints);
    if (!Number.isInteger(n) || n < 0) return 'Points must be a whole number, 0 or more';
  }
  return null;
}

type DueLineFields = Pick<BookingMoneyFields, 'dueAtBookingCash' | 'dueAtBookingPoints' | 'dueLaterCash' | 'dueLaterNotes'>;

// "Total … · At booking … · At check-in … (note)"; empty when no due field is set.
export function duesLine(d: DueLineFields, { withTotal = false }: { withTotal?: boolean } = {}): string {
  const totals = dueTotals(d);
  if (!totals) return '';
  const atBooking = formatPrice(d.dueAtBookingCash, d.dueAtBookingPoints);
  return [
    withTotal ? `Total ${formatPrice(totals.cash, totals.points) || formatMoney(0)}` : '',
    atBooking ? `At booking ${atBooking}` : '',
    d.dueLaterCash ? `At check-in ${formatMoney(d.dueLaterCash)}${d.dueLaterNotes ? ` (${d.dueLaterNotes})` : ''}` : '',
  ].filter(Boolean).join(' · ');
}

export function hasDueAtBooking(v: PriceEntryValue): boolean {
  if (validatePriceEntry(v)) return false;
  const d = toDues(v);
  return (d.dueAtBookingCash ?? 0) > 0 || (d.dueAtBookingPoints ?? 0) > 0;
}

export function dueAtBookingLabel(v: PriceEntryValue): string {
  const d = toDues(v);
  return formatPrice(d.dueAtBookingCash, d.dueAtBookingPoints);
}

export function todayLocal(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// "Also record payment" state used while creating a booked booking.
export interface FirstPaymentDraft {
  enabled: boolean;
  transactionDate: string;
  paymentMethodId: string | null;
  amountCash: string;
  amountPoints: string;
  /** False → the amounts follow the due at booking. */
  amountEdited: boolean;
}

// The part of a booking's dues that "Also record payment" follows.
export interface DueAtBooking {
  dueAtBookingCash: number | null;
  dueAtBookingPoints: number | null;
}

export function emptyFirstPayment(now: Date = new Date()): FirstPaymentDraft {
  return { enabled: true, transactionDate: todayLocal(now), paymentMethodId: null, amountCash: '', amountPoints: '', amountEdited: false };
}

export function firstTransactionPayload(first: FirstPaymentDraft, price: PriceEntryValue): FirstTransactionPayload | undefined {
  if (!first.enabled || !hasDueAtBooking(price)) return undefined;
  return { transactionDate: first.transactionDate || todayLocal(), paymentMethodId: first.paymentMethodId };
}

// Same as firstTransactionPayload, for dues computed elsewhere (e.g. the flight price grid).
export function firstTransactionForDues(
  first: FirstPaymentDraft,
  dues: { dueAtBookingCash: number | null; dueAtBookingPoints: number | null },
): FirstTransactionPayload | undefined {
  if (!first.enabled || !((dues.dueAtBookingCash ?? 0) > 0 || (dues.dueAtBookingPoints ?? 0) > 0)) return undefined;
  return { transactionDate: first.transactionDate || todayLocal(), paymentMethodId: first.paymentMethodId };
}

const shownDue = (n: number | null) => (n != null && n > 0 ? String(n) : '');

// What the amount fields show: the typed amounts, or the due at booking while not edited.
export function firstPaymentAmounts(first: FirstPaymentDraft, dues: DueAtBooking): { cash: string; points: string } {
  if (first.amountEdited) return { cash: first.amountCash, points: first.amountPoints };
  return { cash: shownDue(dues.dueAtBookingCash), points: shownDue(dues.dueAtBookingPoints) };
}

// Same rules and messages as the server's parseFirstTransaction; blank amounts count as 0.
export function validateFirstPayment(first: FirstPaymentDraft): string | null {
  if (!first.enabled || !first.amountEdited) return null;
  const cashText = first.amountCash.trim();
  const pointsText = first.amountPoints.trim();
  const typedCash = cashText ? Number(cashText) : 0;
  const amountPoints = pointsText ? Number(pointsText) : 0;
  if (!Number.isFinite(typedCash) || typedCash < 0) return 'Payment amount must be 0 or more';
  if (!Number.isInteger(amountPoints) || amountPoints < 0) return 'Payment points must be a whole number, 0 or more';
  if (round2(typedCash) === 0 && amountPoints === 0) return 'Enter a payment amount';
  return null;
}

// The `firstTransaction` to send, or undefined. Typed amounts are sent as given; otherwise the amounts are left out
// (the server records the due at booking) and nothing is sent when nothing is due at booking.
export function firstTransactionFor(first: FirstPaymentDraft, dues: DueAtBooking): FirstTransactionPayload | undefined {
  if (!first.enabled) return undefined;
  const base = { transactionDate: first.transactionDate || todayLocal(), paymentMethodId: first.paymentMethodId };
  if (first.amountEdited) {
    if (validateFirstPayment(first)) return undefined;
    const amountCash = first.amountCash.trim() ? round2(Number(first.amountCash)) : 0;
    const amountPoints = first.amountPoints.trim() ? Number(first.amountPoints) : 0;
    return { ...base, amountCash, amountPoints };
  }
  return (dues.dueAtBookingCash ?? 0) > 0 || (dues.dueAtBookingPoints ?? 0) > 0 ? base : undefined;
}
