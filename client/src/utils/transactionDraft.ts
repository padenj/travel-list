// client/src/utils/transactionDraft.ts
import { TransactionKind, TransactionPayload, TripTransaction, WithdrawalMode } from '../types/trip';
import { PickerValue, loyaltyProgramPayload, paymentMethodPayload, pickerFromId } from './pickerValue';
import { MoneyDraft, emptyMoney, moneyError, moneyFromTransaction, moneyPayload } from './moneyDraft';
import { todayLocal } from './priceEntry';

export const DEFAULT_WITHDRAWAL_ITEM = 'ATM withdrawal';

export interface TransactionDraft {
  kind: TransactionKind;
  transactionDate: string;
  /** Manual rows only. */
  item: string;
  /** Expenses only. */
  categoryId: string | null;
  points: string;
  loyaltyProgram: PickerValue;
  paymentMethod: PickerValue;
  notes: string;
  /** Withdrawals only. */
  withdrawalMode: WithdrawalMode;
  money: MoneyDraft;
}

export const isBookingKind = (kind: TransactionKind) => kind === 'payment' || kind === 'refund';

export function newTransactionDraft(kind: TransactionKind, today = todayLocal()): TransactionDraft {
  return {
    kind, transactionDate: today, item: kind === 'withdrawal' ? DEFAULT_WITHDRAWAL_ITEM : '', categoryId: null,
    points: '', loyaltyProgram: null, paymentMethod: null, notes: '', withdrawalMode: 'track', money: emptyMoney(),
  };
}

export function draftFromTransaction(t: TripTransaction): TransactionDraft {
  return {
    kind: t.kind,
    transactionDate: t.transactionDate,
    item: t.item ?? '',
    categoryId: t.categoryId,
    points: t.amountPoints ? String(t.amountPoints) : '',
    loyaltyProgram: pickerFromId(t.loyaltyProgramId),
    paymentMethod: pickerFromId(t.paymentMethodId),
    notes: t.notes ?? '',
    withdrawalMode: t.withdrawalMode ?? 'track',
    money: moneyFromTransaction(t),
  };
}

// Expense ⇄ cash withdrawal while adding: a withdrawal has no points and defaults its item.
export function setDraftKind(d: TransactionDraft, kind: 'expense' | 'withdrawal'): TransactionDraft {
  const itemIsDefault = !d.item.trim() || d.item === DEFAULT_WITHDRAWAL_ITEM;
  return {
    ...d,
    kind,
    item: itemIsDefault ? (kind === 'withdrawal' ? DEFAULT_WITHDRAWAL_ITEM : '') : d.item,
    points: kind === 'withdrawal' ? '' : d.points,
    loyaltyProgram: kind === 'withdrawal' ? null : d.loyaltyProgram,
  };
}

const isNumber = (s: string) => s.trim() !== '' && Number.isFinite(Number(s));

export function transactionDraftError(d: TransactionDraft): string | null {
  const usd = d.money.triad.usd;
  if (usd.trim() && !isNumber(usd)) return 'Amount must be a number';
  if (d.points.trim() && !(isNumber(d.points) && Number.isInteger(Number(d.points)))) return 'Points must be a whole number';
  const cash = Number(usd || 0);
  const points = Number(d.points || 0);
  if (d.kind === 'expense' || d.kind === 'withdrawal') {
    if (!d.item.trim()) return 'Enter an item or merchant';
  }
  if (d.kind === 'withdrawal') {
    if (!(cash > 0)) return 'Enter the amount withdrawn';
    return moneyError(d.money);
  }
  if (d.kind === 'expense' && !d.categoryId) return 'Choose a category';
  if (cash === 0 && points === 0) return 'Please enter a cash or points amount';
  if (d.kind === 'refund' && (cash < 0 || points < 0)) return 'Refund amounts must be 0 or more';
  if (d.kind === 'expense' && (cash < 0 || points < 0)) return 'Amounts must be 0 or more';
  // Booking rows fall back to the booking's program on the server.
  if (d.kind === 'expense' && points !== 0 && !d.loyaltyProgram) return 'Choose the loyalty program for these points';
  return moneyError(d.money);
}

// `kind` is sent on create only. Booking rows never send item/category; withdrawals get their category on the server.
export function transactionPayload(d: TransactionDraft, isEdit: boolean): TransactionPayload {
  const points = d.kind === 'withdrawal' ? 0 : Math.trunc(Number(d.points || 0));
  const loyalty = points === 0 ? { loyaltyProgramId: null } : d.loyaltyProgram ? loyaltyProgramPayload(d.loyaltyProgram) : {};
  const payload: TransactionPayload = {
    ...(isEdit ? {} : { kind: d.kind }),
    transactionDate: d.transactionDate || todayLocal(),
    ...moneyPayload(d.money),
    amountPoints: points,
    ...loyalty,
    ...paymentMethodPayload(d.paymentMethod),
    notes: d.notes.trim() || null,
  };
  if (d.kind === 'expense') Object.assign(payload, { item: d.item.trim(), categoryId: d.categoryId });
  if (d.kind === 'withdrawal') Object.assign(payload, { item: d.item.trim(), withdrawalMode: d.withdrawalMode });
  return payload;
}
