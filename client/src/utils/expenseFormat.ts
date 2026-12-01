// client/src/utils/expenseFormat.ts
import { TripTransaction } from '../types/trip';
import { formatMoney } from './money';

export function formatCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function pointsLabel(points: number, programName: string | null): string {
  return `${points.toLocaleString('en-US')} ${programName ?? 'pts'}`;
}

const parts = (ymd: string) => ymd.split('-').map(Number);

/** "9/29" */
export function shortDate(ymd: string): string {
  const [, m, d] = parts(ymd);
  return m && d ? `${m}/${d}` : ymd;
}

/** "Tue, Sep 29" */
export function dayHeading(ymd: string): string {
  const [y, m, d] = parts(ymd);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

type ForeignParts = Pick<TripTransaction,
  'foreignCurrency' | 'foreignAmount' | 'exchangeRate' | 'amountCash' | 'fxFeeCash' | 'otherFeesCash' | 'otherFeesLabel'>;

// "€12.50 @ 1.0824 = $13.53 + $0.41 FX fee + $5.00 ATM fee"; parts that are zero are left out; null when nothing to add.
export function foreignLine(t: ForeignParts): string | null {
  const out: string[] = [];
  if (t.foreignCurrency && t.foreignAmount != null && t.exchangeRate != null) {
    out.push(`${formatCurrency(t.foreignAmount, t.foreignCurrency)} @ ${t.exchangeRate} = ${formatMoney(Math.abs(t.amountCash))}`);
  }
  const fees: string[] = [];
  if (t.fxFeeCash) fees.push(`${formatMoney(t.fxFeeCash)} FX fee`);
  if (t.otherFeesCash) fees.push(`${formatMoney(t.otherFeesCash)} ${t.otherFeesLabel || 'other fees'}`);
  if (fees.length === 0) return out[0] ?? null;
  if (out.length === 0) out.push(formatMoney(Math.abs(t.amountCash)));
  return [...out, ...fees].join(' + ');
}
