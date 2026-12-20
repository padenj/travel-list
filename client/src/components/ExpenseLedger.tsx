// client/src/components/ExpenseLedger.tsx
import { CSSProperties, Fragment, MouseEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { Anchor, Badge, Button, Card, Checkbox, Group, Stack, Switch, Table, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { TripTransaction } from '../types/trip';
import { formatMoney } from '../utils/money';
import { dayHeading, foreignLine, formatCurrency, monthDay, pointsLabel, shortDate, withdrawalLine } from '../utils/expenseFormat';
import { awaitingRefundLine, estimatedLine, pendingLine, pointsByProgram } from '../utils/expenseSummary';
import { DayGroup, defaultCollapsed, groupByDay, pinDay } from '../utils/expenseDays';
import { todayLocal } from '../utils/priceEntry';
import { AttentionIcon } from './AttentionIcon';

interface ExpenseLedgerProps {
  /** Already filtered and sorted, each tip right after its expense (see `ledgerRows`). */
  rows: TripTransaction[];
  /** The rows the footer counts and sums: those matching the filters, without the context parents. Defaults to `rows`. */
  totalRows?: TripTransaction[];
  onOpen: (row: TripTransaction) => void;
  onOpenBooking: (elementId: string) => void;
  /** Marks a row reconciled or not; the ledger shows the new state at once, so the caller applies it optimistically. */
  onToggleReconciled: (row: TripTransaction, reconciled: boolean) => void;
  /** Remembers which days are collapsed, per trip, on this device. */
  tripId?: string;
  /** Group rows under collapsible day headings; off when the sort is not by date. */
  groupDays?: boolean;
}

const signedPoints = (r: TripTransaction) => (r.kind === 'refund' ? -r.amountPoints : r.amountPoints);
const isTracked = (r: TripTransaction) => r.kind === 'withdrawal' && r.withdrawalMode === 'track';
// A USD-pending expense shows its receipt amount in place of $0. A withdrawal's cash is not spending, so it keeps its fees.
const pendingAmount = (r: TripTransaction) =>
  (r.usdPending && r.pendingForeign && r.estimatedUsd === null && r.kind !== 'withdrawal' ? r.pendingForeign : null);
const estimateTitle = (r: TripTransaction) =>
  `Estimated at ${r.estimatedRate} per ${r.foreignCurrency} (${r.estimatedRateSource === 'trip' ? 'trip estimate' : 'nearby transaction'})`;
const TIP_STYLE: CSSProperties = { paddingLeft: 16, borderLeft: '3px solid var(--mantine-color-gray-4)' };

function ReconcileCheckbox({ row, onToggle }: { row: TripTransaction; onToggle: (row: TripTransaction, reconciled: boolean) => void }) {
  return (
    // The row opens the editor on click; this keeps the checkbox from doing so.
    <div onClick={e => e.stopPropagation()} style={{ display: 'flex' }}>
      <Checkbox
        aria-label={`Reconciled: ${row.label}`} checked={row.reconciled}
        onChange={e => onToggle(row, e.currentTarget.checked)}
      />
    </div>
  );
}

function Amount({ row, maw = 140 }: { row: TripTransaction; maw?: number }) {
  const points = signedPoints(row);
  const pending = pendingAmount(row);
  return (
    <Stack gap={0} align="flex-end" style={{ flexShrink: 0 }}>
      {/* Cash and points always stack so the points badge wraps instead of truncating or crowding its neighbours. */}
      <Group gap={2} justify="flex-end" wrap="nowrap" style={{ flexDirection: 'column', alignItems: 'flex-end' }}>
        {pending ? (
          <Text size="sm" fs="italic" c="dimmed">{formatCurrency(pending.amount, pending.currency)}</Text>
        ) : (row.cost !== 0 || points === 0 || isTracked(row)) && (
          row.usdPending && row.estimatedUsd !== null ? (
            <Text size="sm" fw={500} fs="italic" title={estimateTitle(row)}>{`≈${formatMoney(row.cost)}`}</Text>
          ) : <Text size="sm" fw={500}>{formatMoney(row.cost)}</Text>
        )}
        {points !== 0 && (
          <Badge
            variant="light" size="sm" tt="none" maw={maw} h="auto" style={{ flexShrink: 0 }}
            styles={{ label: { whiteSpace: 'normal', textAlign: 'right', overflowWrap: 'anywhere' } }}
          >
            {pointsLabel(points, row.loyaltyProgramName)}
          </Badge>
        )}
      </Group>
      {isTracked(row) && !row.usdPending && (
        <Text size="xs" c="dimmed">
          <Text span td="line-through" inherit>{formatMoney(row.amountCash)}</Text>{' tracking cash'}
        </Text>
      )}
    </Stack>
  );
}

interface ItemCellProps {
  row: TripTransaction;
  isTip: boolean;
  onOpenBooking: (elementId: string) => void;
}

function ItemCell({ row, isTip, onOpenBooking }: ItemCellProps) {
  const line = row.kind === 'withdrawal' ? withdrawalLine(row) : foreignLine(row);
  const openBooking = (e: MouseEvent) => {
    e.stopPropagation();
    if (row.elementId) onOpenBooking(row.elementId);
  };
  return (
    <Stack gap={0} style={{ minWidth: 0, flex: 1, ...(isTip ? TIP_STYLE : {}) }}>
      <Group gap={6} wrap="wrap">
        {/* The row handles the click; the button makes it reachable by keyboard. */}
        <Anchor component="button" type="button" size="sm" c="inherit" fw={500} ta="left" style={{ wordBreak: 'break-word' }}>
          {isTip ? '↳ Tip' : row.label}
        </Anchor>
        {row.needsAttention && <AttentionIcon size={14} note={row.usdPending ? 'USD amount not entered' : null} />}
        {row.bookingId && <span role="img" aria-label="Booking">🔗</span>}
        {row.kind === 'refund' && <Badge size="xs" color="teal" variant="light">Refund</Badge>}
        {row.bookingId && row.elementId && (
          <Button size="compact-xs" variant="subtle" onClick={openBooking} style={{ flexShrink: 0 }}>Open booking</Button>
        )}
      </Group>
      {line && <Text size="xs" c="dimmed" style={{ wordBreak: 'break-word' }}>{line}</Text>}
      {row.usdPending && (
        <Text size="xs" c="orange">{row.estimatedUsd !== null ? 'USD not entered (estimated)' : 'USD not entered'}</Text>
      )}
    </Stack>
  );
}

function Footer({ rows }: { rows: TripTransaction[] }) {
  const total = rows.reduce((sum, r) => sum + r.cost, 0);
  const pending = pendingLine(rows);
  const estimated = estimatedLine(rows);
  const awaiting = awaitingRefundLine(rows);
  return (
    <Stack gap={2} align="flex-end">
      <Group gap={6} justify="flex-end">
        <Text size="sm" fw={700}>{`Total (${rows.length})`}</Text>
        <Text size="sm" fw={700}>{formatMoney(total)}</Text>
        {pointsByProgram(rows).map(p => (
          <Badge key={p.programId ?? 'unknown'} variant="light" size="sm" tt="none">{pointsLabel(p.points, p.name)}</Badge>
        ))}
      </Group>
      {estimated && <Text size="xs" c="dimmed">{estimated}</Text>}
      {pending && <Text size="xs" c="dimmed">{pending}</Text>}
      {awaiting && <Text size="xs" c="dimmed">{awaiting}</Text>}
    </Stack>
  );
}

interface DayPrefs {
  collapsed: string[];
  pinToday: boolean;
}

const prefsKey = (tripId: string) => `expenseDays:${tripId}`;

function loadPrefs(tripId: string | undefined, groups: DayGroup[], today: string): DayPrefs {
  try {
    const saved = tripId ? JSON.parse(localStorage.getItem(prefsKey(tripId)) ?? 'null') : null;
    if (saved && Array.isArray(saved.collapsed)) return { collapsed: saved.collapsed, pinToday: saved.pinToday !== false };
  } catch {
    // Unreadable or unavailable storage: use the defaults.
  }
  return { collapsed: defaultCollapsed(groups, today), pinToday: true };
}

interface DayHeaderProps {
  group: DayGroup;
  open: boolean;
  isToday: boolean;
  onToggle: () => void;
}

function DayHeader({ group, open, isToday, onToggle }: DayHeaderProps) {
  const count = group.rows.length;
  return (
    <UnstyledButton onClick={onToggle} aria-expanded={open} style={{ width: '100%' }}>
      <Group gap={6} wrap="nowrap">
        {open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
        <Text size="sm" fw={700} c="dimmed">{dayHeading(group.date)}</Text>
        {isToday && <Badge size="xs" variant="light">Today</Badge>}
        <Text size="xs" c="dimmed" style={{ marginLeft: 'auto' }}>{`${count} ${count === 1 ? 'item' : 'items'} · ${formatMoney(group.total)}`}</Text>
      </Group>
    </UnstyledButton>
  );
}

interface DayToolbarProps {
  hasToday: boolean;
  pinToday: boolean;
  onShowAll: () => void;
  onHideAll: () => void;
  onTodayOnly: () => void;
  onPin: (pin: boolean) => void;
}

function DayToolbar({ hasToday, pinToday, onShowAll, onHideAll, onTodayOnly, onPin }: DayToolbarProps) {
  return (
    <Group gap="xs" wrap="wrap">
      <Button size="compact-sm" variant="light" onClick={onShowAll}>Show all</Button>
      <Button size="compact-sm" variant="light" onClick={onHideAll}>Hide all</Button>
      <Button size="compact-sm" variant="light" onClick={onTodayOnly} disabled={!hasToday}>Today only</Button>
      <Switch size="xs" label="Pin today" checked={pinToday} disabled={!hasToday} onChange={e => onPin(e.currentTarget.checked)} />
    </Group>
  );
}

// All trip spending: desktop table, or cards on small screens, grouped under collapsible day headings.
// Clicking a row edits it.
export function ExpenseLedger({ rows, totalRows = rows, onOpen, onOpenBooking, onToggleReconciled, tripId, groupDays = true }: ExpenseLedgerProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 61.99em)'));
  const today = todayLocal();
  const ids = useMemo(() => new Set(rows.map(r => r.id)), [rows]);
  const isTip = (r: TripTransaction) => Boolean(r.parentTransactionId && ids.has(r.parentTransactionId));
  const groups = useMemo(
    () => groupByDay(rows, r => Boolean(r.parentTransactionId && ids.has(r.parentTransactionId))),
    [rows, ids],
  );
  const [prefs, setPrefs] = useState<DayPrefs>(() => loadPrefs(tripId, groups, today));

  useEffect(() => {
    if (!tripId) return;
    try {
      localStorage.setItem(prefsKey(tripId), JSON.stringify(prefs));
    } catch {
      // Storage full or blocked: the choice just won't persist.
    }
  }, [tripId, prefs]);

  const hasToday = groups.some(g => g.date === today);
  const collapsed = new Set(prefs.collapsed);
  const shownGroups = prefs.pinToday ? pinDay(groups, today) : groups;
  const toggle = (date: string) => setPrefs(p => ({
    ...p, collapsed: p.collapsed.includes(date) ? p.collapsed.filter(d => d !== date) : [...p.collapsed, date],
  }));
  const toolbar = groupDays && (
    <DayToolbar
      hasToday={hasToday} pinToday={prefs.pinToday}
      onShowAll={() => setPrefs(p => ({ ...p, collapsed: [] }))}
      onHideAll={() => setPrefs(p => ({ ...p, collapsed: groups.map(g => g.date) }))}
      onTodayOnly={() => setPrefs(p => ({ ...p, collapsed: groups.filter(g => g.date !== today).map(g => g.date) }))}
      onPin={pinToday => setPrefs(p => ({ ...p, pinToday }))}
    />
  );

  if (isMobile) {
    const card = (r: TripTransaction, groupDate: string | null) => {
      const otherDay = r.transactionDate !== groupDate ? monthDay(r.transactionDate) : null;
      const meta: ReactNode[] = [otherDay, r.categoryName, r.paymentMethodNickname, r.notes].filter(Boolean);
      return (
        <Card key={r.id} withBorder padding="xs" onClick={() => onOpen(r)} style={{ cursor: 'pointer' }} data-testid="expense-card">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <ReconcileCheckbox row={r} onToggle={onToggleReconciled} />
            <ItemCell row={r} isTip={isTip(r)} onOpenBooking={onOpenBooking} />
            <Amount row={r} />
          </Group>
          <Text size="xs" c="dimmed" lineClamp={2}>{meta.join(' · ')}</Text>
        </Card>
      );
    };
    return (
      <Stack gap="sm">
        {toolbar}
        {groupDays ? shownGroups.map(g => (
          <Stack key={`${g.date}-${g.rows[0].id}`} gap="sm">
            <DayHeader group={g} open={!collapsed.has(g.date)} isToday={g.date === today} onToggle={() => toggle(g.date)} />
            {!collapsed.has(g.date) && g.rows.map(r => card(r, g.date))}
          </Stack>
        )) : rows.map(r => card(r, null))}
        <Footer rows={totalRows} />
      </Stack>
    );
  }

  const tableRow = (r: TripTransaction) => (
    <Table.Tr key={r.id} onClick={() => onOpen(r)} style={{ cursor: 'pointer', verticalAlign: 'top' }}>
      <Table.Td><ReconcileCheckbox row={r} onToggle={onToggleReconciled} /></Table.Td>
      <Table.Td>{shortDate(r.transactionDate)}</Table.Td>
      <Table.Td><ItemCell row={r} isTip={isTip(r)} onOpenBooking={onOpenBooking} /></Table.Td>
      <Table.Td>{r.categoryName}</Table.Td>
      <Table.Td ta="right"><Amount row={r} maw={180} /></Table.Td>
      <Table.Td c="dimmed">{r.paymentMethodNickname ?? ''}</Table.Td>
      <Table.Td c="dimmed"><Text size="sm" lineClamp={2} style={{ whiteSpace: 'pre-wrap' }}>{r.notes ?? ''}</Text></Table.Td>
    </Table.Tr>
  );

  return (
    <Stack gap="xs">
      {toolbar}
      <Table fz="sm" verticalSpacing={6} highlightOnHover aria-label="Expenses">
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={40}><span aria-label="Reconciled" title="Reconciled">✓</span></Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Item</Table.Th>
            <Table.Th>Category</Table.Th>
            <Table.Th ta="right">Amount</Table.Th>
            <Table.Th>Payment method</Table.Th>
            <Table.Th>Notes</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {groupDays ? shownGroups.map(g => (
            <Fragment key={`${g.date}-${g.rows[0].id}`}>
              <Table.Tr style={{ background: 'var(--mantine-color-gray-0)' }}>
                <Table.Td colSpan={7}>
                  <DayHeader group={g} open={!collapsed.has(g.date)} isToday={g.date === today} onToggle={() => toggle(g.date)} />
                </Table.Td>
              </Table.Tr>
              {!collapsed.has(g.date) && g.rows.map(tableRow)}
            </Fragment>
          )) : rows.map(tableRow)}
        </Table.Tbody>
        <Table.Tfoot>
          <Table.Tr>
            <Table.Td colSpan={7}><Footer rows={totalRows} /></Table.Td>
          </Table.Tr>
        </Table.Tfoot>
      </Table>
    </Stack>
  );
}
