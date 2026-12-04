import { readRef } from './refs';

export interface RefundInput {
  amountCash: number;
  amountPoints: number;
  transactionDate: string;
  paymentMethodId: string | null;
  paymentMethodName?: string;
  notes: string | null;
}

export interface CancelInput {
  cancelledAt: string;
  refund: RefundInput | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Parses `{ cancelledAt, refund? }`. Refund amounts are positive; the refund date defaults to `cancelledAt`.
export function parseCancelInput(body: unknown): { value: CancelInput | null; error?: string } {
  const fail = (error: string) => ({ value: null, error });
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Cancellation must be an object');
  const { cancelledAt, refund } = body as Record<string, unknown>;
  if (typeof cancelledAt !== 'string' || !DATE_RE.test(cancelledAt)) return fail('Cancellation date must be YYYY-MM-DD');
  if (refund === undefined || refund === null) return { value: { cancelledAt, refund: null } };
  if (typeof refund !== 'object' || Array.isArray(refund)) return fail('refund must be an object');

  const r = refund as Record<string, unknown>;
  const amountCash = r.amountCash ?? 0;
  const amountPoints = r.amountPoints ?? 0;
  if (typeof amountCash !== 'number' || !Number.isFinite(amountCash) || amountCash < 0
    || typeof amountPoints !== 'number' || !Number.isInteger(amountPoints) || amountPoints < 0) {
    return fail('Refund amounts must be 0 or more');
  }
  if (amountCash === 0 && amountPoints === 0) return fail('Refund must have a cash or points amount');
  const transactionDate = r.transactionDate ?? cancelledAt;
  if (typeof transactionDate !== 'string' || !DATE_RE.test(transactionDate)) return fail('Refund date must be YYYY-MM-DD');
  const ref = readRef(r, 'paymentMethod');
  if (ref.error) return fail(ref.error);
  const paymentMethodId = ref.ref && 'id' in ref.ref ? ref.ref.id : null;
  const methodName = ref.ref && 'name' in ref.ref ? { paymentMethodName: ref.ref.name } : {};
  const notes = r.notes ?? null;
  if (notes !== null && typeof notes !== 'string') return fail('notes must be a string');

  return { value: { cancelledAt, refund: { amountCash, amountPoints, transactionDate, paymentMethodId, ...methodName, notes } } };
}
