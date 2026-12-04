// client/src/utils/foreignDefaults.ts
import { TripTransaction } from '../types/trip';

const newestFirst = (rows: TripTransaction[]) =>
  [...rows].sort((a, b) => b.transactionDate.localeCompare(a.transactionDate) || b.createdAt.localeCompare(a.createdAt));

/** Most recent foreign currency used on the trip, to preselect in the panel. */
export function defaultForeignCurrency(rows: TripTransaction[]): string | null {
  return newestFirst(rows).find(r => r.foreignCurrency)?.foreignCurrency ?? null;
}

/** Rate of the most recent tracked withdrawal in `currency`: cash bought then is spent at that rate. */
export function cashWithdrawalRate(rows: TripTransaction[], currency: string): number | null {
  if (!currency) return null;
  const match = newestFirst(rows).find(r =>
    r.kind === 'withdrawal' && r.withdrawalMode === 'track' && r.foreignCurrency === currency && r.exchangeRate != null);
  return match?.exchangeRate ?? null;
}
