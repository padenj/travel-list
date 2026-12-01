// client/src/utils/transactionMath.ts
import { TransactionKind, WithdrawalMode } from '../types/trip';

export type TriadField = 'foreign' | 'rate' | 'usd';

/** Foreign amount, rate (USD per unit) and USD amount as typed. `sources` = the two most recently edited, oldest first. */
export interface Triad {
  foreign: string;
  rate: string;
  usd: string;
  sources: TriadField[];
}

const FIELDS: TriadField[] = ['foreign', 'rate', 'usd'];

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

const positive = (s: string): number | null => {
  const n = Number(s);
  return s.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

// A saved foreign triple counts as foreign + rate (so a new USD amount recomputes the rate);
// otherwise a typed USD amount is the only source.
export function startTriad(usd: string, foreign = '', rate = ''): Triad {
  if (foreign.trim() && rate.trim()) return { foreign, rate, usd, sources: ['rate', 'foreign'] };
  return { foreign, rate, usd, sources: usd.trim() ? ['usd'] : [] };
}

/** The field derived from the two sources, once there are two. */
export function computedField(t: Triad): TriadField | null {
  if (t.sources.length < 2) return null;
  return FIELDS.find(f => !t.sources.includes(f)) ?? null;
}

export function editTriad(t: Triad, field: TriadField, value: string): Triad {
  const sources = [...t.sources.filter(f => f !== field), field].slice(-2);
  const next: Triad = { ...t, [field]: value, sources };
  const target = computedField(next);
  if (!target || sources.some(f => positive(next[f]) === null)) return next;
  const foreign = positive(next.foreign);
  const rate = positive(next.rate);
  const usd = positive(next.usd);
  if (target === 'usd') next.usd = round2(foreign! * rate!).toFixed(2);
  if (target === 'rate') {
    const computed = round6(usd! / foreign!);
    next.rate = computed > 0 ? String(computed) : '';
  }
  if (target === 'foreign') next.foreign = round2(usd! / rate!).toFixed(2);
  return next;
}

interface CostInput {
  kind: TransactionKind;
  /** As shown: refunds positive. */
  amountCash: number;
  fxFeeCash: number;
  otherFeesCash: number;
  withdrawalMode: WithdrawalMode | null;
}

// Spec §1.5: amount + fees; a tracked withdrawal costs only its fees; a refund subtracts.
export function transactionCost(t: CostInput): number {
  const base = t.kind === 'withdrawal' && t.withdrawalMode === 'track' ? 0 : t.amountCash;
  const sign = t.kind === 'refund' ? -1 : 1;
  return round2(sign * base + t.fxFeeCash + t.otherFeesCash);
}
