// Rate used to estimate the USD value of a foreign-currency row that has none yet.
export interface RatedTransaction {
  currency: string;
  rate: number;
  /** YYYY-MM-DD */
  date: string;
  createdAt: string;
}

export interface EstimatedRate {
  rate: number;
  source: 'nearby' | 'trip';
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

// The same-currency row with an entered rate closest in date (earlier wins a tie), else the trip's estimate.
export function estimatedRateFor(
  currency: string, date: string, rated: RatedTransaction[], tripRates: Map<string, number>,
): EstimatedRate | null {
  const target = dayNumber(date);
  let best: RatedTransaction | null = null;
  let bestDistance = Infinity;
  for (const r of rated) {
    if (r.currency !== currency) continue;
    const distance = Math.abs(dayNumber(r.date) - target);
    const earlier = best !== null && (r.date < best.date || (r.date === best.date && r.createdAt < best.createdAt));
    if (distance < bestDistance || (distance === bestDistance && earlier)) {
      best = r;
      bestDistance = distance;
    }
  }
  if (best) return { rate: best.rate, source: 'nearby' };
  const trip = tripRates.get(currency);
  return trip !== undefined ? { rate: trip, source: 'trip' } : null;
}
