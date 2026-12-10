// client/src/utils/entryCurrency.ts
import { TripTransaction } from '../types/trip';

// Currency a new manual expense or withdrawal opens in: the most recently created manual row's,
// else the trip default, else USD.
export function entryCurrency(rows: TripTransaction[], tripDefault: string | null | undefined): string {
  let latest: TripTransaction | null = null;
  for (const r of rows) {
    if (r.bookingId) continue;
    if (!latest || r.createdAt >= latest.createdAt) latest = r;
  }
  if (latest) return latest.foreignCurrency ?? 'USD';
  return tripDefault || 'USD';
}

export interface CashRateHint {
  rate: number;
  /** Date of the withdrawal the rate comes from; null = the starting-cash rate. */
  date: string | null;
}

const usable = (w: TripTransaction, currency: string) =>
  w.kind === 'withdrawal' && w.withdrawalMode === 'track' && w.foreignCurrency === currency
  && w.rateSource === 'entered' && w.exchangeRate !== null;

// The rate the server will price a Cash-paid `currency` row at (same order as server/utils/cashRate.ts).
export function cashRateHint(
  rows: TripTransaction[], currency: string, date: string, startRate: number | null = null,
): CashRateHint | null {
  let before: TripTransaction | null = null;
  let after: TripTransaction | null = null;
  for (const w of rows) {
    if (!usable(w, currency)) continue;
    if (w.transactionDate <= date) {
      const later = !before || w.transactionDate > before.transactionDate
        || (w.transactionDate === before.transactionDate && w.createdAt >= before.createdAt);
      if (later) before = w;
    } else {
      const earlier = !after || w.transactionDate < after.transactionDate
        || (w.transactionDate === after.transactionDate && w.createdAt < after.createdAt);
      if (earlier) after = w;
    }
  }
  const pick = before ?? after;
  if (pick) return { rate: pick.exchangeRate as number, date: pick.transactionDate };
  return startRate ? { rate: startRate, date: null } : null;
}
