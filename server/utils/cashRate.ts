// A tracked withdrawal's rate: cash bought then is spent at that rate.
export interface WithdrawalRate {
  currency: string;
  rate: number;
  /** YYYY-MM-DD */
  date: string;
  createdAt: string;
}

export interface CashRate {
  rate: number;
  /** Date of the withdrawal it came from; null for a starting-cash rate. */
  date: string | null;
}

// Spec §1.3: latest withdrawal on or before `date`, else the earliest after it, else the starting cash rate.
export function cashRateFor(
  currency: string, date: string, withdrawals: WithdrawalRate[], startRates: Map<string, number>,
): CashRate | null {
  let before: WithdrawalRate | null = null;
  let after: WithdrawalRate | null = null;
  for (const w of withdrawals) {
    if (w.currency !== currency) continue;
    if (w.date <= date) {
      if (!before || w.date > before.date || (w.date === before.date && w.createdAt >= before.createdAt)) before = w;
    } else if (!after || w.date < after.date || (w.date === after.date && w.createdAt < after.createdAt)) {
      after = w;
    }
  }
  const pick = before ?? after;
  if (pick) return { rate: pick.rate, date: pick.date };
  const start = startRates.get(currency);
  return start !== undefined ? { rate: start, date: null } : null;
}
