export type TransactionKind = 'payment' | 'refund' | 'expense' | 'withdrawal';
export type WithdrawalMode = 'track' | 'spend';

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
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// Returns an error message, or null when the fields are consistent (spec §1.1).
export function moneyError(m: MoneyFields): string | null {
  if (!isNum(m.amountCash)) return 'Amount must be a number';
  if (!Number.isInteger(m.amountPoints)) return 'Points must be a whole number';
  if (m.kind === 'refund' && (m.amountCash < 0 || m.amountPoints < 0)) return 'Refund amounts must be 0 or more';
  if ((m.kind === 'expense' || m.kind === 'withdrawal') && (m.amountCash < 0 || m.amountPoints < 0)) return 'Amounts must be 0 or more';
  if (m.kind === 'withdrawal') {
    if (m.amountPoints !== 0) return 'A cash withdrawal has no points';
    if (!(m.amountCash > 0)) return 'Enter the amount withdrawn';
    if (m.withdrawalMode !== 'track' && m.withdrawalMode !== 'spend') return "withdrawalMode must be 'track' or 'spend'";
  } else {
    if (m.withdrawalMode !== null) return 'Only a cash withdrawal has a withdrawal mode';
    if (m.amountCash === 0 && m.amountPoints === 0) return 'Transaction must have a non-zero amountCash or amountPoints';
  }
  if (!isNum(m.fxFeeCash) || m.fxFeeCash < 0 || !isNum(m.otherFeesCash) || m.otherFeesCash < 0) return 'Fees must be 0 or more';
  if (m.otherFeesLabel !== null && m.otherFeesLabel.length > 60) return 'Fee label must be 60 characters or fewer';

  const setCount = [m.foreignCurrency, m.foreignAmount, m.exchangeRate].filter(v => v !== null).length;
  if (setCount === 0) return null;
  if (setCount !== 3) return 'Enter the foreign currency, amount and exchange rate together';
  if (!/^[A-Z]{3}$/.test(m.foreignCurrency!)) return 'Currency must be a 3-letter code';
  if (!isNum(m.foreignAmount) || m.foreignAmount <= 0) return 'Foreign amount must be more than 0';
  if (!isNum(m.exchangeRate) || m.exchangeRate <= 0) return 'Exchange rate must be more than 0';
  // Foreign amounts are recorded to cents, so the product can drift by up to half a cent of foreign currency.
  const tolerance = 0.01 + m.foreignAmount * 0.000001 + 0.005 * m.exchangeRate;
  if (Math.abs(Math.abs(m.amountCash) - m.foreignAmount * m.exchangeRate) > tolerance) {
    return 'The USD amount does not match the foreign amount × exchange rate';
  }
  return null;
}

// Signed USD cost (spec §1.5). `storedCash` is as stored: refunds negative.
export function costOf(
  kind: TransactionKind, storedCash: number, fxFeeCash: number, otherFeesCash: number, withdrawalMode: WithdrawalMode | null,
): number {
  const base = kind === 'withdrawal' && withdrawalMode === 'track' ? 0 : storedCash;
  return round2(base + fxFeeCash + otherFeesCash);
}
