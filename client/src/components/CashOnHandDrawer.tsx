// client/src/components/CashOnHandDrawer.tsx
import { useEffect, useId, useState } from 'react';
import {
  ActionIcon, Alert, Button, Drawer, Group, SegmentedControl, SimpleGrid, Stack, Table, Text, TextInput,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconTrash } from '@tabler/icons-react';
import { CashBalance } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { currencyOptionsWithUsd } from '../utils/currencies';
import { formatCurrency, monthDay } from '../utils/expenseFormat';
import { todayLocal } from '../utils/priceEntry';
import { round2 } from '../utils/transactionMath';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { ResponsiveSelect } from './ResponsiveSelect';

interface CashOnHandDrawerProps {
  opened: boolean;
  tripId: string;
  /** From `tripApi.getCash`. */
  balances: CashBalance[];
  /** Currency shown when the drawer opens. */
  initialCurrency?: string;
  onClose: () => void;
  /** Cash changed (start, count, removed entry): reload balances and rows. */
  onChanged: () => void;
}

type Form = 'start' | 'count' | null;

const emptyBalance = (currency: string): CashBalance => ({ currency, balance: 0, start: null, history: [] });
const signed = (amount: number, currency: string) =>
  `${amount > 0 ? '+' : amount < 0 ? '-' : ''}${formatCurrency(Math.abs(amount), currency)}`;
const amountOk = (s: string) => s.trim() !== '' && Number.isFinite(Number(s)) && Number(s) >= 0;

// Cash per currency for the trip: history, a starting amount, and counting what is left.
export function CashOnHandDrawer({ opened, tripId, balances, initialCurrency, onClose, onChanged }: CashOnHandDrawerProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const uid = useId();
  const firstCurrency = () => initialCurrency ?? balances[0]?.currency ?? 'USD';
  const [currency, setCurrency] = useState(firstCurrency);
  const [form, setForm] = useState<Form>(null);
  const [startCurrency, setStartCurrency] = useState(currency);
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!opened) return;
    setCurrency(firstCurrency());
    setForm(null);
    setError(null);
    setMessage(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const find = (code: string) => balances.find(b => b.currency === code) ?? emptyBalance(code);
  const list = balances.some(b => b.currency === currency) ? balances : [...balances, emptyBalance(currency)];
  const selected = find(currency);

  const fillStart = (code: string) => {
    const start = find(code).start;
    setStartCurrency(code);
    setAmount(start ? String(start.amount) : '');
    setRate(start?.exchangeRate ? String(start.exchangeRate) : '');
    setDate(start?.date ?? todayLocal());
  };
  const openStart = () => {
    fillStart(currency);
    setError(null);
    setForm('start');
  };
  const openCount = () => {
    setAmount('');
    setDate(todayLocal());
    setCategoryId(null);
    setError(null);
    setForm('count');
  };

  const run = async (action: () => Promise<string | null>) => {
    try {
      setBusy(true);
      setError(null);
      setMessage(await action());
      setForm(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cash');
    } finally {
      setBusy(false);
    }
  };

  const saveStart = () => {
    if (!amountOk(amount)) {
      setError('Enter an amount of 0 or more');
      return;
    }
    const r = startCurrency !== 'USD' && rate.trim() ? Number(rate) : null;
    if (r !== null && !(r > 0)) {
      setError('Rate must be more than 0');
      return;
    }
    run(async () => {
      await tripApi.setCashStart(tripId, startCurrency, { amount: round2(Number(amount)), exchangeRate: r, date });
      setCurrency(startCurrency);
      return null;
    });
  };

  const saveCount = () => {
    if (!amountOk(amount)) {
      setError('Enter an amount of 0 or more');
      return;
    }
    const counted = round2(Number(amount));
    run(async () => {
      const result = await tripApi.countCash(tripId, currency, { counted, date, ...(categoryId ? { categoryId } : {}) });
      // The server decides what was recorded; the amount comes from its history so stale props can't skew it.
      const created = result.balance.history.find(h =>
        (result.createdTransactionId && h.transactionId === result.createdTransactionId)
        || (result.createdEntryId && h.entryId === result.createdEntryId));
      const diff = created ? created.amount : round2(counted - selected.balance);
      if (result.createdTransactionId) return `Recorded ${formatCurrency(Math.abs(diff), currency)} as Unrecorded cash spending`;
      if (result.createdEntryId) return `Added a correction of ${signed(diff, currency)}`;
      return 'The count matches';
    });
  };

  const removeEntry = (entryId: string) => run(async () => {
    await tripApi.deleteCashEntry(tripId, entryId);
    return null;
  });

  return (
    <Drawer
      opened={opened} onClose={onClose} title="Cash on hand" zIndex={300}
      position={isMobile ? 'bottom' : 'right'} size={isMobile ? '85%' : 'md'}
    >
      <Stack gap="sm">
        {error && <Alert color="red">{error}</Alert>}
        {message && <Alert color="teal">{message}</Alert>}
        <SegmentedControl
          aria-label="Currency" data={list.map(b => b.currency)} value={currency}
          onChange={code => { setCurrency(code); setForm(null); setMessage(null); setError(null); }}
        />
        <Text fw={700}>{`Balance ${formatCurrency(selected.balance, currency)}`}</Text>
        {selected.history.length === 0 ? (
          <Text size="sm" c="dimmed">No cash activity yet</Text>
        ) : (
          <Table fz="sm" verticalSpacing={4} aria-label={`Cash history ${currency}`}>
            <Table.Tbody>
              {selected.history.map((line, i) => (
                <Table.Tr key={line.entryId ?? line.transactionId ?? i}>
                  <Table.Td>{monthDay(line.date)}</Table.Td>
                  <Table.Td>{line.label}</Table.Td>
                  <Table.Td ta="right">{signed(line.amount, currency)}</Table.Td>
                  <Table.Td w={36}>
                    {line.entryId && (
                      <ActionIcon
                        variant="subtle" color="red" size="sm" aria-label={`Remove ${line.label}`} disabled={busy}
                        onClick={() => removeEntry(line.entryId as string)}
                      >
                        <IconTrash size={14} />
                      </ActionIcon>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
        <Group gap="xs">
          <Button variant="light" size="xs" onClick={openStart}>Set starting amount…</Button>
          <Button variant="light" size="xs" onClick={openCount}>Count cash…</Button>
        </Group>
        {form === 'start' && (
          <Stack gap="xs">
            <ResponsiveSelect
              id={`${uid}-start-currency`} label="Currency" searchable allowDeselect={false}
              data={currencyOptionsWithUsd(startCurrency)} value={startCurrency}
              onChange={code => fillStart(code ?? 'USD')} comboboxProps={{ zIndex: 400 }}
            />
            <SimpleGrid cols={2} spacing="xs">
              <TextInput
                id={`${uid}-start-amount`} label={`Starting amount (${startCurrency})`} type="number" inputMode="decimal" step="0.01"
                value={amount} onChange={e => setAmount(e.currentTarget.value)}
              />
              {startCurrency !== 'USD' && (
                <TextInput
                  id={`${uid}-start-rate`} label={`Rate (USD per ${startCurrency})`} type="number" inputMode="decimal" step="any"
                  placeholder="Optional" value={rate} onChange={e => setRate(e.currentTarget.value)}
                />
              )}
            </SimpleGrid>
            <TextInput id={`${uid}-start-date`} label="Date" type="date" value={date} onChange={e => setDate(e.currentTarget.value)} />
            <Group justify="flex-end" gap="xs">
              <Button variant="default" size="xs" onClick={() => setForm(null)}>Cancel</Button>
              <Button size="xs" onClick={saveStart} loading={busy}>Save starting amount</Button>
            </Group>
          </Stack>
        )}
        {form === 'count' && (
          <Stack gap="xs">
            <SimpleGrid cols={2} spacing="xs">
              <TextInput
                id={`${uid}-counted`} label={`Counted (${currency})`} type="number" inputMode="decimal" step="0.01"
                value={amount} onChange={e => setAmount(e.currentTarget.value)}
              />
              <TextInput id={`${uid}-count-date`} label="Date" type="date" value={date} onChange={e => setDate(e.currentTarget.value)} />
            </SimpleGrid>
            <ExpenseCategorySelect label="Shortfall category" clearable value={categoryId} onChange={setCategoryId} />
            <Text size="xs" c="dimmed">Leave empty to use Other</Text>
            <Group justify="flex-end" gap="xs">
              <Button variant="default" size="xs" onClick={() => setForm(null)}>Cancel</Button>
              <Button size="xs" onClick={saveCount} loading={busy}>Save count</Button>
            </Group>
          </Stack>
        )}
      </Stack>
    </Drawer>
  );
}
