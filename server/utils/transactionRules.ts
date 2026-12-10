export type TransactionKind = 'payment' | 'refund' | 'expense' | 'withdrawal';
export type WithdrawalMode = 'track' | 'spend';
export type RefundStatus = 'none' | 'expected' | 'refunded';
export const REFUND_STATUSES: readonly RefundStatus[] = ['none', 'expected', 'refunded'];

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

// A transaction's money fields as the user sees them (refund amounts positive).
export interface MoneyFields {
  kind: TransactionKind;
  amountCash: number;
  amountPoints: number;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
  withdrawalMode: WithdrawalMode | null;
  /** USD. */
  bankFeeCash: number;
  /** Withdrawals only, in the row's currency. */
  atmFeeForeign: number | null;
  /** Expenses only, informational, in the row's currency. */
  includedTip: number | null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isManual = (kind: TransactionKind) => kind === 'expense' || kind === 'withdrawal';
const TRIPLE = 'Enter the foreign currency, amount and exchange rate together';

// Returns an error message, or null when the fields are consistent (trip-expenses spec §1.1, receipt-first spec §1.2).
export function moneyError(m: MoneyFields): string | null {
  if (!isNum(m.amountCash)) return 'Amount must be a number';
  if (!Number.isInteger(m.amountPoints)) return 'Points must be a whole number';
  if (m.kind === 'refund' && (m.amountCash < 0 || m.amountPoints < 0)) return 'Refund amounts must be 0 or more';
  if (isManual(m.kind) && (m.amountCash < 0 || m.amountPoints < 0)) return 'Amounts must be 0 or more';
  // USD pending: a manual row with a foreign amount whose rate is not known yet.
  const pending = isManual(m.kind) && m.foreignCurrency !== null && isNum(m.foreignAmount) && m.foreignAmount > 0 && m.exchangeRate === null;
  if (m.kind === 'withdrawal') {
    if (m.amountPoints !== 0) return 'A cash withdrawal has no points';
    if (!(m.amountCash > 0) && !pending) return 'Enter the amount withdrawn';
    if (m.withdrawalMode !== 'track' && m.withdrawalMode !== 'spend') return "withdrawalMode must be 'track' or 'spend'";
  } else {
    if (m.withdrawalMode !== null) return 'Only a cash withdrawal has a withdrawal mode';
    if (m.amountCash === 0 && m.amountPoints === 0 && !pending) return 'Transaction must have a non-zero amountCash or amountPoints';
  }
  if (![m.fxFeeCash, m.otherFeesCash, m.bankFeeCash].every(f => isNum(f) && f >= 0)) return 'Fees must be 0 or more';
  if (m.atmFeeForeign !== null) {
    if (m.kind !== 'withdrawal') return 'Only a cash withdrawal has an ATM fee';
    if (!isNum(m.atmFeeForeign) || m.atmFeeForeign < 0) return 'Fees must be 0 or more';
  }
  if (m.includedTip !== null) {
    if (m.kind !== 'expense') return 'Only an expense has a tip';
    if (!isNum(m.includedTip) || m.includedTip < 0) return 'Tip must be 0 or more';
  }
  if (m.otherFeesLabel !== null && m.otherFeesLabel.length > 60) return 'Fee label must be 60 characters or fewer';

  if (isManual(m.kind)) {
    if ((m.foreignCurrency === null) !== (m.foreignAmount === null)) return TRIPLE;
    if (m.foreignCurrency === null) return m.exchangeRate === null ? null : TRIPLE;
    if (!/^[A-Z]{3}$/.test(m.foreignCurrency)) return 'Currency must be a 3-letter code';
    if (!isNum(m.foreignAmount) || m.foreignAmount <= 0) return 'Foreign amount must be more than 0';
    if (m.exchangeRate === null) return m.amountCash === 0 ? null : TRIPLE;
  } else {
    const setCount = [m.foreignCurrency, m.foreignAmount, m.exchangeRate].filter(v => v !== null).length;
    if (setCount === 0) return null;
    if (setCount !== 3) return TRIPLE;
    if (!/^[A-Z]{3}$/.test(m.foreignCurrency!)) return 'Currency must be a 3-letter code';
    if (!isNum(m.foreignAmount) || m.foreignAmount <= 0) return 'Foreign amount must be more than 0';
  }
  if (!isNum(m.exchangeRate) || m.exchangeRate <= 0) return 'Exchange rate must be more than 0';
  // Foreign amounts are recorded to cents, so the product can drift by up to half a cent of foreign currency.
  const tolerance = 0.01 + m.foreignAmount! * 0.000001 + 0.005 * m.exchangeRate;
  if (Math.abs(Math.abs(m.amountCash) - m.foreignAmount! * m.exchangeRate) > tolerance) {
    return 'The USD amount does not match the foreign amount × exchange rate';
  }
  return null;
}

export interface CostFields {
  kind: TransactionKind;
  /** Signed USD amount (refunds negative); 0 while USD pending. */
  usd: number;
  fxFeeCash: number;
  fxFeeRefund: RefundStatus;
  bankFeeCash: number;
  bankFeeRefund: RefundStatus;
  /** null while the ATM fee's USD value is unknown. */
  atmFeeCash: number | null;
  atmFeeRefund: RefundStatus;
  otherFeesCash: number;
  withdrawalMode: WithdrawalMode | null;
}

const counted = (fee: number | null, status: RefundStatus) => (status === 'none' ? fee ?? 0 : 0);

// Signed USD cost (receipt-first spec §1.6): a fee counts only while no refund is expected or received.
export function costOf(c: CostFields): number {
  const fees = counted(c.fxFeeCash, c.fxFeeRefund) + counted(c.bankFeeCash, c.bankFeeRefund)
    + counted(c.atmFeeCash, c.atmFeeRefund) + c.otherFeesCash;
  const base = c.kind === 'withdrawal' && c.withdrawalMode === 'track' ? 0 : c.usd;
  return round2(base + fees);
}
