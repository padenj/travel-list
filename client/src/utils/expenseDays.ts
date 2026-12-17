// client/src/utils/expenseDays.ts
import { TripTransaction } from '../types/trip';
import { round2 } from './transactionMath';

export interface DayGroup {
  date: string;
  rows: TripTransaction[];
  /** USD cost of the day's rows. */
  total: number;
}

// Consecutive rows of one date form a group; a tip stays in its expense's day even when charged later.
export function groupByDay(rows: TripTransaction[], isTip: (r: TripTransaction) => boolean): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && (last.date === r.transactionDate || isTip(r))) last.rows.push(r);
    else groups.push({ date: r.transactionDate, rows: [r], total: 0 });
  }
  for (const g of groups) g.total = round2(g.rows.reduce((sum, r) => sum + r.cost, 0));
  return groups;
}

// Today's group first, the rest in their order.
export function pinDay(groups: DayGroup[], today: string): DayGroup[] {
  const pinned = groups.filter(g => g.date === today);
  return pinned.length ? [...pinned, ...groups.filter(g => g.date !== today)] : groups;
}

// Days to start collapsed: all but today when today has expenses, else none.
export function defaultCollapsed(groups: DayGroup[], today: string): string[] {
  return groups.some(g => g.date === today) ? groups.filter(g => g.date !== today).map(g => g.date) : [];
}
