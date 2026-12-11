// client/src/components/ExpenseLedger.tsx
import { CSSProperties, Fragment, MouseEvent, ReactNode } from 'react';
import { Anchor, Badge, Button, Card, Group, Stack, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { TripTransaction } from '../types/trip';
import { formatMoney } from '../utils/money';
import { dayHeading, foreignLine, formatCurrency, monthDay, pointsLabel, shortDate, withdrawalLine } from '../utils/expenseFormat';
import { awaitingRefundLine, estimatedLine, pendingLine, pointsByProgram } from '../utils/expenseSummary';
import { AttentionIcon } from './AttentionIcon';

interface ExpenseLedgerProps {
  /** Already filtered and sorted, each tip right after its expense (see `ledgerRows`). */
  rows: TripTransaction[];
  /** The rows the footer counts and sums: those matching the filters, without the context parents. Defaults to `rows`. */
  totalRows?: TripTransaction[];
  onOpen: (row: TripTransaction) => void;
  onOpenBooking: (elementId: string) => void;
}

const signedPoints = (r: TripTransaction) => (r.kind === 'refund' ? -r.amountPoints : r.amountPoints);
const isTracked = (r: TripTransaction) => r.kind === 'withdrawal' && r.withdrawalMode === 'track';
// A USD-pending expense shows its receipt amount in place of $0. A withdrawal's cash is not spending, so it keeps its fees.
const pendingAmount = (r: TripTransaction) =>
  (r.usdPending && r.pendingForeign && r.estimatedUsd === null && r.kind !== 'withdrawal' ? r.pendingForeign : null);
const estimateTitle = (r: TripTransaction) =>
  `Estimated at ${r.estimatedRate} per ${r.foreignCurrency} (${r.estimatedRateSource === 'trip' ? 'trip estimate' : 'nearby transaction'})`;
const TIP_STYLE: CSSProperties = { paddingLeft: 16, borderLeft: '3px solid var(--mantine-color-gray-4)' };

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

// All trip spending: desktop table, or cards grouped by day on small screens. Clicking a row edits it.
export function ExpenseLedger({ rows, totalRows = rows, onOpen, onOpenBooking }: ExpenseLedgerProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 61.99em)'));
  const ids = new Set(rows.map(r => r.id));
  const isTip = (r: TripTransaction) => Boolean(r.parentTransactionId && ids.has(r.parentTransactionId));

  if (isMobile) {
    // A tip stays in its expense's day, even when it was charged later.
    const groups: { date: string; rows: TripTransaction[] }[] = [];
    for (const r of rows) {
      const last = groups[groups.length - 1];
      if (last && (last.date === r.transactionDate || isTip(r))) last.rows.push(r);
      else groups.push({ date: r.transactionDate, rows: [r] });
    }
    return (
      <Stack gap="sm">
        {groups.map(g => (
          <Fragment key={`${g.date}-${g.rows[0].id}`}>
            <Text size="sm" fw={700} c="dimmed">{dayHeading(g.date)}</Text>
            {g.rows.map(r => {
              const otherDay = r.transactionDate !== g.date ? monthDay(r.transactionDate) : null;
              const meta: ReactNode[] = [otherDay, r.categoryName, r.paymentMethodNickname, r.notes].filter(Boolean);
              return (
                <Card key={r.id} withBorder padding="xs" onClick={() => onOpen(r)} style={{ cursor: 'pointer' }} data-testid="expense-card">
                  <Group justify="space-between" wrap="nowrap" align="flex-start">
                    <ItemCell row={r} isTip={isTip(r)} onOpenBooking={onOpenBooking} />
                    <Amount row={r} />
                  </Group>
                  <Text size="xs" c="dimmed" lineClamp={2}>{meta.join(' · ')}</Text>
                </Card>
              );
            })}
          </Fragment>
        ))}
        <Footer rows={totalRows} />
      </Stack>
    );
  }

  return (
    <Table fz="sm" verticalSpacing={6} highlightOnHover aria-label="Expenses">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Date</Table.Th>
          <Table.Th>Item</Table.Th>
          <Table.Th>Category</Table.Th>
          <Table.Th ta="right">Amount</Table.Th>
          <Table.Th>Payment method</Table.Th>
          <Table.Th>Notes</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map(r => (
          <Table.Tr key={r.id} onClick={() => onOpen(r)} style={{ cursor: 'pointer', verticalAlign: 'top' }}>
            <Table.Td>{shortDate(r.transactionDate)}</Table.Td>
            <Table.Td><ItemCell row={r} isTip={isTip(r)} onOpenBooking={onOpenBooking} /></Table.Td>
            <Table.Td>{r.categoryName}</Table.Td>
            <Table.Td ta="right"><Amount row={r} maw={180} /></Table.Td>
            <Table.Td c="dimmed">{r.paymentMethodNickname ?? ''}</Table.Td>
            <Table.Td c="dimmed"><Text size="sm" lineClamp={2} style={{ whiteSpace: 'pre-wrap' }}>{r.notes ?? ''}</Text></Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
      <Table.Tfoot>
        <Table.Tr>
          <Table.Td colSpan={6}><Footer rows={totalRows} /></Table.Td>
        </Table.Tr>
      </Table.Tfoot>
    </Table>
  );
}
