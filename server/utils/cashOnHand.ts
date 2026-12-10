// server/utils/cashOnHand.ts — cash in the wallet per currency (receipt-first spec §1.9).
import { round2, TransactionKind, WithdrawalMode } from './transactionRules';

// The TripTransaction fields that matter for cash.
export interface CashRow {
  id: string;
  kind: TransactionKind;
  label: string;
  transactionDate: string;
  createdAt: string;
  paymentMethodIsCash: boolean;
  withdrawalMode: WithdrawalMode | null;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  amountCash: number;
}

export interface CashEntry {
  id: string;
  currency: string;
  kind: 'start' | 'correction';
  amount: number;
  exchangeRate: number | null;
  entryDate: string;
  createdAt: string;
}

export interface CashHistoryLine {
  date: string;
  label: string;
  /** Signed: + into the wallet, − out of it. */
  amount: number;
  transactionId: string | null;
  entryId: string | null;
}

export interface CashBalance {
  currency: string;
  balance: number;
  start: { entryId: string; amount: number; exchangeRate: number | null; date: string } | null;
  history: CashHistoryLine[];
}

// What a row puts into (+) or takes out of (−) the wallet, in its currency; null if it doesn't touch cash.
// Withdrawals add the amount withdrawn (the ATM fee is charged to the card, not taken from the wallet).
export function cashEffect(t: CashRow): { currency: string; amount: number } | null {
  const currency = t.foreignCurrency ?? 'USD';
  const amount = t.foreignCurrency ? t.foreignAmount ?? 0 : t.amountCash;
  if (t.kind === 'withdrawal') return t.withdrawalMode === 'track' ? { currency, amount } : null;
  if (!t.paymentMethodIsCash) return null;
  return { currency, amount: t.kind === 'refund' ? amount : -amount };
}

interface Item { line: CashHistoryLine; rank: number; createdAt: string }

// USD is always listed; other currencies appear once anything touches them. Foreign currencies come first, A–Z.
export function cashBalances(rows: CashRow[], entries: CashEntry[]): CashBalance[] {
  const items = new Map<string, Item[]>([['USD', []]]);
  const starts = new Map<string, NonNullable<CashBalance['start']>>();
  const add = (currency: string, item: Item) => {
    if (!items.has(currency)) items.set(currency, []);
    items.get(currency)!.push(item);
  };
  for (const e of entries) {
    if (e.kind === 'start') starts.set(e.currency, { entryId: e.id, amount: e.amount, exchangeRate: e.exchangeRate, date: e.entryDate });
    add(e.currency, {
      rank: e.kind === 'start' ? 0 : 1,
      createdAt: e.createdAt,
      line: { date: e.entryDate, label: e.kind === 'start' ? 'Starting cash' : 'Count correction', amount: e.amount, transactionId: null, entryId: e.id },
    });
  }
  for (const t of rows) {
    const effect = cashEffect(t);
    if (!effect || effect.amount === 0) continue;
    add(effect.currency, {
      rank: 2,
      createdAt: t.createdAt,
      line: { date: t.transactionDate, label: t.label, amount: round2(effect.amount), transactionId: t.id, entryId: null },
    });
  }
  const currencies = [...items.keys()].filter(c => c !== 'USD').sort().concat('USD');
  return currencies.map(currency => {
    const history = items.get(currency)!
      .sort((a, b) => a.line.date.localeCompare(b.line.date) || a.rank - b.rank || a.createdAt.localeCompare(b.createdAt))
      .map(i => i.line);
    return {
      currency,
      balance: round2(history.reduce((sum, l) => sum + l.amount, 0)),
      start: starts.get(currency) ?? null,
      history,
    };
  });
}
