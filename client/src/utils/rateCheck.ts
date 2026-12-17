// client/src/utils/rateCheck.ts
import { TripTransaction } from '../types/trip';

/** A calculated rate this far from the trip's usual rate is flagged as a possible typo. */
export const RATE_DEVIATION_LIMIT = 0.2;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

// The trip's usual rate for `currency`: the median rate entered on other rows, else the trip's estimated rate.
export function referenceRate(rows: TripTransaction[], currency: string, excludeId?: string | null): number | null {
  const entered = rows
    .filter(r => r.id !== excludeId && r.foreignCurrency === currency && r.rateSource === 'entered' && (r.exchangeRate ?? 0) > 0)
    .map(r => r.exchangeRate as number);
  if (entered.length) return median(entered);
  const trip = rows.find(r => r.foreignCurrency === currency && r.estimatedRateSource === 'trip' && (r.estimatedRate ?? 0) > 0);
  return trip ? (trip.estimatedRate as number) : null;
}

// Warning text when `rate` is far from `reference`, else null.
export function rateWarning(rate: number, reference: number | null, currency: string): string | null {
  if (!(rate > 0) || reference === null || !(reference > 0)) return null;
  const deviation = Math.abs(rate - reference) / reference;
  if (deviation <= RATE_DEVIATION_LIMIT) return null;
  const inverted = Math.abs(rate * reference - 1) <= RATE_DEVIATION_LIMIT;
  const usual = Number(reference.toPrecision(4));
  return `This rate (${Number(rate.toPrecision(4))}) is ${Math.round(deviation * 100)}% away from your usual ${usual} USD per ${currency}. `
    + `Check the amounts${inverted ? ' (the rate looks inverted)' : ''}.`;
}
