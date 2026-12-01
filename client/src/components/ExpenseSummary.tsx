// client/src/components/ExpenseSummary.tsx
import { useMemo, useState } from 'react';
import { Badge, Button, Card, Group, Stack, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import { ExpenseCategory, TripTransaction } from '../types/trip';
import { formatMoney } from '../utils/money';
import { formatCurrency, pointsLabel } from '../utils/expenseFormat';
import { byCategory, cashOnHand, pointsByProgram } from '../utils/expenseSummary';

interface ExpenseSummaryProps {
  /** Already filtered. */
  rows: TripTransaction[];
  categories: ExpenseCategory[];
}

// Category totals (USD), points per program, and cash on hand per currency for tracked withdrawals.
export function ExpenseSummary({ rows, categories }: ExpenseSummaryProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 61.99em)'));
  const [expanded, setExpanded] = useState(false);
  const summary = useMemo(() => byCategory(rows, categories), [rows, categories]);
  const points = useMemo(() => pointsByProgram(rows), [rows]);
  const cash = useMemo(() => cashOnHand(rows), [rows]);

  const details = (
    <Stack gap="md">
      <Table fz="sm" verticalSpacing={4} withRowBorders={false} aria-label="Totals by category">
        <Table.Thead>
          <Table.Tr><Table.Th>Category</Table.Th><Table.Th ta="right">Amount</Table.Th></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {summary.lines.map(l => (
            <Table.Tr key={l.id}><Table.Td>{l.name}</Table.Td><Table.Td ta="right">{formatMoney(l.total)}</Table.Td></Table.Tr>
          ))}
        </Table.Tbody>
        <Table.Tfoot>
          <Table.Tr fw={700}><Table.Td>Total</Table.Td><Table.Td ta="right">{formatMoney(summary.total)}</Table.Td></Table.Tr>
        </Table.Tfoot>
      </Table>
      {points.length > 0 && (
        <div>
          <Text fw={600} size="sm" mb={4}>Points</Text>
          {points.map(p => (
            <Group key={p.programId ?? 'unknown'} justify="space-between" fz="sm">
              <span>{p.name}</span><span>{p.points.toLocaleString('en-US')}</span>
            </Group>
          ))}
        </div>
      )}
      {cash.length > 0 && (
        <div>
          <Text fw={600} size="sm" mb={4}>Cash on hand</Text>
          {cash.map(c => (
            <Stack key={c.currency} gap={0} fz="sm" mb={4} aria-label={`Cash on hand ${c.currency}`}>
              <Group justify="space-between"><span>Withdrawn</span><span>{formatCurrency(c.withdrawn, c.currency)}</span></Group>
              <Group justify="space-between"><span>Spent (Cash)</span><span>{formatCurrency(c.spent, c.currency)}</span></Group>
              <Group justify="space-between" fw={600}><span>Unaccounted</span><span>{formatCurrency(c.unaccounted, c.currency)}</span></Group>
            </Stack>
          ))}
        </div>
      )}
      <Text size="xs" c="dimmed">Categories with $0 are hidden.</Text>
    </Stack>
  );

  if (!isMobile) {
    return <Card withBorder padding="sm">{details}</Card>;
  }
  return (
    <Card withBorder padding="sm">
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Group gap={6} style={{ flex: 1, minWidth: 0 }}>
          <Text fw={700} size="sm">{`Total ${formatMoney(summary.total)}`}</Text>
          {points.map(p => (
            <Badge
              key={p.programId ?? 'unknown'} variant="light" size="sm" tt="none" h="auto" py={2}
              styles={{ label: { whiteSpace: 'normal', overflowWrap: 'anywhere' } }}
            >
              {pointsLabel(p.points, p.name)}
            </Badge>
          ))}
        </Group>
        <Button
          size="compact-sm" variant="subtle" style={{ flexShrink: 0 }} aria-expanded={expanded} onClick={() => setExpanded(v => !v)}
          rightSection={expanded ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
        >
          Summary
        </Button>
      </Group>
      {expanded && <div style={{ paddingTop: 8 }}>{details}</div>}
    </Card>
  );
}
