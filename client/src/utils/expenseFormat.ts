// client/src/utils/expenseFormat.ts
import { RefundStatus, TripTransaction } from '../types/trip';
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

/** "Dec 14" */
export function monthDay(ymd: string): string {
  const [y, m, d] = parts(ymd);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const REFUND_SUFFIX: Record<RefundStatus, string> = { none: '', expected: ' (refund expected)', refunded: ' (refunded)' };
const refundSuffix = (status: RefundStatus | undefined) => REFUND_SUFFIX[status ?? 'none'];

type ForeignParts = Pick<TripTransaction,
  'foreignCurrency' | 'foreignAmount' | 'exchangeRate' | 'amountCash' | 'fxFeeCash' | 'otherFeesCash' | 'otherFeesLabel'>
  & Partial<Pick<TripTransaction, 'usdPending' | 'bankFeeCash' | 'fxFeeRefund' | 'bankFeeRefund' | 'estimatedRate' | 'estimatedUsd'>>;

// "€12.50 @ 1.0824 = $13.53 + $0.41 FX fee (refund expected) + $5.00 ATM fee"; zero parts are left out, and so is
// the $0 of a USD-pending row; null when there is nothing to add.
export function foreignLine(t: ForeignParts): string | null {
  const out: string[] = [];
  if (t.foreignCurrency && t.foreignAmount != null && t.exchangeRate != null) {
    out.push(`${formatCurrency(t.foreignAmount, t.foreignCurrency)} @ ${t.exchangeRate} = ${formatMoney(Math.abs(t.amountCash))}`);
  } else if (t.usdPending && t.foreignCurrency && t.foreignAmount != null && t.estimatedRate != null && t.estimatedUsd != null) {
    // Without an estimate the amount column already shows the receipt amount.
    out.push(`${formatCurrency(t.foreignAmount, t.foreignCurrency)} @ ≈${t.estimatedRate} = ≈${formatMoney(t.estimatedUsd)}`);
  }
  const fees: string[] = [];
  if (t.fxFeeCash) fees.push(`${formatMoney(t.fxFeeCash)} FX fee${refundSuffix(t.fxFeeRefund)}`);
  if (t.bankFeeCash) fees.push(`${formatMoney(t.bankFeeCash)} bank fee${refundSuffix(t.bankFeeRefund)}`);
  if (t.otherFeesCash) fees.push(`${formatMoney(t.otherFeesCash)} ${t.otherFeesLabel || 'other fees'}`);
  if (fees.length === 0) return out[0] ?? null;
  if (out.length === 0 && !t.usdPending) out.push(formatMoney(Math.abs(t.amountCash)));
  return [...out, ...fees].join(' + ');
}

// A tracked withdrawal: "+SGD 200.00 cash · ATM fee SGD 5.00 (refund expected) · $2.00 bank fee".
export function withdrawalLine(t: TripTransaction): string {
  const currency = t.foreignCurrency ?? 'USD';
  const out = [`+${formatCurrency(t.foreignAmount ?? t.amountCash, currency)} cash`];
  if (t.atmFeeForeign) out.push(`ATM fee ${formatCurrency(t.atmFeeForeign, currency)}${refundSuffix(t.atmFeeRefund)}`);
  if (t.bankFeeCash) out.push(`${formatMoney(t.bankFeeCash)} bank fee${refundSuffix(t.bankFeeRefund)}`);
  if (t.fxFeeCash) out.push(`${formatMoney(t.fxFeeCash)} FX fee${refundSuffix(t.fxFeeRefund)}`);
  if (t.otherFeesCash) out.push(`${formatMoney(t.otherFeesCash)} ${t.otherFeesLabel || 'other fees'}`);
  return out.join(' · ');
}

// A linked tip, as shown on its expense's form: "↳ Tip SGD 3.00 · Dec 14".
export function tipLine(t: TripTransaction): string {
  return `↳ Tip ${formatCurrency(t.foreignAmount ?? t.amountCash, t.foreignCurrency ?? 'USD')} · ${monthDay(t.transactionDate)}`;
}
