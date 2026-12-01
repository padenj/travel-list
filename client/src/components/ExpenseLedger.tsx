// client/src/components/ExpenseLedger.tsx
import { Fragment, MouseEvent, ReactNode } from 'react';
import { Anchor, Badge, Button, Card, Group, Stack, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { TripTransaction } from '../types/trip';
import { formatMoney } from '../utils/money';
import { dayHeading, foreignLine, pointsLabel, shortDate } from '../utils/expenseFormat';
import { pointsByProgram } from '../utils/expenseSummary';

interface ExpenseLedgerProps {
  /** Already filtered and sorted. */
  rows: TripTransaction[];
  onOpen: (row: TripTransaction) => void;
  onOpenBooking: (elementId: string) => void;
}

const signedPoints = (r: TripTransaction) => (r.kind === 'refund' ? -r.amountPoints : r.amountPoints);
const isTracked = (r: TripTransaction) => r.kind === 'withdrawal' && r.withdrawalMode === 'track';

function Amount({ row, stacked = false }: { row: TripTransaction; stacked?: boolean }) {
  const points = signedPoints(row);
  return (
    <Stack gap={0} align="flex-end" style={{ flexShrink: 0 }}>
      {/* On phones the cash and points stack so the points badge is never squeezed into an ellipsis. */}
      <Group gap={stacked ? 2 : 4} justify="flex-end" wrap="nowrap" style={stacked ? { flexDirection: 'column', alignItems: 'flex-end' } : undefined}>
        {(row.cost !== 0 || points === 0 || isTracked(row)) && <Text size="sm" fw={500}>{formatMoney(row.cost)}</Text>}
        {points !== 0 && (
          <Badge
            variant="light" size="sm" tt="none" style={{ flexShrink: 0 }}
            {...(stacked ? { maw: 140, h: 'auto', styles: { label: { whiteSpace: 'normal', textAlign: 'right', overflowWrap: 'anywhere' } } } : { maw: 'none' })}
          >
            {pointsLabel(points, row.loyaltyProgramName)}
          </Badge>
        )}
      </Group>
      {isTracked(row) && (
        <Text size="xs" c="dimmed">
          <Text span td="line-through" inherit>{formatMoney(row.amountCash)}</Text>{' tracking cash'}
        </Text>
      )}
    </Stack>
  );
}

function ItemCell({ row, onOpenBooking }: { row: TripTransaction; onOpenBooking: (elementId: string) => void }) {
  const line = foreignLine(row);
  const openBooking = (e: MouseEvent) => {
    e.stopPropagation();
    if (row.elementId) onOpenBooking(row.elementId);
  };
  return (
    <Stack gap={0} style={{ minWidth: 0, flex: 1 }}>
      <Group gap={6} wrap="wrap">
        {/* The row handles the click; the button makes it reachable by keyboard. */}
        <Anchor component="button" type="button" size="sm" c="inherit" fw={500} ta="left" style={{ wordBreak: 'break-word' }}>{row.label}</Anchor>
        {row.bookingId && <span role="img" aria-label="Booking">🔗</span>}
        {row.kind === 'refund' && <Badge size="xs" color="teal" variant="light">Refund</Badge>}
        {row.bookingId && row.elementId && (
          <Button size="compact-xs" variant="subtle" onClick={openBooking} style={{ flexShrink: 0 }}>Open booking</Button>
        )}
      </Group>
      {line && <Text size="xs" c="dimmed" style={{ wordBreak: 'break-word' }}>{line}</Text>}
    </Stack>
  );
}

function Footer({ rows }: { rows: TripTransaction[] }) {
  const total = rows.reduce((sum, r) => sum + r.cost, 0);
  return (
    <Group gap={6} justify="flex-end">
      <Text size="sm" fw={700}>{`Total (${rows.length})`}</Text>
      <Text size="sm" fw={700}>{formatMoney(total)}</Text>
      {pointsByProgram(rows).map(p => (
        <Badge key={p.programId ?? 'unknown'} variant="light" size="sm" tt="none">{pointsLabel(p.points, p.name)}</Badge>
      ))}
    </Group>
  );
}

// All trip spending: desktop table, or cards grouped by day on small screens. Clicking a row edits it.
export function ExpenseLedger({ rows, onOpen, onOpenBooking }: ExpenseLedgerProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 61.99em)'));

  if (isMobile) {
    const groups: { date: string; rows: TripTransaction[] }[] = [];
    for (const r of rows) {
      const last = groups[groups.length - 1];
      if (last && last.date === r.transactionDate) last.rows.push(r);
      else groups.push({ date: r.transactionDate, rows: [r] });
    }
    return (
      <Stack gap="sm">
        {groups.map(g => (
          <Fragment key={`${g.date}-${g.rows[0].id}`}>
            <Text size="sm" fw={700} c="dimmed">{dayHeading(g.date)}</Text>
            {g.rows.map(r => {
              const meta: ReactNode[] = [r.categoryName, r.paymentMethodNickname, r.notes].filter(Boolean);
              return (
                <Card key={r.id} withBorder padding="xs" onClick={() => onOpen(r)} style={{ cursor: 'pointer' }} data-testid="expense-card">
                  <Group justify="space-between" wrap="nowrap" align="flex-start">
                    <ItemCell row={r} onOpenBooking={onOpenBooking} />
                    <Amount row={r} stacked />
                  </Group>
                  <Text size="xs" c="dimmed" lineClamp={2}>{meta.join(' · ')}</Text>
                </Card>
              );
            })}
          </Fragment>
        ))}
        <Footer rows={rows} />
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
            <Table.Td><ItemCell row={r} onOpenBooking={onOpenBooking} /></Table.Td>
            <Table.Td>{r.categoryName}</Table.Td>
            <Table.Td ta="right"><Amount row={r} /></Table.Td>
            <Table.Td c="dimmed">{r.paymentMethodNickname ?? ''}</Table.Td>
            <Table.Td c="dimmed"><Text size="sm" lineClamp={2} style={{ whiteSpace: 'pre-wrap' }}>{r.notes ?? ''}</Text></Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
      <Table.Tfoot>
        <Table.Tr>
          <Table.Td colSpan={6}><Footer rows={rows} /></Table.Td>
        </Table.Tr>
      </Table.Tfoot>
    </Table>
  );
}
