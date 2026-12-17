import { describe, expect, it } from 'vitest';
import { defaultCollapsed, groupByDay, pinDay } from '../utils/expenseDays';
import { makeTransaction } from '../test-utils/transactions';

const rows = [
  makeTransaction({ id: 'a', transactionDate: '2026-12-10', cost: 10 }),
  makeTransaction({ id: 'tip', transactionDate: '2026-12-11', cost: 1, parentTransactionId: 'a' }),
  makeTransaction({ id: 'b', transactionDate: '2026-12-12', cost: 5.5 }),
  makeTransaction({ id: 'c', transactionDate: '2026-12-13', cost: 2 }),
];
const groups = groupByDay(rows, r => r.id === 'tip');

describe('expense days', () => {
  it('groups by date, keeps a tip with its expense and totals each day', () => {
    expect(groups.map(g => [g.date, g.rows.map(r => r.id), g.total])).toEqual([
      ['2026-12-10', ['a', 'tip'], 11], ['2026-12-12', ['b'], 5.5], ['2026-12-13', ['c'], 2],
    ]);
  });
  it('pins today first', () => {
    expect(pinDay(groups, '2026-12-13').map(g => g.date)).toEqual(['2026-12-13', '2026-12-10', '2026-12-12']);
    expect(pinDay(groups, '2026-12-20')).toBe(groups);
  });
  it('collapses all but today, or nothing when today has no expenses', () => {
    expect(defaultCollapsed(groups, '2026-12-12')).toEqual(['2026-12-10', '2026-12-13']);
    expect(defaultCollapsed(groups, '2026-12-20')).toEqual([]);
  });
});
