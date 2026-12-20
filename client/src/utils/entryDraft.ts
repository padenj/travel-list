// client/src/utils/entryDraft.ts
// The receipt-first form for manual expenses, tips and cash withdrawals (spec §3.1). The receipt side
// (currency, amount, tip, ATM fee) is entered on the go; the statement side (USD, rate, fees) may stay
// empty until the card statement arrives, which leaves the row USD-pending.
import { PaymentMethod, RefundStatus, TransactionPayload, TripTransaction } from '../types/trip';
import { PickerValue, loyaltyProgramPayload, paymentMethodPayload, pickerFromId } from './pickerValue';
import { round2, round6 } from './transactionMath';
import { todayLocal } from './priceEntry';
import { DEFAULT_WITHDRAWAL_ITEM } from './transactionDraft';

export type EntryKind = 'expense' | 'withdrawal';
export type TipMode = 'included' | 'separate' | 'cash';
export type FeeKey = 'fx' | 'atm' | 'bank';

export const FEE_KEYS: FeeKey[] = ['fx', 'atm', 'bank'];

export interface EntryDraft {
  kind: EntryKind;
  /** Set on a tip: the expense it belongs to (its item and category come from there). */
  parentId: string | null;
  /** Vendor (expenses) or description (withdrawals). */
  item: string;
  transactionDate: string;
  categoryId: string | null;
  /** 'USD' or an ISO code. */
  currency: string;
  /** What the receipt says, in `currency`; for withdrawals the amount withdrawn. */
  amount: string;
  points: string;
  loyaltyProgram: PickerValue;
  paymentMethod: PickerValue;
  notes: string;
  /** Expenses that aren't tips. */
  tipAmount: string;
  tipMode: TipMode;
  /** Withdrawals, in `currency`. */
  atmFee: string;
  /** Foreign rows: the USD charged on the statement and the rate. */
  chargedUsd: string;
  rate: string;
  /** Which of chargedUsd / rate the user typed last; the other is derived. */
  usdSource: 'usd' | 'rate' | null;
  fxFee: string;
  bankFee: string;
  otherFees: string;
  otherFeesLabel: string;
  refunds: Record<FeeKey, RefundStatus>;
  /** Refund selects the user changed; payment method defaults leave them alone. */
  refundTouched: FeeKey[];
  /** The manual needs-attention flag. */
  needsAttention: boolean;
  /** Matched against a card statement. */
  reconciled: boolean;
  /** Kept from an existing row; new withdrawals always track. */
  withdrawalMode: 'track' | 'spend';
  statementOpen: boolean;
}

const positive = (s: string): number | null => {
  const n = Number(s);
  return s.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
};
const text = (n: number | null | undefined) => (n ? String(n) : '');
const isNumber = (s: string) => s.trim() !== '' && Number.isFinite(Number(s));
const badMoney = (s: string) => s.trim() !== '' && !(isNumber(s) && Number(s) >= 0);

export const isForeign = (d: EntryDraft) => d.currency !== 'USD';

// What the card was charged for, in the draft's currency: the amount, plus a withdrawal's ATM fee.
export function chargedForeign(d: EntryDraft): number | null {
  const amount = positive(d.amount);
  if (amount === null) return null;
  return round2(amount + (d.kind === 'withdrawal' ? positive(d.atmFee) ?? 0 : 0));
}

// Re-derives whichever of chargedUsd / rate the user did not type.
export function syncStatement(d: EntryDraft): EntryDraft {
  const base = chargedForeign(d);
  if (d.usdSource === 'usd') {
    const usd = positive(d.chargedUsd);
    return { ...d, rate: usd !== null && base !== null ? String(round6(usd / base)) : '' };
  }
  if (d.usdSource === 'rate') {
    const rate = positive(d.rate);
    return { ...d, chargedUsd: rate !== null && base !== null ? round2(rate * base).toFixed(2) : '' };
  }
  return d;
}

// Clearing either field clears both: the row goes back to USD-pending.
export function editStatement(d: EntryDraft, field: 'usd' | 'rate', value: string): EntryDraft {
  if (!value.trim()) return { ...d, chargedUsd: '', rate: '', usdSource: null };
  return syncStatement(field === 'usd' ? { ...d, chargedUsd: value, usdSource: 'usd' } : { ...d, rate: value, usdSource: 'rate' });
}

export function newEntryDraft(kind: EntryKind, currency: string, today = todayLocal()): EntryDraft {
  return {
    kind, parentId: null, item: kind === 'withdrawal' ? DEFAULT_WITHDRAWAL_ITEM : '', transactionDate: today, categoryId: null,
    currency: currency || 'USD', amount: '', points: '', loyaltyProgram: null, paymentMethod: null, notes: '',
    tipAmount: '', tipMode: 'included', atmFee: '', chargedUsd: '', rate: '', usdSource: null,
    fxFee: '', bankFee: '', otherFees: '', otherFeesLabel: '',
    refunds: { fx: 'none', atm: 'none', bank: 'none' }, refundTouched: [], needsAttention: false, reconciled: false,
    withdrawalMode: 'track', statementOpen: false,
  };
}

// A tip for `parent`: same currency, date and payment method to start with.
export function newTipDraft(parent: TripTransaction): EntryDraft {
  return {
    ...newEntryDraft('expense', parent.foreignCurrency ?? 'USD', parent.transactionDate),
    parentId: parent.id, item: parent.item ?? '', categoryId: parent.categoryId, paymentMethod: pickerFromId(parent.paymentMethodId),
  };
}

export function hasStatementData(d: EntryDraft): boolean {
  return Boolean(d.chargedUsd || d.rate || positive(d.fxFee) || positive(d.bankFee) || positive(d.otherFees));
}

export function entryDraftFromTransaction(t: TripTransaction): EntryDraft {
  const kind: EntryKind = t.kind === 'withdrawal' ? 'withdrawal' : 'expense';
  const foreign = t.foreignCurrency !== null;
  // A cash-rate row leaves rate and USD empty so saving keeps the rate derived (spec §1.3).
  const entered = foreign && t.rateSource === 'entered' && t.exchangeRate !== null;
  const base: EntryDraft = {
    ...newEntryDraft(kind, t.foreignCurrency ?? 'USD', t.transactionDate),
    parentId: t.parentTransactionId,
    item: t.item ?? '',
    categoryId: t.categoryId,
    amount: text(foreign ? t.foreignAmount : t.amountCash),
    points: t.amountPoints ? String(t.amountPoints) : '',
    loyaltyProgram: pickerFromId(t.loyaltyProgramId),
    paymentMethod: pickerFromId(t.paymentMethodId),
    notes: t.notes ?? '',
    tipAmount: text(t.includedTip),
    atmFee: text(t.atmFeeForeign),
    fxFee: text(t.fxFeeCash),
    bankFee: text(t.bankFeeCash),
    otherFees: text(t.otherFeesCash),
    otherFeesLabel: t.otherFeesLabel ?? '',
    refunds: { fx: t.fxFeeRefund, atm: t.atmFeeRefund, bank: t.bankFeeRefund },
    needsAttention: t.needsAttentionManual,
    reconciled: t.reconciled,
    withdrawalMode: t.withdrawalMode ?? 'track',
  };
  // A stored status is only a default while its fee is still 0 and unset (spec §1.7); otherwise it is the user's.
  const fees = { fx: t.fxFeeCash, atm: t.atmFeeForeign, bank: t.bankFeeCash };
  base.refundTouched = FEE_KEYS.filter(key => (fees[key] ?? 0) > 0 || base.refunds[key] !== 'none');
  // Expenses keep their stored USD and rate; a withdrawal's charge (withdrawn + ATM fee) is derived from its stored USD.
  let priced = base;
  if (entered && kind === 'expense') {
    priced = { ...base, chargedUsd: t.amountCash.toFixed(2), rate: String(t.exchangeRate), usdSource: 'usd' };
  } else if (entered) {
    // The charge comes from the stored USD (withdrawn share of withdrawn + ATM fee), so saving reproduces it; a rounded rate would not.
    const withdrawn = positive(base.amount);
    const charged = chargedForeign(base);
    priced = withdrawn !== null && charged !== null
      ? { ...base, chargedUsd: round2(t.amountCash * charged / withdrawn).toFixed(2), rate: String(t.exchangeRate), usdSource: 'usd' }
      : syncStatement({ ...base, rate: String(t.exchangeRate), usdSource: 'rate' });
  }
  return { ...priced, statementOpen: hasStatementData(priced) };
}

export function setEntryKind(d: EntryDraft, kind: EntryKind): EntryDraft {
  const itemIsDefault = !d.item.trim() || d.item === DEFAULT_WITHDRAWAL_ITEM;
  return syncStatement({
    ...d,
    kind,
    item: itemIsDefault ? (kind === 'withdrawal' ? DEFAULT_WITHDRAWAL_ITEM : '') : d.item,
    points: kind === 'withdrawal' ? '' : d.points,
    loyaltyProgram: kind === 'withdrawal' ? null : d.loyaltyProgram,
    tipAmount: kind === 'withdrawal' ? '' : d.tipAmount,
    atmFee: kind === 'expense' ? '' : d.atmFee,
  });
}

// A rate belongs to one currency, so switching drops the statement amounts.
export function setEntryCurrency(d: EntryDraft, currency: string): EntryDraft {
  return { ...d, currency, chargedUsd: '', rate: '', usdSource: null };
}

export const setEntryAmount = (d: EntryDraft, amount: string) => syncStatement({ ...d, amount });
export const setEntryAtmFee = (d: EntryDraft, atmFee: string) => syncStatement({ ...d, atmFee });

const FLAG: Record<FeeKey, 'refundsFxFees' | 'refundsAtmFees' | 'refundsBankFees'> = {
  fx: 'refundsFxFees', atm: 'refundsAtmFees', bank: 'refundsBankFees',
};

// Sets each untouched refund select from the payment method's defaults (spec §1.7).
export function applyRefundDefaults(d: EntryDraft, method: PaymentMethod | null | undefined): EntryDraft {
  const refunds = { ...d.refunds };
  for (const key of FEE_KEYS) {
    if (!d.refundTouched.includes(key)) refunds[key] = method?.[FLAG[key]] ? 'expected' : 'none';
  }
  return { ...d, refunds };
}

export function setRefund(d: EntryDraft, key: FeeKey, status: RefundStatus): EntryDraft {
  return {
    ...d,
    refunds: { ...d.refunds, [key]: status },
    refundTouched: d.refundTouched.includes(key) ? d.refundTouched : [...d.refundTouched, key],
  };
}

export function isUsdPending(d: EntryDraft): boolean {
  return isForeign(d) && positive(d.amount) !== null && positive(d.rate) === null;
}

// A missing USD amount is not an error: the row saves as pending and is flagged Needs attention.
export function entryDraftError(d: EntryDraft): string | null {
  if (!d.parentId) {
    if (!d.item.trim()) return d.kind === 'withdrawal' ? 'Enter a description' : 'Enter the vendor';
    if (d.kind === 'expense' && !d.categoryId) return 'Choose a category';
  }
  if ([d.amount, d.tipAmount, d.chargedUsd, d.rate].some(badMoney)) return 'Amounts must be 0 or more';
  if ([d.atmFee, d.fxFee, d.bankFee, d.otherFees].some(badMoney)) return 'Fees must be 0 or more';
  if (d.points.trim() && !(isNumber(d.points) && Number.isInteger(Number(d.points)))) return 'Points must be a whole number';
  const amount = Number(d.amount || 0);
  const points = d.kind === 'withdrawal' ? 0 : Number(d.points || 0);
  if (d.kind === 'withdrawal') return amount > 0 ? null : 'Enter the amount withdrawn';
  if (points < 0) return 'Amounts must be 0 or more';
  if (!(amount > 0) && points === 0) return 'Enter the amount';
  if (points !== 0 && !d.loyaltyProgram) return 'Choose the loyalty program for these points';
  return null;
}

// `kind` and a new tip are sent on create only. Tips never send item/category (the server copies the parent's);
// withdrawals never send a mode (new ones track; existing ones keep theirs).
export function entryPayload(d: EntryDraft, isEdit: boolean): TransactionPayload {
  const amount = round2(Number(d.amount || 0));
  const foreign = isForeign(d) && amount > 0;
  const rate = foreign ? positive(d.rate) : null;
  let amountCash = amount;
  if (foreign) {
    if (rate === null) amountCash = 0;
    else if (d.kind === 'expense') amountCash = round2(Number(d.chargedUsd));
    else {
      // A typed USD is split between the withdrawal and its ATM fee directly: a rounded rate would skew it for low-value currencies.
      const usd = positive(d.chargedUsd);
      const base = chargedForeign(d);
      amountCash = d.usdSource === 'usd' && usd !== null && base !== null ? round2(usd * amount / base) : round2(amount * rate);
    }
  }
  const points = d.kind === 'withdrawal' ? 0 : Math.trunc(Number(d.points || 0));
  const loyalty = points === 0 ? { loyaltyProgramId: null } : d.loyaltyProgram ? loyaltyProgramPayload(d.loyaltyProgram) : {};
  const payload: TransactionPayload = {
    ...(isEdit ? {} : { kind: d.kind }),
    transactionDate: d.transactionDate || todayLocal(),
    amountCash,
    amountPoints: points,
    ...loyalty,
    ...paymentMethodPayload(d.paymentMethod),
    notes: d.notes.trim() || null,
    foreignCurrency: foreign ? d.currency : null,
    foreignAmount: foreign ? amount : null,
    exchangeRate: rate === null ? null : round6(rate),
    fxFeeCash: round2(Number(d.fxFee || 0)),
    bankFeeCash: round2(Number(d.bankFee || 0)),
    otherFeesCash: round2(Number(d.otherFees || 0)),
    otherFeesLabel: d.otherFeesLabel.trim() || null,
    fxFeeRefund: d.refunds.fx,
    bankFeeRefund: d.refunds.bank,
    needsAttention: d.needsAttention,
    reconciled: d.reconciled,
  };
  if (d.kind === 'withdrawal') {
    const atm = round2(Number(d.atmFee || 0));
    Object.assign(payload, { item: d.item.trim(), atmFeeForeign: atm > 0 ? atm : null, atmFeeRefund: d.refunds.atm });
  } else if (d.parentId) {
    if (!isEdit) payload.parentTransactionId = d.parentId;
  } else {
    const tip = round2(Number(d.tipAmount || 0));
    const included = isEdit || d.tipMode === 'included';
    Object.assign(payload, { item: d.item.trim(), categoryId: d.categoryId, includedTip: included && tip > 0 ? tip : null });
    if (!included && tip > 0) payload.tip = { amount: tip, paidWith: d.tipMode === 'cash' ? 'cash' : 'separate' };
  }
  return payload;
}
