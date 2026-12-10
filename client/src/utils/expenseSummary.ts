import { ExpenseCategory, ForeignAmount, TripTransaction } from '../types/trip';
import { round2 } from './transactionMath';
import { formatMoney } from './money';
import { formatCurrency } from './expenseFormat';

export const UNCATEGORIZED = '__none__';
export const NO_PAYMENT_METHOD = '__none__';
export const UNKNOWN_PROGRAM = 'Unknown program';

export interface CategoryTotal {
  /** Category id, or UNCATEGORIZED. */
  id: string;
  name: string;
  total: number;
}

export interface CategorySummary {
  lines: CategoryTotal[];
  total: number;
}

// Family categories in position order, unknown ids by name, Uncategorized last; $0 lines left out.
export function byCategory(rows: TripTransaction[], categories: ExpenseCategory[]): CategorySummary {
  const sums = new Map<string, { name: string; total: number }>();
  for (const r of rows) {
    const id = r.categoryId ?? UNCATEGORIZED;
    const entry = sums.get(id) ?? { name: r.categoryId ? r.categoryName : 'Uncategorized', total: 0 };
    entry.total += r.cost;
    sums.set(id, entry);
  }
  const position = new Map(categories.map(c => [c.id, c.position]));
  const names = new Map(categories.map(c => [c.id, c.name]));
  const rank = (id: string) => (id === UNCATEGORIZED ? Infinity : position.get(id) ?? Number.MAX_SAFE_INTEGER);
  const lines = [...sums.entries()]
    .map(([id, e]) => ({ id, name: names.get(id) ?? e.name, total: round2(e.total) }))
    .filter(l => l.total !== 0)
    .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name));
  return { lines, total: round2(rows.reduce((sum, r) => sum + r.cost, 0)) };
}

export interface ProgramPoints {
  programId: string | null;
  name: string;
  points: number;
}

// Points per loyalty program — never added across programs. Refunds subtract.
export function pointsByProgram(rows: TripTransaction[]): ProgramPoints[] {
  const sums = new Map<string | null, ProgramPoints>();
  for (const r of rows) {
    if (!r.amountPoints) continue;
    const id = r.loyaltyProgramId;
    const entry = sums.get(id) ?? { programId: id, name: id ? r.loyaltyProgramName ?? UNKNOWN_PROGRAM : UNKNOWN_PROGRAM, points: 0 };
    entry.points += r.kind === 'refund' ? -r.amountPoints : r.amountPoints;
    sums.set(id, entry);
  }
  return [...sums.values()]
    .filter(p => p.points !== 0)
    .sort((a, b) => Number(a.programId === null) - Number(b.programId === null) || a.name.localeCompare(b.name));
}

export interface CashOnHand {
  currency: string;
  withdrawn: number;
  spent: number;
  /** withdrawn − spent */
  unaccounted: number;
}

const amountIn = (r: TripTransaction) => r.foreignAmount ?? r.amountCash;
const currencyOf = (r: TripTransaction) => r.foreignCurrency ?? 'USD';

// Per currency with a tracked withdrawal: cash taken out vs. purchases paid with Cash.
export function cashOnHand(rows: TripTransaction[]): CashOnHand[] {
  const withdrawn = new Map<string, number>();
  for (const r of rows) {
    if (r.kind === 'withdrawal' && r.withdrawalMode === 'track') {
      withdrawn.set(currencyOf(r), (withdrawn.get(currencyOf(r)) ?? 0) + amountIn(r));
    }
  }
  const spent = new Map<string, number>();
  for (const r of rows) {
    if (!r.paymentMethodIsCash || r.kind === 'withdrawal') continue;
    const sign = r.kind === 'refund' ? -1 : 1;
    spent.set(currencyOf(r), (spent.get(currencyOf(r)) ?? 0) + sign * amountIn(r));
  }
  return [...withdrawn.entries()]
    .sort(([a], [b]) => Number(b === 'USD') - Number(a === 'USD') || a.localeCompare(b))
    .map(([currency, w]) => {
      const s = round2(spent.get(currency) ?? 0);
      return { currency, withdrawn: round2(w), spent: s, unaccounted: round2(w - s) };
    });
}

export interface ExpenseFilters {
  /** Empty = all. May include UNCATEGORIZED. */
  categoryIds: string[];
  /** null = all; may be NO_PAYMENT_METHOD. */
  paymentMethodId: string | null;
  /** Only rows flagged Needs attention. */
  needsAttention?: boolean;
}

export const NO_FILTERS: ExpenseFilters = { categoryIds: [], paymentMethodId: null, needsAttention: false };

export function filterRows(rows: TripTransaction[], f: ExpenseFilters): TripTransaction[] {
  return rows.filter(r => {
    if (f.categoryIds.length && !f.categoryIds.includes(r.categoryId ?? UNCATEGORIZED)) return false;
    if (f.paymentMethodId !== null && (r.paymentMethodId ?? NO_PAYMENT_METHOD) !== f.paymentMethodId) return false;
    if (f.needsAttention && !r.needsAttention) return false;
    return true;
  });
}

export type ExpenseSort = 'date-asc' | 'date-desc' | 'amount-desc';

// The server returns rows by date then creation; ties keep that order.
export function sortRows(rows: TripTransaction[], sort: ExpenseSort): TripTransaction[] {
  const indexed = rows.map((r, i) => ({ r, i }));
  indexed.sort((a, b) => {
    if (sort === 'amount-desc') return b.r.cost - a.r.cost || a.i - b.i;
    const byDate = a.r.transactionDate.localeCompare(b.r.transactionDate);
    return (sort === 'date-asc' ? byDate : -byDate) || a.i - b.i;
  });
  return indexed.map(x => x.r);
}

// Ledger order: parents filtered and sorted, each followed by its tip. A parent stays when it or its tip matches;
// a tip whose parent is not in `rows` stands on its own.
export function ledgerRows(rows: TripTransaction[], filters: ExpenseFilters, sort: ExpenseSort): TripTransaction[] {
  const ids = new Set(rows.map(r => r.id));
  const tips = new Map<string, TripTransaction>();
  const parents: TripTransaction[] = [];
  for (const r of rows) {
    if (r.parentTransactionId && ids.has(r.parentTransactionId)) tips.set(r.parentTransactionId, r);
    else parents.push(r);
  }
  const matching = new Set(filterRows(rows, filters).map(r => r.id));
  const shown = parents.filter(p => matching.has(p.id) || matching.has(tips.get(p.id)?.id ?? ''));
  const out: TripTransaction[] = [];
  for (const p of sortRows(shown, sort)) {
    out.push(p);
    const tip = tips.get(p.id);
    if (tip) out.push(tip);
  }
  return out;
}

function sumByCurrency(items: ForeignAmount[]): ForeignAmount[] {
  const sums = new Map<string, number>();
  for (const i of items) sums.set(i.currency, (sums.get(i.currency) ?? 0) + i.amount);
  return [...sums.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => ({ currency, amount: round2(amount) }));
}

// "+ 3 not yet in USD (MYR 30.00, SGD 20.00)"; null when nothing is pending. Withdrawals are left out:
// their cash is not spending.
export function pendingLine(rows: TripTransaction[]): string | null {
  const pending = rows.filter(r => r.usdPending && r.pendingForeign && r.kind !== 'withdrawal');
  if (pending.length === 0) return null;
  const sums = sumByCurrency(pending.map(r => r.pendingForeign as ForeignAmount));
  return `+ ${pending.length} not yet in USD (${sums.map(s => formatCurrency(s.amount, s.currency)).join(', ')})`;
}

// "Fees awaiting refund: $2.41 + SGD 5.00"; null when none.
export function awaitingRefundLine(rows: TripTransaction[]): string | null {
  const usd = round2(rows.reduce((sum, r) => sum + r.feesAwaitingRefund.usd, 0));
  const foreign = sumByCurrency(rows.flatMap(r => (r.feesAwaitingRefund.foreign ? [r.feesAwaitingRefund.foreign] : [])));
  const parts = [...(usd ? [formatMoney(usd)] : []), ...foreign.map(f => formatCurrency(f.amount, f.currency))];
  return parts.length ? `Fees awaiting refund: ${parts.join(' + ')}` : null;
}
