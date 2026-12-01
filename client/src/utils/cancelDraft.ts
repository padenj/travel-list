import { Booking, CancelPayload } from '../types/trip';
import { formatPrice } from './flightRows';
import { formatMoney } from './money';
import { PickerValue, paymentMethodPayload } from './pickerValue';
import { todayLocal } from './priceEntry';

export interface CancelDraft {
  cancelledAt: string;
  noRefund: boolean;
  refundCash: string;
  refundPoints: string;
  /** Blank = the cancellation date. */
  refundDate: string;
  paymentMethod: PickerValue;
  notes: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: string) => (v.trim() ? Number(v) : 0);

export function cancelDraftFor(booking: Booking, now: Date = new Date()): CancelDraft {
  const cash = Math.max(0, booking.actualTotalCash);
  const points = Math.max(0, booking.actualTotalPoints);
  return {
    cancelledAt: todayLocal(now),
    noRefund: cash === 0 && points === 0,
    refundCash: cash ? String(cash) : '',
    refundPoints: points ? String(points) : '',
    refundDate: '',
    paymentMethod: null,
    notes: '',
  };
}

export function validateCancelDraft(draft: CancelDraft, booking: Booking): string | null {
  if (!draft.cancelledAt) return 'Cancellation date is required';
  if (draft.noRefund) return null;
  const cash = num(draft.refundCash);
  const points = num(draft.refundPoints);
  if (!Number.isFinite(cash) || cash < 0 || !Number.isFinite(points) || points < 0) return 'Refund amounts must be 0 or more';
  if (!Number.isInteger(points)) return 'Refund points must be a whole number';
  if (cash === 0 && points === 0) return 'Enter a refund amount or tick "No refund yet"';
  if (cash > booking.actualTotalCash + 0.005 || points > booking.actualTotalPoints) return 'Refund is more than was paid';
  return null;
}

export function cancelPayload(draft: CancelDraft): CancelPayload {
  if (draft.noRefund) return { cancelledAt: draft.cancelledAt, refund: null };
  return {
    cancelledAt: draft.cancelledAt,
    refund: {
      amountCash: num(draft.refundCash),
      amountPoints: num(draft.refundPoints),
      transactionDate: draft.refundDate || draft.cancelledAt,
      ...paymentMethodPayload(draft.paymentMethod),
      notes: draft.notes.trim() || null,
    },
  };
}

// "Paid $480.00 · Refund $460.00 · Fee $20.00"
export function feeLine(draft: CancelDraft, booking: Booking): string {
  const refundCash = draft.noRefund ? 0 : num(draft.refundCash) || 0;
  const refundPoints = draft.noRefund ? 0 : num(draft.refundPoints) || 0;
  const paid = formatPrice(booking.actualTotalCash, booking.actualTotalPoints) || formatMoney(0);
  const refund = formatPrice(refundCash, refundPoints) || formatMoney(0);
  const fee = formatPrice(round2(booking.actualTotalCash - refundCash), booking.actualTotalPoints - refundPoints) || formatMoney(0);
  return `Paid ${paid} · Refund ${refund} · Fee ${fee}`;
}
