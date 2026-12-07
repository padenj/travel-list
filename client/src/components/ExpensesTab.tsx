// client/src/components/ExpensesTab.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Grid, Group, Loader, MultiSelect, Select, Stack, Text } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { ExpenseCategory, PaymentMethod, TripTransaction } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { expenseCategoryApi } from '../api/expenseCategoryApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import {
  ExpenseFilters, ExpenseSort, NO_FILTERS, NO_PAYMENT_METHOD, UNCATEGORIZED, filterRows, sortRows,
} from '../utils/expenseSummary';
import { round2 } from '../utils/transactionMath';
import { ExpenseLedger } from './ExpenseLedger';
import { ExpenseSummary } from './ExpenseSummary';
import { TransactionFormModal } from './TransactionFormModal';

interface ExpensesTabProps {
  tripId: string;
  /** Bump to reload (bookings changed elsewhere on the page). */
  refreshKey: number;
  onOpenBooking: (elementId: string) => void;
  /** A booking payment/refund was edited here. */
  onBookingsChanged: () => void;
  /** Unfiltered USD total, after every load. */
  onTotalChange?: (total: number) => void;
}

const ALL = '__all__';

const SORT_OPTIONS: { value: ExpenseSort; label: string }[] = [
  { value: 'date-asc', label: 'Date ↑' },
  { value: 'date-desc', label: 'Date ↓' },
  { value: 'amount-desc', label: 'Amount ↓' },
];

interface ModalState {
  open: boolean;
  transaction: TripTransaction | null;
}

export function ExpensesTab({ tripId, refreshKey, onOpenBooking, onBookingsChanged, onTotalChange }: ExpensesTabProps) {
  const [rows, setRows] = useState<TripTransaction[] | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<ExpenseFilters>(NO_FILTERS);
  const [sort, setSort] = useState<ExpenseSort>('date-asc');
  // The transaction stays set after closing so the modal doesn't change title while it fades out.
  const [modal, setModal] = useState<ModalState>({ open: false, transaction: null });

  const onTotalChangeRef = useRef(onTotalChange);
  onTotalChangeRef.current = onTotalChange;

  const loadRows = useCallback(async () => {
    try {
      const list = await tripApi.listTripTransactions(tripId);
      setRows(list);
      setError(null);
      onTotalChangeRef.current?.(round2(list.reduce((sum, r) => sum + r.cost, 0)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses');
    }
  }, [tripId]);

  useEffect(() => {
    loadRows();
  }, [loadRows, refreshKey]);

  useEffect(() => {
    let alive = true;
    expenseCategoryApi.list(true).then(list => { if (alive) setCategories(list); }).catch(() => {});
    paymentMethodApi.list(true).then(list => { if (alive) setMethods(list); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const shown = useMemo(() => sortRows(filterRows(rows ?? [], filters), sort), [rows, filters, sort]);

  // Active entries plus any archived one still used on this trip.
  const categoryOptions = useMemo(() => {
    const used = new Set((rows ?? []).map(r => r.categoryId));
    const options = categories
      .filter(c => !c.archived || used.has(c.id))
      .map(c => ({ value: c.id, label: c.name }));
    return [...options, { value: UNCATEGORIZED, label: 'Uncategorized' }];
  }, [categories, rows]);

  const methodOptions = useMemo(() => {
    const used = new Set((rows ?? []).map(r => r.paymentMethodId));
    const options = methods
      .filter(m => !m.archived || used.has(m.id))
      .map(m => ({ value: m.id, label: m.nickname }));
    return [{ value: ALL, label: 'All' }, ...options, { value: NO_PAYMENT_METHOD, label: 'None' }];
  }, [methods, rows]);

  const openAdd = () => setModal({ open: true, transaction: null });
  const openRow = (row: TripTransaction) => setModal({ open: true, transaction: row });
  const close = () => setModal(m => ({ ...m, open: false }));
  const saved = async () => {
    const wasBooking = Boolean(modal.transaction?.bookingId);
    close();
    await loadRows();
    if (wasBooking) onBookingsChanged();
  };

  const addButton = (
    <Button leftSection={<IconPlus size={16} />} onClick={openAdd}>Add expense</Button>
  );

  let body;
  if (rows === null) {
    body = error ? null : <Group justify="center" p="xl"><Loader size="sm" /></Group>;
  } else if (rows.length === 0) {
    body = (
      <Stack align="center" p="xl" gap="sm">
        <Text c="dimmed">No expenses yet</Text>
        {addButton}
      </Stack>
    );
  } else {
    body = (
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, md: 8 }} order={{ base: 2, md: 1 }}>
          {shown.length === 0
            ? <Text c="dimmed" p="md">No expenses match these filters</Text>
            : <ExpenseLedger rows={shown} onOpen={openRow} onOpenBooking={onOpenBooking} />}
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }} order={{ base: 1, md: 2 }}>
          <ExpenseSummary rows={shown} categories={categories} />
        </Grid.Col>
      </Grid>
    );
  }

  return (
    <Stack gap="md">
      {error && <Alert color="red">{error}</Alert>}
      {rows && rows.length > 0 && (
        <Group align="flex-end" gap="sm" wrap="wrap">
          <MultiSelect
            label="Category" placeholder={filters.categoryIds.length ? undefined : 'All'} data={categoryOptions}
            value={filters.categoryIds} onChange={categoryIds => setFilters(f => ({ ...f, categoryIds }))}
            clearable searchable w={{ base: '100%', sm: 260 }} comboboxProps={{ withinPortal: true }}
          />
          <Select
            label="Payment method" data={methodOptions} allowDeselect={false} w={{ base: '100%', sm: 200 }}
            value={filters.paymentMethodId ?? ALL}
            onChange={v => setFilters(f => ({ ...f, paymentMethodId: !v || v === ALL ? null : v }))}
          />
          <Select
            label="Sort" data={SORT_OPTIONS} allowDeselect={false} w={{ base: '100%', sm: 140 }}
            value={sort} onChange={v => setSort((v as ExpenseSort) ?? 'date-asc')}
          />
          <div style={{ marginLeft: 'auto' }}>{addButton}</div>
        </Group>
      )}
      {body}
      <TransactionFormModal
        opened={modal.open}
        tripId={tripId}
        mode={modal.transaction?.bookingId ? 'booking' : 'trip'}
        transaction={modal.transaction}
        tripTransactions={rows ?? undefined}
        editBookingCategory
        onClose={close}
        onSaved={saved}
      />
    </Stack>
  );
}
