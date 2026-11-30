export interface FirstTransaction {
  transactionDate: string;
  paymentMethodId: string | null;
  amountCash: number;
  amountPoints: number;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// `body` is the request's `firstTransaction`; `dues` is the booking body it belongs to.
// Returns { value: null } when no first transaction was requested.
// When `amountCash` or `amountPoints` is present the payment uses those amounts (missing/null parts are 0);
// otherwise it pays the booking's due at booking.
export function parseFirstTransaction(
  body: unknown,
  dues: { dueAtBookingCash?: unknown; dueAtBookingPoints?: unknown },
): { value: FirstTransaction | null; error?: string } {
  if (body === undefined || body === null) return { value: null };
  if (typeof body !== 'object') return { value: null, error: 'firstTransaction must be an object' };
  const { transactionDate, paymentMethodId, amountCash: rawCash, amountPoints: rawPoints } = body as Record<string, unknown>;
  if (typeof transactionDate !== 'string' || !DATE_RE.test(transactionDate)) {
    return { value: null, error: 'Payment date must be YYYY-MM-DD' };
  }
  if (paymentMethodId !== undefined && paymentMethodId !== null && typeof paymentMethodId !== 'string') {
    return { value: null, error: 'Unknown payment method' };
  }
  const method = (paymentMethodId as string | null | undefined) ?? null;

  if (rawCash !== undefined || rawPoints !== undefined) {
    const amountCash = rawCash ?? 0;
    const amountPoints = rawPoints ?? 0;
    if (typeof amountCash !== 'number' || !Number.isFinite(amountCash) || amountCash < 0) {
      return { value: null, error: 'Payment amount must be 0 or more' };
    }
    if (typeof amountPoints !== 'number' || !Number.isInteger(amountPoints) || amountPoints < 0) {
      return { value: null, error: 'Payment points must be a whole number, 0 or more' };
    }
    if (amountCash === 0 && amountPoints === 0) return { value: null, error: 'Enter a payment amount' };
    return { value: { transactionDate, paymentMethodId: method, amountCash, amountPoints } };
  }

  const amountCash = typeof dues.dueAtBookingCash === 'number' ? dues.dueAtBookingCash : 0;
  const amountPoints = typeof dues.dueAtBookingPoints === 'number' ? dues.dueAtBookingPoints : 0;
  if (amountCash === 0 && amountPoints === 0) return { value: null, error: 'Nothing is due at booking' };
  return { value: { transactionDate, paymentMethodId: method, amountCash, amountPoints } };
}
