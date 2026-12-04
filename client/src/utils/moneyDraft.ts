// client/src/utils/moneyDraft.ts
import { TripTransaction } from '../types/trip';
import { Triad, round2, startTriad } from './transactionMath';

export interface MoneyDraft {
  /** `triad.usd` is the USD amount; foreign amount and rate complete it. */
  triad: Triad;
  /** ISO code, '' when none. */
  currency: string;
  fxFee: string;
  otherFees: string;
  otherFeesLabel: string;
  /** The "Foreign currency & fees" panel is expanded. */
  open: boolean;
}

export interface MoneyPayload {
  amountCash: number;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
}

const text = (n: number | null | undefined) => (n == null || n === 0 ? '' : String(n));
const num = (s: string) => (s.trim() === '' ? 0 : Number(s));

export function emptyMoney(): MoneyDraft {
  return { triad: startTriad(''), currency: '', fxFee: '', otherFees: '', otherFeesLabel: '', open: false };
}

export function hasForeignData(m: MoneyDraft): boolean {
  return Boolean(
    m.currency || m.triad.foreign.trim() || m.triad.rate.trim() || num(m.fxFee) || num(m.otherFees) || m.otherFeesLabel.trim(),
  );
}

// Amounts as the API returns them (refunds positive). The panel opens when there is anything in it.
export function moneyFromTransaction(t: TripTransaction): MoneyDraft {
  const m: MoneyDraft = {
    triad: startTriad(text(t.amountCash), text(t.foreignAmount), text(t.exchangeRate)),
    currency: t.foreignCurrency ?? '',
    fxFee: text(t.fxFeeCash),
    otherFees: text(t.otherFeesCash),
    otherFeesLabel: t.otherFeesLabel ?? '',
    open: false,
  };
  return { ...m, open: hasForeignData(m) };
}

export function clearForeign(m: MoneyDraft): MoneyDraft {
  return { ...emptyMoney(), triad: startTriad(m.triad.usd), open: m.open };
}

export function moneyError(m: MoneyDraft): string | null {
  const { foreign, rate } = m.triad;
  // A currency alone (e.g. auto-filled when the panel opened) is no foreign data; moneyPayload drops it.
  if ((foreign.trim() || rate.trim()) && !(m.currency && Number(foreign) > 0 && Number(rate) > 0)) {
    return 'Enter the currency, foreign amount and rate, or clear them';
  }
  if ([m.fxFee, m.otherFees].some(fee => fee.trim() !== '' && !(Number(fee) >= 0))) return 'Fees must be 0 or more';
  return null;
}

export function moneyPayload(m: MoneyDraft): MoneyPayload {
  const foreign = Boolean(m.currency && m.triad.foreign.trim() && m.triad.rate.trim());
  return {
    amountCash: round2(num(m.triad.usd)),
    foreignCurrency: foreign ? m.currency : null,
    foreignAmount: foreign ? Number(m.triad.foreign) : null,
    exchangeRate: foreign ? Number(m.triad.rate) : null,
    fxFeeCash: round2(num(m.fxFee)),
    otherFeesCash: round2(num(m.otherFees)),
    otherFeesLabel: m.otherFeesLabel.trim() || null,
  };
}
